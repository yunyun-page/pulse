import assert from "node:assert/strict";
import test from "node:test";
import { ifModifiedSinceMatches, ifNoneMatchMatches, resolveRootLocale } from "./http";

test("If-None-Match supports weak validators, lists, and wildcard", () => {
  assert.equal(ifNoneMatchMatches('W/"abc", "def"', 'W/"abc"'), true);
  assert.equal(ifNoneMatchMatches('"abc"', 'W/"abc"'), true);
  assert.equal(ifNoneMatchMatches("*", 'W/"abc"'), true);
  assert.equal(ifNoneMatchMatches('"other"', 'W/"abc"'), false);
});

test("If-Modified-Since handles equal dates, sub-second truncation, older dates, and invalid values", () => {
  const httpDate = "Tue, 22 Dec 2026 01:00:00 GMT";
  // Exact match
  assert.equal(ifModifiedSinceMatches(httpDate, "2026-12-22T01:00:00.000Z"), true);
  assert.equal(ifModifiedSinceMatches(httpDate, new Date("2026-12-22T01:00:00.000Z")), true);
  // Sub-second truncation parity with HTTP-date 1-second resolution
  assert.equal(ifModifiedSinceMatches(httpDate, "2026-12-22T01:00:00.999Z"), true);
  // Resource older than If-Modified-Since (not modified since header)
  assert.equal(ifModifiedSinceMatches("Tue, 22 Dec 2026 01:05:00 GMT", "2026-12-22T01:00:00.000Z"), true);
  // Header older than resource (resource was modified)
  assert.equal(ifModifiedSinceMatches("Tue, 22 Dec 2026 00:59:59 GMT", "2026-12-22T01:00:00.000Z"), false);
  // Missing or malformed header / resource timestamp
  assert.equal(ifModifiedSinceMatches(null, "2026-12-22T01:00:00.000Z"), false);
  assert.equal(ifModifiedSinceMatches("", "2026-12-22T01:00:00.000Z"), false);
  assert.equal(ifModifiedSinceMatches("not-a-valid-date", "2026-12-22T01:00:00.000Z"), false);
  assert.equal(ifModifiedSinceMatches(httpDate, null), false);
  assert.equal(ifModifiedSinceMatches(httpDate, undefined), false);
  assert.equal(ifModifiedSinceMatches(httpDate, "not-a-valid-date"), false);
});

test("root locale uses the pulse-lang cookie", () => {
  assert.equal(resolveRootLocale("session=1; pulse-lang=ko"), "ko");
  assert.equal(resolveRootLocale("pulse-lang=en"), "en");
  assert.equal(resolveRootLocale(null), "en");
});
