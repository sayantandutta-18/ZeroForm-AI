"use client";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { getLifecycleBadgeVariant } from "@/lib/dashboard";
import type { ChangeHistoryEntry } from "@/lib/history-stack";

interface UndoRedoAndHistoryPanelProps {
  undoCount: number;
  redoCount: number;
  onUndo: () => void;
  onRedo: () => void;
  sessionHistory: readonly ChangeHistoryEntry[];
  persistedVersions: readonly ChangeHistoryEntry[];
  currentVersion: number;
  isRestoring?: boolean;
  onRestoreVersion?: (versionNumber: number) => void;
}

export function UndoRedoAndHistoryPanel({
  undoCount,
  redoCount,
  onUndo,
  onRedo,
  sessionHistory,
  persistedVersions,
  currentVersion,
  isRestoring = false,
  onRestoreVersion,
}: UndoRedoAndHistoryPanelProps) {
  const combinedCount = sessionHistory.length + persistedVersions.length;

  return (
    <Card aria-label="Undo redo and change history">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Revision Control
            </p>
            <CardTitle className="mt-1">Undo, Redo & Change History</CardTitle>
          </div>
          <Badge variant="neutral">{combinedCount} Events</Badge>
        </div>
        <CardDescription>
          Recover from accidental manual edits or restore a prior persisted workspace snapshot.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={undoCount === 0}
            onClick={onUndo}
          >
            Undo ({undoCount})
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={redoCount === 0}
            onClick={onRedo}
          >
            Redo ({redoCount})
          </Button>
        </div>

        {sessionHistory.length > 0 ? (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Session Activity
            </h4>
            <ul className="space-y-1.5">
              {sessionHistory.slice(0, 6).map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs"
                >
                  <span className="font-medium text-ink">{entry.summary}</span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="info">{entry.source}</Badge>
                    <span className="font-mono text-[11px] text-ink-muted">{entry.timestamp}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {persistedVersions.length > 0 ? (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Saved Version History
            </h4>
            <ul className="space-y-1.5">
              {persistedVersions.slice(0, 8).map((ver) => {
                const isCurrent = ver.versionNumber === currentVersion;
                return (
                  <li
                    key={ver.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-muted/50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        v{ver.versionNumber} — {ver.summary}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted">{ver.timestamp}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {ver.lifecycleState ? (
                        <Badge variant={getLifecycleBadgeVariant(ver.lifecycleState)}>
                          {ver.lifecycleState}
                        </Badge>
                      ) : null}
                      {isCurrent ? (
                        <Badge variant="success">Current</Badge>
                      ) : onRestoreVersion && ver.versionNumber ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          loading={isRestoring}
                          onClick={() => onRestoreVersion(ver.versionNumber!)}
                        >
                          Restore
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
