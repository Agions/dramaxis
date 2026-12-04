/**
 * dramaxis v1.1.0 · Tauri Command 类型契约 (单源真相)
 *
 * M3+ 由 pnpm `gen:ipc` 自动生成两段:
 *   - "gen-ipc start" 标记: IpcContracts (commands/*.rs 的 #[tauri::command] 函数)
 *   - "gen-ipc-types start" 标记: pub struct/enum 类型定义
 *
 * 设计原则:
 * - 与 src-tauri/src/commands/*.rs 1:1 对应
 * - 字段命名严格 camelCase (Rust 命令参数序列化策略)
 * - 错误统一从 DramaxisError JSON 反序列化
 */

import type { Channel } from "@tauri-apps/api/core";

// ────────────────────────────────────────────────────────────────────────
// 保留类型 (手工维护 · 与 IPC 无关或 wire 格式有特殊 override)
// ────────────────────────────────────────────────────────────────────────

/** LLM 提供商 (前后端手工约定 "deepseek" 而非 serde 默认的 "deep-seek") */
export type LlmProviderKind =
  | "qwen"
  | "kimi"
  | "glm5"
  | "claude"
  | "gemini"
  | "deepseek"
  | "doubao"
  | "hunyuan"
  | "local"
  | "open-ai"
  | "qwen37";

// ────────────────────────────────────────────────────────────────────────
// 错误类型 (与 dramaxis-core::DramaxisError wire 格式 1:1)
// ────────────────────────────────────────────────────────────────────────

export interface DramaxisError {
  kind:
    | "io"
    | "config"
    | "llm"
    | "tts"
    | "ffmpeg"
    | "project"
    | "pipeline"
    | "plugin"
    | "updater"
    | "other";
  message: string;
}

export type CommandResult<T> = T;
export type CommandError = DramaxisError | { error: DramaxisError };

