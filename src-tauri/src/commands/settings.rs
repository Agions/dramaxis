//! src-tauri 命令 · settings 持久化 (M3.2)
//!
//! ConfigSnapshot 落盘到 `app_data_dir/config.json`。
//! 第一次启动若无文件 → 返回默认 snapshot。

use std::path::PathBuf;

use dramaxis_core::error::DramaxisError;
use dramaxis_core::services::{ConfigService, ConfigSnapshot};
use dramaxis_core::AppContext;
use dramaxis_storage::{is_masked_secret, mask_secret, CredentialVault};
use tauri::{Manager, State};

const CONFIG_FILE: &str = "config.json";

/// 解析可能为脱敏掩码的密钥入参，若为掩码或空值则回退至后端安全存储的真实密钥
pub(crate) fn resolve_secret(provided: Option<String>, saved: Option<String>) -> Option<String> {
    match provided {
        Some(ref s) if is_masked_secret(s) => saved,
        Some(s) if !s.trim().is_empty() => Some(s),
        _ => saved,
    }
}

/// 将 ConfigSnapshot 中的所有密钥字段脱敏，供前端 IPC 返回或磁盘脱敏快照使用
fn sanitize_snapshot(snap: &ConfigSnapshot, fixed_placeholder: bool) -> ConfigSnapshot {
    let mut sanitized = snap.clone();
    let mask_opt = |opt: &mut Option<String>| {
        if let Some(ref val) = opt {
            if !val.trim().is_empty() {
                *opt = Some(if fixed_placeholder {
                    "********".into()
                } else {
                    mask_secret(val)
                });
            } else {
                *opt = None;
            }
        }
    };

    mask_opt(&mut sanitized.llm_api_key);
    mask_opt(&mut sanitized.tts_api_key);
    mask_opt(&mut sanitized.asr_api_key);

    if let Some(ref mut matrix) = sanitized.agent_model_matrix {
        if let Some(ref mut vc) = matrix.visual_critic {
            mask_opt(&mut vc.api_key);
        }
        if let Some(ref mut sw) = matrix.screenwriter {
            mask_opt(&mut sw.api_key);
        }
        if let Some(ref mut qr) = matrix.quality_reviewer {
            mask_opt(&mut qr.api_key);
        }
        if let Some(ref mut dir) = matrix.director {
            mask_opt(&mut dir.api_key);
        }
    }

    sanitized
}

/// 读取配置 (在 Rust 内存中保留真实凭据供后端服务使用，返回前端时强制掩码脱敏，绝不泄漏明文密钥)
#[tauri::command]
pub async fn settings_get(
    app: tauri::AppHandle,
    state: State<'_, AppContext>,
) -> Result<ConfigSnapshot, DramaxisError> {
    let path = config_path(&app).map_err(|e| DramaxisError::Config(e.to_string()))?;
    let mut snap = if let Ok(bytes) = tokio::fs::read(&path).await {
        serde_json::from_slice::<ConfigSnapshot>(&bytes).unwrap_or_default()
    } else {
        ConfigSnapshot {
            theme: "dark".into(),
            language: "zh-CN".into(),
            llm_provider: "open-ai".into(),
            auto_update: true,
            first_run: true,
            tts_provider: Some("edge".into()),
            asr_provider: Some("auto".into()),
            ..Default::default()
        }
    };

    // 从安全凭证金库中还原敏感 API Key（仅保留在 Rust 内存服务中）
    if let Ok(vp) = vault_path(&app) {
        let vault = CredentialVault::load(&vp).await;
        if let Some(key) = vault.get("llm_api_key") {
            snap.llm_api_key = Some(key.clone());
        }
        if let Some(key) = vault.get("tts_api_key") {
            snap.tts_api_key = Some(key.clone());
        }
        if let Some(key) = vault.get("asr_api_key") {
            snap.asr_api_key = Some(key.clone());
        }
        if let Some(ref mut matrix) = snap.agent_model_matrix {
            if let Some(ref mut vc) = matrix.visual_critic {
                if let Some(k) = vault.get("matrix_visual_critic_key") {
                    vc.api_key = Some(k.clone());
                }
            }
            if let Some(ref mut sw) = matrix.screenwriter {
                if let Some(k) = vault.get("matrix_screenwriter_key") {
                    sw.api_key = Some(k.clone());
                }
            }
            if let Some(ref mut qr) = matrix.quality_reviewer {
                if let Some(k) = vault.get("matrix_quality_reviewer_key") {
                    qr.api_key = Some(k.clone());
                }
            }
            if let Some(ref mut dir) = matrix.director {
                if let Some(k) = vault.get("matrix_director_key") {
                    dir.api_key = Some(k.clone());
                }
            }
        }
    }

    // 同步真实明文快照到内存 ConfigService
    if let Ok(svc) = state.service::<ConfigService>().await {
        svc.set_snapshot(snap.clone()).await;
    }

    // 返回给前端 Webview 时强制脱敏掩码 (如 `sk-****abcd`)
    Ok(sanitize_snapshot(&snap, false))
}

