import assert from "node:assert/strict";
import test from "node:test";
import { buildDigest, categoryGroup, digestScore } from "./digest";
import type { Category, UpdateItem } from "./types";

function makeItem(
  id: string,
  overrides: Partial<UpdateItem> = {}
): UpdateItem {
  return {
    id,
    domain: "ai",
    track: "official",
    sourceId: "openai-news",
    sourceName: "OpenAI News",
    vendor: "OpenAI",
    title: `Title ${id}`,
    headline: `Headline ${id}`,
    summary: ["A substantive change"],
    importance: "minor",
    audiences: ["developer"],
    category: "new_feature",
    url: `https://example.com/${id}`,
    publishedAt: "2026-12-25T12:00:00.000Z",
    collectedAt: "2026-12-25T12:05:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

test("categoryGroup maps categories into digest groups", () => {
  assert.equal(categoryGroup("new_model"), "models");
  assert.equal(categoryGroup("pricing"), "models");
  assert.equal(categoryGroup("coding_tool"), "tooling");
  assert.equal(categoryGroup("research"), "research");
  assert.equal(categoryGroup("benchmark"), "research");
  assert.equal(categoryGroup("gpu_accelerator"), "hardware");
});

test("digestScore rewards major official items and recent timestamps", () => {
  const now = Date.parse("2026-12-26T12:00:00.000Z");
  const major = makeItem("major", { importance: "major" });
  const patch = makeItem("patch", { importance: "patch" });
  const old = makeItem("old", {
    importance: "major",
    publishedAt: "2026-12-01T00:00:00.000Z",
  });
  assert.ok(digestScore(major, now) > digestScore(patch, now));
  assert.ok(digestScore(major, now) > digestScore(old, now));
});

test("digestScore adds credibility and corroboration bonuses for rumors", () => {
  const now = Date.parse("2026-12-26T12:00:00.000Z");
  const low = makeItem("low", {
    track: "rumor",
    rumor: {
      credibility: "low",
      credibilityScore: 20,
      evidenceBasis: "speculation",
      rumorType: "unreleased_leak",
      claim: "Claim",
      evidenceSummary: "Evidence",
      caveat: "Caveat",
      evaluatedBy: "rule",
    },
  });
  const high = makeItem("high", {
    track: "rumor",
    rumor: {
      credibility: "high",
      credibilityScore: 90,
      evidenceBasis: "multiple_reports",
      rumorType: "insider_report",
      claim: "Claim",
      evidenceSummary: "Evidence",
      caveat: "Caveat",
      evaluatedBy: "rule",
    },
    corroboratingSources: [
      {
        sourceId: "a",
        sourceName: "A",
        title: "A",
        url: "https://a.example/1",
        publishedAt: "2026-12-25T12:00:00.000Z",
      },
      {
        sourceId: "b",
        sourceName: "B",
        title: "B",
        url: "https://b.example/2",
        publishedAt: "2026-12-25T12:00:00.000Z",
      },
    ],
  });
  assert.ok(digestScore(high, now) > digestScore(low, now));
});

test("buildDigest enforces category group quotas and maxItems", () => {
  const now = Date.parse("2026-12-26T12:00:00.000Z");
  const updates = [
    ...Array.from({ length: 6 }, (_, i) =>
      makeItem(`model-${i}`, {
        importance: "major",
        category: "new_model" as Category,
        publishedAt: `2026-12-25T1${i}:00:00.000Z`,
      })
    ),
    ...Array.from({ length: 3 }, (_, i) =>
      makeItem(`tool-${i}`, {
        importance: "major",
        category: "coding_tool" as Category,
        publishedAt: `2026-12-25T0${i}:00:00.000Z`,
      })
    ),
  ];

  const result = buildDigest(updates, {
    domain: "ai",
    maxItems: 100,
    groupLimits: { models: 2, tooling: 1 },
    nowMs: now,
  });
  assert.equal(result.entries.filter((e) => e.group === "models").length, 2);
  assert.equal(result.entries.filter((e) => e.group === "tooling").length, 1);

  const capped = buildDigest(updates, { domain: "ai", maxItems: 3, nowMs: now });
  assert.equal(capped.entries.length, 3);
});

test("buildDigest excludes pre-releases unless requested and filters by domain/vendor", () => {
  const now = Date.parse("2026-12-26T12:00:00.000Z");
  const updates = [
    makeItem("pre", { title: "v2.0.0-rc.1", headline: "v2.0.0-rc.1", isPrerelease: true }),
    makeItem("openai", { vendor: "OpenAI" }),
    makeItem("anthropic", { vendor: "Anthropic" }),
    makeItem("hardware", { domain: "hardware", vendor: "NVIDIA", category: "gpu_accelerator" }),
  ];

  const aiOnly = buildDigest(updates, { domain: "ai", nowMs: now });
  assert.equal(aiOnly.entries.some((e) => e.item.id === "pre"), false);
  assert.equal(aiOnly.entries.some((e) => e.item.id === "hardware"), false);

  const vendor = buildDigest(updates, { domain: "ai", vendor: "Anthropic", nowMs: now });
  assert.deepEqual(vendor.entries.map((e) => e.item.id), ["anthropic"]);

  const withPre = buildDigest(updates, {
    domain: "ai",
    includePrereleases: true,
    nowMs: now,
  });
  assert.equal(withPre.entries.some((e) => e.item.id === "pre"), true);
});