/* >>> gen-ipc start */
export interface IpcContracts {
  greet: {
    args: { name: string };
    result: string;
  };
  // ─────── app · 3 个 ───────
  app_started_at: {
    args: void;
    result: string;
  };
  app_system_info: {
    args: void;
    result: AppSystemInfo;
  };
  app_version: {
    args: void;
    result: string;
  };
  // ─────── project · 18 个 ───────
  project_add_media: {
    args: {
      path: string;
      project: Project;
      media: MediaFile;
    };
    result: Project;
  };
  project_create_blank: {
    args: void;
    result: ProjectRecord;
  };
  project_delete: {
    args: {
      path: string;
    };
    result: void;
  };
  project_episode_list: {
    args: {
      seriesId: string;
      bundlePath: string | null;
    };
    result: Episode[];
  };
  project_episode_save: {
    args: {
      episode: Episode;
      bundlePath: string | null;
    };
    result: void;
  };
  project_list_recent: {
    args: void;
    result: string[];
  };
  project_load: {
    args: {
      path: string;
    };
    result: ProjectRecord;
  };
  project_redo: {
    args: {
      path: string;
      projectId: string;
    };
    result: Project | null;
  };
  project_remap_nas_paths: {
    args: {
      project: Project;
      rules: PathMappingRule[];
      candidateRoots: string[];
    };
    result: Project;
  };
  project_save: {
    args: {
      path: string;
      project: Project;
    };
    result: void;
  };
  project_search_script_segments: {
    args: {
      query: string;
      projectId: string | null;
      limit: number | null;
      bundlePath: string | null;
    };
    result: ScriptSegmentHit[];
  };
  project_series_list: {
    args: {
      bundlePath: string | null;
    };
    result: Series[];
  };
  project_series_save: {
    args: {
      series: Series;
      bundlePath: string | null;
    };
    result: void;
  };
  project_story_bible_load: {
    args: {
      seriesId: string;
      bundlePath: string | null;
    };
    result: StoryBible | null;
  };
  project_story_bible_save: {
    args: {
      bible: StoryBible;
      bundlePath: string | null;
    };
    result: void;
  };
  project_undo: {
    args: {
      path: string;
      projectId: string;
    };
    result: Project | null;
  };
  project_variant_list: {
    args: {
      episodeId: string;
      bundlePath: string | null;
    };
    result: Variant[];
  };
  project_variant_save: {
    args: {
      variant: Variant;
      bundlePath: string | null;
    };
    result: void;
  };
  // ─────── settings · 4 个 ───────
  settings_get: {
    args: void;
    result: ConfigSnapshot;
  };
  settings_set: {
    args: {
      snapshot: ConfigSnapshot;
    };
    result: void;
  };
  settings_test_asr: {
    args: {
      provider: string;
      whisperCliPath: string | null;
      whisperModelPath: string | null;
      apiBaseUrl: string | null;
      apiKey: string | null;
      apiModel: string | null;
    };
    result: AsrTestResult;
  };
  settings_test_llm: {
    args: {
      provider: string;
      apiKey: string;
      model: string | null;
      baseUrl: string | null;
    };
    result: LlmTestResult;
  };
  // ─────── update · 5 个 ───────
  update_check: {
    args: void;
    result: UpdateInfo;
  };
  update_download: {
    args: void;
    result: string;
  };
  update_get_state: {
    args: void;
    result: UpdateState;
  };
  update_install: {
    args: void;
    result: UpdateInstallResult;
  };
  update_reset: {
    args: void;
    result: void;
  };
  // ─────── assets · 7 个 ───────
  assets_authorize_path: {
    args: {
      path: string;
    };
    result: string;
  };
  assets_generate_proxy: {
    args: {
      sourcePath: string;
      config: ProxyConfig | null;
    };
    result: ProxyArtifact;
  };
  assets_get_waveform_peaks: {
    args: {
      sourcePath: string;
      buckets: number | null;
    };
    result: WaveformPeaks;
  };
  assets_metadata: {
    args: {
      path: string;
    };
    result: FfmpegProbe;
  };
  assets_scan: {
    args: {
      dir: string;
      recursive: boolean | null;
    };
    result: ScanResult;
  };
  assets_search: {
    args: {
      mediaPaths: string[];
      pattern: string;
    };
    result: string[];
  };
  assets_thumbnail: {
    args: {
      path: string;
      width: number | null;
    };
    result: ThumbnailResult;
  };
  // ─────── export · 12 个 ───────
  export_batch_fission: {
    args: {
      params: BatchFissionParams;
      onProgress: Channel<FissionProgressPayload>;
    };
    result: BatchFissionResult;
  };
  export_capcut_draft: {
    args: {
      params: CapcutDraftOptions;
    };
    result: CapcutDraftResult;
  };
  export_evaluate_preflight: {
    args: {
      options: DedupOptions;
      hasOriginalClips: boolean | null;
      hardSubDetected: boolean | null;
    };
    result: PreFlightDedupReport;
  };
  export_fcpxml_timeline: {
    args: {
      timeline: Timeline;
      mediaFiles: MediaFile[];
      options: FcpxmlOptions;
      outputPath: string;
    };
    result: string;
  };
  export_get_dedup_preset: {
    args: {
      intensity: DedupIntensity;
    };
    result: DedupOptions;
  };
  export_launch_jianying: {
    args: void;
    result: void;
  };
  export_open_folder: {
    args: {
      path: string;
    };
    result: void;
  };
  export_plan: {
    args: {
      mode: ExportMode;
      settings: ProjectSettings | null;
    };
    result: ExportPlan;
  };
  export_render_subtitles: {
    args: {
      items: SubtitleItem[];
      format: SubtitleFormat;
    };
    result: string;
  };
  export_render_video: {
    args: {
      params: RenderVideoParams;
      onProgress: Channel<RenderProgressPayload>;
    };
    result: RenderVideoResult;
  };
  export_template_pack: {
    args: {
      pack: DramaxisPack;
      outputPath: string;
    };
    result: string;
  };
  export_validate_params: {
    args: {
      params: ExportParams;
    };
    result: void;
  };
  // ─────── help · 3 个 ───────
  help_search: {
    args: {
      query: string;
    };
    result: SearchHit[];
  };
  help_topic_get: {
    args: {
      id: string;
    };
    result: HelpTopic;
  };
  help_topics: {
    args: {
      category: string | null;
    };
    result: HelpTopic[];
  };
  // ─────── voice · 2 个 ───────
  voice_preview: {
    args: {
      params: VoicePreviewParams;
    };
    result: VoicePreviewResult;
  };
  voice_synthesize: {
    args: {
      params: VoicePreviewParams;
      outputPath: string;
    };
    result: VoicePreviewResult;
  };
  // ─────── script · 4 个 ───────
  script_calculate_retention_arc: {
    args: {
      script: string;
      durationSec: number | null;
    };
    result: RetentionTensionArc;
  };
  script_deconstruct_reference: {
    args: {
      text: string;
    };
    result: StyleProfile;
  };
  script_generate: {
    args: {
      params: ScriptGenerateParams;
    };
    result: ScriptGenerateResult;
  };
  script_generate_hooks: {
    args: {
      synopsis: string;
    };
    result: HookCandidate[];
  };
  // ─────── detect · 3 个 ───────
  detect_analyze_scenes_rag: {
    args: {
      filePath: string;
      cuts: number[] | null;
    };
    result: SceneVisualFeature[];
  };
  detect_hardware_acceleration: {
    args: void;
    result: HardwareAccelerationKind[];
  };
  detect_scenes: {
    args: {
      filePath: string;
      threshold: number | null;
    };
    result: DetectScenesResult;
  };
  // ─────── subtitle · 2 个 ───────
  subtitle_asr_transcribe: {
    args: {
      mediaPath: string;
      config: AsrConfig | null;
    };
    result: TranscriptResult;
  };
  subtitle_generate: {
    args: {
      params: SubtitleGenerateParams;
    };
    result: SubtitleGenerateResult;
  };
  // ─────── video · 1 个 ───────
  video_build_plans: {
    args: {
      sources: string[];
      strategy: ExportStrategy;
      options: PlanOptions | null;
    };
    result: OutputPlan[];
  };
  // ─────── i18n · 3 个 ───────
  i18n_get_locale: {
    args: void;
    result: string;
  };
  i18n_set_locale: {
    args: {
      locale: string;
    };
    result: boolean;
  };
  i18n_translate: {
    args: {
      key: string;
      args: Record<string, string> | null;
    };
    result: string;
  };
  // ─────── agent · 12 个 ───────
  agent_apply_edl_patch: {
    args: {
      ops: EdlOp[];
      projectId: string | null;
    };
    result: number;
  };
  agent_get_blackboard: {
    args: {
      projectId: string | null;
    };
    result: Blackboard | null;
  };
  agent_get_context: {
    args: {
      projectId: string | null;
    };
    result: AgentContext | null;
  };
  agent_get_dag_snapshot: {
    args: {
      projectId: string | null;
    };
    result: DagSnapshot | null;
  };
  agent_list_checkpoints: {
    args: {
      sessionId: string;
      projectId: string | null;
      bundlePath: string | null;
    };
    result: AgentCheckpointRecord[];
  };
  agent_pause_workflow: {
    args: {
      projectId: string | null;
    };
    result: boolean;
  };
  agent_resume_breakpoint: {
    args: {
      action: string;
      feedback: string | null;
      projectId: string | null;
    };
    result: BreakpointRequest | null;
  };
  agent_rollback_script: {
    args: {
      version: number;
      projectId: string | null;
    };
    result: boolean;
  };
  agent_rollback_to_checkpoint: {
    args: {
      checkpointId: string;
      humanPatchJson: string | null;
      projectId: string | null;
      bundlePath: string | null;
    };
    result: AgentCheckpointRecord | null;
  };
  agent_run_dag: {
    args: {
      projectId: string | null;
    };
    result: BreakpointRequest | null;
  };
  agent_set_hitl_gate: {
    args: {
      nodeId: string;
      enabled: boolean;
      projectId: string | null;
    };
    result: boolean;
  };
  agent_start: {
    args: {
      project: Project;
      autoMode: boolean;
      workflowProfile: WorkflowProfile | null;
      bundlePath: string | null;
    };
    result: AgentContext;
  };
  // ─────── compose · 1 个 ───────
  compose_align_script_with_scenes: {
    args: {
      scenes: SceneVisualFeature[];
      scriptLines: string[];
      voiceDuration: number | null;
    };
    result: AlignmentPlan;
  };
  // ─────── batch · 5 个 ───────
  batch_cancel_job: {
    args: {
      id: string;
      bundlePath: string | null;
    };
    result: void;
  };
  batch_create_job: {
    args: {
      projectId: string | null;
      jobType: BatchJobType;
      payload: string;
      priority: number | null;
      bundlePath: string | null;
    };
    result: BatchJob;
  };
  batch_get_job: {
    args: {
      id: string;
      bundlePath: string | null;
    };
    result: BatchJob | null;
  };
  batch_list_jobs: {
    args: {
      status: BatchJobStatus | null;
      projectId: string | null;
      limit: number | null;
      bundlePath: string | null;
    };
    result: BatchJob[];
  };
  batch_process_next: {
    args: {
      bundlePath: string | null;
    };
    result: BatchJob | null;
  };
  // ─────── compute · 1 个 ───────
  compute_check_health: {
    args: {
      config: ComputeNodeConfig;
    };
    result: ComputeHealth;
  };
  // ─────── compilation · 4 个 ───────
  compilation_build_plan: {
    args: {
      episodes: EpisodeSource[];
      style: string;
      targetDurationSec: number;
    };
    result: CompilationPlan;
  };
  compilation_get_plan: {
    args: void;
    result: CompilationPlan | null;
  };
  compilation_to_edl: {
    args: void;
    result: EdlArtifact | null;
  };
  compilation_update_card: {
    args: {
      cardId: string;
      narrationText: string | null;
      shotRefs: EpisodeShotRef[] | null;
    };
    result: CompilationPlan | null;
  };
  // ─────── import · 1 个 ───────
  import_template_pack: {
    args: {
      packPath: string;
    };
    result: DramaxisPack;
  };
  // ─────── toolchain · 4 个 ───────
  toolchain_cancel: {
    args: {
      component: ToolchainComponent | null;
    };
    result: boolean;
  };
  toolchain_download: {
    args: {
      component: ToolchainComponent;
      customUrl: string | null;
      onProgress: Channel<ToolchainProgressEvent>;
    };
    result: ToolchainStatus;
  };
  toolchain_open_dir: {
    args: void;
    result: string;
  };
  toolchain_status: {
    args: void;
    result: ToolchainStatus;
  };
}
/* <<< gen-ipc end */

