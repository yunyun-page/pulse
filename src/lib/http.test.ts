import assert from "node:assert/strict";
import test from "node:test";
import { ifNoneMatchMatches, resolveRootLocale } from "./http";

test("If-None-Match supports weak validators, lists, and wildcard", () => {
  assert.equal(ifNoneMatchMatches('W/"abc", "def"', 'W/"abc"'), true);
  assert.equal(ifNoneMatchMatches('"abc"', 'W/"abc"'), true);
  assert.equal(ifNoneMatchMatches("*", 'W/"abc"'), true);
  assert.equal(ifNoneMatchMatches('"other"', 'W/"abc"'), false);
});

test("root locale uses the pulse-lang cookie", () => {
  assert.equal(resolveRootLocale("session=1; pulse-lang=ko"), "ko");
  assert.equal(resolveRootLocale("pulse-lang=en"), "en");
  assert.equal(resolveRootLocale(null), "en");
});
