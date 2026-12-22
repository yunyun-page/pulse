import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  parseUpdatesResponse,
  useFeedPolling,
  type UseFeedPollingArgs,
  type UseFeedPollingResult,
} from "./useFeedPolling";

function mountFeedPolling(args: UseFeedPollingArgs): UseFeedPollingResult {
  let captured: UseFeedPollingResult | null = null;
  function Harness() {
    captured = useFeedPolling(args);
    return null;
  }
  renderToStaticMarkup(createElement(Harness));
  if (!captured) throw new Error("useFeedPolling failed to initialize");
  return captured;
}

async function withMockBrowser(
  fetchImpl: typeof fetch,
  run: () => Promise<void>
): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };
  globalThis.fetch = fetchImpl;
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
  }
}

const BASE_ARGS: UseFeedPollingArgs = {
  activeQueryKey: "domain=ai&track=official&locale=en",
  loadedCount: 20,
  initialLastSyncedAt: "2026-12-21T17:39:54.899Z",
  initialSyncLogs: [],
  initialEvaluator: { mode: "rule", model: "gemini-4-hydrogen" },
  initialBuildId: "build-1",
};

describe("parseUpdatesResponse", () => {
  test("rejects non-object payloads", () => {
    assert.equal(parseUpdatesResponse(null), null);
    assert.equal(parseUpdatesResponse("nope"), null);
    assert.equal(parseUpdatesResponse([1, 2]), null);
  });

  test("coerces item audiences/summary and drops unusable items", () => {
    const parsed = parseUpdatesResponse({
      updates: [
        { id: "a", vendor: "OpenAI", track: "official", audiences: ["developer", 3], summary: ["one", 2] },
        { id: "b", vendor: "OpenAI", track: "bogus" },
        "junk",
      ],
      syncLogs: [{ sourceId: "s1" }, { nope: true }],
      lastSyncedAt: "2026-01-01T00:00:00Z",
      evaluator: { mode: "openrouter", model: "x/y" },
      buildId: "b1",
    });
    assert.equal(parsed?.updates?.length, 1);
    assert.deepEqual(parsed?.updates?.[0].audiences, ["developer"]);
    assert.deepEqual(parsed?.updates?.[0].summary, ["one"]);
    assert.equal(parsed?.syncLogs?.length, 1);
    assert.equal(parsed?.evaluator?.model, "x/y");
    assert.equal(parsed?.buildId, "b1");
  });

  test("keeps usable ko translations and drops unusable ones", () => {
    const parsed = parseUpdatesResponse({
      updates: [
        {
          id: "a",
          vendor: "OpenAI",
          track: "official",
          audiences: [],
          summary: [],
          translations: {
            ko: { headline: "한국어", title: "  ", summary: ["요약", ""], claim: 42 },
          },
        },
        {
          id: "b",
          vendor: "OpenAI",
          track: "official",
          audiences: [],
          summary: [],
          translations: { ko: { headline: "   " } },
        },
      ],
    });
    assert.equal(parsed?.updates?.[0].translations?.ko?.headline, "한국어");
    assert.deepEqual(parsed?.updates?.[0].translations?.ko?.summary, ["요약"]);
    assert.equal(parsed?.updates?.[0].translations?.ko?.title, undefined);
    assert.equal(parsed?.updates?.[1].translations, undefined);
  });

  test("ignores malformed optional fields", () => {
    const parsed = parseUpdatesResponse({
      lastSyncedAt: 42,
      evaluator: { mode: "bogus", model: 7 },
      buildId: 9,
      total: -1,
      hasMore: "yes",
      counts: { officialStableCount: "bad" },
      rumorVendors: "OpenAI",
    });
    assert.equal(parsed?.lastSyncedAt, undefined);
    assert.equal(parsed?.evaluator, undefined);
    assert.equal(parsed?.buildId, undefined);
    assert.equal(parsed?.total, undefined);
    assert.equal(parsed?.hasMore, undefined);
    assert.equal(parsed?.counts, undefined);
    assert.equal(parsed?.rumorVendors, undefined);
  });

  test("parses pagination metadata, counts, and rumorVendors", () => {
    const parsed = parseUpdatesResponse({
      updates: [],
      total: 120,
      hasMore: true,
      counts: {
        officialStableCount: 120,
        officialTotalCount: 150,
        hiddenPrereleaseCount: 30,
        rumorCount: 100,
      },
      rumorVendors: ["OpenAI", 123, "DeepSeek"],
    });
    assert.equal(parsed?.total, 120);
    assert.equal(parsed?.hasMore, true);
    assert.deepEqual(parsed?.counts, {
      officialStableCount: 120,
      officialTotalCount: 150,
      hiddenPrereleaseCount: 30,
      rumorCount: 100,
    });
    assert.deepEqual(parsed?.rumorVendors, ["OpenAI", "DeepSeek"]);
  });
});

