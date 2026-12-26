import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_PRERELEASE_ITEMS,
  MAX_STABLE_OFFICIAL_ITEMS,
  buildOfficialHeadline,
  normalizeStoredOfficialItem,
  selectOfficialItemsForStorage,
} from "./releases";
import type { UpdateItem } from "./types";

interface StoreFixture {
  updates: UpdateItem[];
}

function makeItem(index: number, title: string): UpdateItem {
  return {
    id: `item-${index}`,
    domain: "ai",
    track: "official",
    sourceId: "fixture",
    sourceName: "Fixture",
    vendor: "Fixture",
    title,
    headline: title,
    summary: ["A substantive release note line for the fixture item"],
    importance: "minor",
    audiences: ["developer"],
    category: "new_feature",
    url: `https://example.com/${index}`,
    publishedAt: new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString(),
    collectedAt: new Date(Date.UTC(2026, 0, 2)).toISOString(),
    evaluatedBy: "rule",
  };
}

test("normalizeStoredOfficialItem cleans stale KV summaries and generic notes", () => {
  const fixture = JSON.parse(
    readFileSync(new URL("../../tests/fixtures/store-sample.json", import.meta.url), "utf8")
  ) as StoreFixture;

  const stable = normalizeStoredOfficialItem(fixture.updates[0]);
  assert.equal(stable.isPrerelease, false);
  assert.equal(stable.devImpact, undefined);
  assert.deepEqual(stable.summary, [
    "Fix long-running inference requests when the context window is nearly full",
  ]);

  const prerelease = normalizeStoredOfficialItem(fixture.updates[1]);
  assert.equal(prerelease.isPrerelease, true);
  assert.equal(prerelease.importance, "patch");
  assert.equal(prerelease.devImpact, undefined);
  assert.deepEqual(prerelease.summary, []);
});

test("selectOfficialItemsForStorage reserves pre-release slots and caps the feed", () => {
  const stable = Array.from({ length: 170 }, (_, index) => makeItem(index, `Release ${index}`));
  const prerelease = Array.from({ length: 40 }, (_, index) =>
    makeItem(1000 + index, `v1.0.${index + 1}-rc1`)
  );
  const selected = selectOfficialItemsForStorage([...stable, ...prerelease], 150);

  assert.equal(selected.length, 150);
  assert.equal(selected.filter((item) => item.isPrerelease !== true && !item.title.includes("-rc")).length, MAX_STABLE_OFFICIAL_ITEMS);
  assert.equal(
    selected.filter((item) => item.title.includes("-rc")).length,
    MAX_PRERELEASE_ITEMS
  );

  for (let index = 1; index < selected.length; index++) {
    assert.ok(
      Date.parse(selected[index - 1].publishedAt) >= Date.parse(selected[index].publishedAt)
    );
  }
});

test("selectOfficialItemsForStorage fills the feed when there are no pre-releases", () => {
  const stable = Array.from({ length: 200 }, (_, index) => makeItem(index, `Release ${index}`));
  const selected = selectOfficialItemsForStorage(stable, 150);
  assert.equal(selected.length, 150);
  assert.equal(selected.some((item) => item.isPrerelease), false);
});

test("selectOfficialItemsForStorage caps pre-releases when only pre-releases exist", () => {
  const prerelease = Array.from({ length: 60 }, (_, index) =>
    makeItem(index, `v2.0.${index + 1}-beta.1`)
  );
  const selected = selectOfficialItemsForStorage(prerelease, 150);
  assert.equal(selected.length, MAX_PRERELEASE_ITEMS);
});

test("buildOfficialHeadline adds release context to bare version titles", () => {
  const headline = buildOfficialHeadline({
    sourceName: "llama.cpp",
    title: "b13716",
    headline: "b13716",
    summary: ["sycl: pack short rows into one work-group for contiguous CONCAT"],
    isPrerelease: false,
  });
  assert.equal(
    headline,
    "llama.cpp b13716 — sycl: pack short rows into one work-group for contiguous CONCAT"
  );
});

test("buildOfficialHeadline annotates pre-release builds and leaves informative headlines alone", () => {
  const prerelease = buildOfficialHeadline({
    sourceName: "Ollama",
    title: "v0.40.26-rc1",
    headline: "v0.40.26-rc1",
    summary: ["mlxrunner: isolate the scoring scratch cache test"],
    isPrerelease: true,
  });
  assert.equal(
    prerelease,
    "Ollama v0.40.26-rc1 (pre-release) — mlxrunner: isolate the scoring scratch cache test"
  );

  const curated = buildOfficialHeadline({
    sourceName: "OpenAI News",
    title: "Introducing a new model",
    headline: "Introducing a new model",
    summary: ["A substantive description of the release"],
    isPrerelease: false,
  });
  assert.equal(curated, "Introducing a new model");
});

test("buildOfficialHeadline skips when there is no summary or headline already differs", () => {
  assert.equal(
    buildOfficialHeadline({
      sourceName: "llama.cpp",
      title: "b13716",
      headline: "b13716",
      summary: [],
      isPrerelease: false,
    }),
    "b13716"
  );
  assert.equal(
    buildOfficialHeadline({
      sourceName: "llama.cpp",
      title: "b13716",
      headline: "Already a curated headline",
      summary: ["Some change"],
      isPrerelease: false,
    }),
    "Already a curated headline"
  );
});
