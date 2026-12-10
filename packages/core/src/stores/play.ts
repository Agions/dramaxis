/**
 * soli-lume v1.1.0 · 影视视听播放与毫秒级时钟调度 Store (PlaybackStore)
 *
 * 核心特性:
 * - 播放时钟高频状态 (60fps) 彻底与工作台重型 DOM 解耦
 * - 仅 Playhead 指针、刻度指示器与视频监视器订阅此 Store
 * - 支持 seek、play、pause、toggle、setDuration、reset
 */

import { create } from "zustand";

type ClockListener = (time: number) => void;

/**
 * 高频播放时钟总线（脱离 React 渲染树）
 * - 用于 Playhead 指针、Canvas 波形、时间码等 60fps 订阅者直接驱动 DOM / Canvas
 */
class PlaybackClockBus {
  private time = 0;
  private listeners = new Set<ClockListener>();

  getTime(): number {
    return this.time;
  }

  emit(nextTime: number): void {
    const normalized = Math.max(0, nextTime);
    if (normalized === this.time) return;
    this.time = normalized;
    for (const listener of this.listeners) {
      listener(normalized);
    }
  }

  subscribe(listener: ClockListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const playbackClock = new PlaybackClockBus();

export interface PlaybackState {
  currentTime: number;
  duration: number;
  isPlaying: boolean;

  setCurrentTime: (time: number) => void;
  setDuration: (duration: number) => void;
  setIsPlaying: (playing: boolean) => void;
  togglePlay: () => void;
  seek: (time: number) => void;
  reset: () => void;
}

export const usePlaybackStore = create<PlaybackState>((set) => ({
  currentTime: 0,
  duration: 60,
  isPlaying: false,

  setCurrentTime: (time) => {
    const normalized = Math.max(0, time);
    playbackClock.emit(normalized);
    set({ currentTime: normalized });
  },
  setDuration: (duration) => set({ duration: Math.max(1, duration) }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  togglePlay: () => set((state) => ({ isPlaying: !state.isPlaying })),
  seek: (time) => {
    const normalized = Math.max(0, time);
    playbackClock.emit(normalized);
    set({ currentTime: normalized });
  },
  reset: () => {
    playbackClock.emit(0);
    set({ currentTime: 0, duration: 60, isPlaying: false });
  },
}));
