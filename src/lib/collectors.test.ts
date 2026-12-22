import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { collectFromSource, formatPricePerMillion } from "./collectors";
import { sha256, stripHtml } from "./text";
import type { SourceConfig, SourceSnapshot } from "./types";

interface OpenRouterFixture {
  data: Array<{
    id: string;
    pricing?: { prompt?: string; completion?: string };
  }>;
}

const fixture = JSON.parse(
  readFileSync(new URL("../../tests/fixtures/openrouter-models.json", import.meta.url), "utf8")
) as OpenRouterFixture;

test("OpenRouter sentinel pricing is shown as dynamic instead of a negative dollar amount", () => {
  const flint = fixture.data.find((model) => model.id === "~recursive/flint-latest");
  assert.ok(flint);
  assert.equal(formatPricePerMillion(flint!.pricing?.prompt), "Dynamic (auto-routed)");
  assert.equal(formatPricePerMillion(flint!.pricing?.completion), "Dynamic (auto-routed)");
});

test("zero pricing is free and regular pricing is formatted per million tokens", () => {
  const free = fixture.data.find((model) => model.id === "openai/gpt-5-mini");
  const paid = fixture.data.find((model) => model.id === "example/paid-model");
  assert.equal(formatPricePerMillion(free?.pricing?.prompt), "Free ($0)");
  assert.equal(formatPricePerMillion(paid?.pricing?.prompt), "$2.00/1M");
  assert.equal(formatPricePerMillion(paid?.pricing?.completion), "$8.00/1M");
});

test("missing or invalid pricing falls back to TBD", () => {
  assert.equal(formatPricePerMillion(undefined), "TBD");
  assert.equal(formatPricePerMillion(null), "TBD");
  assert.equal(formatPricePerMillion(""), "TBD");
  assert.equal(formatPricePerMillion("not-a-number"), "TBD");
});

test("numeric zero is treated as free rather than missing", () => {
  assert.equal(formatPricePerMillion(0), "Free ($0)");
  assert.equal(formatPricePerMillion("0"), "Free ($0)");
});

async function withMockFetch(
  body: string,
  fn: () => Promise<void>
): Promise<void> {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(body, { status: 200 })) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = prevFetch;
  }
}

function makeSource(overrides: Partial<SourceConfig>): SourceConfig {
  return {
    id: "test-source",
    name: "Test Source",
    vendor: "TestVendor",
    url: "https://example.com/feed",
    type: "rss",
    track: "official",
    defaultAudiences: ["developer"],
    defaultCategory: "new_feature",
    enabled: true,
    ...overrides,
  };
}

const PREV_SNAPSHOT_WITH_SEEN: SourceSnapshot = {
  sourceId: "test-source",
  lastCheckedAt: "2026-12-21T00:00:00.000Z",
  lastSuccessAt: "2026-12-21T00:00:00.000Z",
  seenIds: ["legacy-seen-1", "legacy-seen-2"],
};

