"use client";

import { useEffect, useRef, useState } from "react";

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
}

export const INITIAL_CHROME_SCROLL_STATE: ChromeScrollState = {
  visible: true,
  elevated: false,
  lastY: 0,
  anchorY: 0,
  direction: "none",
};

/**
 * Pure state reducer for headroom-style top navigation chrome:
 * - Always visible near the top of the page.
 * - Hides after deliberate downward scrolling past `topThreshold`.
 * - Reveals immediately after deliberate upward scrolling from any depth.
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
    visible = true;
    return { visible, elevated, lastY: y, anchorY: y, direction };
  }

  return { visible, elevated, lastY: y, anchorY, direction };
}

export function useScrollDirectionReveal({
  pinned = false,
}: {
  /** Force the chrome visible (e.g. while a dialog is open or focus is inside). */
  pinned?: boolean;
} = {}): { visible: boolean; elevated: boolean } {
  const scrollStateRef = useRef<ChromeScrollState>(INITIAL_CHROME_SCROLL_STATE);
  const [chromeState, setChromeState] = useState<{
    visible: boolean;
    elevated: boolean;
  }>({
    visible: INITIAL_CHROME_SCROLL_STATE.visible,
    elevated: INITIAL_CHROME_SCROLL_STATE.elevated,
  });

  useEffect(() => {
    let rafId: number | null = null;

    const update = () => {
      rafId = null;
      const scrollY = window.scrollY ?? window.pageYOffset ?? 0;
      const prev = scrollStateRef.current;
      const next = resolveChromeVisibility(prev, scrollY);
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
    return () => {
      window.removeEventListener("scroll", onScroll);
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