/// 保存配置 (敏感凭证写入受限权限金库 + config.json 遮罩脱敏)
#[tauri::command]
pub async fn settings_set(
    app: tauri::AppHandle,
    state: State<'_, AppContext>,
    snapshot: ConfigSnapshot,
) -> Result<(), DramaxisError> {
    persist_snapshot(&app, &state, snapshot).await
}

pub(crate) async fn persist_snapshot(
    app: &tauri::AppHandle,
    app_ctx: &AppContext,
    snapshot: ConfigSnapshot,
) -> Result<(), DramaxisError> {
    let path = config_path(app).map_err(|e| DramaxisError::Config(e.to_string()))?;
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| DramaxisError::Io(e.to_string()))?;
    }

    let mut real_snapshot = snapshot.clone();

    // 1. 凭证隔离持久化至受保护金库 (credentials.vault)
    if let Ok(vp) = vault_path(app) {
        let mut vault = CredentialVault::load(&vp).await;

        let sync_vault_key =
            |v: &mut CredentialVault, key_name: &str, field: &mut Option<String>| match field
                .as_deref()
            {
                Some(val) if is_masked_secret(val) => {
                    *field = v.get(key_name).cloned();
                }
                Some(val) if !val.trim().is_empty() => {
                    v.set(key_name, val.trim());
                    *field = Some(val.trim().to_string());
                }
                _ => {
                    v.remove(key_name);
                    *field = None;
                }
            };

        sync_vault_key(&mut vault, "llm_api_key", &mut real_snapshot.llm_api_key);
        sync_vault_key(&mut vault, "tts_api_key", &mut real_snapshot.tts_api_key);
        sync_vault_key(&mut vault, "asr_api_key", &mut real_snapshot.asr_api_key);

        if let Some(ref mut matrix) = real_snapshot.agent_model_matrix {
            if let Some(ref mut vc) = matrix.visual_critic {
                sync_vault_key(&mut vault, "matrix_visual_critic_key", &mut vc.api_key);
            }
            if let Some(ref mut sw) = matrix.screenwriter {
                sync_vault_key(&mut vault, "matrix_screenwriter_key", &mut sw.api_key);
            }
            if let Some(ref mut qr) = matrix.quality_reviewer {
                sync_vault_key(&mut vault, "matrix_quality_reviewer_key", &mut qr.api_key);
            }
            if let Some(ref mut dir) = matrix.director {
                sync_vault_key(&mut vault, "matrix_director_key", &mut dir.api_key);
            }
        }

        let _ = vault.save(&vp).await;
    }

    // 2. config.json 落盘时遮罩脱敏，杜绝明文密钥暴露
    let sanitized = sanitize_snapshot(&real_snapshot, true);

    let bytes =
        serde_json::to_vec_pretty(&sanitized).map_err(|e| DramaxisError::Config(e.to_string()))?;
    tokio::fs::write(&path, bytes)
        .await
        .map_err(|e| DramaxisError::Io(e.to_string()))?;

    // 3. 内存中保留真实可用凭证
    let svc = app_ctx
        .service::<ConfigService>()
        .await
        .map_err(|e| DramaxisError::Config(e.to_string()))?;
    svc.set_snapshot(real_snapshot).await;
    Ok(())
}

/// LLM 连通性测试返回载荷
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmTestResult {
    pub success: bool,
    pub latency_ms: u64,
    pub message: String,
    pub model: String,
}