describe("useFeedPolling", () => {
  test("sends initialEtag in If-None-Match on first poll and skips res.json() on 304", async () => {
    const initialEtag = 'W/"2026-12-21T17:39:54.899Z-abc123-0-20-120-build-1"';
    const seenRequests: Array<{ url: string; headers?: HeadersInit }> = [];
    let jsonCalls = 0;

    const hook = mountFeedPolling({
      ...BASE_ARGS,
      initialQueryKey: BASE_ARGS.activeQueryKey,
      initialEtag,
    });

    await withMockBrowser(
      (async (input: RequestInfo | URL, init?: RequestInit) => {
        seenRequests.push({ url: String(input), headers: init?.headers });
        return {
          status: 304,
          ok: false,
          headers: new Headers({ ETag: initialEtag }),
          json: async () => {
            jsonCalls += 1;
            throw new Error("res.json() must not be called on 304 Not Modified");
          },
        } as unknown as Response;
      }) as typeof fetch,
      async () => {
        await hook.refreshFromServer();
      }
    );

    assert.equal(seenRequests.length, 1);
    assert.equal(
      seenRequests[0].url,
      "/api/updates?domain=ai&track=official&locale=en&offset=0&limit=20"
    );
    assert.deepEqual(seenRequests[0].headers, { "If-None-Match": initialEtag });
    assert.equal(jsonCalls, 0);
  });

  test("sends scopeVendor and initialEtag for vendor hub polls", async () => {
    const vendorQueryKey =
      "domain=ai&track=official&locale=en&scopeVendor=OpenAI&vendor=OpenAI";
    const vendorEtag = 'W/"2026-12-21T17:39:54.899Z-def456-0-20-12-build-1"';
    const seenRequests: Array<{ url: string; headers?: HeadersInit }> = [];

    const hook = mountFeedPolling({
      ...BASE_ARGS,
      activeQueryKey: vendorQueryKey,
      initialQueryKey: vendorQueryKey,
      loadedCount: 12,
      initialEtag: vendorEtag,
    });

    await withMockBrowser(
      (async (input: RequestInfo | URL, init?: RequestInit) => {
        seenRequests.push({ url: String(input), headers: init?.headers });
        return {
          status: 304,
          ok: false,
          headers: new Headers({ ETag: vendorEtag }),
          json: async () => {
            throw new Error("res.json() must not be called on 304 Not Modified");
          },
        } as unknown as Response;
      }) as typeof fetch,
      async () => {
        await hook.refreshFromServer();
      }
    );

    assert.equal(seenRequests.length, 1);
    assert.equal(
      seenRequests[0].url,
      `/api/updates?${vendorQueryKey}&offset=0&limit=20`
    );
    assert.deepEqual(seenRequests[0].headers, { "If-None-Match": vendorEtag });
  });

  test("does not send initialEtag when activeQueryKey differs from initialQueryKey", async () => {
    const initialEtag = 'W/"2026-12-21T17:39:54.899Z-abc123-0-20-120-build-1"';
    const seenHeaders: Array<HeadersInit | undefined> = [];

    const hook = mountFeedPolling({
      ...BASE_ARGS,
      initialQueryKey: "domain=ai&track=official&locale=en",
      activeQueryKey: "domain=ai&track=rumor&locale=en",
      initialEtag,
    });

    await withMockBrowser(
      (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seenHeaders.push(init?.headers);
        return {
          status: 200,
          ok: true,
          headers: new Headers({ ETag: 'W/"rumor-etag"' }),
          json: async () => ({
            updates: [],
            syncLogs: [],
            lastSyncedAt: BASE_ARGS.initialLastSyncedAt,
            buildId: BASE_ARGS.initialBuildId,
          }),
        } as unknown as Response;
      }) as typeof fetch,
      async () => {
        await hook.refreshFromServer();
      }
    );

    assert.deepEqual(seenHeaders, [undefined]);
  });

  test("processes 200 OK when ETag changes and uses the new ETag on subsequent polls", async () => {
    const initialEtag = 'W/"2026-12-21T17:39:54.899Z-abc123-0-20-120-build-1"';
    const updatedEtag = 'W/"2026-12-21T18:00:00.000Z-abc123-0-20-121-build-2"';
    const seenHeaders: Array<HeadersInit | undefined> = [];
    let jsonCalls = 0;

    const hook = mountFeedPolling({
      ...BASE_ARGS,
      initialEtag,
    });

    await withMockBrowser(
      (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seenHeaders.push(init?.headers);
        if (seenHeaders.length === 1) {
          return {
            status: 200,
            ok: true,
            headers: new Headers({ ETag: updatedEtag }),
            json: async () => {
              jsonCalls += 1;
              return {
                updates: [
                  {
                    id: "new-1",
                    vendor: "OpenAI",
                    track: "official",
                    audiences: ["developer"],
                    summary: ["Fresh update"],
                  },
                ],
                syncLogs: [],
                lastSyncedAt: "2026-12-21T18:00:00.000Z",
                evaluator: { mode: "gemini", model: "gemini-4-hydrogen" },
                buildId: "build-2",
              };
            },
          } as unknown as Response;
        }
        return {
          status: 304,
          ok: false,
          headers: new Headers({ ETag: updatedEtag }),
          json: async () => {
            throw new Error("res.json() must not be called on 304 Not Modified");
          },
        } as unknown as Response;
      }) as typeof fetch,
      async () => {
        await hook.refreshFromServer();
        await hook.refreshFromServer();
      }
    );

    assert.equal(jsonCalls, 1);
    assert.deepEqual(seenHeaders, [
      { "If-None-Match": initialEtag },
      { "If-None-Match": updatedEtag },
    ]);
  });

  test("omits If-None-Match on first poll when initialEtag is not provided", async () => {
    const seenHeaders: Array<HeadersInit | undefined> = [];
    const hook = mountFeedPolling(BASE_ARGS);

    await withMockBrowser(
      (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seenHeaders.push(init?.headers);
        return {
          status: 200,
          ok: true,
          headers: new Headers({ ETag: 'W/"server-etag"' }),
          json: async () => ({
            updates: [],
            syncLogs: [],
            lastSyncedAt: BASE_ARGS.initialLastSyncedAt,
            buildId: BASE_ARGS.initialBuildId,
          }),
        } as unknown as Response;
      }) as typeof fetch,
      async () => {
        await hook.refreshFromServer();
      }
    );

    assert.deepEqual(seenHeaders, [undefined]);
  });
});