/* >>> gen-ipc-types start */
// Rust 端 SystemInfo (pub struct, rename_all = "camelCase")
export interface AppSystemInfo {
  ffmpegAvailable: boolean;
  ffmpegVersion?: string | null;
}

// Rust 端 DetectScenesResult (pub struct, rename_all = "camelCase")
export interface DetectScenesResult {
  cuts: number[];
  totalCuts: number;
  probe?: FfmpegProbe | null;
}

// Rust 端 ProjectRecord (pub struct, rename_all = "camelCase")
export interface ProjectRecord {
  path: string;
  project: Project;
}

// Rust 端 ScriptGenerateParams (pub struct, rename_all = "camelCase")
export interface ScriptGenerateParams {
  provider?: string | null;
  apiKey?: string | null;
  baseUrl?: string | null;
  model?: string | null;
  prompt: string;
  style?: string | null;
  emotionDensity?: number | null;
  wordCountTarget?: number | null;
  videoDurationSec?: number | null;
  videoPath?: string | null;
  hookStyle?: string | null;
  includeHook?: boolean | null;
  imagesBase64?: string[] | null;
}

// Rust 端 ScriptGenerateResult (pub struct, rename_all = "camelCase")
export interface ScriptGenerateResult {
  text: string;
  hookText?: string | null;
  wordCount: number;
  estimatedDurationSec: number;
}

// Rust 端 LlmTestResult (pub struct, rename_all = "camelCase")
export interface LlmTestResult {
  success: boolean;
  latencyMs: number;
  message: string;
  model: string;
}

// Rust 端 AsrTestResult (pub struct, rename_all = "camelCase")
export interface AsrTestResult {
  success: boolean;
  latencyMs: number;
  message: string;
}

// Rust 端 SubtitleGenerateParams (pub struct, rename_all = "camelCase")
export interface SubtitleGenerateParams {
  scriptText: string;
  format: string;
}

// Rust 端 SubtitleGenerateResult (pub struct, rename_all = "camelCase")
export interface SubtitleGenerateResult {
  content: string;
  format: string;
  itemCount: number;
  items: SubtitleItem[];
}

// Rust 端 ToolEntryStatus (pub struct, rename_all = "camelCase")
export interface ToolEntryStatus {
  ready: boolean;
  managed: boolean;
  path?: string | null;
  version?: string | null;
  sizeBytes?: number | null;
}

// Rust 端 ToolchainUrls (pub struct, rename_all = "camelCase")
export interface ToolchainUrls {
  ffmpeg: string;
  whisperCli: string;
  whisperModel: string;
}

// Rust 端 ToolchainStatus (pub struct, rename_all = "camelCase")
export interface ToolchainStatus {
  platform: string;
  toolsDir: string;
  ffmpeg: ToolEntryStatus;
  ffprobe: ToolEntryStatus;
  whisperCli: ToolEntryStatus;
  whisperModel: ToolEntryStatus;
  recommendedUrls: ToolchainUrls;
}

// Rust 端 ToolchainProgressEvent (pub struct, rename_all = "camelCase")
export interface ToolchainProgressEvent {
  component: ToolchainComponent;
  phase: string;
  downloadedBytes: number;
  totalBytes?: number | null;
  percent?: number | null;
  message: string;
}

// Rust 端 ToolchainComponent (pub enum, rename_all = "snake_case")
export type ToolchainComponent =
  | "ffmpeg"
  | "whisper_cli"
  | "whisper_model";

// Rust 端 UpdateInstallResult (pub struct, rename_all = "camelCase")
export interface UpdateInstallResult {
  downloadedPath: string;
  note: string;
}

// Rust 端 VoicePreviewParams (pub struct, rename_all = "camelCase")
export interface VoicePreviewParams {
  text: string;
  provider: string;
  voice?: string | null;
  ratePercent: number;
  apiKey?: string | null;
  baseUrl?: string | null;
  model?: string | null;
  refAudioPath?: string | null;
  promptText?: string | null;
}

// Rust 端 VoicePreviewResult (pub struct, rename_all = "camelCase")
export interface VoicePreviewResult {
  filePath: string;
  format: string;
  bytesWritten: number;
}

// Rust 端 ShotAnnotation (pub struct, rename_all = "camelCase")
export interface ShotAnnotation {
  shotIndex: number;
  startTime: number;
  endTime: number;
  duration: number;
  keyframePath?: string | null;
  motionIntensity: number;
  emotionTag: string;
  conflictScore: number;
  visualSummary: string;
  targetWordBudget: number;
}

// Rust 端 ScriptArtifact (pub struct, rename_all = "camelCase")
export interface ScriptArtifact {
  version: number;
  authorAgent: AgentRole;
  promptUsed: string;
  text: string;
  hookType: string;
  hookText: string;
  estimatedRetention: number;
  hookScore?: number | null;
  pacingScore?: number | null;
  conflictScore?: number | null;
  critiqueFeedback?: string | null;
  critiqueSuggestions: string[];
  createdAt: number;
}

// Rust 端 VisualBriefArtifact (pub struct, rename_all = "camelCase")
export interface VisualBriefArtifact {
  totalDurationSec: number;
  sceneCutsSec: number[];
  keyframePaths: string[];
  visualSummary: string;
  shots: ShotAnnotation[];
}

// Rust 端 SpeechInterval (pub struct, rename_all = "camelCase")
export interface SpeechInterval {
  start: number;
  end: number;
}

// Rust 端 AudioBriefArtifact (pub struct, rename_all = "camelCase")
export interface AudioBriefArtifact {
  hasOriginalSpeech: boolean;
  speechIntervals: SpeechInterval[];
  bgmIntensityPeaks: number[];
  dialogueSummary: string;
  transcriptSegments: TranscriptSegment[];
  asrProvider?: string | null;
}

// Rust 端 VoiceArtifact (pub struct, rename_all = "camelCase")
export interface VoiceArtifact {
  audioPath: string;
  durationSeconds: number;
  sampleRate: number;
  voiceId: string;
  provider: string;
}

// Rust 端 EdlClip (pub struct, rename_all = "camelCase")
export interface EdlClip {
  clipId: string;
  assetId: string;
  srcInMs: number;
  srcOutMs: number;
  dstAtMs: number;
  speed: number;
  isBroll: boolean;
  transitionIn?: TransitionKind | null;
  transitionDurationMs: number;
}

// Rust 端 EdlTrack (pub struct, rename_all = "camelCase")
export interface EdlTrack {
  trackId: string;
  kind: string;
  clips: EdlClip[];
}

