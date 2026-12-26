import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import {
  clearSourcesClientCache,
  fetchDomainSources,
  getCachedSources,
  parseSourcesResponse,
  summarizeSources,
  type SourceWithReport,
} from "./sourcesClient";

function makeSource(
  overrides: Partial<SourceWithReport> = {}
): SourceWithReport {
  return {
    id: "openai-news",
    name: "OpenAI News",
    vendor: "OpenAI",
    url: "https://openai.com/news/rss.xml",
    type: "rss",
    domain: "ai",
    track: "official",
    defaultAudiences: ["developer"],
    defaultCategory: "new_feature",
    enabled: true,
    lastReport: {
      sourceId: "openai-news",
      sourceName: "OpenAI News",
      vendor: "OpenAI",
      type: "rss",
      domain: "ai",
      track: "official",
      status: "ok",
      fetchedCount: 8,
      newCount: 1,
    },
    ...overrides,
  };
}

describe("sourcesClient", () => {
  beforeEach(() => {
    clearSourcesClientCache();
  });

  test("parseSourcesResponse validates shape and drops malformed entries", () => {
    assert.equal(parseSourcesResponse(null), null);
    assert.equal(parseSourcesResponse({ domain: "other", lastSyncedAt: null, sources: [] }), null);
    assert.equal(parseSourcesResponse({ domain: "ai", lastSyncedAt: 123, sources: [] }), null);

    const parsed = parseSourcesResponse({
      domain: "ai",
      lastSyncedAt: "2026-12-24T00:00:00.000Z",
      sources: [
        makeSource(),
        { id: "bad", name: "Bad", vendor: "X", url: "https://x.com", type: "unknown", track: "official" },
        "junk",
      ],
    });
    assert.ok(parsed);
    assert.equal(parsed.domain, "ai");
    assert.equal(parsed.sources.length, 1);
    assert.equal(parsed.sources[0].id, "openai-news");
    assert.equal(parsed.sources[0].lastReport?.fetchedCount, 8);
  });

  test("summarizeSources derives official/rumor groups, okSourceCount, and hasSyncRuns", () => {
    const sources = [
      makeSource({ id: "s1", track: "official" }),
      makeSource({
        id: "s2",
        track: "rumor",
        lastReport: {
          sourceId: "s2",
          sourceName: "HN",
          vendor: "Community",
          type: "hn_algolia",
          track: "rumor",
          status: "error",
          fetchedCount: 0,
          newCount: 0,
          error: "timeout",
        },
      }),
      makeSource({ id: "s3", track: "rumor", lastReport: null }),
    ];

    const summary = summarizeSources(sources);
    assert.equal(summary.officialSources.length, 1);
    assert.equal(summary.rumorSources.length, 2);
    assert.equal(summary.okSourceCount, 1);
    assert.equal(summary.hasSyncRuns, true);

    const pendingSummary = summarizeSources([
      makeSource({ id: "p1", track: "official", lastReport: null }),
    ]);
    assert.equal(pendingSummary.okSourceCount, 0);
    assert.equal(pendingSummary.hasSyncRuns, false);
  });

  test("caches by (domain, lastSyncedAt) and skips duplicate fetches when unchanged", async () => {
    const calls: Array<{ url: string; ifNoneMatch: string | null }> = [];
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({ url: String(input), ifNoneMatch: headers.get("If-None-Match") });
      return new Response(
        JSON.stringify({
          domain: "ai",
          lastSyncedAt: "2026-12-24T01:00:00.000Z",
          sources: [makeSource()],
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: 'W/"ai-t1-1"',
          },
        }
      );
    }) as typeof fetch;

    assert.equal(getCachedSources("ai", "2026-12-24T01:00:00.000Z"), null);

    const first = await fetchDomainSources({
      domain: "ai",
      lastSyncedAt: "2026-12-24T01:00:00.000Z",
      fetchImpl: mockFetch,
    });
    assert.equal(first.length, 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "/api/sources?domain=ai");
    assert.equal(calls[0].ifNoneMatch, null);

    // Synchronous cache lookup and second fetch with same lastSyncedAt reuse cache.
    const cached = getCachedSources("ai", "2026-12-24T01:00:00.000Z");
    assert.ok(cached);
    assert.equal(cached[0].id, "openai-news");

    const second = await fetchDomainSources({
      domain: "ai",
      lastSyncedAt: "2026-12-24T01:00:00.000Z",
      fetchImpl: mockFetch,
    });
    assert.equal(second, first);
    assert.equal(calls.length, 1);
  });

  test("revalidates with If-None-Match when lastSyncedAt changes and handles 304 and 200", async () => {
    const calls: Array<{ url: string; ifNoneMatch: string | null }> = [];
    let step = 0;

    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      calls.push({ url: String(input), ifNoneMatch: headers.get("If-None-Match") });
      step += 1;

      if (step === 1) {
        return new Response(
          JSON.stringify({
            domain: "ai",
            lastSyncedAt: "2026-12-24T01:00:00.000Z",
            sources: [makeSource()],
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              ETag: 'W/"ai-v1"',
            },
          }
        );
      }

      if (step === 2) {
        return new Response(null, {
          status: 304,
          headers: { ETag: 'W/"ai-v1"' },
        });
      }

      return new Response(
        JSON.stringify({
          domain: "ai",
          lastSyncedAt: "2026-12-24T03:00:00.000Z",
          sources: [
            makeSource({
              lastReport: {
                sourceId: "openai-news",
                sourceName: "OpenAI News",
                vendor: "OpenAI",
                type: "rss",
                domain: "ai",
                track: "official",
                status: "ok",
                fetchedCount: 15,
                newCount: 3,
              },
            }),
          ],
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: 'W/"ai-v2"',
          },
        }
      );
    }) as typeof fetch;

    const initial = await fetchDomainSources({
      domain: "ai",
      lastSyncedAt: "2026-12-24T01:00:00.000Z",
      fetchImpl: mockFetch,
    });
    assert.equal(initial[0].lastReport?.fetchedCount, 8);

    // New lastSyncedAt triggers revalidation with If-None-Match; 304 reuses cached payload.
    const revalidated304 = await fetchDomainSources({
      domain: "ai",
      lastSyncedAt: "2026-12-24T02:00:00.000Z",
      fetchImpl: mockFetch,
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[1].ifNoneMatch, 'W/"ai-v1"');
    assert.equal(revalidated304, initial);
    // Reopening at T2 now hits cache without refetching.
    assert.equal(getCachedSources("ai", "2026-12-24T02:00:00.000Z"), initial);

    // Another sync returns 200 with updated report and new ETag.
    const updated200 = await fetchDomainSources({
      domain: "ai",
      lastSyncedAt: "2026-12-24T03:00:00.000Z",
      fetchImpl: mockFetch,
    });
    assert.equal(calls.length, 3);
    assert.equal(calls[2].ifNoneMatch, 'W/"ai-v1"');
    assert.equal(updated200[0].lastReport?.fetchedCount, 15);
  });

  test("throws on HTTP failure and recovers cleanly on retry", async () => {
    let attempts = 0;
    const mockFetch = (async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response("Internal Error", { status: 500 });
      }
      return new Response(
        JSON.stringify({
          domain: "hardware",
          lastSyncedAt: "2026-12-24T04:00:00.000Z",
          sources: [makeSource({ id: "nvidia-blog", vendor: "NVIDIA", domain: "hardware" })],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    await assert.rejects(
      fetchDomainSources({
        domain: "hardware",
        lastSyncedAt: "2026-12-24T04:00:00.000Z",
        fetchImpl: mockFetch,
      }),
      /Sources request failed: 500/
    );
    assert.equal(getCachedSources("hardware", "2026-12-24T04:00:00.000Z"), null);

    const recovered = await fetchDomainSources({
      domain: "hardware",
      lastSyncedAt: "2026-12-24T04:00:00.000Z",
      fetchImpl: mockFetch,
    });
    assert.equal(recovered[0].id, "nvidia-blog");
    assert.equal(attempts, 2);
  });
});
