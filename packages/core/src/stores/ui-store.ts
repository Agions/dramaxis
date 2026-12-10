/**
 * soli-lume v1.1.0 · ui store (Zustand)
 *
 * 设计:
 * - 与"数据"无关的 UI 状态:侧栏折叠/命令面板开关/当前路由 toast 等
 * - 跨页面共享的纯前端态
 */

import { create } from "zustand";

interface UiState {
  commandPaletteOpen: boolean;
  firstRunWizardOpen: boolean;
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  openFirstRunWizard: () => void;
  closeFirstRunWizard: () => void;
}

export const useUiStore = create<UiState>()((set) => ({
  commandPaletteOpen: false,
  firstRunWizardOpen: false,
  openCommandPalette: () => set({ commandPaletteOpen: true }),
  closeCommandPalette: () => set({ commandPaletteOpen: false }),
  openFirstRunWizard: () => set({ firstRunWizardOpen: true }),
  closeFirstRunWizard: () => set({ firstRunWizardOpen: false }),
}));