// Rust 端 EdlArtifact (pub struct, rename_all = "camelCase")
export interface EdlArtifact {
  version: number;
  targetDurationMs: number;
  tracks: EdlTrack[];
  rationale: string;
}

// Rust 端 TimelineArtifact (pub struct, rename_all = "camelCase")
export interface TimelineArtifact {
  totalDuration: number;
  tracksCount: number;
  subtitleCount: number;
  bRollCount: number;
}

// Rust 端 QualityReportArtifact (pub struct, rename_all = "camelCase")
export interface QualityReportArtifact {
  hookScore: number;
  syncToleranceMs: number;
  pacingScore: number;
  compliancePassed: boolean;
  overallScore: number;
  suggestions: string[];
}

// Rust 端 Blackboard (pub struct, rename_all = "camelCase")
export interface Blackboard {
  sessionId: string;
  createdAt: number;
  visualBrief?: VisualBriefArtifact | null;
  audioBrief?: AudioBriefArtifact | null;
  scriptVersions: ScriptArtifact[];
  activeScriptIndex: number;
  voiceArtifact?: VoiceArtifact | null;
  edlArtifact?: EdlArtifact | null;
  timelineArtifact?: TimelineArtifact | null;
  qualityReport?: QualityReportArtifact | null;
}

// Rust 端 TransitionKind (pub enum, rename_all = "snake_case")
export type TransitionKind =
  | "cut"
  | "cross_dissolve"
  | "dip_to_black"
  | "whip_pan";

// Rust 端 EdlOp (pub enum, rename_all = "snake_case")
export type EdlOp =
  | "insert_clip"
  | "trim_clip"
  | "move_clip"
  | "replace_with_broll"
  | "remove_clip";

// Rust 端 EpisodeSource (pub struct, rename_all = "camelCase")
export interface EpisodeSource {
  episodeId: string;
  episodeIndex: number;
  title: string;
  filePath: string;
  durationMs: number;
}

// Rust 端 EpisodeShotRef (pub struct, rename_all = "camelCase")
export interface EpisodeShotRef {
  episodeId: string;
  episodeIndex: number;
  shotId: string;
  filePath: string;
  srcInMs: number;
  srcOutMs: number;
  score: number;
  summary: string;
}

// Rust 端 GlobalShotIndex (pub struct, rename_all = "camelCase")
export interface GlobalShotIndex {
  sessionId: string;
  episodes: EpisodeSource[];
  shots: EpisodeShotRef[];
}

// Rust 端 StoryboardCard (pub struct, rename_all = "camelCase")
export interface StoryboardCard {
  cardId: string;
  order: number;
  phaseLabel: string;
  narrationText: string;
  emotion: string;
  speed: number;
  audioPath?: string | null;
  actualDurationMs: number;
  shotRefs: EpisodeShotRef[];
  keepOriginalAudio: boolean;
}

// Rust 端 CompilationPlan (pub struct, rename_all = "camelCase")
export interface CompilationPlan {
  sessionId: string;
  style: string;
  targetDurationMs: number;
  narrativeArcSummary: string;
  episodes: EpisodeSource[];
  cards: StoryboardCard[];
}

// Rust 端 AgentContext (pub struct)
export interface AgentContext {
  session_id: string;
  project: Project;
  current_role: AgentRole;
  status: AgentStatus;
  messages: AgentMessage[];
  memory: Record<string, string>;
  blackboard: Blackboard;
  auto_mode: boolean;
}

// Rust 端 AgentMessage (pub struct)
export interface AgentMessage {
  id: string;
  sender: AgentRole;
  receiver?: AgentRole | null;
  thought?: string | null;
  action?: string | null;
  observation?: string | null;
  timestamp: number;
}

// Rust 端 BreakpointRequest (pub struct)
export interface BreakpointRequest {
  agent: AgentRole;
  step_title: string;
  content: string;
  options: string[];
}

// Rust 端 QualityReport (pub struct, rename_all = "camelCase")
export interface QualityReport {
  hookScore: number;
  syncToleranceMs: number;
  pacingScore: number;
  compliancePassed: boolean;
  overallScore: number;
  suggestions: string[];
}

// Rust 端 DagNodeInfo (pub struct, rename_all = "camelCase")
export interface DagNodeInfo {
  id: string;
  name: string;
  role: AgentRole;
  dependencies: string[];
  status: DagNodeStatus;
  durationMs: number;
  summary?: string | null;
}

// Rust 端 DagSnapshot (pub struct, rename_all = "camelCase")
export interface DagSnapshot {
  sessionId: string;
  totalNodes: number;
  completedNodes: number;
  nodes: DagNodeInfo[];
  inCritiqueLoop: boolean;
  critiqueCount: number;
}

// Rust 端 WorkflowProfile (pub enum, rename_all = "snake_case")
export type WorkflowProfile =
  | "standard_drama"
  | "fast_commentary"
  | "pure_broll_montage"
  | "deterministic_linear";

// Rust 端 AgentRole (pub enum, rename_all = "snake_case")
export type AgentRole =
  | "director"
  | "visual_critic"
  | "screenwriter"
  | "rough_cut_editor"
  | "voice_artist"
  | "sound_engineer"
  | "quality_reviewer";

// Rust 端 AgentStatus (pub enum, rename_all = "snake_case")
export type AgentStatus =
  | "idle"
  | "thinking"
  | "acting"
  | "awaiting_approval"
  | "completed"
  | "failed";

// Rust 端 DagNodeStatus (pub enum, rename_all = "snake_case")
export type DagNodeStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "skipped";

// Rust 端 AgentEventPayload (pub enum, rename_all = "snake_case")
export type AgentEventPayload =
  | "step_started"
  | "thought_stream"
  | "action_executed"
  | "breakpoint_required"
  | "breakpoint_resolved"
  | "step_completed"
  | "quality_gate_evaluated"
  | "critique_loop_triggered"
  | "dag_progress"
  | "workflow_completed"
  | "error";

// Rust 端 InterleavedTimelineBlock (pub struct, rename_all = "camelCase")
export interface InterleavedTimelineBlock {
  segmentId: string;
  kind: SegmentKind;
  timelineStart: number;
  timelineEnd: number;
  sourceIn: number;
  sourceOut: number;
  text: string;
  duckBgm: boolean;
  keepOriginalAudio: boolean;
}

// Rust 端 AlignmentMatch (pub struct, rename_all = "camelCase")
export interface AlignmentMatch {
  scriptIndex: number;
  scriptText: string;
  scriptEmotion: string;
  matchedSceneId: number;
  sceneStart: number;
  sceneEnd: number;
  sceneEmotion: string;
  matchScore: number;
  speedAdjustment: number;
  isBrollInserted: boolean;
}

// Rust 端 AlignmentPlan (pub struct, rename_all = "camelCase")
export interface AlignmentPlan {
  overallSyncScore: number;
  matches: AlignmentMatch[];
  totalDuration: number;
}

