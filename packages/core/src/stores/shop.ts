/**
 * soli-lume v1.4.0 · 影视解说创作四大工坊领域状态 Store (WorkshopStore)
 *
 * 统一收敛 (SSOT):
 * - W1: 素材拆条与 Scene-RAG 镜头切片
 * - W2: 剧本策划、提示词、文案与留存张力波形
 * - W3: 声画时空对齐、配音与混音配置 (BGM / 环境声 / Ducking)
 * - W4: 8 维消重矩阵、花字风格与剪映原生草稿交付参数
 * - 与 Rust Project.settings.workshop 双向映射 (hydrateFromProject / toWorkshopPersistedState)
 */

import { create } from "zustand";
import type {
  AlignmentPlan,
  DedupIntensity,
  Project,
  SceneVisualFeature,
  SubtitleMaskMode,
  WorkflowProfile,
  WorkshopPersistedState,
} from "@soli-lume/ipc";

export type WorkshopKind = "assets" | "script" | "timeline" | "export";
export type WorkshopTab = "agent" | "script" | "voice" | "export";
export type ScriptStyleKind = "immersive" | "critic" | "story" | "roast";
export type SubtitleStyleKind =
  | "cinema_amber"
  | "yellow_black"
  | "retro_red"
  | "minimal_white";

export interface DirtyState {
  scenesDirty: boolean;
  scriptDirty: boolean;
  voiceDirty: boolean;
  timelineDirty: boolean;
  exportDirty: boolean;
}

export interface WorkshopSceneCut {
  id: number;
  time: string;
  tag: string;
  emotion: string;
  cutSec?: number;
  conflictScore?: number;
  motionIntensity?: number;
  visualSummary?: string;
  rawFeature?: SceneVisualFeature;
}

export interface SubtitleSegment {
  id: string;
  text: string;
  start: number;
  duration: number;
}

export interface WorkshopState {
  hydratedProjectId: string | null;

  // 工坊导航
  activeWorkshop: WorkshopKind;
  activeTab: WorkshopTab;
  workflowProfile: WorkflowProfile;

  // W1 素材与切片
  sceneCuts: WorkshopSceneCut[];
  subtitleSegments: SubtitleSegment[];

  // W2 剧本
  llmProvider: string;
  scriptStyle: ScriptStyleKind;
  userPrompt: string;
  scriptText: string;
  isGeneratingScript: boolean;

  // W3 配音与声画对齐
  voiceEngine: string;
  voiceAudioPath: string | null;
  voiceDuration: number;
  bgmPath: string | null;
  bgmVolume: number;
  ambientPath: string | null;
  ambientVolume: number;
  enableAudioDucking: boolean;
  bgmDuckingLevel: number;
  subtitleStyle: SubtitleStyleKind;
  alignmentPlan: AlignmentPlan | null;
  isAligning: boolean;

  // W4 矩阵交付与消重
  antiDupZoom: number;
  enableAmbientBlur: boolean;
  dedupIntensity: DedupIntensity;
  subtitleMaskMode: SubtitleMaskMode;

  // 脏标记追踪
  dirtyState: DirtyState;

  // Actions
  setActiveWorkshop: (w: WorkshopKind) => void;
  setActiveTab: (t: WorkshopTab) => void;
  setWorkflowProfile: (profile: WorkflowProfile) => void;
  setSceneCuts: (cuts: WorkshopSceneCut[]) => void;
  setSubtitleSegments: (subs: SubtitleSegment[]) => void;
  setLlmProvider: (provider: string) => void;
  setScriptStyle: (style: ScriptStyleKind) => void;
  setUserPrompt: (prompt: string) => void;
  setScriptText: (text: string) => void;
  setIsGeneratingScript: (generating: boolean) => void;
  setVoiceEngine: (engine: string) => void;
  setVoiceAudioPath: (path: string | null) => void;
  setVoiceDuration: (duration: number) => void;
  setBgmPath: (path: string | null) => void;
  setBgmVolume: (vol: number) => void;
  setAmbientPath: (path: string | null) => void;
  setAmbientVolume: (vol: number) => void;
  setEnableAudioDucking: (enabled: boolean) => void;
  setBgmDuckingLevel: (level: number) => void;
  setSubtitleStyle: (style: SubtitleStyleKind) => void;
  setAlignmentPlan: (plan: AlignmentPlan | null) => void;
  setIsAligning: (aligning: boolean) => void;
  setAntiDupZoom: (zoom: number) => void;
  setEnableAmbientBlur: (enabled: boolean) => void;
  setDedupIntensity: (intensity: DedupIntensity) => void;
  setSubtitleMaskMode: (mode: SubtitleMaskMode) => void;
  setDirtyState: (updater: (prev: DirtyState) => DirtyState) => void;
  markDirty: (key: keyof DirtyState, value?: boolean) => void;
  resetAllDirty: () => void;
  resetProjectState: () => void;
  hydrateFromProject: (project: Project | null) => void;
  toWorkshopPersistedState: () => WorkshopPersistedState;
}

