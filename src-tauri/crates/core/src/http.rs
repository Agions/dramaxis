//! soli-lume-core::http · 全局共享 HTTP 连接池、指数退避重试与 SSRF 边界校验 (P1-2)

use std::net::IpAddr;
use std::sync::OnceLock;
use std::time::Duration;

use crate::error::SoliLumeError;

/// 获取全局长耗时业务共享 HTTP 客户端（复用连接池，默认 10s 建连超时 / 90s 请求超时）
pub fn shared_http_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(90))
            .pool_max_idle_per_host(16)
            .tcp_keepalive(Duration::from_secs(30))
            .user_agent(concat!("soli-lume/", env!("CARGO_PKG_VERSION")))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

/// 获取短超时健康探测专用 HTTP 客户端（5s 超时）
pub fn shared_probe_client() -> &'static reqwest::Client {
    static PROBE_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    PROBE_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(3))
            .timeout(Duration::from_secs(5))
            .pool_max_idle_per_host(4)
            .user_agent(concat!("soli-lume-probe/", env!("CARGO_PKG_VERSION")))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

/// 判断主机名或 IP 是否属于本地/局域网私有网段（排除云元数据链路本地网段 169.254.0.0/16）
fn is_private_or_loopback_host(host: &str) -> bool {
    let lower = host.trim_matches(|c| c == '[' || c == ']').to_lowercase();
    if lower == "localhost" || lower.ends_with(".local") || lower.ends_with(".lan") {
        return true;
    }
    if let Ok(ip) = lower.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => {
                v4.is_loopback()
                    || v4.is_private()
                    || (v4.octets()[0] == 100 && (v4.octets()[1] & 0xC0) == 64)
            }
            IpAddr::V6(v6) => v6.is_loopback() || (v6.segments()[0] & 0xFE00) == 0xFC00,
        };
    }
    false
}

/// 判断主机名或 IP 是否属于高危元数据/未指定地址（SSRF 防护黑名单）
fn is_blocked_metadata_or_unspecified(host: &str) -> bool {
    let lower = host.trim_matches(|c| c == '[' || c == ']').to_lowercase();
    if lower == "metadata.google.internal" || lower == "metadata.goog" {
        return true;
    }
    if let Ok(ip) = lower.parse::<IpAddr>() {
        return match ip {
            IpAddr::V4(v4) => v4.is_link_local() || v4.is_unspecified() || v4.is_multicast(),
            IpAddr::V6(v6) => {
                v6.is_unspecified() || v6.is_multicast() || (v6.segments()[0] & 0xFFC0) == 0xFE80
            }
        };
    }
    false
}

/// 校验外部端点 URL 合法性与 SSRF 防护策略：
/// - 仅允许 `http` / `https` 协议，禁止内嵌 userinfo（`user:pass@host`）
/// - 一律禁止云厂商元数据地址（`169.254.0.0/16`、`fe80::/10`、`metadata.google.internal`）及 `0.0.0.0`
/// - `allow_private_lan == true` 时允许本地/局域网使用明文 `http://`（如 Ollama / Whisper / GPT-SoVITS），公网主机仍强制推荐或放行标准协议；
///   若 `allow_private_lan == false` 则禁止明文访问内网地址
pub fn validate_endpoint_url(
    raw_url: &str,
    allow_private_lan: bool,
) -> Result<reqwest::Url, SoliLumeError> {
    let trimmed = raw_url.trim();
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|e| SoliLumeError::InvalidInput(format!("端点 URL 解析失败: {e}")))?;

    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err(SoliLumeError::InvalidInput(format!(
            "不支持的端点协议 `{scheme}`，仅允许 http/https"
        )));
    }

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(SoliLumeError::InvalidInput(
            "端点 URL 不允许内嵌认证凭据 (userinfo)".into(),
        ));
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| SoliLumeError::InvalidInput("端点 URL 缺少主机名".into()))?;

    if is_blocked_metadata_or_unspecified(host) {
        return Err(SoliLumeError::InvalidInput(format!(
            "安全策略已拦截高危或未指定目标地址: {host}"
        )));
    }

    let is_lan = is_private_or_loopback_host(host);
    if !allow_private_lan && is_lan {
        return Err(SoliLumeError::InvalidInput(format!(
            "安全策略禁止访问内网/本地地址: {host}"
        )));
    }

    // 公网域名/IP 禁止在普通算力端点走明文 HTTP（本地/局域网允许 HTTP）
    if scheme == "http" && !is_lan {
        return Err(SoliLumeError::InvalidInput(format!(
            "公网端点 `{host}` 必须使用 HTTPS 加密传输"
        )));
    }

    Ok(parsed)
}

/// 带指数退避与 429 `Retry-After` 感知的异步 HTTP 重试发送器
pub async fn send_with_retry<F>(
    mut build_req: F,
    max_retries: usize,
) -> Result<reqwest::Response, reqwest::Error>
where
    F: FnMut() -> reqwest::RequestBuilder,
{
    let mut attempt = 0usize;
    loop {
        let resp_res = build_req().send().await;
        match resp_res {
            Ok(resp) => {
                let status = resp.status();
                let should_retry =
                    (status.as_u16() == 429 || status.is_server_error()) && attempt < max_retries;
                if !should_retry {
                    return Ok(resp);
                }

                let retry_after_secs = resp
                    .headers()
                    .get(reqwest::header::RETRY_AFTER)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.trim().parse::<u64>().ok())
                    .map(|s| s.min(10));

                let delay_ms = retry_after_secs
                    .map(|s| s * 1000)
                    .unwrap_or_else(|| 250u64.saturating_mul(1u64 << attempt.min(4)));

                tracing::warn!(
                    status = %status,
                    attempt = attempt + 1,
                    delay_ms,
                    "HTTP 请求遇到瞬时/限流状态，准备退避重试"
                );
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                attempt += 1;
            }
            Err(err) => {
                let is_retryable = (err.is_timeout() || err.is_connect()) && attempt < max_retries;
                if !is_retryable {
                    return Err(err);
                }
                let delay_ms = 250u64.saturating_mul(1u64 << attempt.min(4));
                tracing::warn!(
                    err = %err,
                    attempt = attempt + 1,
                    delay_ms,
                    "HTTP 连接/超时异常，准备退避重试"
                );
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                attempt += 1;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn endpoint_validation_blocks_ssrf_and_plaintext_public() {
        // 允许本地与局域网 HTTP
        assert!(validate_endpoint_url("http://127.0.0.1:11434/v1", true).is_ok());
        assert!(validate_endpoint_url("http://192.168.1.100:8000/v1", true).is_ok());
        assert!(validate_endpoint_url("https://api.openai.com/v1", true).is_ok());

        // 拦截云元数据与未指定地址
        assert!(validate_endpoint_url("http://169.254.169.254/latest/meta-data/", true).is_err());
        assert!(
            validate_endpoint_url("http://metadata.google.internal/computeMetadata", true).is_err()
        );
        assert!(validate_endpoint_url("http://0.0.0.0:8080", true).is_err());

        // 拦截公网明文 HTTP 与非 HTTP 协议 & userinfo
        assert!(validate_endpoint_url("http://api.openai.com/v1", true).is_err());
        assert!(validate_endpoint_url("file:///etc/passwd", true).is_err());
        assert!(validate_endpoint_url("https://user:pass@api.openai.com/v1", true).is_err());
    }
}