// Rust 端 ComputeNodeConfig (pub struct, rename_all = "camelCase")
export interface ComputeNodeConfig {
  id: string;
  name: string;
  kind: ComputeNodeKind;
  endpointUrl: string;
  apiKey?: string | null;
  modelName?: string | null;
  isActive: boolean;
  priority: number;
}

// Rust 端 ComputeHealth (pub struct, rename_all = "camelCase")
export interface ComputeHealth {
  isHealthy: boolean;
  latencyMs: number;
  versionInfo?: string | null;
  message: string;
}

// Rust 端 HttpComputeProvider (pub struct)
export interface HttpComputeProvider {
  config: ComputeNodeConfig;
}

// Rust 端 ComputeNodeKind (pub enum, rename_all = "snake_case")
export type ComputeNodeKind =
  | "llm_server"
  | "whisper_asr"
  | "tts_engine"
  | "vocal_separator";

// Rust 端 Project (pub struct)
export interface Project {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  version: string;
  settings: ProjectSettings;
  media_files: MediaFile[];
  timeline: Timeline;
  scripts: ScriptSegment[];
  exports: ExportRecord[];
}

// Rust 端 PersistedSceneCut (pub struct, rename_all = "camelCase")
export interface PersistedSceneCut {
  id: number;
  time: string;
  tag: string;
  emotion: string;
  cutSec?: number | null;
  conflictScore?: number | null;
  motionIntensity?: number | null;
  visualSummary?: string | null;
}

// Rust 端 PersistedSubtitleSegment (pub struct, rename_all = "camelCase")
export interface PersistedSubtitleSegment {
  id: string;
  text: string;
  start: number;
  duration: number;
}

// Rust 端 WorkshopPersistedState (pub struct, rename_all = "camelCase")
export interface WorkshopPersistedState {
  workflowProfile: string;
  llmProvider: string;
  scriptStyle: string;
  userPrompt: string;
  scriptText: string;
  voiceEngine: string;
  voiceAudioPath?: string | null;
  voiceDuration: number;
  bgmPath?: string | null;
  bgmVolume: number;
  ambientPath?: string | null;
  ambientVolume: number;
  enableAudioDucking: boolean;
  bgmDuckingLevel: number;
  subtitleStyle: string;
  antiDupZoom: number;
  enableAmbientBlur: boolean;
  dedupIntensity: string;
  subtitleMaskMode: string;
  sceneCuts: PersistedSceneCut[];
  subtitleSegments: PersistedSubtitleSegment[];
}

// Rust 端 ProjectSettings (pub struct)
export interface ProjectSettings {
  resolution: string;
  fps: number;
  bitrate: string;
  container: string;
  codec: string;
  four_strategy: ExportStrategy;
  target_platform?: PlatformId | null;
  workshop?: WorkshopPersistedState | null;
}

// Rust 端 MediaFile (pub struct)
export interface MediaFile {
  path: string;
  duration_seconds: number;
  resolution?: string | null;
  codec?: string | null;
  file_size_bytes: number;
  import_time: string;
}

// Rust 端 Timeline (pub struct)
export interface Timeline {
  tracks: Track[];
}

// Rust 端 Track (pub struct)
export interface Track {
  id: string;
  kind: TrackKind;
  clips: Clip[];
}

// Rust 端 Clip (pub struct)
export interface Clip {
  id: string;
  media_ref: string;
  start_seconds: number;
  in_seconds: number;
  out_seconds: number;
  volume?: number | null;
}

// Rust 端 ScriptSegment (pub struct)
export interface ScriptSegment {
  id: string;
  step_index: number;
  text: string;
  emotion?: string | null;
  start_seconds?: number | null;
  end_seconds?: number | null;
  is_hook?: boolean | null;
  hook_style?: string | null;
  visual_cut_ref?: string | null;
  score?: number | null;
  kind: SegmentKind;
  source_in_sec?: number | null;
  source_out_sec?: number | null;
}

// Rust 端 CharacterProfile (pub struct, rename_all = "camelCase")
export interface CharacterProfile {
  id: string;
  name: string;
  alias?: string | null;
  roleType: string;
  traits: string;
  relationships: string;
}

// Rust 端 StoryBible (pub struct, rename_all = "camelCase")
export interface StoryBible {
  seriesId: string;
  worldview: string;
  coreConflict: string;
  narratorPersona: string;
  characters: CharacterProfile[];
  rollingRecaps: EpisodeRecap[];
}

// Rust 端 EpisodeRecap (pub struct, rename_all = "camelCase")
export interface EpisodeRecap {
  episodeNumber: number;
  summary: string;
  unresolvedHook?: string | null;
}

// Rust 端 Series (pub struct, rename_all = "camelCase")
export interface Series {
  id: string;
  title: string;
  genre: string;
  defaultStyle: string;
  createdAt: string;
  updatedAt: string;
}

// Rust 端 Episode (pub struct, rename_all = "camelCase")
export interface Episode {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  sourcePaths: string[];
  createdAt: string;
}

// Rust 端 Variant (pub struct, rename_all = "camelCase")
export interface Variant {
  id: string;
  episodeId: string;
  projectId: string;
  label: string;
  stylePreset: string;
  targetPlatform?: PlatformId | null;
  createdAt: string;
}

// Rust 端 ExportRecord (pub struct)
export interface ExportRecord {
  id: string;
  strategy: ExportStrategy;
  output_path: string;
  started_at: string;
  finished_at?: string | null;
  success: boolean;
}

// Rust 端 BatchJob (pub struct, rename_all = "camelCase")
export interface BatchJob {
  id: string;
  jobType: BatchJobType;
  status: BatchJobStatus;
  payloadJson: string;
  resultJson?: string | null;
  errorMessage?: string | null;
  progress: number;
  retryCount: number;
  maxRetries: number;
  createdAt: string;
  updatedAt: string;
}

// Rust 端 PlatformId (pub enum, rename_all = "kebab-case")
export type PlatformId =
  | "douyin"
  | "kuaishou"
  | "xiaohongshu"
  | "wechat"
  | "tiktok"
  | "bilibili"
  | "youtube"
  | "youtube-shorts";

// Rust 端 TrackKind (pub enum, rename_all = "kebab-case")
export type TrackKind =
  | "video"
  | "voice"
  | "ambient"
  | "bgm"
  | "subtitle"
  | "audio";

// Rust 端 SegmentKind (pub enum, rename_all = "snake_case")
export type SegmentKind =
  | "narration"
  | "original_clip"
  | "pause";

// Rust 端 ExportStrategy (pub enum, rename_all = "kebab-case")
export type ExportStrategy =
  | "single"
  | "concat"
  | "batch"
  | "series";

// Rust 端 BatchJobStatus (pub enum, rename_all = "snake_case")
export type BatchJobStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "cancelled";

// Rust 端 BatchJobType (pub enum, rename_all = "snake_case")
export type BatchJobType =
  | "asr_transcribe"
  | "scene_analysis"
  | "script_generation"
  | "voice_synthesis"
  | "master_render"
  | "full_fission";

