import { useCallback, useState } from "react";
import {
  compilationIpc,
  type CompilationPlan,
  type EdlArtifact,
  type EpisodeShotRef,
  type EpisodeSource,
} from "@soli-lume/ipc";
import { toast } from "sonner";

export function useCompilationWorkflow() {
  const [plan, setPlan] = useState<CompilationPlan | null>(null);
  const [edl, setEdl] = useState<EdlArtifact | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [updatingCardId, setUpdatingCardId] = useState<string | null>(null);

  const buildPlan = useCallback(
    async (
      episodes: EpisodeSource[],
      style: string,
      targetDurationSec: number,
    ) => {
      if (episodes.length === 0) {
        toast.warning("请至少选择 1 集原片视频");
        return null;
      }
      setIsBuilding(true);
      try {
        const result = await compilationIpc.buildPlan(
          episodes,
          style,
          targetDurationSec,
        );
        setPlan(result);
        setEdl(null);
        toast.success(`已生成 ${result.cards.length} 张跨集解说分镜卡片`);
        return result;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        toast.error(`生成多集解说方案失败: ${msg}`);
        return null;
      } finally {
        setIsBuilding(false);
      }
    },
    [],
  );

  const updateCard = useCallback(
    async (
      cardId: string,
      narrationText?: string | null,
      shotRefs?: EpisodeShotRef[] | null,
    ) => {
      setUpdatingCardId(cardId);
      try {
        const updated = await compilationIpc.updateCard(
          cardId,
          narrationText ?? null,
          shotRefs ?? null,
        );
        if (updated) {
          setPlan(updated);
          toast.success("已局部重算该分镜卡片与画面时长对齐");
        }
        return updated;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        toast.error(`更新分镜卡片失败: ${msg}`);
        return null;
      } finally {
        setUpdatingCardId(null);
      }
    },
    [],
  );

  const compileToEdl = useCallback(async () => {
    try {
      const compiled = await compilationIpc.toEdl();
      if (compiled) {
        setEdl(compiled);
        toast.success(
          `已编译多源声明式 EDL（${compiled.tracks[0]?.clips.length ?? 0} 个跨集片段）`,
        );
      }
      return compiled;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`编译 EDL 失败: ${msg}`);
      return null;
    }
  }, []);

  return {
    plan,
    edl,
    isBuilding,
    updatingCardId,
    buildPlan,
    updateCard,
    compileToEdl,
  };
}
