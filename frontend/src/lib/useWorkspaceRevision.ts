"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { restoreWorkspaceVersionAction } from "@/app/workspace/actions";
import {
  createUndoRedoState,
  formatVersionHistoryEntries,
  pushUndoRedoState,
  redoState,
  resetUndoRedoState,
  undoState,
  type ChangeHistoryEntry,
  type UndoRedoState,
} from "@/lib/history-stack";
import type { WorkspaceVersion } from "@/types";

export function useWorkspaceRevision<T>(options: {
  workspaceId: string;
  initialPresent: T;
  initialVersions: readonly WorkspaceVersion[];
  currentVersion: number;
  onVersionBump: (nextVersion: number) => void;
  onNotify: (title: string, variant?: "info" | "success" | "warning" | "danger") => void;
}) {
  const router = useRouter();
  const [historyState, setHistoryState] = useState<UndoRedoState<T>>(() =>
    createUndoRedoState(options.initialPresent)
  );
  const [sessionHistory, setSessionHistory] = useState<ChangeHistoryEntry[]>([]);
  const [isRestoring, setIsRestoring] = useState(false);

  const persistedVersions = formatVersionHistoryEntries(options.initialVersions);

  function appendSessionEvent(
    source: ChangeHistoryEntry["source"],
    summary: string,
    versionNumber?: number
  ) {
    const entry: ChangeHistoryEntry = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      source,
      summary,
      versionNumber,
    };
    setSessionHistory((prev) => [entry, ...prev].slice(0, 20));
  }

  function commitEdit(nextPresent: T, summary: string) {
    setHistoryState((prev) => pushUndoRedoState(prev, nextPresent));
    appendSessionEvent("manual", summary);
  }

  function resetWithFreshState(nextPresent: T) {
    setHistoryState((prev) => resetUndoRedoState(prev, nextPresent));
  }

  function undo() {
    setHistoryState((prev) => {
      if (prev.past.length === 0) return prev;
      return undoState(prev);
    });
    appendSessionEvent("manual", "Undid previous edit");
  }

  function redo() {
    setHistoryState((prev) => {
      if (prev.future.length === 0) return prev;
      return redoState(prev);
    });
    appendSessionEvent("manual", "Redid edit");
  }

  async function restoreVersion(targetVersionNumber: number) {
    setIsRestoring(true);
    const res = await restoreWorkspaceVersionAction({
      workspaceId: options.workspaceId,
      expectedVersion: options.currentVersion,
      targetVersionNumber,
    });
    setIsRestoring(false);

    if (!res.ok) {
      options.onNotify(res.message, "danger");
      return;
    }

    options.onVersionBump(res.currentVersion);
    appendSessionEvent("restore", `Restored snapshot v${targetVersionNumber}`, res.currentVersion);
    options.onNotify(`Restored v${targetVersionNumber} as v${res.currentVersion}.`, "success");
    router.refresh();
  }

  return {
    present: historyState.present,
    undoCount: historyState.past.length,
    redoCount: historyState.future.length,
    sessionHistory,
    persistedVersions,
    isRestoring,
    commitEdit,
    resetWithFreshState,
    appendSessionEvent,
    undo,
    redo,
    restoreVersion,
  };
}
