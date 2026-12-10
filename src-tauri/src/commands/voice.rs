//! soli-lume v1.1.0 · TTS 试听与合成 Tauri 命令

use crate::path_guard::{allow_asset_file, ensure_readable_file, ensure_writable_target};
use soli_lume_core::error::SoliLumeError;
use soli_lume_core::services::ConfigService;
use soli_lume_core::AppContext;
use soli_lume_voice::{TtsFactoryParams, TtsRequest};
use std::path::PathBuf;
use tauri::Manager;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePreviewParams {
    pub text: String,
    pub provider: String, // "edge" | "open-ai" | "mimo" | "gpt-sovits" | "mossland" | "custom"
    pub voice: Option<String>,
    pub rate_percent: i32,
    pub api_key: Option<String>,
    pub base_url: Option<String>,
    pub model: Option<String>,
    pub ref_audio_path: Option<String>,
    pub prompt_text: Option<String>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePreviewResult {
    pub file_path: String,
    pub format: String,
    pub bytes_written: u64,
}

fn build_tts_engine(params: &VoicePreviewParams) -> Box<dyn soli_lume_voice::TtsEngine> {
    soli_lume_voice::from_params(TtsFactoryParams {
        provider: Some(params.provider.clone()),
        api_key: params.api_key.clone(),
        fallback_api_key: None,
        base_url: params.base_url.clone(),
        model: params.model.clone(),
        voice: params.voice.clone(),
        ref_audio_path: params.ref_audio_path.clone(),
        prompt_text: params.prompt_text.clone(),
        default_edge_voice: "zh-CN-YunxiNeural".into(),
    })
    .0
}

/// 快捷试听生成: 将试听文本生成音频并存入 App 临时缓存目录 `~/.soli-lume/cache/tts/`
#[tauri::command]
pub async fn voice_preview(
    app_handle: tauri::AppHandle,
    params: VoicePreviewParams,
) -> Result<VoicePreviewResult, SoliLumeError> {
    if params.text.trim().is_empty() {
        return Err(SoliLumeError::InvalidInput("试听文本不能为空".into()));
    }

    // 回退已保存的配置
    let (saved_api_key, saved_base_url, saved_voice, saved_model) = if let Ok(cfg_svc) = app_handle
        .state::<AppContext>()
        .service::<ConfigService>()
        .await
    {
        let snap = cfg_svc.snapshot().await;
        (
            snap.tts_api_key,
            snap.tts_base_url,
            snap.tts_voice,
            snap.tts_model,
        )
    } else {
        (None, None, None, None)
    };

    let resolved_params = VoicePreviewParams {
        text: params.text,
        provider: params.provider,
        voice: params.voice.or(saved_voice),
        rate_percent: params.rate_percent,
        api_key: crate::commands::settings::resolve_secret(params.api_key, saved_api_key),
        base_url: params.base_url.or(saved_base_url),
        model: params.model.or(saved_model),
        ref_audio_path: params.ref_audio_path,
        prompt_text: params.prompt_text,
    };

    // 默认缓存目录
    let cache_dir = app_handle
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| PathBuf::from("/tmp/soli-lume/cache"));
    let tts_cache_dir = cache_dir.join("tts");
    tokio::fs::create_dir_all(&tts_cache_dir)
        .await
        .map_err(|e| SoliLumeError::Io(format!("创建 TTS 缓存目录失败: {e}")))?;

    let file_id = chrono::Utc::now().timestamp_millis();
    let ext = if resolved_params.provider == "gpt-sovits" {
        "wav"
    } else {
        "mp3"
    };
    let output_path = tts_cache_dir.join(format!("preview_{file_id}.{ext}"));

    let tts_engine = build_tts_engine(&resolved_params);
    let outcome = tts_engine
        .synthesize(&TtsRequest {
            text: resolved_params.text.clone(),
            voice: resolved_params.voice.clone(),
            rate_percent: resolved_params.rate_percent,
            output_path: output_path.clone(),
        })
        .await
        .map_err(|e| SoliLumeError::Tts(format!("TTS 试听合成失败: {e}")))?;

    allow_asset_file(&app_handle, &output_path);

    Ok(VoicePreviewResult {
        file_path: output_path.to_string_lossy().to_string(),
        format: outcome.format.to_string(),
        bytes_written: outcome.bytes_written,
    })
}

/// 完整配音合成导出: 将文本合成至指定目标文件路径
#[tauri::command]
pub async fn voice_synthesize(
    app_handle: tauri::AppHandle,
    params: VoicePreviewParams,
    output_path: String,
) -> Result<VoicePreviewResult, SoliLumeError> {
    if params.text.trim().is_empty() {
        return Err(SoliLumeError::InvalidInput("合成文本不能为空".into()));
    }

    // 回退已保存的配置
    let (saved_api_key, saved_base_url, saved_voice, saved_model) = if let Ok(cfg_svc) = app_handle
        .state::<AppContext>()
        .service::<ConfigService>()
        .await
    {
        let snap = cfg_svc.snapshot().await;
        (
            snap.tts_api_key,
            snap.tts_base_url,
            snap.tts_voice,
            snap.tts_model,
        )
    } else {
        (None, None, None, None)
    };

    let resolved_params = VoicePreviewParams {
        text: params.text,
        provider: params.provider,
        voice: params.voice.or(saved_voice),
        rate_percent: params.rate_percent,
        api_key: crate::commands::settings::resolve_secret(params.api_key, saved_api_key),
        base_url: params.base_url.or(saved_base_url),
        model: params.model.or(saved_model),
        ref_audio_path: params.ref_audio_path,
        prompt_text: params.prompt_text,
    };

    if let Some(ref ref_audio) = resolved_params.ref_audio_path {
        if !ref_audio.trim().is_empty() {
            ensure_readable_file(std::path::Path::new(ref_audio))?;
        }
    }

    let out_path = ensure_writable_target(&PathBuf::from(&output_path))?;

    let tts_engine = build_tts_engine(&resolved_params);
    let outcome = tts_engine
        .synthesize(&TtsRequest {
            text: resolved_params.text.clone(),
            voice: resolved_params.voice.clone(),
            rate_percent: resolved_params.rate_percent,
            output_path: out_path.clone(),
        })
        .await
        .map_err(|e| SoliLumeError::Tts(format!("TTS 完整合成失败: {e}")))?;

    allow_asset_file(&app_handle, &out_path);

    Ok(VoicePreviewResult {
        file_path: out_path.to_string_lossy().to_string(),
        format: outcome.format.to_string(),
        bytes_written: outcome.bytes_written,
    })
}