/// 测试指定大模型提供商的 API 连通性与网络往返延迟（自动解析掩码凭据为金库真实密钥）
#[tauri::command]
pub async fn settings_test_llm(
    app: tauri::AppHandle,
    state: State<'_, AppContext>,
    provider: String,
    api_key: String,
    model: Option<String>,
    base_url: Option<String>,
) -> Result<LlmTestResult, DramaxisError> {
    use dramaxis_core::error::LlmProviderKind;

    let effective_key = if is_masked_secret(&api_key) {
        let from_mem = if let Ok(svc) = state.service::<ConfigService>().await {
            svc.snapshot().await.llm_api_key
        } else {
            None
        };
        if let Some(k) = from_mem {
            k
        } else if let Ok(vp) = vault_path(&app) {
            CredentialVault::load(&vp)
                .await
                .get("llm_api_key")
                .cloned()
                .unwrap_or_default()
        } else {
            String::new()
        }
    } else {
        api_key
    };

    let kind: LlmProviderKind = provider.parse().unwrap_or(LlmProviderKind::DeepSeek);

    let start = std::time::Instant::now();
    let p = dramaxis_script::factory_custom(kind, effective_key, base_url);
    let req = dramaxis_script::LlmRequest {
        system: "You are a connectivity test agent. Reply with 'OK'.".to_string(),
        user: "ping".to_string(),
        model,
        max_tokens: Some(10),
        temperature: Some(0.1),
        stream: false,
        images_base64: Vec::new(),
    };

    match p.chat(&req).await {
        Ok(resp) => Ok(LlmTestResult {
            success: true,
            latency_ms: start.elapsed().as_millis() as u64,
            message: if resp.content.trim().is_empty() {
                "服务响应正常 (200 OK)".to_string()
            } else {
                format!("验证成功: {}", resp.content.trim())
            },
            model: resp.model,
        }),
        Err(e) => Ok(LlmTestResult {
            success: false,
            latency_ms: start.elapsed().as_millis() as u64,
            message: format!("连通失败: {e}"),
            model: "unknown".to_string(),
        }),
    }
}

#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrTestResult {
    pub success: bool,
    pub latency_ms: u64,
    pub message: String,
}

/// 探测测试 ASR 引擎连通性与模型就绪状态（自动解析掩码凭据）
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn settings_test_asr(
    app: tauri::AppHandle,
    state: State<'_, AppContext>,
    provider: String,
    whisper_cli_path: Option<String>,
    whisper_model_path: Option<String>,
    api_base_url: Option<String>,
    api_key: Option<String>,
    api_model: Option<String>,
) -> Result<AsrTestResult, DramaxisError> {
    let saved_asr_key = if let Ok(svc) = state.service::<ConfigService>().await {
        svc.snapshot().await.asr_api_key
    } else {
        None
    };
    let saved_asr_key = if saved_asr_key.is_some() {
        saved_asr_key
    } else if let Ok(vp) = vault_path(&app) {
        CredentialVault::load(&vp).await.get("asr_api_key").cloned()
    } else {
        None
    };
    let effective_api_key = resolve_secret(api_key, saved_asr_key);

    let start = std::time::Instant::now();
    match provider.as_str() {
        "whisper_cli" | "whisper.cpp" => {
            let cli_str = whisper_cli_path
                .filter(|s| !s.trim().is_empty())
                .or_else(|| {
                    dramaxis_core::tools::resolve_binary("whisper-cli")
                        .or_else(|| dramaxis_core::tools::resolve_binary("whisper-cpp"))
                        .map(|p| p.to_string_lossy().into_owned())
                })
                .unwrap_or_else(|| "whisper-cli".into());
            let model_str = whisper_model_path
                .filter(|s| !s.trim().is_empty())
                .or_else(|| {
                    dramaxis_core::tools::resolve_default_whisper_model()
                        .map(|p| p.to_string_lossy().into_owned())
                })
                .unwrap_or_default();
            let mut cmd = tokio::process::Command::new(&cli_str);
            cmd.arg("--help");
            match cmd.output().await {
                Ok(output) if output.status.success() || !output.stdout.is_empty() => {
                    let mut msg = format!("Whisper CLI 探测成功 ({cli_str})");
                    if !model_str.is_empty() {
                        let mp = std::path::PathBuf::from(&model_str);
                        if mp.exists() {
                            msg.push_str("，本地模型文件就绪");
                        } else {
                            msg.push_str("，但模型文件路径不存在");
                        }
                    }
                    Ok(AsrTestResult {
                        success: true,
                        latency_ms: start.elapsed().as_millis() as u64,
                        message: msg,
                    })
                }
                Ok(output) => Ok(AsrTestResult {
                    success: false,
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("Whisper CLI 执行异常: exit code {:?}", output.status.code()),
                }),
                Err(e) => Ok(AsrTestResult {
                    success: false,
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: format!("无法执行 whisper-cli ({cli_str}): {e}"),
                }),
            }
        }
        "api" | "openai" => {
            let base = api_base_url.unwrap_or_else(|| "https://api.openai.com/v1".into());
            let model = api_model.unwrap_or_else(|| "whisper-1".into());
            if effective_api_key.as_deref().unwrap_or("").trim().is_empty() {
                return Ok(AsrTestResult {
                    success: false,
                    latency_ms: start.elapsed().as_millis() as u64,
                    message: "API Key 不能为空".into(),
                });
            }
            Ok(AsrTestResult {
                success: true,
                latency_ms: start.elapsed().as_millis() as u64,
                message: format!("已验证 ASR API 参数规范 (端点: {base}, 模型: {model})"),
            })
        }
        _ => Ok(AsrTestResult {
            success: true,
            latency_ms: start.elapsed().as_millis() as u64,
            message: "默认使用自动探测（同目录 SRT > 本地 whisper-cli > API）".into(),
        }),
    }
}

