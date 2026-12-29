"use client";

import { useEffect, useMemo, useRef, useState, useId } from "react";
import { createPortal } from "react-dom";
import { Command, X } from "lucide-react";
import { getFocusTrapTarget, isolateModalSiblings } from "@/lib/modalFocus";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { IconButton, cn } from "./ui";

export interface CommandAction {
  id: string;
  label: string;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  dict: Dictionary;
  actions: CommandAction[];
  onClose: () => void;
}

/**
 * Lightweight command palette rendered in a portal with the same focus trap
 * and sibling isolation as SourcesModal. Filters actions by substring and
 * supports ArrowUp/ArrowDown/Enter/Escape.
 */
export function CommandPalette({ dict, actions, onClose }: CommandPaletteProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const keyboardNavRef = useRef(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const idPrefix = useId();
  const listboxId = `${idPrefix}-listbox`;
  const optionId = (action: CommandAction) => `${idPrefix}-option-${action.id}`;

  const runAfterClose = (run: () => void) => {
    onCloseRef.current();
    if (typeof queueMicrotask === "function") {
      queueMicrotask(run);
    } else {
      run();
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (action) =>
        action.label.toLowerCase().includes(q) ||
        (action.hint?.toLowerCase().includes(q) ?? false)
    );
  }, [actions, query]);

  useEffect(() => {
    keyboardNavRef.current = false;
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const activeAction = filtered[activeIndex];
    if (!activeAction) return;
    const active = document.getElementById(`${idPrefix}-option-${activeAction.id}`);
    if (active && typeof active.scrollIntoView === "function") {
      active.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, filtered, idPrefix]);

  useEffect(() => {
    const modal = panelRef.current;
    if (!modal) return undefined;
    const previous =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const restoreSiblings = isolateModalSiblings(modal, document.body);
    inputRef.current?.focus();

    const getFocusable = () =>
      Array.from(
        modal.querySelectorAll<HTMLElement>(
          'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === "Tab") {
        const focusable = getFocusable();
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const active = document.activeElement;
        const activeIndexInModal = focusable.indexOf(active as HTMLElement);
        const target = getFocusTrapTarget(
          modal.contains(active) ? activeIndexInModal : event.shiftKey ? 0 : focusable.length - 1,
          focusable.length,
          event.shiftKey
        );
        if (target !== null) {
          event.preventDefault();
          focusable[target].focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreSiblings();
      if (
        previous &&
        (typeof previous.isConnected !== "boolean" || previous.isConnected)
      ) {
        previous.focus();
      }
    };
    // Keep the focus-restore target captured once on mount; onClose is volatile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (typeof document === "undefined") return null;

  const activeAction = filtered[activeIndex];

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-overlay p-4 pt-[10vh] backdrop-blur-sm sm:pt-[12vh]"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={dict.commands.paletteTitle}
        tabIndex={-1}
        className="surface-modal w-full max-w-xl overflow-hidden rounded-xl shadow-raised"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Command aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-subtle" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                keyboardNavRef.current = true;
                setActiveIndex((index) =>
                  filtered.length === 0 ? 0 : (index + 1) % filtered.length
                );
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                keyboardNavRef.current = true;
                setActiveIndex((index) =>
                  filtered.length === 0
                    ? 0
                    : (index - 1 + filtered.length) % filtered.length
                );
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (activeAction) {
                  event.stopPropagation();
                  runAfterClose(activeAction.run);
                }
              }
            }}
            role="combobox"
            aria-autocomplete="list"
            aria-controls={filtered.length > 0 ? listboxId : undefined}
            aria-expanded={filtered.length > 0}
            aria-activedescendant={activeAction ? optionId(activeAction) : undefined}
            aria-label={dict.commands.placeholder}
            placeholder={dict.commands.placeholder}
            className="h-12 min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-subtle"
          />
          <IconButton onClick={onClose} aria-label={dict.aria.close}>
            <X aria-hidden="true" className="h-4 w-4" />
          </IconButton>
        </div>

        {filtered.length === 0 ? (
          <p role="status" className="px-4 py-6 text-center text-sm text-ink-subtle">
            {dict.commands.empty}
          </p>
        ) : (
          <ul
            role="listbox"
            id={listboxId}
            aria-label={dict.commands.paletteTitle}
            onMouseMove={() => {
              keyboardNavRef.current = false;
            }}
            className="max-h-96 overflow-y-auto p-2"
          >
            {filtered.map((action, index) => (
              <li key={action.id}>
                <button
                  type="button"
                  role="option"
                  id={optionId(action)}
                  aria-selected={index === activeIndex}
                  onMouseEnter={() => {
                    if (!keyboardNavRef.current) setActiveIndex(index);
                  }}
                  onClick={() => runAfterClose(action.run)}
                  className={cn(
                    "flex min-h-12 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors sm:min-h-11",
                    index === activeIndex
                      ? "bg-tone-info-bg text-ink"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <span className="font-medium">{action.label}</span>
                  {action.hint ? (
                    <span className="font-mono text-xs text-ink-subtle">
                      {action.hint}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between border-t border-line px-4 py-2 text-xs text-ink-subtle">
          <span>{dict.commands.navigateHint}</span>
          <span>{dict.commands.closeHint}</span>
        </div>
      </div>
    </div>,
    document.body
  );
}
