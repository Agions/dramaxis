/**
 * soli-lume v1.4.0 · 当前项目生命周期 Hook
 *
 * 后端命令:
 * - open(path)    → projectIpc.load(path)      → ProjectRecord + hydrateFromProject
 * - save()        → projectIpc.save(currentPath, current)
 * - saveAs(path)  → projectIpc.save(newPath, current)
 * - close()       → 清空 store + pauseWorkflow
 */

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { agentIpc, projectIpc, type Project, type ProjectRecord } from "@soli-lume/ipc";
import { useProjectStore, useWorkshopStore } from "@soli-lume/core";

const QUERY_KEYS_CURRENT_PROJECT = [["current-project"]] as const;

export interface UseProjectReturn {
  project: Project | null;
  currentPath: string | null;
  hasProject: boolean;

  createBlank: () => Promise<ProjectRecord>;
  open: (path: string) => Promise<void>;
  save: () => Promise<void>;
  saveAs: (path: string) => Promise<void>;
  rename: (nextName: string) => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  close: () => Promise<void>;

  loading: boolean;
  error: unknown;
}

export function useProject(): UseProjectReturn {
  const qc = useQueryClient();
  const current = useProjectStore((s) => s.current);
  const currentPath = useProjectStore((s) => s.currentPath);
  const setCurrentRecord = useProjectStore((s) => s.setCurrentRecord);
  const setCurrent = useProjectStore((s) => s.setCurrent);
  const setCurrentPath = useProjectStore((s) => s.setCurrentPath);
  const clear = useProjectStore((s) => s.clear);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const syncCurrentToCache = useCallback(
    (project: Project, path?: string) => {
      const rec = { path: path ?? currentPath ?? "", project };
      qc.setQueryData(["current-project"], rec);
      void qc.invalidateQueries({ queryKey: ["recent-projects"] });
    },
    [qc, currentPath],
  );

  const createBlank = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rec = await projectIpc.createBlank();
      setCurrentRecord(rec.path, rec.project);
      useWorkshopStore.getState()?.hydrateFromProject?.(rec.project);
      syncCurrentToCache(rec.project, rec.path);
      return rec;
    } catch (e) {
      setError(e);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [setCurrentRecord, syncCurrentToCache]);

  const open = useCallback(
    async (path: string) => {
      setLoading(true);
      setError(null);
      try {
        const rec = await projectIpc.load(path);
        setCurrentRecord(rec.path, rec.project);
        useWorkshopStore.getState()?.hydrateFromProject?.(rec.project);
        syncCurrentToCache(rec.project, rec.path);
      } catch (e) {
        setError(e);
        throw e;
      } finally {
        setLoading(false);
      }
    },
    [setCurrentRecord, syncCurrentToCache],
  );

  const save = useCallback(async () => {
    if (!current) {
      const e = new Error("没有打开的项目");
      setError(e);
      throw e;
    }
    if (!currentPath) {
      const e = new Error("项目未保存到磁盘,无法直接 save,请改用 saveAs");
      setError(e);
      throw e;
    }
    setLoading(true);
    setError(null);
    try {
      const workshopSnapshot =
        useWorkshopStore.getState?.()?.toWorkshopPersistedState?.();
      const payload: Project = workshopSnapshot
        ? {
            ...current,
            settings: {
              ...current.settings,
              workshop: workshopSnapshot,
            },
          }
        : current;
      await projectIpc.save(currentPath, payload);
      const fresh: Project = {
        ...payload,
        updated_at: new Date().toISOString(),
      };
      setCurrent(fresh);
      syncCurrentToCache(fresh);
    } catch (e) {
      setError(e);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [current, currentPath, setCurrent, syncCurrentToCache]);

  const saveAs = useCallback(
    async (path: string) => {
      if (!current) {
        const e = new Error("没有打开的项目");
        setError(e);
        throw e;
      }
      setLoading(true);
      setError(null);
      try {
        await projectIpc.save(path, current);
        setCurrentPath(path);
        syncCurrentToCache(current, path);
      } catch (e) {
        setError(e);
        throw e;
      } finally {
        setLoading(false);
      }
    },
    [current, setCurrentPath, syncCurrentToCache],
  );

  const rename = useCallback(
    async (nextName: string) => {
      const trimmed = nextName.trim();
      if (!trimmed) return;
      const cached = qc.getQueryData<ProjectRecord>(["current-project"]);
      const active = current ?? cached?.project;
      const activePath = currentPath ?? cached?.path;
      if (!active) {
        const rec = await createBlank();
        const updated: Project = {
          ...rec.project,
          name: trimmed,
          updated_at: new Date().toISOString(),
        };
        setCurrent(updated);
        syncCurrentToCache(updated, rec.path);
        await projectIpc.save(rec.path, updated);
        return;
      }
      if (active.name === trimmed) return;
      const updated: Project = {
        ...active,
        name: trimmed,
        updated_at: new Date().toISOString(),
      };
      setCurrent(updated);
      syncCurrentToCache(updated, activePath);
      if (activePath) {
        await projectIpc.save(activePath, updated);
      }
    },
    [createBlank, current, currentPath, qc, setCurrent, syncCurrentToCache],
  );

  const undo = useCallback(async () => {
    if (!currentPath || !current) return;
    setLoading(true);
    setError(null);
    try {
      const restored = await projectIpc.undo(currentPath, current.id);
      if (restored) {
        setCurrent(restored);
        useWorkshopStore.getState()?.hydrateFromProject?.(restored);
        syncCurrentToCache(restored, currentPath);
      }
    } catch (e) {
      setError(e);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [currentPath, current, setCurrent, syncCurrentToCache]);

  const redo = useCallback(async () => {
    if (!currentPath || !current) return;
    setLoading(true);
    setError(null);
    try {
      const restored = await projectIpc.redo(currentPath, current.id);
      if (restored) {
        setCurrent(restored);
        useWorkshopStore.getState()?.hydrateFromProject?.(restored);
        syncCurrentToCache(restored, currentPath);
      }
    } catch (e) {
      setError(e);
      throw e;
    } finally {
      setLoading(false);
    }
  }, [currentPath, current, setCurrent, syncCurrentToCache]);

  const close = useCallback(async () => {
    clear();
    useWorkshopStore.getState()?.resetProjectState?.();
    for (const key of QUERY_KEYS_CURRENT_PROJECT) {
      qc.removeQueries({ queryKey: key });
    }
    try {
      await agentIpc.pauseWorkflow();
    } catch {
      /* 关闭项目时停止后台智能体（idle 时忽略错误） */
    }
  }, [clear, qc]);

  return {
    project: current,
    currentPath,
    hasProject: current !== null,
    createBlank,
    open,
    save,
    saveAs,
    rename,
    undo,
    redo,
    close,
    loading,
    error,
  };
}