// Rust 端 TtsProviderKind (pub enum, rename_all = "kebab-case")
export type TtsProviderKind =
  | "edge"
  | "open-ai"
  | "gpt-sovits"
  | "mimo";

// Rust 端 HelpTopic (pub struct)
export interface HelpTopic {
  id: string;
  title: string;
  summary?: string | null;
  category: HelpCategory;
  keywords: string[];
  content: string;
  related: string[];
}

// Rust 端 SearchHit (pub struct)
export interface SearchHit {
  id: string;
  topic_id: string;
  title: string;
  score: number;
  snippet: string;
}

// Rust 端 HelpCategory (pub enum, rename_all = "kebab-case")
export type HelpCategory =
  | "guide"
  | "reference"
  | "shortcut"
  | "faq"
  | "troubleshooting";

// Rust 端 Locale (pub enum)
export type Locale =
  | "ZhCn"
  | "EnUs";

// Rust 端 SchedulerStats (pub struct, rename_all = "camelCase")
export interface SchedulerStats {
  ffmpegAvailable: number;
  asrAvailable: number;
  llmApiAvailable: number;
  ttsApiAvailable: number;
}

// Rust 端 ResourceSlot (pub enum, rename_all = "snake_case")
export type ResourceSlot =
  | "ffmpeg"
  | "asr"
  | "llm_api"
  | "tts_api";

// Rust 端 ConfigSnapshot (pub struct)
export interface ConfigSnapshot {
  theme: string;
  language: string;
  llm_provider: string;
  auto_update: boolean;
  first_run: boolean;
  llm_api_key?: string | null;
  llm_base_url?: string | null;
  llm_model?: string | null;
  tts_provider?: string | null;
  tts_api_key?: string | null;
  tts_base_url?: string | null;
  tts_voice?: string | null;
  tts_model?: string | null;
  tts_ref_audio_path?: string | null;
  tts_prompt_text?: string | null;
  agent_model_matrix?: AgentModelMatrix | null;
  asr_provider?: string | null;
  asr_whisper_cli_path?: string | null;
  asr_whisper_model_path?: string | null;
  asr_api_base_url?: string | null;
  asr_api_model?: string | null;
  asr_api_key?: string | null;
  asr_language?: string | null;
}

// Rust 端 AgentModelOverride (pub struct, rename_all = "camelCase")
export interface AgentModelOverride {
  provider?: string | null;
  model?: string | null;
  apiKey?: string | null;
  baseUrl?: string | null;
  temperature?: number | null;
}

// Rust 端 AgentModelMatrix (pub struct, rename_all = "camelCase")
export interface AgentModelMatrix {
  visualCritic?: AgentModelOverride | null;
  screenwriter?: AgentModelOverride | null;
  qualityReviewer?: AgentModelOverride | null;
  director?: AgentModelOverride | null;
}

// Rust 端 RawExecOutput (pub struct)
export interface RawExecOutput {
  stdout: string;
  stderr: string;
}

// Rust 端 SceneVisualFeature (pub struct, rename_all = "camelCase")
export interface SceneVisualFeature {
  sceneId: number;
  startTime: number;
  endTime: number;
  duration: number;
  keyframePath?: string | null;
  motionIntensity: number;
  emotionTag: string;
  conflictScore: number;
  visualSummary: string;
  isVlmVerified: boolean;
  hasHardSubtitle: boolean;
}

// Rust 端 VlmSceneAnnotation (pub struct, rename_all = "camelCase")
export interface VlmSceneAnnotation {
  sceneId: number;
  emotionTag: string;
  conflictScore: number;
  visualSummary: string;
  hasHardSubtitle: boolean;
}

// Rust 端 FfmpegProbe (pub struct, rename_all = "camelCase")
export interface FfmpegProbe {
  durationSeconds: number;
  width: number;
  height: number;
  videoCodec?: string | null;
  audioCodec?: string | null;
  sizeBytes: number;
}

// Rust 端 HardwareAccelerationKind (pub enum, rename_all = "kebab-case")
export type HardwareAccelerationKind =
  | "video-toolbox"
  | "nvenc"
  | "qsv"
  | "amf"
  | "vaapi"
  | "none";

// Rust 端 CapcutSubtitleItem (pub struct, rename_all = "camelCase")
export interface CapcutSubtitleItem {
  text: string;
  start: number;
  end: number;
}

// Rust 端 CapcutDraftOptions (pub struct, rename_all = "camelCase")
export interface CapcutDraftOptions {
  projectName: string;
  videoPath?: string | null;
  videoDurationSeconds?: number | null;
  sceneCuts: number[];
  voicePath?: string | null;
  voiceDurationSeconds?: number | null;
  subtitles: CapcutSubtitleItem[];
  antiDupZoom?: number | null;
  enableAmbientBlur?: boolean | null;
  targetDir?: string | null;
  ambientPath?: string | null;
  ambientVolume?: number | null;
  bgmPath?: string | null;
  bgmDurationSeconds?: number | null;
  bgmVolume?: number | null;
  bgmDuckingLevel?: number | null;
  enableAudioDucking?: boolean | null;
  subtitleStyle?: string | null;
}

// Rust 端 CapcutDraftResult (pub struct, rename_all = "camelCase")
export interface CapcutDraftResult {
  draftFolder: string;
  draftId: string;
  createdAt: string;
  isJianyingInstalled: boolean;
  totalDurationSeconds: number;
}

// Rust 端 FcpxmlOptions (pub struct, rename_all = "camelCase")
export interface FcpxmlOptions {
  projectName: string;
  fps: number;
  width: number;
  height: number;
}

// Rust 端 ExportParams (pub struct)
export interface ExportParams {
  resolution: string;
  fps: number;
  bitrate: string;
  container: string;
  codec: string;
  include_audio: boolean;
}

// Rust 端 ExportPlan (pub struct)
export interface ExportPlan {
  mode: ExportMode;
  params: ExportParams;
  ffmpeg_args: string[];
}

// Rust 端 SubtitleItem (pub struct)
export interface SubtitleItem {
  start_seconds: number;
  end_seconds: number;
  text: string;
}

// Rust 端 ExportError (pub enum)
export type ExportError =
  | "MissingCustomSettings"
  | "BadResolution"
  | "BadFps"
  | "BadBitrate"
  | "UnsupportedCombination"
  | "BadSubtitleRange";

// Rust 端 ExportMode (pub enum, rename_all = "kebab-case")
export type ExportMode =
  | "quick"
  | "custom"
  | "silent";

// Rust 端 SubtitleFormat (pub enum, rename_all = "kebab-case")
export type SubtitleFormat =
  | "srt"
  | "ass"
  | "vtt";

// Rust 端 PreFlightDedupReport (pub struct, rename_all = "camelCase")
export interface PreFlightDedupReport {
  originalityScore: number;
  riskLevel: DedupRiskLevel;
  hardSubtitleSafe: boolean;
  complianceTagged: boolean;
  recommendations: string[];
}

