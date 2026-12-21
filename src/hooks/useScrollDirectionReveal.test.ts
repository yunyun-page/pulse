import assert from "node:assert/strict";
import test from "node:test";
import {
  INITIAL_CHROME_SCROLL_STATE,
  resolveChromeVisibility,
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
