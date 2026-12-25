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

describe("i18n dictionaries pagination and error status strings", () => {
  test("provides English pagination and error strings with no Hangul characters", () => {
    const samples = [
      en.status.loadingMore,
      en.status.loadedMore(1, 21, 40),
      en.status.loadedMore(20, 40, 120),
      en.status.loadedMoreAll(1, 1),
      en.status.loadedMoreAll(1, 21),
      en.status.loadedMoreAll(5, 25),
      en.status.allLoaded(1),
      en.status.allLoaded(25),
      en.status.loadMoreError,
      en.status.feedLoadError,
      en.errorPage.tryAgain,
    ];
    for (const value of samples) {
      assert.ok(value.trim().length > 0);
      assert.equal(/[\uAC00-\uD7A3]/.test(value), false);
    }
  });

  test("provides Korean pagination and error strings with localized copy", () => {
    assert.ok(ko.status.loadingMore.trim().length > 0);
    assert.match(ko.status.loadedMore(20, 40, 120), /20/);
    assert.match(ko.status.loadedMore(20, 40, 120), /40/);
    assert.match(ko.status.loadedMore(20, 40, 120), /120/);
    assert.match(ko.status.loadedMoreAll(5, 25), /5/);
    assert.match(ko.status.loadedMoreAll(5, 25), /25/);
    assert.match(ko.status.allLoaded(25), /25/);
    assert.ok(ko.status.loadMoreError.trim().length > 0);
    assert.ok(ko.status.feedLoadError.trim().length > 0);
    assert.equal(ko.errorPage.tryAgain, "다시 시도");
  });
});