// Rust 端 MasterOptions (pub struct, rename_all = "camelCase")
export interface DedupOptions {
  intensity: DedupIntensity;
  enableZoom: boolean;
  zoomRate: number;
  enableSpeed: boolean;
  speedRate: number;
  enableMirror: boolean;
  enableNoise: boolean;
  noiseStrength: number;
  enableFpsDrift: boolean;
  fpsDriftVal: number;
  enablePitchShift: boolean;
  pitchShiftRate: number;
  enableBgmReverb: boolean;
  reverbDecay: number;
  enableMetadataScrub: boolean;
  subtitleMaskMode: SubtitleMaskMode;
  enableDynamicKenBurns: boolean;
  aiComplianceBadge: boolean;
}

// Rust 端 MasterIntensity (pub enum, rename_all = "kebab-case")
export type DedupIntensity =
  | "mild"
  | "standard"
  | "aggressive"
  | "custom";

// Rust 端 SubtitleMaskMode (pub enum, rename_all = "kebab-case")
export type SubtitleMaskMode =
  | "none"
  | "blur-box"
  | "crop-bottom"
  | "gradient-bar";

// Rust 端 DedupRiskLevel (pub enum, rename_all = "snake_case")
export type DedupRiskLevel =
  | "low"
  | "medium"
  | "high";

// Rust 端 DramaxisPack (pub struct, rename_all = "camelCase")
export interface DramaxisPack {
  schemaVersion: string;
  name: string;
  author: string;
  version: string;
  description: string;
  tags: string[];
  createdAt: string;
  scriptPromptTemplate?: string | null;
  hookTemplates: string[];
  subtitleStylePreset?: string | null;
  masterOptions?: DedupOptions | null;
}

// Rust 端 RenderVideoParams (pub struct, rename_all = "camelCase")
export interface RenderVideoParams {
  videoPath: string;
  voicePath?: string | null;
  subtitles: CapcutSubtitleItem[];
  platformPreset?: string | null;
  antiDupZoom?: number | null;
  enableAmbientBlur?: boolean | null;
  dedup?: DedupOptions | null;
  outputPath?: string | null;
  sceneCuts?: number[] | null;
  bgmPath?: string | null;
  bgmVolume?: number | null;
  enableAudioDucking?: boolean | null;
  subtitleStyle?: string | null;
}

// Rust 端 RenderVideoResult (pub struct, rename_all = "camelCase")
export interface RenderVideoResult {
  outputPath: string;
  durationSeconds: number;
  sizeBytes: number;
}

// Rust 端 RenderProgressPayload (pub struct, rename_all = "camelCase")
export interface RenderProgressPayload {
  percent: number;
  timeSeconds: number;
  phase: string;
}

// Rust 端 BatchFissionParams (pub struct, rename_all = "camelCase")
export interface BatchFissionParams {
  videoPath: string;
  voicePath?: string | null;
  subtitles: CapcutSubtitleItem[];
  platformPreset?: string | null;
  baseDedup?: DedupOptions | null;
  count: number;
  outputDir?: string | null;
  sceneCuts?: number[] | null;
  bgmPath?: string | null;
  bgmVolume?: number | null;
  enableAudioDucking?: boolean | null;
  subtitleStyle?: string | null;
}

// Rust 端 FissionVariantResult (pub struct, rename_all = "camelCase")
export interface FissionVariantResult {
  index: number;
  outputPath: string;
  sizeBytes: number;
  dedupOptions: DedupOptions;
}

// Rust 端 BatchFissionResult (pub struct, rename_all = "camelCase")
export interface BatchFissionResult {
  variants: FissionVariantResult[];
  totalDurationSeconds: number;
}

// Rust 端 FissionProgressPayload (pub struct, rename_all = "camelCase")
export interface FissionProgressPayload {
  currentIndex: number;
  totalCount: number;
  percent: number;
  message: string;
}

// Rust 端 HardwareEncoderConfig (pub struct)
export interface HardwareEncoderConfig {
  codec: string;
  args: string[];
}

// Rust 端 PlanOptions (pub struct)
export interface PlanOptions {
  base_name: string;
  series_context?: string | null;
  episode_template: string;
}

// Rust 端 OutputPlan (pub struct)
export interface OutputPlan {
  name: string;
  ordered_sources: string[];
  episode_number?: number | null;
  episode_label?: string | null;
  series_context?: string | null;
}

// Rust 端 VideoPlanError (pub enum)
export type VideoPlanError =
  | "SourceCountMismatch"
  | "MissingSeriesContext"
  | "BadEpisodeTemplate"
  | "BadSourcePath";

// Rust 端 ProxyConfig (pub struct, rename_all = "camelCase")
export interface ProxyConfig {
  maxHeight: number;
  gopSize: number;
  crf: number;
  maxCacheBytes: number;
}

// Rust 端 ProxyArtifact (pub struct, rename_all = "camelCase")
export interface ProxyArtifact {
  proxyPath: string;
  cacheHit: boolean;
  fingerprint: string;
}

// Rust 端 WaveformPeaks (pub struct, rename_all = "camelCase")
export interface WaveformPeaks {
  fingerprint: string;
  buckets: number;
  peaks: number[];
}

// Rust 端 TensionPoint (pub struct, rename_all = "camelCase")
export interface TensionPoint {
  timestampSec: number;
  tensionLevel: number;
  phaseName: string;
  cueText: string;
}

// Rust 端 RetentionTensionArc (pub struct, rename_all = "camelCase")
export interface RetentionTensionArc {
  hookScore: number;
  setupEmpathyScore: number;
  climaxIntensity: number;
  cliffhangerRetention: number;
  overallRetentionIndex: number;
  curvePoints: TensionPoint[];
}

// Rust 端 StyleProfile (pub struct, rename_all = "camelCase")
export interface StyleProfile {
  titleOrGenre: string;
  avgSentenceLength: number;
  estimatedWpm: number;
  primaryEmotion: string;
  viralKeywords: string[];
  formulaSummary: string;
  fewShotPrompt: string;
}

// Rust 端 HookCandidate (pub struct, rename_all = "camelCase")
export interface HookCandidate {
  formula: HookFormula;
  formulaName: string;
  hookText: string;
  estimatedRetentionScore: number;
  strategyReason: string;
}

// Rust 端 HookFormula (pub enum, rename_all = "snake_case")
export type HookFormula =
  | "result_first"
  | "counter_intuitive"
  | "high_stakes_empathy"
  | "lethal_mystery";

// Rust 端 DramaxisBundle (pub struct)
export interface DramaxisBundle {
  path: string;
}

// Rust 端 AgentCheckpointRecord (pub struct, rename_all = "camelCase")
export interface AgentCheckpointRecord {
  id: number;
  checkpointId: string;
  parentCheckpointId?: string | null;
  sessionId: string;
  projectId: string;
  nodeId: string;
  workflowProfile: string;
  status: string;
  blackboardJson: string;
  dagSnapshotJson: string;
  interruptPayloadJson?: string | null;
  humanPatchJson?: string | null;
  createdAt: string;
}