test("collectRssOrAtom emits empty seenIds for both RSS and Atom feeds", async () => {
  const rssXml = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>AI Model Launch</title><link>https://example.com/post-1</link><guid>post-1</guid><description>Details about the launch</description><pubDate>Mon, 22 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
  await withMockFetch(rssXml, async () => {
    const out = await collectFromSource(
      makeSource({ id: "openai-news", type: "rss" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });

  const atomXml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>tag:1</id><title>Release v2.0</title><link href="https://example.com/v2"/><updated>2026-12-22T00:00:00Z</updated><summary>Release notes</summary></entry></feed>`;
  await withMockFetch(atomXml, async () => {
    const out = await collectFromSource(
      makeSource({ id: "claude-code", type: "atom" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });
});

test("collectHtmlChangelog emits empty seenIds and still checks prevSnapshot.lastHash in Strategy 3", async () => {
  const articleHtml = `<html><body><article><h2>Cursor 1.2</h2><a href="/changelog/1-2">Read</a><time datetime="2026-12-22T00:00:00Z"></time><p>New agent features</p></article></body></html>`;
  await withMockFetch(articleHtml, async () => {
    const out = await collectFromSource(
      makeSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });

  // Strategy 3: no <article> and no /changelog/ links -> falls back to page hash comparison
  const plainHtml = `<html><body><main><div>Changelog updated with new runtime improvements</div></main></body></html>`;
  const pageHash = sha256(stripHtml(plainHtml).slice(0, 3000));

  await withMockFetch(plainHtml, async () => {
    // Same lastHash -> no candidate emitted
    const unchanged = await collectFromSource(
      makeSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      { ...PREV_SNAPSHOT_WITH_SEEN, lastHash: pageHash },
      5
    );
    assert.equal(unchanged.candidates.length, 0);
    assert.deepEqual(unchanged.nextSnapshot.seenIds, []);

    // Different lastHash -> page-change candidate emitted
    const changed = await collectFromSource(
      makeSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      { ...PREV_SNAPSHOT_WITH_SEEN, lastHash: "different-hash" },
      5
    );
    assert.equal(changed.candidates.length, 1);
    assert.equal(changed.candidates[0].contentHash, pageHash);
    assert.deepEqual(changed.nextSnapshot.seenIds, []);
  });
});

test("collectHnAlgolia emits empty seenIds", async () => {
  const hnJson = JSON.stringify({
    hits: [
      {
        objectID: "42001",
        title: "OpenAI announces new LLM benchmark",
        url: "https://example.com/hn-story",
        points: 120,
        num_comments: 45,
        created_at: "2026-12-22T00:00:00.000Z",
      },
    ],
  });
  await withMockFetch(hnJson, async () => {
    const out = await collectFromSource(
      makeSource({ id: "hn-ai", type: "hn_algolia", track: "rumor" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });
});

test("collectHfDailyPapers emits empty seenIds", async () => {
  const hfJson = JSON.stringify([
    {
      publishedAt: "2026-12-22T00:00:00.000Z",
      paper: {
        id: "2612.12345",
        title: "Scaling Reasoning Transformers",
        summary: "An abstract about reasoning models.",
        upvotes: 88,
      },
    },
  ]);
  await withMockFetch(hfJson, async () => {
    const out = await collectFromSource(
      makeSource({ id: "hf-daily-papers", type: "hf_daily_papers", track: "rumor" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });
});

test("collectOpenRouterModels retains up to 1500 seenIds and detects newly added models on subsequent runs", async () => {
  const models = Array.from({ length: 1600 }, (_, i) => ({
    id: `vendor/model-${i}`,
    name: `Model ${i}`,
    created: 1766000000 + i,
    context_length: 128000,
    pricing: { prompt: "0.000001", completion: "0.000002" },
  }));

  await withMockFetch(JSON.stringify({ data: models }), async () => {
    // First run (empty seenIds) takes top min(5, limit) and caps seenIds at 1500
    const first = await collectFromSource(
      makeSource({ id: "openrouter-models", type: "openrouter_models" }),
      undefined,
      10
    );
    assert.equal(first.candidates.length, 5);
    assert.equal(first.nextSnapshot.seenIds.length, 1500);
    assert.equal(first.nextSnapshot.seenIds[0], "vendor/model-0");
  });

  // Subsequent run with one newly added model
  const nextModels = [
    { id: "vendor/brand-new-model", name: "Brand New", created: 1767000000 },
    { id: "vendor/existing-model", name: "Existing", created: 1766000000 },
  ];
  await withMockFetch(JSON.stringify({ data: nextModels }), async () => {
    const second = await collectFromSource(
      makeSource({ id: "openrouter-models", type: "openrouter_models" }),
      {
        sourceId: "openrouter-models",
        lastCheckedAt: "2026-12-21T00:00:00.000Z",
        seenIds: ["vendor/existing-model"],
      },
      10
    );
    assert.equal(second.candidates.length, 1);
    assert.equal(second.candidates[0].externalId, "openrouter-models:vendor/brand-new-model");
    assert.deepEqual(second.nextSnapshot.seenIds, [
      "vendor/brand-new-model",
      "vendor/existing-model",
    ]);
  });
});
