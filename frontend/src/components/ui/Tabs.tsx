"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem {
  id: string;
  label: string;
  content: ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: readonly TabItem[];
  defaultTabId?: string;
  ariaLabel?: string;
}

export function Tabs({ items, defaultTabId, ariaLabel = "Sections" }: TabsProps) {
  const baseId = useId();
  const firstEnabled = items.find((item) => !item.disabled)?.id ?? items[0]?.id ?? "";
  const [activeId, setActiveId] = useState<string>(defaultTabId ?? firstEnabled);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function moveFocus(currentIndex: number, direction: 1 | -1 | "home" | "end") {
    if (items.length === 0) {
      return;
    }
    const enabledIndices = items
      .map((item, idx) => (!item.disabled ? idx : -1))
      .filter((idx) => idx !== -1);
    if (enabledIndices.length === 0) {
      return;
    }

    let nextIndex = enabledIndices[0] ?? 0;
    if (direction === "home") {
      nextIndex = enabledIndices[0] ?? 0;
    } else if (direction === "end") {
      nextIndex = enabledIndices[enabledIndices.length - 1] ?? 0;
    } else {
      const pos = enabledIndices.indexOf(currentIndex);
      const nextPos = (pos + direction + enabledIndices.length) % enabledIndices.length;
      nextIndex = enabledIndices[nextPos] ?? 0;
    }

    const nextItem = items[nextIndex];
    if (nextItem) {
      setActiveId(nextItem.id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      moveFocus(index, 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveFocus(index, -1);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveFocus(index, "home");
    } else if (event.key === "End") {
      event.preventDefault();
      moveFocus(index, "end");
    }
  }

  const activeTab = items.find((item) => item.id === activeId) ?? items[0];

  return (
    <div className="space-y-3">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex flex-wrap gap-1 border-b border-border-subtle pb-2"
      >
        {items.map((item, index) => {
          const isSelected = item.id === activeTab?.id;
          const tabDomId = `${baseId}-tab-${item.id}`;
          const panelDomId = `${baseId}-panel-${item.id}`;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={tabDomId}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={panelDomId}
              tabIndex={isSelected ? 0 : -1}
              disabled={item.disabled}
              onClick={() => setActiveId(item.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                isSelected
                  ? "bg-accent text-white shadow-sm"
                  : "text-ink-secondary hover:bg-surface-muted hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {activeTab ? (
        <div
          id={`${baseId}-panel-${activeTab.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeTab.id}`}
          tabIndex={0}
          className="rounded-lg border border-border-subtle bg-surface-muted/40 p-4 text-sm text-ink"
        >
          {activeTab.content}
        </div>
      ) : null}
    </div>
  );
}
