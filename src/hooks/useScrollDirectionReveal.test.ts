import assert from "node:assert/strict";
import test from "node:test";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { installDomEnvironment } from "../../tests/domHarness";
import {
  INITIAL_CHROME_SCROLL_STATE,
  resolveChromeVisibility,
  useScrollDirectionReveal,
} from "./useScrollDirectionReveal";

test("stays visible within topThreshold and toggles elevated after 4px", () => {
  let state = resolveChromeVisibility(INITIAL_CHROME_SCROLL_STATE, 0);
  assert.equal(state.visible, true);
  assert.equal(state.elevated, false);

  state = resolveChromeVisibility(state, 4);
  assert.equal(state.visible, true);
  assert.equal(state.elevated, false);

  state = resolveChromeVisibility(state, 5);
  assert.equal(state.visible, true);
  assert.equal(state.elevated, true);

  state = resolveChromeVisibility(state, 120);
  assert.equal(state.visible, true);
  assert.equal(state.elevated, true);
});

test("hides only after scrolling down past topThreshold by at least hideDelta", () => {
  let state = resolveChromeVisibility(INITIAL_CHROME_SCROLL_STATE, 120);
  assert.equal(state.visible, true);

  state = resolveChromeVisibility(state, 128);
  assert.equal(state.visible, true);

  state = resolveChromeVisibility(state, 132);
  assert.equal(state.visible, false);
  assert.equal(state.elevated, true);
});

test("ignores tiny jitter below hideDelta and showDelta thresholds", () => {
  let state = resolveChromeVisibility(INITIAL_CHROME_SCROLL_STATE, 300);
  state = resolveChromeVisibility(state, 320);
  assert.equal(state.visible, false);

  // Small upward jitter (< 10px) should keep chrome hidden
  state = resolveChromeVisibility(state, 315);
  assert.equal(state.visible, false);

  // Small downward jitter (< 12px) after reveal should keep chrome visible
  state = resolveChromeVisibility(state, 290);
  assert.equal(state.visible, true);
  state = resolveChromeVisibility(state, 298);
  assert.equal(state.visible, true);
});

test("reveals cleanly on upward scroll >= showDelta from deep positions", () => {
  let state = resolveChromeVisibility(INITIAL_CHROME_SCROLL_STATE, 900);
  state = resolveChromeVisibility(state, 960);
  assert.equal(state.visible, false);

  state = resolveChromeVisibility(state, 949);
  assert.equal(state.visible, true);
  assert.equal(state.elevated, true);
});

test("clamps negative iOS rubber-band scrollY to 0 and keeps chrome visible", () => {
  let state = resolveChromeVisibility(INITIAL_CHROME_SCROLL_STATE, 400);
  state = resolveChromeVisibility(state, 430);
  assert.equal(state.visible, false);

  state = resolveChromeVisibility(state, -35);
  assert.equal(state.visible, true);
  assert.equal(state.elevated, false);
  assert.equal(state.lastY, 0);
});

test("useScrollDirectionReveal triggers zero re-renders during steady-state scrolling while accurately tracking thresholds", async () => {
  const env = installDomEnvironment();
  try {
    let renders = 0;
    let latest = { visible: false, elevated: false };

    function Harness({ pinned = false }: { pinned?: boolean }) {
      renders += 1;
      latest = useScrollDirectionReveal({ pinned });
      return React.createElement("div", {
        "data-chrome-visible": String(latest.visible),
        "data-chrome-elevated": String(latest.elevated),
      });
    }

    const container = env.createContainer();
    const root = createRoot(container);

    const scrollFrame = async (y: number) => {
      await act(async () => {
        env.setScrollY(y);
        env.flushRaf();
      });
    };

    // Initial mount at y = 0
    await act(async () => {
      root.render(React.createElement(Harness));
    });
    assert.equal(renders, 1);
    assert.deepEqual(latest, { visible: true, elevated: false });

    // Sub-elevateThreshold scroll stays unchanged -> 0 re-renders
    await scrollFrame(2);
    await scrollFrame(4);
    assert.equal(renders, 1);
    assert.deepEqual(latest, { visible: true, elevated: false });

    // Crossing elevateThreshold (5px) triggers exactly 1 re-render
    await scrollFrame(5);
    assert.equal(renders, 2);
    assert.deepEqual(latest, { visible: true, elevated: true });

    // Scrolling within topThreshold (<= 120px) -> 0 re-renders
    await scrollFrame(40);
    await scrollFrame(90);
    await scrollFrame(120);
    assert.equal(renders, 2);
    assert.deepEqual(latest, { visible: true, elevated: true });

    // Scrolling down past topThreshold by < hideDelta (128px) -> 0 re-renders
    await scrollFrame(128);
    assert.equal(renders, 2);
    assert.deepEqual(latest, { visible: true, elevated: true });

    // Crossing hideDelta (132px) hides chrome -> exactly 1 re-render
    await scrollFrame(132);
    assert.equal(renders, 3);
    assert.deepEqual(latest, { visible: false, elevated: true });

    // 60 steady-state downward scroll frames (150px -> 1500px) -> 0 re-renders
    const rendersBeforeSteadyScroll = renders;
    for (let frame = 1; frame <= 60; frame++) {
      const y = 150 + Math.round((1350 * frame) / 60);
      await scrollFrame(y);
    }
    assert.equal(renders, rendersBeforeSteadyScroll);
    assert.deepEqual(latest, { visible: false, elevated: true });

    // Small upward jitter (< showDelta) -> 0 re-renders
    await scrollFrame(1495);
    assert.equal(renders, rendersBeforeSteadyScroll);
    assert.deepEqual(latest, { visible: false, elevated: true });

    // Deliberate upward scroll (>= showDelta) reveals chrome -> 1 re-render
    await scrollFrame(1480);
    assert.equal(renders, rendersBeforeSteadyScroll + 1);
    assert.deepEqual(latest, { visible: true, elevated: true });

    // Continued upward scroll above topThreshold -> 0 re-renders
    await scrollFrame(1400);
    await scrollFrame(1200);
    assert.equal(renders, rendersBeforeSteadyScroll + 1);
    assert.deepEqual(latest, { visible: true, elevated: true });

    // Returning to y = 0 clears elevated -> 1 re-render
    await scrollFrame(0);
    assert.equal(renders, rendersBeforeSteadyScroll + 2);
    assert.deepEqual(latest, { visible: true, elevated: false });

    // Pinning keeps chrome visible even when hidden by downward scroll
    await scrollFrame(300);
    await scrollFrame(340);
    assert.deepEqual(latest, { visible: false, elevated: true });
    await act(async () => {
      root.render(React.createElement(Harness, { pinned: true }));
    });
    assert.deepEqual(latest, { visible: true, elevated: true });

    await act(async () => {
      root.unmount();
    });
  } finally {
    env.cleanup();
  }
});

