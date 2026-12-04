import { memo, useState } from "react";
import type {
  CompilationPlan,
  EpisodeSource,
  StoryboardCard,
} from "@dramaxis/ipc";
import { useCompilationWorkflow } from "@/hooks/compilation";
import { Button, IconLayers, IconSparkles } from "@dramaxis/ui";

export interface CompilationStoryboardProps {
  episodes: EpisodeSource[];
  defaultStyle?: string;
  defaultTargetDurationSec?: number;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

const StoryboardCardItem = memo(function StoryboardCardItem({
  card,
  isUpdating,
  onSaveText,
}: {
  card: StoryboardCard;
  isUpdating: boolean;
  onSaveText: (cardId: string, nextText: string) => void;
}) {
  const [draft, setDraft] = useState(card.narrationText);
  const isDirty = draft !== card.narrationText;

  return (
    <div className="glass-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg border border-gold/30 bg-gold-muted px-1.5 font-mono text-[11px] font-bold text-gold tabular-nums">
            #{String(card.order + 1).padStart(2, "0")}
          </span>
          <span className="text-[13px] font-bold text-text-primary truncate">
            {card.phaseLabel}
          </span>
          <span className="rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-[10.5px] font-medium text-text-secondary">
            {card.emotion}
          </span>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-text-muted tabular-nums">
          配音约 {formatMs(card.actualDurationMs)}
        </span>
      </div>

      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={2}
        className="w-full rounded-xl px-3 py-2 text-xs leading-relaxed"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {card.shotRefs.map((shot) => (
            <span
              key={shot.shotId}
              className="rounded-md border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[10.5px] text-text-secondary tabular-nums"
            >
              第 {shot.episodeIndex} 集 · {formatMs(shot.srcInMs)}–
              {formatMs(shot.srcOutMs)}
            </span>
          ))}
        </div>

        {isDirty && (
          <Button
            variant="primary"
            size="xs"
            loading={isUpdating}
            onClick={() => onSaveText(card.cardId, draft)}
          >
            {isUpdating ? "重算中..." : "应用并局部重对齐"}
          </Button>
        )}
      </div>
    </div>
  );
});

export const CompilationStoryboard = memo(function CompilationStoryboard({
  episodes,
  defaultStyle = "悬疑强反转",
  defaultTargetDurationSec = 120,
}: CompilationStoryboardProps) {
  const {
    plan,
    edl,
    isBuilding,
    updatingCardId,
    buildPlan,
    updateCard,
    compileToEdl,
  } = useCompilationWorkflow();
  const [style, setStyle] = useState(defaultStyle);

  const handleGenerate = () => {
    void buildPlan(episodes, style, defaultTargetDurationSec);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className="studio-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="space-y-0.5">
          <h3 className="text-[13px] font-bold text-text-primary flex items-center gap-2">
            <IconLayers size={14} className="text-gold" />
            <span>多集聚合解说 · 分镜卡片流（无时间线）</span>
          </h3>
          <p className="text-[11px] text-text-secondary">
            已选择 <span className="font-mono font-bold text-gold tabular-nums">{episodes.length}</span>{" "}
            集原片，将跨集提取高能画面并自动合成 1 条完整解说视频
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            placeholder="解说风格"
            className="h-8 w-36 rounded-lg px-2.5 text-xs"
          />
          <Button
            variant="primary"
            size="sm"
            icon={<IconSparkles size={13} />}
            loading={isBuilding}
            disabled={isBuilding || episodes.length === 0}
            onClick={handleGenerate}
          >
            {isBuilding ? "跨集分析中..." : "一键生成合集分镜"}
          </Button>
          {plan && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void compileToEdl()}
            >
              编译多源 EDL
            </Button>
          )}
        </div>
      </div>

      {plan && (
        <PlanSummaryBanner
          plan={plan}
          edlClipsCount={edl?.tracks[0]?.clips.length ?? null}
        />
      )}

      {plan && (
        <div className="space-y-3">
          {plan.cards.map((card) => (
            <StoryboardCardItem
              key={card.cardId}
              card={card}
              isUpdating={updatingCardId === card.cardId}
              onSaveText={(cardId, nextText) =>
                void updateCard(cardId, nextText)
              }
            />
          ))}
        </div>
      )}
    </div>
  );
});

function PlanSummaryBanner({
  plan,
  edlClipsCount,
}: {
  plan: CompilationPlan;
  edlClipsCount: number | null;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-gold/30 bg-gold-muted px-3.5 py-2.5 text-xs text-text-primary shadow-[var(--studio-inset-highlight)]">
      <span className="leading-relaxed">{plan.narrativeArcSummary}</span>
      {edlClipsCount !== null && (
        <span className="shrink-0 rounded-md border border-gold/40 bg-surface px-2 py-0.5 font-mono text-[10.5px] font-bold text-gold tabular-nums">
          EDL 已就绪（{edlClipsCount} 个跨集片段）
        </span>
      )}
    </div>
  );
}
