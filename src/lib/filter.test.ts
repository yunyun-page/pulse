import test from "node:test";
import assert from "node:assert/strict";
import { buildSearchHaystack, filterUpdates, isCredibilityFilter, isImportanceFilter } from "./filter";
import type { RumorEvaluation, UpdateItem } from "./types";

function makeItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  const base: UpdateItem = {
    id: "item-1",
    domain: "ai",
    track: "official",
    sourceId: "fixture",
    sourceName: "Fixture",
    vendor: "OpenAI",
    title: "OpenAI ships a new model",
    headline: "OpenAI ships a new model",
    summary: ["A substantive release note line"],
    importance: "minor",
    audiences: ["developer"],
    category: "new_feature",
    url: "https://example.com/1",
    publishedAt: new Date(Date.UTC(2026, 0, 1)).toISOString(),
    collectedAt: new Date(Date.UTC(2026, 0, 2)).toISOString(),
    evaluatedBy: "rule",
  };
  return { ...base, ...overrides };
}

function rumor(overrides: Partial<RumorEvaluation> = {}): RumorEvaluation {
  return {
    credibility: "medium",
    credibilityScore: 60,
    evidenceBasis: "single_source",
    rumorType: "insider_report",
    claim: "A claim",
    impact: "An impact",
    evidenceSummary: "Some evidence",
    caveat: "A caveat",
    evaluatedBy: "rule",
    ...overrides,
  };
}

test("filterUpdates narrows by track, audience, importance and vendor", () => {
  const items = [
    makeItem({ id: "a", track: "official", importance: "major", audiences: ["general"] }),
    makeItem({ id: "b", track: "official", importance: "minor", vendor: "Google" }),
    makeItem({ id: "c", track: "rumor", vendor: "Meta", rumor: rumor() }),
  ];

  assert.deepEqual(
    filterUpdates(items, { track: "official" }).map((i) => i.id),
    ["a", "b"]
  );
  assert.deepEqual(
    filterUpdates(items, { importance: "major" }).map((i) => i.id),
    ["a"]
  );
  assert.deepEqual(
    filterUpdates(items, { audience: "general" }).map((i) => i.id),
    ["a"]
  );
  assert.deepEqual(
    filterUpdates(items, { vendor: "Google" }).map((i) => i.id),
    ["b"]
  );
});

test("filterUpdates supports the client credibility buckets and rumor types", () => {
  const items = [
    makeItem({ id: "high", track: "rumor", rumor: rumor({ credibility: "high" }) }),
    makeItem({ id: "low", track: "rumor", rumor: rumor({ credibility: "low" }) }),
    makeItem({
      id: "leak",
      track: "rumor",
      rumor: rumor({ credibility: "unverified", rumorType: "unreleased_leak" }),
    }),
  ];

  assert.deepEqual(
    filterUpdates(items, { track: "rumor", credibility: "medium_plus" }).map((i) => i.id),
    ["high"]
  );
  assert.deepEqual(
    filterUpdates(items, { track: "rumor", credibility: "unverified_low" }).map((i) => i.id),
    ["low", "leak"]
  );
  assert.deepEqual(
    filterUpdates(items, { track: "rumor", rumorType: "unreleased_leak" }).map((i) => i.id),
    ["leak"]
  );
});

test("filterUpdates applies the pinned-vendor and free-text filters", () => {
  const items = [
    makeItem({ id: "a", vendor: "OpenAI" }),
    makeItem({ id: "b", vendor: "Google", title: "Gemini update" }),
  ];

  assert.deepEqual(
    filterUpdates(items, { subscribedOnly: true, pinnedVendors: ["Google"] }).map((i) => i.id),
    ["b"]
  );
  assert.deepEqual(filterUpdates(items, { query: "gemini" }).map((i) => i.id), ["b"]);
});

test("buildSearchHaystack covers summary, rumor fields and corroborating sources", () => {
  const item = makeItem({
    summary: ["Vector index tuning"],
    rumor: rumor({ claim: "Claimed ship date" }),
    corroboratingSources: [
      {
        sourceId: "other",
        sourceName: "The Verge",
        title: "Report on the ship date",
        url: "https://example.com/2",
        publishedAt: new Date().toISOString(),
      },
    ],
  });

  const haystack = buildSearchHaystack(item);
  assert.match(haystack, /vector index tuning/);
  assert.match(haystack, /claimed ship date/);
  assert.match(haystack, /the verge/);
});

test("search matches Korean translations as well as English", () => {
  const item = makeItem({
    id: "ko-1",
    title: "English only title",
    translations: { ko: { headline: "한국어 헤드라인", summary: ["한국어 요약 본문"] } },
  });
  assert.deepEqual(filterUpdates([item], { query: "한국어" }).map((i) => i.id), ["ko-1"]);
  assert.deepEqual(filterUpdates([item], { query: "english" }).map((i) => i.id), ["ko-1"]);
});

test("filter guards accept only known values", () => {
  assert.equal(isCredibilityFilter("medium_plus"), true);
  assert.equal(isCredibilityFilter("bogus"), false);
  assert.equal(isImportanceFilter("patch"), true);
  assert.equal(isImportanceFilter("critical"), false);
});