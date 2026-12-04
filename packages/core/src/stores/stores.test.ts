import { describe, expect, it } from "vitest";
import { useSettingsStore } from "./set";
import { getEffectiveTheme, useThemeStore } from "./theme";
import { usePlaybackStore } from "./play";
import { useWorkshopStore } from "./shop";

describe("settings-store", () => {
  it("initializes with defaults", () => {
    const s = useSettingsStore.getState();
    expect(s.locale).toBe("zh-CN");
    expect(s.autoSaveIntervalSec).toBe(60);
    expect(s.initialized).toBe(false);
  });

  it("syncs from backend snapshot", () => {
    useSettingsStore.getState().syncFromSnapshot({
      language: "en-US",
      llm_provider: "deepseek",
    });
    const s = useSettingsStore.getState();
    expect(s.locale).toBe("en-US");
    expect(s.llmDefaultProvider).toBe("deepseek");
    expect(s.initialized).toBe(true);
  });
});

describe("theme-store", () => {
  it("resolves effective theme", () => {
    expect(getEffectiveTheme("light")).toBe("light");
    expect(getEffectiveTheme("dark")).toBe("dark");
  });

  it("toggles theme correctly", () => {
    useThemeStore.getState().setTheme("light");
    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().theme).toBe("dark");

    useThemeStore.getState().toggle();
    expect(useThemeStore.getState().theme).toBe("light");
  });
});

describe("playback-store", () => {
  it("manages playback state and seek operations", () => {
    const store = usePlaybackStore.getState();

    store.setDuration(120);
    expect(usePlaybackStore.getState().duration).toBe(120);

    store.seek(45.5);
    expect(usePlaybackStore.getState().currentTime).toBe(45.5);

    store.setIsPlaying(true);
    expect(usePlaybackStore.getState().isPlaying).toBe(true);

    store.togglePlay();
    expect(usePlaybackStore.getState().isPlaying).toBe(false);

    store.reset();
    expect(usePlaybackStore.getState().currentTime).toBe(0);
  });
});

describe("workshop-store", () => {
  it("tracks workshop dirty states and transitions", () => {
    const store = useWorkshopStore.getState();

    expect(store.activeWorkshop).toBe("assets");
    store.setActiveWorkshop("script");
    expect(useWorkshopStore.getState().activeWorkshop).toBe("script");

    store.markDirty("scriptDirty", true);
    expect(useWorkshopStore.getState().dirtyState.scriptDirty).toBe(true);

    store.resetAllDirty();
    expect(useWorkshopStore.getState().dirtyState.scriptDirty).toBe(false);
  });

  it("hydrates from Project settings.workshop and serializes cleanly back", () => {
    const store = useWorkshopStore.getState();
    store.setScriptText("第一句解说\n第二句反转");
    store.setBgmVolume(0.45);
    store.setSubtitleStyle("yellow_black");
    store.setDedupIntensity("aggressive");

    const snapshot = store.toWorkshopPersistedState();
    expect(snapshot.scriptText).toBe("第一句解说\n第二句反转");
    expect(snapshot.bgmVolume).toBe(0.45);
    expect(snapshot.subtitleStyle).toBe("yellow_black");
    expect(snapshot.dedupIntensity).toBe("aggressive");

    store.resetProjectState();
    expect(useWorkshopStore.getState().scriptText).toBe("");

    store.hydrateFromProject({
      id: "proj-hydrate-1",
      name: "回填测试工程",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      version: "1.0.1",
      settings: {
        resolution: "1080x1920",
        fps: 30,
        bitrate: "8000k",
        container: "mp4",
        codec: "h264",
        four_strategy: "single",
        workshop: snapshot,
      },
      media_files: [],
      timeline: { tracks: [] },
      scripts: [],
      exports: [],
    });

    const hydrated = useWorkshopStore.getState();
    expect(hydrated.hydratedProjectId).toBe("proj-hydrate-1");
    expect(hydrated.scriptText).toBe("第一句解说\n第二句反转");
    expect(hydrated.bgmVolume).toBe(0.45);
    expect(hydrated.subtitleStyle).toBe("yellow_black");
    expect(hydrated.dedupIntensity).toBe("aggressive");
  });
});