test("resolveChromeVisibility suppresses upward reveal when suppressUpwardReveal is true and advances anchorY", () => {
  let state = resolveChromeVisibility(INITIAL_CHROME_SCROLL_STATE, 900);
  state = resolveChromeVisibility(state, 960);
  assert.equal(state.visible, false);

  // Upward scroll during keyboard focus navigation stays hidden and updates anchorY
  state = resolveChromeVisibility(state, 820, { suppressUpwardReveal: true });
  assert.equal(state.visible, false);
  assert.equal(state.elevated, true);
  assert.equal(state.lastY, 820);
  assert.equal(state.anchorY, 820);

  // Sub-threshold upward jitter after suppression clears does not reveal
  state = resolveChromeVisibility(state, 815);
  assert.equal(state.visible, false);

  // Deliberate upward scroll >= showDelta after suppression clears reveals
  state = resolveChromeVisibility(state, 805);
  assert.equal(state.visible, true);
});

test("useScrollDirectionReveal suppresses upward reveal on Shift+Tab focus outside chrome but preserves pinned and wheel reveal", async () => {
  const env = installDomEnvironment();
  try {
    let latest = { visible: false, elevated: false };
    const chromeNode = env.document.createElement("div");
    const insideButton = env.document.createElement("button");
    chromeNode.appendChild(insideButton);
    const outsideLink = env.document.createElement("a");
    env.document.body.appendChild(chromeNode);
    env.document.body.appendChild(outsideLink);

    const chromeRef = { current: chromeNode as unknown as HTMLElement };

    function Harness({ pinned = false }: { pinned?: boolean }) {
      latest = useScrollDirectionReveal({ pinned, chromeRef });
      return React.createElement("div", {
        "data-chrome-visible": String(latest.visible),
      });
    }

    const container = env.createContainer();
    const root = createRoot(container);

    const scrollFrame = async (y: number) => {
      await act(async () => {
        env.setScrollY(y);
        env.flushRaf();
      });
    };

    await act(async () => {
      root.render(React.createElement(Harness));
    });

    // Scroll down to hide chrome
    await scrollFrame(600);
    await scrollFrame(650);
    assert.deepEqual(latest, { visible: false, elevated: true });

    // Simulate Shift+Tab moving focus to an element outside .top-chrome,
    // which causes browser upward focus scrolling
    await act(async () => {
      env.dispatchDocumentEvent("keydown", { key: "Tab", shiftKey: true });
      env.dispatchDocumentEvent("focusin", { target: outsideLink });
      env.setScrollY(500);
      env.flushRaf();
    });
    assert.deepEqual(latest, { visible: false, elevated: true });

    // A second Shift+Tab upward scroll also keeps chrome hidden
    await act(async () => {
      env.dispatchDocumentEvent("keydown", { key: "Tab", shiftKey: true });
      env.dispatchDocumentEvent("focusin", { target: outsideLink });
      env.setScrollY(350);
      env.flushRaf();
    });
    assert.deepEqual(latest, { visible: false, elevated: true });

    // Explicit wheel interaction clears suppression so upward scroll reveals immediately
    await act(async () => {
      env.dispatchWindowEvent("wheel");
      env.setScrollY(320);
      env.flushRaf();
    });
    assert.deepEqual(latest, { visible: true, elevated: true });

    // Scroll down to hide again, then move keyboard focus inside .top-chrome (pinned)
    await scrollFrame(500);
    await scrollFrame(540);
    assert.deepEqual(latest, { visible: false, elevated: true });

    await act(async () => {
      env.dispatchDocumentEvent("keydown", { key: "Tab", shiftKey: true });
      env.dispatchDocumentEvent("focusin", { target: insideButton });
      root.render(React.createElement(Harness, { pinned: true }));
      env.setScrollY(480);
      env.flushRaf();
    });
    assert.deepEqual(latest, { visible: true, elevated: true });

    await act(async () => {
      root.unmount();
    });
  } finally {
    env.cleanup();
  }
});
