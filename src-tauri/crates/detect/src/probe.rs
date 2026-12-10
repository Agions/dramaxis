//! 媒体探针与硬件加速识别 (Media Probe & Hardware Acceleration)

use serde::{Deserialize, Serialize};
use soli_lume_core::error::{SoliLumeError, SoliLumeResult};
use soli_lume_core::CancelToken;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{OnceLock, RwLock};
use std::time::UNIX_EPOCH;

/// ffprobe 探针结果。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FfmpegProbe {
    pub duration_seconds: f64,
    pub width: u32,
    pub height: u32,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub size_bytes: u64,
}

/// GPU 硬件加速类型
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum HardwareAccelerationKind {
    VideoToolbox,
    Nvenc,
    Qsv,
    Amf,
    Vaapi,
    None,
}

/// 场景切点 (秒)。
pub type SceneCut = f64;

type ProbeCacheKey = (PathBuf, u64, u128);
type ProbeCache = OnceLock<RwLock<HashMap<ProbeCacheKey, FfmpegProbe>>>;

impl crate::ffmpeg::Ffmpeg {
    /// 探针:提取媒体元数据。
    pub async fn probe(&self, path: &Path) -> SoliLumeResult<FfmpegProbe> {
        let cancel = CancelToken::new();
        self.probe_cancellable(path, &cancel).await
    }

    /// 可取消的媒体探针（按规范路径 + 文件大小 + 修改时间缓存，支持子进程 `kill_on_drop` 与即时中断）
    pub async fn probe_cancellable(
        &self,
        path: &Path,
        cancel: &CancelToken,
    ) -> SoliLumeResult<FfmpegProbe> {
        static PROBE_CACHE: ProbeCache = OnceLock::new();

        if !path.exists() {
            return Err(SoliLumeError::Ffmpeg(format!(
                "输入文件不存在: {}",
                path.display()
            )));
        }

        let cache_key = path.canonicalize().ok().and_then(|canon| {
            std::fs::metadata(&canon).ok().map(|meta| {
                let mtime_ns = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_nanos())
                    .unwrap_or(0);
                (canon, meta.len(), mtime_ns)
            })
        });

        let cache = PROBE_CACHE.get_or_init(|| RwLock::new(HashMap::new()));
        if let Some(ref key) = cache_key {
            if let Ok(guard) = cache.read() {
                if let Some(hit) = guard.get(key) {
                    return Ok(hit.clone());
                }
            }
        }

        let mut cmd = tokio::process::Command::new(&self.ffprobe_bin);
        cmd.args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
        ])
        .arg(path);

        let output = cancel
            .run_command(&mut cmd)
            .await
            .map_err(|e| SoliLumeError::Ffmpeg(format!("ffprobe 进程启动失败: {e}")))?
            .ok_or_else(|| SoliLumeError::Ffmpeg("ffprobe 探测已被取消".into()))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(SoliLumeError::Ffmpeg(format!(
                "ffprobe 失败 (code {:?}): {}",
                output.status.code(),
                stderr.trim()
            )));
        }

        let json = String::from_utf8_lossy(&output.stdout);
        let probe = parse_probe_json(&json)?;

        if let Some(key) = cache_key {
            if let Ok(mut guard) = cache.write() {
                if guard.len() >= 512 {
                    guard.clear();
                }
                guard.insert(key, probe.clone());
            }
        }

        Ok(probe)
    }
}

/// 解析 `ffprobe -print_format json` 的输出。
pub fn parse_probe_json(json: &str) -> SoliLumeResult<FfmpegProbe> {
    let parsed: serde_json::Value = serde_json::from_str(json)
        .map_err(|e| SoliLumeError::Ffmpeg(format!("解析 ffprobe json 失败: {e}")))?;

    let streams = parsed["streams"]
        .as_array()
        .ok_or_else(|| SoliLumeError::Ffmpeg("ffprobe 缺少 streams".into()))?;

    let video_stream = streams
        .iter()
        .find(|s| s["codec_type"].as_str() == Some("video"));
    let audio_stream = streams
        .iter()
        .find(|s| s["codec_type"].as_str() == Some("audio"));

    if video_stream.is_none() && audio_stream.is_none() {
        return Err(SoliLumeError::Ffmpeg("未找到可用的音视频流".into()));
    }

    let (width, height, video_codec) = if let Some(video) = video_stream {
        let w = video["width"].as_u64().unwrap_or(0) as u32;
        let h = video["height"].as_u64().unwrap_or(0) as u32;
        let codec = video["codec_name"].as_str().map(|s| s.to_string());
        (w, h, codec)
    } else {
        (0, 0, None)
    };

    let format = &parsed["format"];
    let duration_str = format["duration"]
        .as_str()
        .or_else(|| video_stream.and_then(|v| v["duration"].as_str()))
        .or_else(|| audio_stream.and_then(|a| a["duration"].as_str()));

    let duration_seconds = duration_str
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    let size_bytes = format["size"]
        .as_str()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);

    let audio_codec = audio_stream
        .and_then(|a| a["codec_name"].as_str())
        .map(|s| s.to_string());

    Ok(FfmpegProbe {
        duration_seconds,
        width,
        height,
        video_codec,
        audio_codec,
        size_bytes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_audio_only_probe() {
        let json = r#"{
            "streams": [
                {
                    "codec_type": "audio",
                    "codec_name": "mp3",
                    "duration": "12.34"
                }
            ],
            "format": {
                "size": "102400"
            }
        }"#;
        let probe = parse_probe_json(json).expect("parse audio probe");
        assert_eq!(probe.width, 0);
        assert_eq!(probe.height, 0);
        assert_eq!(probe.audio_codec.as_deref(), Some("mp3"));
        assert_eq!(probe.video_codec, None);
        assert!((probe.duration_seconds - 12.34).abs() < 1e-4);
    }
}
