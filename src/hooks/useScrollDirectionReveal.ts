"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

export type ScrollDirection = "up" | "down" | "none";

export interface ChromeScrollState {
  visible: boolean;
  elevated: boolean;
  lastY: number;
  anchorY: number;
  direction: ScrollDirection;
}

export interface ScrollRevealOptions {
  /** Scroll positions at or above this offset always show the top chrome. */
  topThreshold?: number;
  /** Minimum downward distance from reversal anchor before hiding. */
  hideDelta?: number;
  /** Minimum upward distance from reversal anchor before revealing. */
  showDelta?: number;
  /** Offset after which the revealed sticky chrome gets an elevation shadow. */
  elevateThreshold?: number;
  /** Prevent upward scroll from revealing hidden chrome (e.g. during keyboard focus navigation). */
  suppressUpwardReveal?: boolean;
}

export const INITIAL_CHROME_SCROLL_STATE: ChromeScrollState = {
  visible: true,
  elevated: false,
  lastY: 0,
  anchorY: 0,
  direction: "none",
};

const FOCUS_SCROLL_SUPPRESSION_MS = 600;
const MANUAL_SCROLL_KEYS = new Set(["ArrowUp", "PageUp", "Home"]);

function isTargetInsideChrome(
  target: EventTarget | null,
  chromeEl: HTMLElement | null
): boolean {
  if (!target || typeof target !== "object") return false;
  if (chromeEl && "nodeType" in target) {
    return chromeEl.contains(target as Node);
  }
  const maybeEl = target as { closest?: (selector: string) => Element | null };
  return typeof maybeEl.closest === "function"
    ? maybeEl.closest(".top-chrome") !== null
    : false;
}

function isFocusVisibleTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") return false;
  const maybeEl = target as { matches?: (selector: string) => boolean };
  if (typeof maybeEl.matches !== "function") return false;
  try {
    return maybeEl.matches(":focus-visible");
  } catch {
    return false;
  }
}

/**
 * Pure state reducer for headroom-style top navigation chrome:
 * - Always visible near the top of the page.
 * - Hides after deliberate downward scrolling past `topThreshold`.
 * - Reveals immediately after deliberate upward scrolling from any depth,
 *   unless `suppressUpwardReveal` is active (e.g. keyboard focus scrolling).
 * - Ignores sub-threshold jitter and clamps negative rubber-band offsets.
 */
export function resolveChromeVisibility(
  state: ChromeScrollState,
  rawScrollY: number,
  options: ScrollRevealOptions = {}
): ChromeScrollState {
  const topThreshold = options.topThreshold ?? 120;
  const hideDelta = options.hideDelta ?? 12;
  const showDelta = options.showDelta ?? 10;
  const elevateThreshold = options.elevateThreshold ?? 4;

  const y = Math.max(0, rawScrollY);
  const elevated = y > elevateThreshold;

  if (y <= topThreshold) {
    return {
      visible: true,
      elevated,
      lastY: y,
      anchorY: y,
      direction: "none",
    };
  }

  if (y === state.lastY) {
    return { ...state, elevated };
  }

  const direction: ScrollDirection = y > state.lastY ? "down" : "up";
  const anchorY = direction !== state.direction ? state.lastY : state.anchorY;
  let visible = state.visible;

  if (direction === "down" && y - anchorY >= hideDelta) {
    visible = false;
    return { visible, elevated, lastY: y, anchorY: y, direction };
  }

  if (direction === "up" && anchorY - y >= showDelta) {
    if (options.suppressUpwardReveal) {
      return { visible, elevated, lastY: y, anchorY: y, direction };
    }
    visible = true;
    return { visible, elevated, lastY: y, anchorY: y, direction };
  }

  return { visible, elevated, lastY: y, anchorY, direction };
}

export function useScrollDirectionReveal({
  pinned = false,
  chromeRef,
}: {
  /** Force the chrome visible (e.g. while a dialog is open or focus is inside). */
  pinned?: boolean;
  /** Optional ref to the sticky chrome container used to distinguish internal vs external focus. */
  chromeRef?: RefObject<HTMLElement | null>;
} = {}): { visible: boolean; elevated: boolean } {
  const scrollStateRef = useRef<ChromeScrollState>(INITIAL_CHROME_SCROLL_STATE);
  const chromeRefRef = useRef(chromeRef);
  chromeRefRef.current = chromeRef;

  const [chromeState, setChromeState] = useState<{
    visible: boolean;
    elevated: boolean;
  }>({
    visible: INITIAL_CHROME_SCROLL_STATE.visible,
    elevated: INITIAL_CHROME_SCROLL_STATE.elevated,
  });

  useEffect(() => {
    let rafId: number | null = null;
    let suppressRevealUntil = 0;
    let lastKeyboardNavAt = 0;
    let lastPointerAt = 0;

    const armFocusSuppression = () => {
      suppressRevealUntil = Date.now() + FOCUS_SCROLL_SUPPRESSION_MS;
    };

    const clearFocusSuppression = () => {
      suppressRevealUntil = 0;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab") {
        lastKeyboardNavAt = Date.now();
        armFocusSuppression();
      } else if (MANUAL_SCROLL_KEYS.has(event.key)) {
        clearFocusSuppression();
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      const chromeEl = chromeRefRef.current?.current ?? null;
      if (isTargetInsideChrome(target, chromeEl)) {
        clearFocusSuppression();
        return;
      }

      const now = Date.now();
      const keyboardDriven =
        (lastKeyboardNavAt > 0 &&
          lastKeyboardNavAt >= lastPointerAt &&
          now - lastKeyboardNavAt <= FOCUS_SCROLL_SUPPRESSION_MS) ||
        isFocusVisibleTarget(target);

      if (keyboardDriven) {
        armFocusSuppression();
      }
    };

    const onPointerOrWheel = () => {
      lastPointerAt = Date.now();
      clearFocusSuppression();
    };

    const update = () => {
      rafId = null;
      const scrollY = window.scrollY ?? window.pageYOffset ?? 0;
      const prev = scrollStateRef.current;
      const suppressUpwardReveal = Date.now() < suppressRevealUntil;
      const next = resolveChromeVisibility(prev, scrollY, {
        suppressUpwardReveal,
      });
      scrollStateRef.current = next;
      if (prev.visible !== next.visible || prev.elevated !== next.elevated) {
        setChromeState((current) =>
          current.visible === next.visible && current.elevated === next.elevated
            ? current
            : { visible: next.visible, elevated: next.elevated }
        );
      }
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", onPointerOrWheel, { passive: true });
    window.addEventListener("touchstart", onPointerOrWheel, { passive: true });
    window.addEventListener("pointerdown", onPointerOrWheel, { passive: true });
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn, true);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", onPointerOrWheel);
      window.removeEventListener("touchstart", onPointerOrWheel);
      window.removeEventListener("pointerdown", onPointerOrWheel);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn, true);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return {
    visible: pinned || chromeState.visible,
    elevated: chromeState.elevated,
  };
}