// Rust 端 AgentCheckpointInput (pub struct)
export interface AgentCheckpointInput {
  checkpoint_id?: string | null;
  parent_checkpoint_id?: string | null;
  session_id: string;
  project_id: string;
  node_id: string;
  workflow_profile: string;
  status: CheckpointStatus;
  blackboard_json: string;
  dag_snapshot_json: string;
  interrupt_payload_json?: string | null;
  human_patch_json?: string | null;
}

// Rust 端 CheckpointStatus (pub enum, rename_all = "snake_case")
export type CheckpointStatus =
  | "completed"
  | "interrupted"
  | "failed"
  | "rolled_back";

// Rust 端 ScriptSegmentHit (pub struct, rename_all = "camelCase")
export interface ScriptSegmentHit {
  segmentId: string;
  projectId: string;
  text: string;
  emotion?: string | null;
  startSeconds?: number | null;
  endSeconds?: number | null;
  isHook: boolean;
}

// Rust 端 AssetEntry (pub struct, rename_all = "camelCase")
export interface AssetEntry {
  path: string;
  sizeBytes: number;
  mime: string;
  kind: AssetKind;
}

// Rust 端 ScanResult (pub struct, rename_all = "camelCase")
export interface ScanResult {
  dir: string;
  total: number;
  entries: AssetEntry[];
  skipped: number;
}

// Rust 端 ThumbnailResult (pub struct, rename_all = "camelCase")
export interface ThumbnailResult {
  source: string;
  thumbnailPath: string;
  width: number;
  height: number;
}

// Rust 端 AssetKind (pub enum, rename_all = "snake_case")
export type AssetKind =
  | "video"
  | "audio"
  | "image"
  | "subtitle"
  | "other";

// Rust 端 PatchOp (pub enum, rename_all = "lowercase")
export type PatchOp =
  | "add"
  | "remove"
  | "replace";

// Rust 端 PathMappingRule (pub struct, rename_all = "camelCase")
export interface PathMappingRule {
  fromPrefix: string;
  toPrefix: string;
}

// Rust 端 NasPathRemapper (pub struct, rename_all = "camelCase")
export interface NasPathRemapper {
  rules: PathMappingRule[];
}

// Rust 端 TranscriptSegment (pub struct, rename_all = "camelCase")
export interface TranscriptSegment {
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string | null;
  confidence?: number | null;
  isGoldenQuote: boolean;
}

// Rust 端 TranscriptResult (pub struct, rename_all = "camelCase")
export interface TranscriptResult {
  segments: TranscriptSegment[];
  provider: string;
  language: string;
  fullText: string;
}

// Rust 端 AsrConfig (pub struct, rename_all = "camelCase")
export interface AsrConfig {
  whisperCliPath?: string | null;
  whisperModelPath?: string | null;
  apiBaseUrl?: string | null;
  apiKey?: string | null;
  apiModel: string;
  language: string;
}

// Rust 端 AutoAsrEngine (pub struct)
export interface AutoAsrEngine {
  config: AsrConfig;
}

// Rust 端 SubtitleEntry (pub struct)
export interface SubtitleEntry {
  index: number;
  start_ms: number;
  end_ms: number;
  text: string;
  emotion_tag?: string | null;
}

// Rust 端 SubtitleTrack (pub struct)
export interface SubtitleTrack {
  entries: SubtitleEntry[];
  format: SubtitleFormat;
  language: string;
}

// Rust 端 SubtitleError (pub enum)
export type SubtitleError =
  | "VadError"
  | "AsrError"
  | "FormatError"
  | "AlignError";

// Rust 端 VadConfig (pub struct)
export interface VadConfig {
  min_segment_ms: number;
  silence_threshold_db: number;
  merge_gap_ms: number;
}

// Rust 端 SpeechSegment (pub struct)
export interface SpeechSegment {
  start_ms: number;
  end_ms: number;
}

// Rust 端 UpdateInfo (pub struct, rename_all = "camelCase")
export interface UpdateInfo {
  version: string;
  releaseDate?: string | null;
  notes?: string | null;
  downloadUrl?: string | null;
  sha256?: string | null;
  fileSizeBytes?: number | null;
  isForce: boolean;
  highlights: string[];
}

// Rust 端 UpdateProgress (pub struct, rename_all = "camelCase")
export interface UpdateProgress {
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBps: number;
  remainingSeconds?: number | null;
}

// Rust 端 UpdateState (pub struct, rename_all = "camelCase")
export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  available?: UpdateInfo | null;
  progress?: UpdateProgress | null;
  error?: string | null;
  downloadedPath?: string | null;
}

// Rust 端 UpdatePhase (pub enum, rename_all = "snake_case")
export type UpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "ready";

// Rust 端 MimoTtsOptions (pub struct)
export interface MimoTtsOptions {
  api_key: string;
  base_url: string;
  model: string;
  voice: string;
}

/* <<< gen-ipc-types end */

export type IpcCommand = keyof IpcContracts;

/**
 * 编译期契约校验: Rust 端实现必须与 IpcContracts 1:1 对应。
 * 任何增删 command 必须同时修改:
 *   - src-tauri/src/commands/*.rs
 *   - packages/ipc/src/types.gen.ts (本文件, 通过 pnpm gen:ipc 更新)
 *   - packages/ipc/src/client.ts (callIpc 实现)
 */
export type CommandArgs<C extends IpcCommand> = IpcContracts[C]["args"];
export type CommandResultOf<C extends IpcCommand> = IpcContracts[C]["result"];

// ────────────────────────────────────────────────────────────────────────
// IPC event 类型表 (M3+ 占位 · specta 自动生成阶段尚未启用)
// 后端通过 tokio::sync::broadcast::Sender<PipelineEvent> 等推送 → 前端 listen 订阅
// ────────────────────────────────────────────────────────────────────────

export interface IpcEventPayloads {
  "pipeline:step_started": { runId: string; stepId: string };
  "pipeline:step_completed": { runId: string; stepId: string };
  "pipeline:step_failed": {
    runId: string;
    stepId: string;
    error: DramaxisError;
  };
  "pipeline:progress": { runId: string; percent: number };
  "pipeline:log": {
    runId: string;
    line: string;
    level: "info" | "warn" | "error";
  };
  "pipeline:finished": { runId: string; ok: boolean };
  "assets:imported": { projectId: string; ids: string[] };
  "assets:thumbnail_ready": { assetId: string };
  "assets:scan_progress": { scanned: number; total: number };
  "assets:removed": { ids: string[] };
  "updater:available": { version: string };
  "updater:downloading": { version: string };
  "updater:download_progress": { percent: number };
  "updater:ready": { version: string };
  "updater:error": { error: DramaxisError };
  "updater:event": UpdateState | UpdateInfo | UpdateProgress | string;
  "app:theme_changed": { theme: string };
  "app:locale_changed": { locale: string };
  "app:window_focus": { focused: boolean };
  "app:config_reloaded": Record<string, never>;
  "app:secure_key_rotated": Record<string, never>;
  "app:service_started": { name: string };
  "app:service_stopped": { name: string };
  "app:error_reported": { error: DramaxisError };
  "app:log_flushed": { lines: number };
}

export type IpcEvent = keyof IpcEventPayloads;
// TEST MARKER
