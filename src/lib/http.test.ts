import assert from "node:assert/strict";
import test from "node:test";
import { buildUpdatesEtag, ifNoneMatchMatches, resolveRootLocale } from "./http";

test("buildUpdatesEtag formats weak ETags for string and null lastSyncedAt values", () => {
  const syncedEtag = buildUpdatesEtag("2026-12-21T17:39:54.899Z", 250, "mxx7cgbc-eldl");
  assert.equal(syncedEtag, 'W/"2026-12-21T17:39:54.899Z-250-mxx7cgbc-eldl"');

  const emptyEtag = buildUpdatesEtag(null, 0, "dev");
  assert.equal(emptyEtag, 'W/"none-0-dev"');

  assert.equal(ifNoneMatchMatches(syncedEtag, syncedEtag), true);
  assert.equal(ifNoneMatchMatches(syncedEtag.replace(/^W\//, ""), syncedEtag), true);
  assert.equal(ifNoneMatchMatches(emptyEtag, emptyEtag), true);
  assert.equal(ifNoneMatchMatches(emptyEtag, syncedEtag), false);
});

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
