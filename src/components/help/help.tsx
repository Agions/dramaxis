/**
 * soli-lume v1.4.0 · HelpPage · 电影调光室风格 帮助与交互式知识库中心
 *
 * - 桌面端三段式知识库布局：左侧分类索引 | 中央搜索与文档卡片流 | 右侧全域快捷键速查面板
 * - 单一 DOM 响应式自适应（无重复节点），全量采用 @soli-lume/ui 矢量 SVG 图标
 * - 吸顶玻璃态搜索栏 + 精致文档阅读浮层（支持 Esc 快速关闭）
 *
 * @author Agions
 * @copyright (c) 2026 soli-lume. All rights reserved.
 */

import { useMemo, useState, useEffect, type ReactNode } from "react";
import { useTauriQuery } from "@hooks/query";
import type { HelpCategory, HelpTopic, SearchHit } from "@soli-lume/ipc";
import {
  IconArrowRight,
  IconHelp,
  IconKeyboard,
  IconScript,
  IconSearch,
  IconShield,
  IconSparkles,
} from "@soli-lume/ui";
import { useSettingsStore } from "@soli-lume/core";
import { SoliLumeLogo } from "@components/common/logo";

interface Shortcut {
  keys: string[];
  desc: string;
}

const SHORTCUTS: Shortcut[] = [
  { keys: ["⌘", "K"], desc: "命令面板" },
  { keys: ["⌘", "R"], desc: "启动流水线" },
  { keys: ["⌘", "."], desc: "取消流水线" },
  { keys: ["Space"], desc: "播放 / 暂停" },
  { keys: ["⌘", "Z"], desc: "撤销操作" },
  { keys: ["⇧", "⌘", "Z"], desc: "重做操作" },
  { keys: ["⌘", "S"], desc: "保存当前创作项目" },
  { keys: ["⌘", "N"], desc: "新建空白解说工程" },
  { keys: ["⌘", ","], desc: "打开模型与引擎设置" },
  { keys: ["Esc"], desc: "清除选区 / 关闭弹窗" },
];

const CATEGORY_FILTERS: Array<{
  value: HelpCategory | null;
  label: string;
  desc: string;
}> = [
    { value: null, label: "全部", desc: "浏览全量技术架构与创作指南" },
    { value: "guide", label: "教程", desc: "从素材导入到成片交付的实战路径" },
    { value: "reference", label: "参考", desc: "CLI、API 与叙述规范技术手册" },
    { value: "troubleshooting", label: "故障排查", desc: "常见环境、FFmpeg 与模型异常诊断" },
    { value: "faq", label: "FAQ", desc: "高频问题与最佳实践解答" },
    { value: "shortcut", label: "快捷键", desc: "全工作台效率键位映射说明" },
  ];

const CATEGORY_LABEL: Record<HelpCategory, string> = {
  guide: "教程",
  reference: "参考",
  troubleshooting: "故障排查",
  faq: "FAQ",
  shortcut: "快捷键",
};

const CATEGORY_ICON: Record<HelpCategory, ReactNode> = {
  guide: <IconSparkles size={14} />,
  reference: <IconScript size={14} />,
  troubleshooting: <IconShield size={14} />,
  faq: <IconHelp size={14} />,
  shortcut: <IconKeyboard size={14} />,
};

