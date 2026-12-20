import type { PlanLifecycleState, WorkspaceVersion } from "../types/index.ts";

export interface ChangeHistoryEntry {
  id: string;
  timestamp: string;
  source: "manual" | "generation" | "validation" | "save" | "restore";
  summary: string;
  versionNumber?: number;
  lifecycleState?: PlanLifecycleState;
}

export interface UndoRedoState<T> {
  past: readonly T[];
  present: T;
  future: readonly T[];
  maxDepth: number;
}

export function createUndoRedoState<T>(initialPresent: T, maxDepth = 30): UndoRedoState<T> {
  return {
    past: [],
    present: initialPresent,
    future: [],
    maxDepth,
  };
}

export function pushUndoRedoState<T>(state: UndoRedoState<T>, nextPresent: T): UndoRedoState<T> {
  const nextPast = [...state.past, state.present];
  const trimmedPast =
    nextPast.length > state.maxDepth ? nextPast.slice(nextPast.length - state.maxDepth) : nextPast;
  return {
    past: trimmedPast,
    present: nextPresent,
    future: [],
    maxDepth: state.maxDepth,
  };
}

export function resetUndoRedoState<T>(state: UndoRedoState<T>, nextPresent: T): UndoRedoState<T> {
  return {
    past: [],
    present: nextPresent,
    future: [],
    maxDepth: state.maxDepth,
  };
}

export function undoState<T>(state: UndoRedoState<T>): UndoRedoState<T> {
  if (state.past.length === 0) {
    return state;
  }
  const previous = state.past[state.past.length - 1]!;
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    maxDepth: state.maxDepth,
  };
}

export function redoState<T>(state: UndoRedoState<T>): UndoRedoState<T> {
  if (state.future.length === 0) {
    return state;
  }
  const next = state.future[0]!;
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    maxDepth: state.maxDepth,
  };
}

export function formatVersionHistoryEntries(
  versions: readonly WorkspaceVersion[]
): ChangeHistoryEntry[] {
  return [...versions]
    .sort((a, b) => b.versionNumber - a.versionNumber)
    .map((ver) => ({
      id: ver.id,
      timestamp: ver.createdAt.slice(0, 19).replace("T", " "),
      source: ver.schedule ? "generation" : ver.validationReport ? "validation" : "save",
      summary: ver.changeSummary || `Saved version v${ver.versionNumber}`,
      versionNumber: ver.versionNumber,
      lifecycleState: ver.lifecycleState,
    }));
}