const initialDirtyState: DirtyState = {
  scenesDirty: false,
  scriptDirty: false,
  voiceDirty: false,
  timelineDirty: false,
  exportDirty: false,
};

const VALID_PROFILES: WorkflowProfile[] = [
  "standard_drama",
  "fast_commentary",
  "pure_broll_montage",
];
const VALID_SCRIPT_STYLES: ScriptStyleKind[] = [
  "immersive",
  "critic",
  "story",
  "roast",
];
const VALID_SUB_STYLES: SubtitleStyleKind[] = [
  "cinema_amber",
  "yellow_black",
  "retro_red",
  "minimal_white",
];
const VALID_DEDUP_INTENSITY: DedupIntensity[] = [
  "mild",
  "standard",
  "aggressive",
  "custom",
];
const VALID_MASK_MODES: SubtitleMaskMode[] = [
  "none",
  "blur-box",
  "crop-bottom",
  "gradient-bar",
];

function clampOrDefault<T extends string>(
  raw: string | undefined | null,
  allowed: readonly T[],
  fallback: T,
): T {
  return raw && (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback;
}

export const useWorkshopStore = create<WorkshopState>((set, get) => ({
  hydratedProjectId: null,

  activeWorkshop: "assets",
  activeTab: "agent",
  workflowProfile: "standard_drama",

  sceneCuts: [],
  subtitleSegments: [],

  llmProvider: "qwen",
  scriptStyle: "immersive",
  userPrompt: "",
  scriptText: "",
  isGeneratingScript: false,

  voiceEngine: "edge",
  voiceAudioPath: null,
  voiceDuration: 0,
  bgmPath: null,
  bgmVolume: 0.6,
  ambientPath: null,
  ambientVolume: 0.35,
  enableAudioDucking: true,
  bgmDuckingLevel: 0.18,
  subtitleStyle: "cinema_amber",
  alignmentPlan: null,
  isAligning: false,

  antiDupZoom: 1.03,
  enableAmbientBlur: true,
  dedupIntensity: "standard",
  subtitleMaskMode: "none",

  dirtyState: initialDirtyState,

  setActiveWorkshop: (activeWorkshop) => set({ activeWorkshop }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setWorkflowProfile: (workflowProfile) => set({ workflowProfile }),
  setSceneCuts: (sceneCuts) => set({ sceneCuts }),
  setSubtitleSegments: (subtitleSegments) => set({ subtitleSegments }),
  setLlmProvider: (llmProvider) => set({ llmProvider }),
  setScriptStyle: (scriptStyle) => set({ scriptStyle }),
  setUserPrompt: (userPrompt) => set({ userPrompt }),
  setScriptText: (scriptText) => set({ scriptText }),
  setIsGeneratingScript: (isGeneratingScript) => set({ isGeneratingScript }),
  setVoiceEngine: (voiceEngine) => set({ voiceEngine }),
  setVoiceAudioPath: (voiceAudioPath) => set({ voiceAudioPath }),
  setVoiceDuration: (voiceDuration) => set({ voiceDuration }),
  setBgmPath: (bgmPath) => set({ bgmPath }),
  setBgmVolume: (bgmVolume) => set({ bgmVolume }),
  setAmbientPath: (ambientPath) => set({ ambientPath }),
  setAmbientVolume: (ambientVolume) => set({ ambientVolume }),
  setEnableAudioDucking: (enableAudioDucking) => set({ enableAudioDucking }),
  setBgmDuckingLevel: (bgmDuckingLevel) => set({ bgmDuckingLevel }),
  setSubtitleStyle: (subtitleStyle) => set({ subtitleStyle }),
  setAlignmentPlan: (alignmentPlan) => set({ alignmentPlan }),
  setIsAligning: (isAligning) => set({ isAligning }),
  setAntiDupZoom: (antiDupZoom) => set({ antiDupZoom }),
  setEnableAmbientBlur: (enableAmbientBlur) => set({ enableAmbientBlur }),
  setDedupIntensity: (dedupIntensity) => set({ dedupIntensity }),
  setSubtitleMaskMode: (subtitleMaskMode) => set({ subtitleMaskMode }),
  setDirtyState: (updater) =>
    set((state) => ({ dirtyState: updater(state.dirtyState) })),
  markDirty: (key, value = true) =>
    set((state) => ({
      dirtyState: { ...state.dirtyState, [key]: value },
    })),
  resetAllDirty: () => set({ dirtyState: initialDirtyState }),
  resetProjectState: () =>
    set({
      hydratedProjectId: null,
      workflowProfile: "standard_drama",
      sceneCuts: [],
      subtitleSegments: [],
      userPrompt: "",
      scriptText: "",
      isGeneratingScript: false,
      voiceAudioPath: null,
      voiceDuration: 0,
      bgmPath: null,
      bgmVolume: 0.6,
      ambientPath: null,
      ambientVolume: 0.35,
      enableAudioDucking: true,
      bgmDuckingLevel: 0.18,
      subtitleStyle: "cinema_amber",
      antiDupZoom: 1.03,
      enableAmbientBlur: true,
      dedupIntensity: "standard",
      subtitleMaskMode: "none",
      alignmentPlan: null,
      isAligning: false,
      dirtyState: initialDirtyState,
    }),

  hydrateFromProject: (project) => {
    if (!project) {
      get().resetProjectState();
      return;
    }

    const w = project.settings?.workshop;
    if (!w) {
      const fallbackScript = project.scripts
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join("\n");
      set({
        hydratedProjectId: project.id,
        workflowProfile: "standard_drama",
        llmProvider: "qwen",
        scriptStyle: "immersive",
        userPrompt: "",
        scriptText: fallbackScript,
        voiceEngine: "edge",
        voiceAudioPath: null,
        voiceDuration: 0,
        bgmPath: null,
        bgmVolume: 0.6,
        ambientPath: null,
        ambientVolume: 0.35,
        enableAudioDucking: true,
        bgmDuckingLevel: 0.18,
        subtitleStyle: "cinema_amber",
        antiDupZoom: 1.03,
        enableAmbientBlur: true,
        dedupIntensity: "standard",
        subtitleMaskMode: "none",
        sceneCuts: [],
        subtitleSegments: [],
        alignmentPlan: null,
        dirtyState: initialDirtyState,
      });
      return;
    }

    set({
      hydratedProjectId: project.id,
      workflowProfile: clampOrDefault(
        w.workflowProfile,
        VALID_PROFILES,
        "standard_drama",
      ),
      llmProvider: w.llmProvider || "qwen",
      scriptStyle: clampOrDefault(w.scriptStyle, VALID_SCRIPT_STYLES, "immersive"),
      userPrompt: w.userPrompt ?? "",
      scriptText: w.scriptText ?? "",
      voiceEngine: w.voiceEngine || "edge",
      voiceAudioPath: w.voiceAudioPath ?? null,
      voiceDuration: w.voiceDuration ?? 0,
      bgmPath: w.bgmPath ?? null,
      bgmVolume: w.bgmVolume ?? 0.6,
      ambientPath: w.ambientPath ?? null,
      ambientVolume: w.ambientVolume ?? 0.35,
      enableAudioDucking: w.enableAudioDucking ?? true,
      bgmDuckingLevel: w.bgmDuckingLevel ?? 0.18,
      subtitleStyle: clampOrDefault(
        w.subtitleStyle,
        VALID_SUB_STYLES,
        "cinema_amber",
      ),
      antiDupZoom: w.antiDupZoom ?? 1.03,
      enableAmbientBlur: w.enableAmbientBlur ?? true,
      dedupIntensity: clampOrDefault(
        w.dedupIntensity,
        VALID_DEDUP_INTENSITY,
        "standard",
      ),
      subtitleMaskMode: clampOrDefault(
        w.subtitleMaskMode,
        VALID_MASK_MODES,
        "none",
      ),
      sceneCuts: (w.sceneCuts ?? []).map((c) => ({
        id: c.id,
        time: c.time,
        tag: c.tag,
        emotion: c.emotion,
        cutSec: c.cutSec ?? undefined,
        conflictScore: c.conflictScore ?? undefined,
        motionIntensity: c.motionIntensity ?? undefined,
        visualSummary: c.visualSummary ?? undefined,
      })),
      subtitleSegments: (w.subtitleSegments ?? []).map((s) => ({
        id: s.id,
        text: s.text,
        start: s.start,
        duration: s.duration,
      })),
      alignmentPlan: null,
      dirtyState: initialDirtyState,
    });
  },

  toWorkshopPersistedState: () => {
    const s = get();
    return {
      workflowProfile: s.workflowProfile,
      llmProvider: s.llmProvider,
      scriptStyle: s.scriptStyle,
      userPrompt: s.userPrompt,
      scriptText: s.scriptText,
      voiceEngine: s.voiceEngine,
      voiceAudioPath: s.voiceAudioPath,
      voiceDuration: s.voiceDuration,
      bgmPath: s.bgmPath,
      bgmVolume: s.bgmVolume,
      ambientPath: s.ambientPath,
      ambientVolume: s.ambientVolume,
      enableAudioDucking: s.enableAudioDucking,
      bgmDuckingLevel: s.bgmDuckingLevel,
      subtitleStyle: s.subtitleStyle,
      antiDupZoom: s.antiDupZoom,
      enableAmbientBlur: s.enableAmbientBlur,
      dedupIntensity: s.dedupIntensity,
      subtitleMaskMode: s.subtitleMaskMode,
      sceneCuts: s.sceneCuts.map((c) => ({
        id: c.id,
        time: c.time,
        tag: c.tag,
        emotion: c.emotion,
        cutSec: c.cutSec ?? null,
        conflictScore: c.conflictScore ?? null,
        motionIntensity: c.motionIntensity ?? null,
        visualSummary: c.visualSummary ?? null,
      })),
      subtitleSegments: s.subtitleSegments.map((sub) => ({
        id: sub.id,
        text: sub.text,
        start: sub.start,
        duration: sub.duration,
      })),
    };
  },
}));