export function HelpPage() {
  const locale = useSettingsStore((s) => s.locale);
  const isEn = locale === "en-US";
  const [selectedCat, setSelectedCat] = useState<HelpCategory | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveTopicId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const {
    data: topics,
    isError,
    error,
  } = useTauriQuery({
    command: "help_topics",
    args: { category: selectedCat },
    queryKeyPrefix: "help-topics",
  });

  const { data: searchResults } = useTauriQuery({
    command: "help_search",
    args: { query: debouncedQuery },
    queryKeyPrefix: "help-search",
    enabled: debouncedQuery.length > 0,
  });

  const { data: activeTopic } = useTauriQuery({
    command: "help_topic_get",
    args: { id: activeTopicId ?? "" },
    queryKeyPrefix: "help-topic-detail",
    enabled: activeTopicId !== null,
  });

  const displayTopics = useMemo<HelpTopic[]>(() => {
    if (debouncedQuery.length > 0) {
      if (!searchResults || searchResults.length === 0) return [];
      const hits = searchResults as SearchHit[];
      const hitIds = new Set(hits.map((h) => h.topic_id));
      const allTopics = (topics as HelpTopic[]) ?? [];
      return allTopics.filter((t) => hitIds.has(t.id));
    }
    return (topics as HelpTopic[]) ?? [];
  }, [debouncedQuery, searchResults, topics]);

  if (isError) {
    return (
      <div className="mx-auto max-w-6xl p-8 text-rose-400">
        加载失败: {error instanceof Error ? error.message : String(error)}
      </div>
    );
  }

  const activeCategoryMeta =
    CATEGORY_FILTERS.find((c) => c.value === selectedCat) ?? CATEGORY_FILTERS[0]!;

  return (
    <div className="flex h-full w-full flex-col lg:flex-row overflow-hidden bg-bg select-none font-sans">
      {/* ── 左侧/顶部自适应分类索引栏（单一 DOM 响应） ── */}
      <aside className="flex shrink-0 flex-col justify-between border-b lg:border-b-0 lg:border-r border-border bg-surface/55 px-4 py-3 lg:w-60 lg:p-4">
        <div className="space-y-3 lg:space-y-5">
          <div className="hidden lg:flex items-center gap-2.5 px-1.5 pt-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-surface-elevated shadow-[var(--studio-inset-highlight)]">
              <SoliLumeLogo size={22} />
            </div>
            <div className="min-w-0">
              <div className="text-[9.5px] font-mono font-bold uppercase tracking-[0.16em] text-gold">
                Docs & Guide
              </div>
              <div className="text-xs font-black tracking-tight text-text-primary truncate">
                {isEn ? "Help & Architecture" : "帮助与架构指南"}
              </div>
            </div>
          </div>

          <nav
            className="flex flex-row lg:flex-col items-center lg:items-stretch gap-1.5 lg:gap-1 overflow-x-auto lg:overflow-visible"
            aria-label="知识库分类"
          >
            <div className="hidden lg:block px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
              {isEn ? "Categories" : "文档分类"}
            </div>
            {CATEGORY_FILTERS.map((cat) => {
              const active = selectedCat === cat.value;
              const icon = cat.value ? (
                CATEGORY_ICON[cat.value]
              ) : (
                <IconHelp size={14} />
              );

              return (
                <button
                  key={String(cat.value)}
                  type="button"
                  onClick={() => setSelectedCat(cat.value)}
                  className={`group flex shrink-0 lg:w-full items-center gap-2 rounded-xl px-3 py-1.5 lg:px-2.5 lg:py-2 text-left text-xs transition-all duration-150 cursor-pointer ${active
                      ? "border border-gold/35 bg-surface-elevated text-text-primary font-semibold shadow-[var(--studio-inset-highlight)]"
                      : "border border-transparent text-text-secondary hover:bg-surface-elevated/60 hover:text-text-primary"
                    }`}
                >
                  <span
                    className={`hidden lg:flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors ${active
                        ? "border-gold/35 bg-gold-muted text-gold"
                        : "border-border bg-surface text-text-muted group-hover:text-text-primary"
                      }`}
                  >
                    {icon}
                  </span>
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* 左侧底部版本署名 */}
        <div className="hidden lg:block rounded-xl border border-border bg-surface-elevated/70 p-3 space-y-1 text-[11px] text-text-muted">
          <div className="font-semibold text-text-secondary">
            soli-lume 影视智能体平台
          </div>
          <div className="flex items-center justify-between font-mono text-[10px]">
            <span>v1.3.0</span>
            <span>
              Author: <span className="text-gold font-semibold">Agions</span>
            </span>
          </div>
        </div>
      </aside>

      {/* ── 中央主工作区：吸顶搜索栏 + 文档卡片流 + 右侧快捷键栏 ── */}
      <main className="flex flex-1 min-w-0 flex-col overflow-hidden">
        {/* 吸顶玻璃态标题与搜索栏 */}
        <header className="glass-panel z-20 flex shrink-0 flex-col sm:flex-row sm:items-center justify-between gap-3 border-x-0 border-t-0 px-6 py-4">
          <div className="space-y-0.5 min-w-0">
            <div className="text-[10px] font-mono font-bold tracking-[0.18em] text-gold uppercase">
              KNOWLEDGE BASE & ARCHITECTURE GUIDE
            </div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-text-primary truncate">
              {isEn ? "Help & Architecture Guide" : "帮助与技术架构指南"}
            </h1>
            <p className="text-xs text-text-secondary truncate">
              {activeCategoryMeta.desc}
            </p>
          </div>

          <div className="relative w-full sm:w-80 md:w-96 shrink-0">
            <IconSearch
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              type="text"
              placeholder="搜索主题、命令或常见问题 (例如: 快速上手, 流水线, LLM)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface-elevated/90 py-2 pl-9 pr-8 text-xs text-text-primary placeholder:text-text-muted shadow-[var(--studio-inset-highlight)] transition-colors focus:border-gold/55 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded px-1 text-[10px] text-text-muted hover:text-text-primary cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </header>

        {/* 文档内容滚动区 + 右侧快捷键栏（xl 常驻右侧，窄屏顺排下方） */}
        <div className="flex flex-1 min-h-0 flex-col xl:flex-row overflow-y-auto xl:overflow-hidden">
          <div className="flex-1 xl:overflow-y-auto px-6 py-6">
            <div className="mx-auto max-w-4xl space-y-5 animate-fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-text-primary">
                    {activeCategoryMeta.label}文档
                  </span>
                  <span className="rounded-md border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-bold text-gold tabular-nums">
                    {displayTopics.length}
                  </span>
                </div>
                {debouncedQuery && (
                  <span className="text-[11px] text-text-muted">
                    关键词 “{debouncedQuery}” 匹配结果
                  </span>
                )}
              </div>

              {displayTopics.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {displayTopics.map((topic) => (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => setActiveTopicId(topic.id)}
                      className="glass-card group flex flex-col justify-between rounded-2xl border border-border bg-surface p-4 transition-all hover:border-gold/55 hover:shadow-md cursor-pointer text-left"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-gold/25 bg-gold-muted text-gold">
                            {CATEGORY_ICON[topic.category] ?? <IconScript size={14} />}
                          </span>
                          <span className="rounded-md bg-surface-elevated border border-border px-2 py-0.5 text-[10px] font-mono text-gold font-bold">
                            {CATEGORY_LABEL[topic.category] ?? topic.category}
                          </span>
                        </div>
                        <h3 className="text-xs font-bold text-text-primary group-hover:text-gold line-clamp-1">
                          {topic.title}
                        </h3>
                        <p className="text-[11px] text-text-secondary line-clamp-2 leading-relaxed">
                          {topic.summary}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-3 mt-3 border-t border-border-subtle text-[11px] text-gold font-semibold">
                        <span>阅读完整文档</span>
                        <IconArrowRight
                          size={13}
                          className="transition-transform group-hover:translate-x-1"
                        />
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center text-xs text-text-muted">
                  没有匹配的主题文档
                </div>
              )}
            </div>
          </div>

          {/* ── 全域效率快捷键速查栏（xl 宽屏右侧边栏，窄屏顺排下方） ── */}
          <aside className="shrink-0 border-t xl:border-t-0 xl:border-l border-border bg-surface/40 px-6 py-5 xl:w-72 xl:p-4 xl:overflow-y-auto">
            <div className="flex items-center gap-2 border-b border-border pb-3 mb-3">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-gold/25 bg-gold-muted text-gold">
                <IconKeyboard size={13} />
              </span>
              <h3 className="text-xs font-bold text-text-primary">
                {isEn ? "Global Shortcuts" : "全域效率快捷键速查"}
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-1.5">
              {SHORTCUTS.map((s, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-elevated/60 px-2.5 py-2 text-xs"
                >
                  <span className="text-text-secondary text-[11px] truncate">
                    {s.desc}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {s.keys.map((k, i) => (
                      <kbd
                        key={i}
                        className="rounded bg-surface border border-border px-1.5 py-0.5 font-mono text-[10px] text-gold font-bold"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </main>

      {/* ── 文档详情 Modal 阅读器 ── */}
      {activeTopicId && (
        <div
          onClick={() => setActiveTopicId(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-2xl max-h-[80vh] overflow-y-auto rounded-3xl border border-gold/40 bg-surface p-6 space-y-4 shadow-2xl text-text-primary"
          >
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeTopic?.category && (
                  <span className="rounded-md border border-gold/30 bg-gold-muted px-2 py-0.5 font-mono text-[10px] font-bold text-gold shrink-0">
                    {CATEGORY_LABEL[activeTopic.category] ?? activeTopic.category}
                  </span>
                )}
                <h2 className="text-lg font-black text-text-primary truncate">
                  {activeTopic?.title ?? "文档加载中..."}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTopicId(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-elevated border border-border text-text-secondary hover:text-text-primary hover:border-gold transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="text-xs text-text-secondary leading-relaxed space-y-3 whitespace-pre-wrap font-sans">
              {activeTopic?.content ??
                activeTopic?.summary ??
                "正在载入知识库内容..."}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
