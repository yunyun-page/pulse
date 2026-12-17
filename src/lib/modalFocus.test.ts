import assert from "node:assert/strict";
import test from "node:test";
import { getFocusTrapTarget } from "./modalFocus";

test("focus trap wraps from first/last and keeps interior tabs", () => {
  assert.equal(getFocusTrapTarget(0, 3, true), 2);
  assert.equal(getFocusTrapTarget(2, 3, false), 0);
  assert.equal(getFocusTrapTarget(1, 3, true), null);
  assert.equal(getFocusTrapTarget(0, 0, false), null);
});
