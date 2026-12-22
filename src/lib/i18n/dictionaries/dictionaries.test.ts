import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { en } from "./en";
import { ko } from "./ko";

describe("i18n dictionaries aria.yunyunHub", () => {
  test("provides an English hub link label with no Hangul characters", () => {
    assert.ok(en.aria.yunyunHub.trim().length > 0);
    assert.equal(/[\uAC00-\uD7A3]/.test(en.aria.yunyunHub), false);
  });

  test("preserves the Korean hub link label", () => {
    assert.equal(ko.aria.yunyunHub, "윤윤 서비스 허브로 이동");
  });
});
