"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export interface DropdownMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}

export interface DropdownMenuProps {
  label: string;
  items: readonly DropdownMenuItem[];
}

export function DropdownMenu({ label, items }: DropdownMenuProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const firstEnabledIndex = items.findIndex((item) => !item.disabled);
    if (firstEnabledIndex >= 0) {
      itemRefs.current[firstEnabledIndex]?.focus();
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open, items]);

  function moveFocus(currentIndex: number, delta: 1 | -1) {
    const enabled = items
      .map((item, idx) => (!item.disabled ? idx : -1))
      .filter((idx) => idx !== -1);
    if (enabled.length === 0) {
      return;
    }
    const currentPos = enabled.indexOf(currentIndex);
    const nextPos = (currentPos + delta + enabled.length) % enabled.length;
    const targetIdx = enabled[nextPos];
    if (targetIdx !== undefined) {
      itemRefs.current[targetIdx]?.focus();
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus(index, 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(index, -1);
    }
  }

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted"
      >
        <span>{label}</span>
        <span aria-hidden="true" className="text-xs text-ink-muted">
          ▾
        </span>
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          className="absolute left-0 z-40 mt-1.5 min-w-48 rounded-lg border border-border-subtle bg-surface p-1.5 shadow-lg"
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onKeyDown={(event) => handleMenuKeyDown(event, index)}
              onClick={() => {
                item.onSelect();
                setOpen(false);
                triggerRef.current?.focus();
              }}
              className="flex w-full items-center rounded-md px-3 py-2 text-left text-sm text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
