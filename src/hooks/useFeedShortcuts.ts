"use client";

import { useEffect, useRef } from "react";

export interface FeedShortcutHandlers {
  onOpenPalette: () => void;
  onFocusSearch: () => void;
  onTrack: (track: "official" | "rumor") => void;
  onRefresh: () => void;
  onToggleAutoRefresh: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

/**
 * Global feed keyboard shortcuts.
 *
 * - Ctrl/Cmd+K opens the command palette (works even while typing).
 * - `/` focuses search, `1`/`2` switch tracks, `r` refreshes, `p` pauses
 *   auto-refresh — ignored while typing in form fields or when a modifier key
 *   (other than shift) is held.
 * - Escape closes the palette if it is open (handled by the palette itself).
 */
export function useFeedShortcuts(
  handlers: FeedShortcutHandlers,
  options: { paletteOpen: boolean }
): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      const { key, ctrlKey, metaKey, altKey, shiftKey } = event;
      const isPaletteCombo =
        (ctrlKey || metaKey) && !altKey && key.toLowerCase() === "k";
      if (isPaletteCombo) {
        event.preventDefault();
        handlersRef.current.onOpenPalette();
        return;
      }

      if (options.paletteOpen) return;
      if (isEditableTarget(event.target)) return;
      if (ctrlKey || metaKey || altKey) return;

      switch (key) {
        case "/":
          event.preventDefault();
          handlersRef.current.onFocusSearch();
          break;
        case "1":
          if (shiftKey) return;
          handlersRef.current.onTrack("official");
          break;
        case "2":
          if (shiftKey) return;
          handlersRef.current.onTrack("rumor");
          break;
        case "r":
        case "R":
          if (shiftKey) return;
          handlersRef.current.onRefresh();
          break;
        case "p":
        case "P":
          if (shiftKey) return;
          handlersRef.current.onToggleAutoRefresh();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [options.paletteOpen]);
}
