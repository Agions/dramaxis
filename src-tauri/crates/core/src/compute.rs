//! soli-lume-core::compute · 外部与局域网算力节点抽象层
//!
//! ## 核心定位 (P2-3 / P1-2 真实连通与熔断升级)
//! 允许独立 GPU 工作站或工作室私有算力节点承接高负载算子
//! (Ollama / Whisper Server / GPT-SoVITS / UVR 人声分离)，
//! 提供 SSRF 校验、真实 HTTP 探测、重试与节点级熔断降级。

use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};
use std::time::{Duration, Instant};

use async_trait::async_trait;
use serde::{Deserialize, Serialize};

use crate::error::SoliLumeError;
use crate::http::{
    send_with_retry, shared_http_client, shared_probe_client, validate_endpoint_url,
};

const CIRCUIT_FAILURE_THRESHOLD: u32 = 3;
const CIRCUIT_OPEN_DURATION: Duration = Duration::from_secs(30);

#[derive(Debug, Clone)]
struct CircuitState {
    consecutive_failures: u32,
    opened_at: Option<Instant>,
}

fn circuit_registry() -> &'static RwLock<HashMap<String, CircuitState>> {
    static REGISTRY: OnceLock<RwLock<HashMap<String, CircuitState>>> = OnceLock::new();
    REGISTRY.get_or_init(|| RwLock::new(HashMap::new()))
}

fn check_circuit_open(node_id: &str) -> bool {
    if let Ok(guard) = circuit_registry().read() {
        if let Some(st) = guard.get(node_id) {
            if let Some(opened_at) = st.opened_at {
                return opened_at.elapsed() < CIRCUIT_OPEN_DURATION;
            }
        }
    }
    false
}

fn record_circuit_success(node_id: &str) {
    if let Ok(mut guard) = circuit_registry().write() {
        guard.remove(node_id);
    }
}

fn record_circuit_failure(node_id: &str) {
    if let Ok(mut guard) = circuit_registry().write() {
        let entry = guard.entry(node_id.to_string()).or_insert(CircuitState {
            consecutive_failures: 0,
            opened_at: None,
        });
        entry.consecutive_failures += 1;
        if entry.consecutive_failures >= CIRCUIT_FAILURE_THRESHOLD {
            entry.opened_at = Some(Instant::now());
        }
    }
}

/// 算力节点算子类别
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ComputeNodeKind {
    /// 本地/局域网 Ollama 或 vLLM 大语言模型
    LlmServer,
    /// 独立 Whisper / SenseVoice ASR 语音识别转写节点
    WhisperAsr,
    /// GPT-SoVITS / CosyVoice / FishSpeech 本地 TTS 合成节点
    TtsEngine,
    /// UVR / Demucs 原片伴奏与人声分离节点
    VocalSeparator,
}

/// 局域网/外部算力节点配置实体
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ComputeNodeConfig {
    pub id: String,
    pub name: String,
    pub kind: ComputeNodeKind,
    pub endpoint_url: String,
    #[serde(default)]
    pub api_key: Option<String>,
    #[serde(default)]
    pub model_name: Option<String>,
    pub is_active: bool,
    pub priority: u32,
}

/// 算力节点连通健康度与延迟
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ComputeHealth {
    pub is_healthy: bool,
    pub latency_ms: u64,
    pub version_info: Option<String>,
    pub message: String,
}

/// 统一外部算力算子 Trait
#[async_trait]
pub trait ComputeProvider: Send + Sync {
    /// 算子节点健康度探测
    async fn health_check(&self) -> Result<ComputeHealth, SoliLumeError>;

    /// 统一异步执行负载请求
    async fn execute(
        &self,
        endpoint: &str,
        payload: &serde_json::Value,
    ) -> Result<serde_json::Value, SoliLumeError>;
}

/// 真实 HTTP REST 算力节点客户端（含 SSRF 边界防护、真实健康探测与熔断）
#[derive(Debug, Clone)]
pub struct HttpComputeProvider {
    pub config: ComputeNodeConfig,
}

impl HttpComputeProvider {
    pub fn new(config: ComputeNodeConfig) -> Self {
        Self { config }
    }

    fn probe_paths(&self) -> &'static [&'static str] {
        match self.config.kind {
            ComputeNodeKind::LlmServer => &["/models", "/v1/models", "/api/tags", "/health", "/"],
            ComputeNodeKind::WhisperAsr => &["/health", "/v1/models", "/"],
            ComputeNodeKind::TtsEngine => &["/health", "/"],
            ComputeNodeKind::VocalSeparator => &["/health", "/"],
        }
    }
}