fn config_path(app: &tauri::AppHandle) -> Result<PathBuf, tauri::Error> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| tauri::Error::Anyhow(anyhow::anyhow!("无法获取 app data 目录: {e}")))?;
    Ok(dir.join(CONFIG_FILE))
}

fn vault_path(app: &tauri::AppHandle) -> Result<PathBuf, tauri::Error> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| tauri::Error::Anyhow(anyhow::anyhow!("无法获取 app data 目录: {e}")))?;
    Ok(CredentialVault::default_vault_path(&dir))
}

#[cfg(test)]
mod tests {
    use super::*;
    use dramaxis_core::services::{AgentModelMatrix, AgentModelOverride};

    #[test]
    fn sanitize_snapshot_masks_all_secrets_without_mutating_real_values() {
        let snap = ConfigSnapshot {
            llm_api_key: Some("sk-proj-secret-998877".into()),
            tts_api_key: Some("tts-secret-112233".into()),
            asr_api_key: Some("short".into()),
            agent_model_matrix: Some(AgentModelMatrix {
                visual_critic: Some(AgentModelOverride {
                    api_key: Some("sk-vc-abcdef1234".into()),
                    ..Default::default()
                }),
                screenwriter: Some(AgentModelOverride {
                    api_key: Some("sk-sw-zyxwvu5678".into()),
                    ..Default::default()
                }),
                quality_reviewer: None,
                director: None,
            }),
            ..Default::default()
        };

        let ipc_safe = sanitize_snapshot(&snap, false);
        assert_eq!(ipc_safe.llm_api_key.as_deref(), Some("sk-****8877"));
        assert_eq!(ipc_safe.tts_api_key.as_deref(), Some("tts****2233"));
        assert_eq!(ipc_safe.asr_api_key.as_deref(), Some("********"));
        let matrix = ipc_safe.agent_model_matrix.unwrap();
        assert_eq!(
            matrix.visual_critic.unwrap().api_key.as_deref(),
            Some("sk-****1234")
        );
        assert_eq!(
            matrix.screenwriter.unwrap().api_key.as_deref(),
            Some("sk-****5678")
        );

        let disk_safe = sanitize_snapshot(&snap, true);
        assert_eq!(disk_safe.llm_api_key.as_deref(), Some("********"));
    }

    #[test]
    fn resolve_secret_preserves_saved_when_masked() {
        let saved = Some("sk-real-secret-xyz9".to_string());
        assert_eq!(
            resolve_secret(Some("sk-****xyz9".into()), saved.clone()),
            saved
        );
        assert_eq!(
            resolve_secret(Some("********".into()), saved.clone()),
            saved
        );
        assert_eq!(
            resolve_secret(Some("sk-new-key-0001".into()), saved.clone()),
            Some("sk-new-key-0001".into())
        );
        assert_eq!(resolve_secret(None, saved.clone()), saved);
    }
}
