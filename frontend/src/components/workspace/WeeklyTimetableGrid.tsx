"use client";

import { Badge } from "@/components/ui";
import { buildWeeklyTimetableGrid, type TimetableGridEntry } from "@/lib/timetable-grid";
import type { TimeSlot } from "@/types";

interface WeeklyTimetableGridProps {
  caption: string;
  timeSlots: readonly TimeSlot[];
  entries: readonly TimetableGridEntry[];
}

export function WeeklyTimetableGrid({ caption, timeSlots, entries }: WeeklyTimetableGridProps) {
  const grid = buildWeeklyTimetableGrid(timeSlots, entries);

  if (grid.rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border-strong bg-surface-muted/60 p-4 text-xs text-ink-secondary">
        No time slots configured to render the weekly timetable grid.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border-subtle">
      <table className="min-w-full border-collapse text-left text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border-subtle bg-surface-muted text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
          <tr>
            <th scope="col" className="w-28 px-3 py-2.5">
              Time
            </th>
            {grid.days.map((day) => (
              <th key={day} scope="col" className="min-w-[140px] px-3 py-2.5">
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle bg-surface">
          {grid.rows.map((row) => (
            <tr key={row.timeWindow}>
              <th
                scope="row"
                className="whitespace-nowrap bg-surface-muted/40 px-3 py-2.5 font-mono text-[11px] font-semibold text-ink-secondary"
              >
                {row.timeWindow}
              </th>
              {grid.days.map((day) => {
                const cellEntries = row.cellsByDay[day] ?? [];
                return (
                  <td key={day} className="align-top px-2.5 py-2">
                    {cellEntries.length === 0 ? (
                      <span className="text-[11px] text-ink-muted">—</span>
                    ) : (
                      <div className="space-y-1.5">
                        {cellEntries.map((item) => (
                          <div
                            key={item.id}
                            className={`rounded-lg border p-2 ${
                              item.hasConflict
                                ? "border-danger bg-danger-bg/40"
                                : "border-border-subtle bg-canvas"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-semibold text-ink">{item.title}</span>
                              {item.isLocked ? <Badge variant="accent">Locked</Badge> : null}
                            </div>
                            <p className="mt-0.5 text-[11px] text-ink-secondary">{item.subtitle}</p>
                            {item.badge ? (
                              <Badge
                                variant={item.hasConflict ? "danger" : "neutral"}
                                className="mt-1"
                              >
                                {item.badge}
                              </Badge>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