#[async_trait]
impl ComputeProvider for HttpComputeProvider {
    async fn health_check(&self) -> Result<ComputeHealth, SoliLumeError> {
        let start = Instant::now();
        let raw_url = self.config.endpoint_url.trim();

        if let Err(err) = validate_endpoint_url(raw_url, true) {
            return Ok(ComputeHealth {
                is_healthy: false,
                latency_ms: start.elapsed().as_millis() as u64,
                version_info: None,
                message: err.to_string(),
            });
        }

        let base = raw_url.trim_end_matches('/');
        let client = shared_probe_client();
        let mut last_err = String::from("节点无响应");

        for suffix in self.probe_paths() {
            let probe_url = if *suffix == "/" {
                base.to_string()
            } else if base.ends_with("/v1") && suffix.starts_with("/v1/") {
                format!("{base}{}", &suffix[3..])
            } else {
                format!("{base}{suffix}")
            };

            let mut req = client.get(&probe_url);
            if let Some(ref key) = self.config.api_key {
                if !key.trim().is_empty() {
                    req = req.bearer_auth(key.trim());
                }
            }

            match req.send().await {
                Ok(resp) if resp.status().is_success() || resp.status().as_u16() == 401 => {
                    record_circuit_success(&self.config.id);
                    let status = resp.status();
                    return Ok(ComputeHealth {
                        is_healthy: status.is_success(),
                        latency_ms: start.elapsed().as_millis() as u64,
                        version_info: Some(format!("{:?} @ {}", self.config.kind, base)),
                        message: if status.is_success() {
                            format!("算力节点连通正常 (HTTP {})", status.as_u16())
                        } else {
                            "算力节点可达，但 API Key 鉴权未通过 (HTTP 401)".into()
                        },
                    });
                }
                Ok(resp) => {
                    last_err = format!("HTTP {} @ {probe_url}", resp.status());
                }
                Err(err) => {
                    last_err = format!("连接失败 ({probe_url}): {err}");
                }
            }
        }

        record_circuit_failure(&self.config.id);
        Ok(ComputeHealth {
            is_healthy: false,
            latency_ms: start.elapsed().as_millis() as u64,
            version_info: None,
            message: last_err,
        })
    }

    async fn execute(
        &self,
        endpoint: &str,
        payload: &serde_json::Value,
    ) -> Result<serde_json::Value, SoliLumeError> {
        if !self.config.is_active {
            return Err(SoliLumeError::Config(format!(
                "算力节点 `{}` 未启用",
                self.config.name
            )));
        }
        if check_circuit_open(&self.config.id) {
            return Err(SoliLumeError::Pipeline(format!(
                "算力节点 `{}` 处于熔断保护窗口，请稍后重试",
                self.config.name
            )));
        }

        let validated_base = validate_endpoint_url(&self.config.endpoint_url, true)?;
        let base = validated_base.as_str().trim_end_matches('/');
        let path = endpoint.trim_start_matches('/');
        let target_url = if path.is_empty() {
            base.to_string()
        } else {
            format!("{base}/{path}")
        };
        let _ = validate_endpoint_url(&target_url, true)?;

        let client = shared_http_client();
        let api_key = self.config.api_key.clone();

        let resp = send_with_retry(
            || {
                let mut req = client.post(&target_url).json(payload);
                if let Some(ref k) = api_key {
                    if !k.trim().is_empty() {
                        req = req.bearer_auth(k.trim());
                    }
                }
                req
            },
            2,
        )
        .await
        .map_err(|e| {
            record_circuit_failure(&self.config.id);
            SoliLumeError::Pipeline(format!("算力节点请求失败: {e}"))
        })?;

        let status = resp.status();
        if !status.is_success() {
            if status.is_server_error() {
                record_circuit_failure(&self.config.id);
            }
            let text = resp.text().await.unwrap_or_default();
            return Err(SoliLumeError::Pipeline(format!(
                "算力节点返回异常 HTTP {status}: {text}"
            )));
        }

        record_circuit_success(&self.config.id);
        resp.json::<serde_json::Value>()
            .await
            .map_err(|e| SoliLumeError::Pipeline(format!("算力节点响应 JSON 解析失败: {e}")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_compute_provider_ssrf_and_circuit_breaker() {
        // 1. 拦截云元数据 SSRF 地址与公网明文 HTTP
        let ssrf_node = ComputeNodeConfig {
            id: "ssrf-node".into(),
            name: "非法元数据节点".into(),
            kind: ComputeNodeKind::WhisperAsr,
            endpoint_url: "http://169.254.169.254/latest".into(),
            api_key: None,
            model_name: None,
            is_active: true,
            priority: 1,
        };
        let ssrf_health = HttpComputeProvider::new(ssrf_node)
            .health_check()
            .await
            .unwrap();
        assert!(!ssrf_health.is_healthy);
        assert!(ssrf_health.message.contains("拦截"));

        // 2. 未启用节点直接拒绝执行
        let inactive_node = ComputeNodeConfig {
            id: "inactive-node".into(),
            name: "未启用节点".into(),
            kind: ComputeNodeKind::LlmServer,
            endpoint_url: "http://127.0.0.1:11434/v1".into(),
            api_key: None,
            model_name: None,
            is_active: false,
            priority: 1,
        };
        let inactive_res = HttpComputeProvider::new(inactive_node)
            .execute("/chat/completions", &serde_json::json!({}))
            .await;
        assert!(inactive_res.is_err());

        // 3. 连续失败触发熔断器，成功后恢复
        let node_id = "cb-test-node";
        record_circuit_success(node_id);
        assert!(!check_circuit_open(node_id));
        for _ in 0..CIRCUIT_FAILURE_THRESHOLD {
            record_circuit_failure(node_id);
        }
        assert!(check_circuit_open(node_id));
        record_circuit_success(node_id);
        assert!(!check_circuit_open(node_id));
    }
}
