"use client";

import { useEffect, useRef } from "react";

export interface FeedShortcutHandlers {
  onOpenPalette: () => void;
  onFocusSearch: () => void;
  onTrack: (track: "official" | "rumor") => void;
  onRefresh: () => void;
  onToggleAutoRefresh: () => void;
}

export type FeedShortcutAction =
  | "focusSearch"
  | "trackOfficial"
  | "trackRumor"
  | "refresh"
  | "toggleAutoRefresh";

export interface FeedShortcutOptions {
  paletteOpen: boolean;
  /** Actions disabled declaratively in addition to Meta+<key> runtime toggles. */
  disabledActions?: readonly FeedShortcutAction[];
  /** Custom single-key bindings overriding the defaults (`/`, `1`, `2`, `r`, `p`). */
  keyMap?: Partial<Record<FeedShortcutAction, string>>;
}

const DEFAULT_SHORTCUT_KEYS: Record<FeedShortcutAction, string> = {
  focusSearch: "/",
  trackOfficial: "1",
  trackRumor: "2",
  refresh: "r",
  toggleAutoRefresh: "p",
};

const SHORTCUT_ACTIONS: readonly FeedShortcutAction[] = [
  "focusSearch",
  "trackOfficial",
  "trackRumor",
  "refresh",
  "toggleAutoRefresh",
];

function isEditableNode(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;
  const el = node as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  };
  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === "function") {
    const role = el.getAttribute("role");
    if (
      role &&
      role
        .toLowerCase()
        .split(/\s+/)
        .some((token) => token === "combobox" || token === "textbox")
    ) {
      return true;
    }
    const contentEditable = el.getAttribute("contenteditable");
    if (
      contentEditable === "" ||
      contentEditable === "true" ||
      contentEditable === "plaintext-only"
    ) {
      return true;
    }
  }
  return false;
}

function isEditableTarget(target: EventTarget | null): boolean {
  let current: unknown = target;
  while (current && typeof current === "object") {
    if (isEditableNode(current)) return true;
    const node = current as {
      nodeType?: number;
      parentElement?: unknown;
      parentNode?: unknown;
      host?: unknown;
    };
    if (node.nodeType === 9) return false;
    if (node.parentElement) {
      current = node.parentElement;
      continue;
    }
    if (node.host) {
      current = node.host;
      continue;
    }
    const parent = node.parentNode as
      | { nodeType?: number; host?: unknown }
      | null
      | undefined;
    if (parent && parent.nodeType === 11 && parent.host) {
      current = parent.host;
      continue;
    }
    current = parent ?? null;
  }
  return false;
}

function isEditableEventTarget(event: KeyboardEvent): boolean {
  if (typeof event.composedPath === "function") {
    const path = event.composedPath();
    if (path.some((node) => isEditableTarget(node))) return true;
  }
  return isEditableTarget(event.target);
}

function resolveBindings(
  keyMap?: Partial<Record<FeedShortcutAction, string>>
): Array<{ action: FeedShortcutAction; key: string }> {
  const bindings: Array<{ action: FeedShortcutAction; key: string }> = [];
  for (const action of SHORTCUT_ACTIONS) {
    const configured = keyMap?.[action];
    const key =
      typeof configured === "string" && configured.length > 0
        ? configured
        : DEFAULT_SHORTCUT_KEYS[action];
    bindings.push({ action, key });
  }
  return bindings;
}

/**
 * Global feed keyboard shortcuts.
 *
 * - Ctrl/Cmd+K opens the command palette (works even while typing).
 * - `/` focuses search, `1`/`2` switch tracks, `r` refreshes, `p` pauses
 *   auto-refresh — ignored while typing in form fields/editable roles or when
 *   a modifier key (other than shift) is held. Meta+<key> toggles a single-key
 *   action off/on at runtime; `options.keyMap` and `options.disabledActions`
 *   provide declarative remapping and disabling.
 * - Escape closes the palette if it is open (handled by the palette itself).
 */
export function useFeedShortcuts(
  handlers: FeedShortcutHandlers,
  options: FeedShortcutOptions
): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const disabledActionsRef = useRef<Set<FeedShortcutAction>>(new Set());

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented) return;

      const { key, ctrlKey, metaKey, altKey, shiftKey } = event;
      const isPaletteCombo =
        (ctrlKey || metaKey) && !altKey && key.toLowerCase() === "k";
      if (isPaletteCombo) {
        event.preventDefault();
        handlersRef.current.onOpenPalette();
        return;
      }

      const currentOptions = optionsRef.current;
      const bindings = resolveBindings(currentOptions.keyMap);

      if (metaKey && !ctrlKey && !altKey && !shiftKey) {
        const match = bindings.find(
          (binding) => binding.key.toLowerCase() === key.toLowerCase()
        );
        if (match) {
          event.preventDefault();
          const disabled = disabledActionsRef.current;
          if (disabled.has(match.action)) disabled.delete(match.action);
          else disabled.add(match.action);
        }
        return;
      }

      if (currentOptions.paletteOpen) return;
      if (ctrlKey || altKey || shiftKey) return;
      if (isEditableEventTarget(event)) return;

      const match = bindings.find(
        (binding) => binding.key.toLowerCase() === key.toLowerCase()
      );
      if (!match) return;
      if (
        disabledActionsRef.current.has(match.action) ||
        currentOptions.disabledActions?.includes(match.action)
      ) {
        return;
      }

      event.preventDefault();
      switch (match.action) {
        case "focusSearch":
          handlersRef.current.onFocusSearch();
          break;
        case "trackOfficial":
          handlersRef.current.onTrack("official");
          break;
        case "trackRumor":
          handlersRef.current.onTrack("rumor");
          break;
        case "refresh":
          handlersRef.current.onRefresh();
          break;
        case "toggleAutoRefresh":
          handlersRef.current.onToggleAutoRefresh();
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
