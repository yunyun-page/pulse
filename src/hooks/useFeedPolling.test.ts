import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { installDomEnvironment } from "../../tests/domHarness";
import {
  computeQueryEtag,
  DEFAULT_PAGE_SIZE,
  parseUpdatesApiQuery,
} from "@/lib/feedQuery";
import {
  deriveExpandedPollEtag,
  parseUpdatesResponse,
  useFeedPolling,
  type UpdatesResponse,
  type UseFeedPollingArgs,
  type UseFeedPollingResult,
} from "./useFeedPolling";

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
    assert.equal("syncLogs" in (parsed ?? {}), false);
    assert.equal(parsed?.evaluator?.model, "x/y");
    assert.equal(parsed?.buildId, "b1");
  });

  test("preserves pre-localized fields and strips translations from polled items", () => {
    const parsed = parseUpdatesResponse({
      updates: [
        {
          id: "a",
          vendor: "OpenAI",
          track: "official",
          title: "OpenAI 출시",
          headline: "한국어 헤드라인",
          audiences: ["developer"],
          summary: ["한국어 요약"],
          translations: {
            ko: { headline: "중복 한국어", summary: ["중복 요약"] },
          },
        },
        {
          id: "b",
          vendor: "OpenAI",
          track: "official",
          title: "English title",
          headline: "English headline",
          audiences: [],
          summary: [],
        },
      ],
    });
    assert.equal(parsed?.updates?.length, 2);
    assert.equal(parsed?.updates?.[0].headline, "한국어 헤드라인");
    assert.deepEqual(parsed?.updates?.[0].summary, ["한국어 요약"]);
    assert.equal(
      "translations" in (parsed?.updates?.[0] as Record<string, unknown>),
      false
    );
    assert.equal(
      "translations" in (parsed?.updates?.[1] as Record<string, unknown>),
      false
    );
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

describe("useFeedPolling ETag seeding and expanded-window derivation", () => {
  test("first poll sends seeded initialEtag in If-None-Match and handles 304 without parsing JSON", async () => {
    const env = installDomEnvironment();
    const originalFetch = globalThis.fetch;
    const calls: Array<{ url: string; headers?: HeadersInit }> = [];
    let jsonCalled = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), headers: init?.headers });
      return {
        status: 304,
        ok: false,
        headers: new Headers(),
        json: async () => {
          jsonCalled = true;
          throw new Error("should not parse JSON on 304");
        },
      } as unknown as Response;
    }) as typeof fetch;

    try {
      const initialQueryKey = "domain=ai&track=official&locale=en";
      const initialEtag = 'W/"2026-06-01T12:00:00.000Z-abcdef0123456789-0-20-b1"';
      let latest!: UseFeedPollingResult;

      function Harness(props: UseFeedPollingArgs) {
        latest = useFeedPolling(props);
        return React.createElement("div", null, latest.pollStatus);
      }

      const container = env.createContainer();
      const root = createRoot(container);

      await act(async () => {
        root.render(
          React.createElement(Harness, {
            activeQueryKey: initialQueryKey,
            initialQueryKey,
            initialEtag,
            loadedCount: DEFAULT_PAGE_SIZE,
            initialLastSyncedAt: "2026-06-01T12:00:00.000Z",
            initialEvaluator: { mode: "rule", model: "rule" },
            initialBuildId: "b1",
          })
        );
      });

      await act(async () => {
        await latest.refreshFromServer();
      });

      assert.equal(calls.length, 1);
      assert.equal(
        calls[0].url,
        "/api/updates?domain=ai&track=official&locale=en&offset=0&limit=20"
      );
      assert.deepEqual(calls[0].headers, { "If-None-Match": initialEtag });
      assert.equal(jsonCalled, false);
      assert.equal(latest.pollStatus, "fresh");
      assert.ok(latest.lastCheckedAt !== null);

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = originalFetch;
      env.cleanup();
    }
  });

  test("derives expanded-window ETag after infinite scroll on unchanged lastSyncedAt/buildId and omits it on mixed pages", async () => {
    const env = installDomEnvironment();
    const originalFetch = globalThis.fetch;
    const calls: Array<{ url: string; headers?: HeadersInit }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), headers: init?.headers });
      const reqHeaders = init?.headers as Record<string, string> | undefined;
      if (reqHeaders?.["If-None-Match"]) {
        return {
          status: 304,
          ok: false,
          headers: new Headers(),
          json: async () => {
            throw new Error("should not parse JSON on 304");
          },
        } as unknown as Response;
      }
      return new Response(
        JSON.stringify({
          updates: [],
          lastSyncedAt: "2026-06-01T13:00:00.000Z",
          buildId: "b1",
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            ETag: 'W/"2026-06-01T13:00:00.000Z-new-0-60-b1"',
          },
        }
      );
    }) as typeof fetch;

    try {
      const queryKey = "domain=ai&track=official&locale=en";
      const lastSyncedAt = "2026-06-01T12:00:00.000Z";
      const buildId = "b1";
      const initialEtag = await computeQueryEtag({
        domain: "ai",
        lastSyncedAt,
        locale: "en",
        query: parseUpdatesApiQuery(
          new URLSearchParams(`${queryKey}&offset=0&limit=20`)
        ),
        buildId,
      });
      const expectedExpandedEtag = await computeQueryEtag({
        domain: "ai",
        lastSyncedAt,
        locale: "en",
        query: parseUpdatesApiQuery(
          new URLSearchParams(`${queryKey}&offset=0&limit=40`)
        ),
        buildId,
      });

      let latest!: UseFeedPollingResult;
      function Harness(props: UseFeedPollingArgs) {
        latest = useFeedPolling(props);
        return React.createElement("div", null, latest.pollStatus);
      }

      const container = env.createContainer();
      const root = createRoot(container);

      const baseProps: UseFeedPollingArgs = {
        activeQueryKey: queryKey,
        initialQueryKey: queryKey,
        initialEtag,
        loadedCount: 20,
        initialLastSyncedAt: lastSyncedAt,
        initialEvaluator: { mode: "rule", model: "rule" },
        initialBuildId: buildId,
      };

      await act(async () => {
        root.render(React.createElement(Harness, baseProps));
      });

      // Simulate loadNextPage (offset=20) with unchanged lastSyncedAt & buildId.
      await act(async () => {
        latest.recordResponseMetadata({
          queryKey,
          offset: 20,
          limit: 20,
          etag: 'W/"page-2"',
          data: { lastSyncedAt, buildId },
        });
        root.render(
          React.createElement(Harness, { ...baseProps, loadedCount: 40 })
        );
      });

      await act(async () => {
        await latest.refreshFromServer();
      });

      assert.equal(calls.length, 1);
      assert.equal(
        calls[0].url,
        "/api/updates?domain=ai&track=official&locale=en&offset=0&limit=40"
      );
      assert.deepEqual(calls[0].headers, {
        "If-None-Match": expectedExpandedEtag,
      });

      // Now simulate a subsequent loadNextPage (offset=40) returning a NEW lastSyncedAt
      // (pages 1-2 were T1, page 3 is T2 -> mixed pages). Next poll must omit If-None-Match.
      await act(async () => {
        latest.recordResponseMetadata({
          queryKey,
          offset: 40,
          limit: 20,
          etag: 'W/"page-3"',
          data: { lastSyncedAt: "2026-06-01T13:00:00.000Z", buildId },
        });
        root.render(
          React.createElement(Harness, { ...baseProps, loadedCount: 60 })
        );
      });

      await act(async () => {
        await latest.refreshFromServer();
      });

      assert.equal(calls.length, 2);
      assert.equal(
        calls[1].url,
        "/api/updates?domain=ai&track=official&locale=en&offset=0&limit=60"
      );
      assert.equal(calls[1].headers, undefined);

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = originalFetch;
      env.cleanup();
    }
  });

  test("deriveExpandedPollEtag falls back cleanly to undefined when crypto.subtle is unavailable", async () => {
    const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    Object.defineProperty(globalThis, "crypto", {
      value: {},
      configurable: true,
    });
    try {
      const result = await deriveExpandedPollEtag({
        queryKey: "domain=ai&track=official&locale=en",
        limit: 40,
        lastSyncedAt: "2026-06-01T12:00:00.000Z",
        buildId: "b1",
      });
      assert.equal(result, undefined);
    } finally {
      if (originalCrypto) {
        Object.defineProperty(globalThis, "crypto", originalCrypto);
      }
    }
  });
});

interface PollingTestEnv {
  visibilityListeners: Set<() => void>;
  setVisibilityState: (state: "visible" | "hidden") => void;
  dispatchVisibilityChange: () => void;
  runIntervals: () => void;
  getIntervalDelays: () => number[];
  createContainer: () => Element;
  cleanup: () => void;
}

function setupPollingEnv(mockFetch: typeof fetch): PollingTestEnv {
  const env = installDomEnvironment();
  const prevFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;

  const visibilityListeners = new Set<() => void>();
  let visibilityState: "visible" | "hidden" = "visible";

  const doc = env.document as unknown as {
    visibilityState: string;
    addEventListener: (type: string, cb: () => void) => void;
    removeEventListener: (type: string, cb: () => void) => void;
  };
  Object.defineProperty(doc, "visibilityState", {
    configurable: true,
    get: () => visibilityState,
  });
  doc.addEventListener = (type: string, cb: () => void) => {
    if (type === "visibilitychange") visibilityListeners.add(cb);
  };
  doc.removeEventListener = (type: string, cb: () => void) => {
    if (type === "visibilitychange") visibilityListeners.delete(cb);
  };

  const win = globalThis.window as unknown as {
    setTimeout: typeof setTimeout;
    clearTimeout: typeof clearTimeout;
  };
  win.setTimeout = globalThis.setTimeout.bind(globalThis);
  win.clearTimeout = globalThis.clearTimeout.bind(globalThis);

  return {
    visibilityListeners,
    setVisibilityState(state) {
      visibilityState = state;
    },
    dispatchVisibilityChange() {
      for (const cb of [...visibilityListeners]) cb();
    },
    runIntervals: env.runIntervals,
    getIntervalDelays: env.getIntervalDelays,
    createContainer: env.createContainer,
    cleanup() {
      globalThis.fetch = prevFetch;
      env.cleanup();
    },
  };
}

describe("useFeedPolling paused control", () => {
  test("skips interval and visibilitychange registration when paused and re-registers on resume without immediate fetch", async () => {
    let fetchCalls = 0;
    const env = setupPollingEnv(async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ lastSyncedAt: "2026-01-01T00:00:00Z" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    try {
      let latest!: UseFeedPollingResult;
      function Harness({ paused }: { paused: boolean }) {
        latest = useFeedPolling({
          activeQueryKey: "domain=ai&track=official",
          loadedCount: 20,
          initialLastSyncedAt: "2026-01-01T00:00:00Z",
          initialEvaluator: { mode: "rule", model: "rule" },
          initialBuildId: "b1",
          paused,
        });
        return React.createElement("div", { "data-status": latest.pollStatus });
      }

      const root = createRoot(env.createContainer());
      await act(async () => {
        root.render(React.createElement(Harness, { paused: true }));
      });

      assert.equal(env.getIntervalDelays().length, 0);
      assert.equal(env.visibilityListeners.size, 0);
      assert.equal(fetchCalls, 0);
      assert.equal(latest.pollStatus, "fresh");

      // Resume: registers interval and visibility listener without immediately fetching
      await act(async () => {
        root.render(React.createElement(Harness, { paused: false }));
      });
      assert.deepEqual(env.getIntervalDelays(), [5 * 60 * 1000]);
      assert.equal(env.visibilityListeners.size, 1);
      assert.equal(fetchCalls, 0);

      // Pause again: cleans up interval and visibility listener
      await act(async () => {
        root.render(React.createElement(Harness, { paused: true }));
      });
      assert.equal(env.getIntervalDelays().length, 0);
      assert.equal(env.visibilityListeners.size, 0);

      await act(async () => {
        root.unmount();
      });
    } finally {
      env.cleanup();
    }
  });

  test("aborts an in-flight automatic poll on pause and resets pollStatus to fresh instead of error", async () => {
    let capturedSignal: AbortSignal | undefined;
    let pollDataCalls = 0;

    const env = setupPollingEnv((_input, init) => {
      capturedSignal = init?.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) => {
        capturedSignal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    try {
      let latest!: UseFeedPollingResult;
      function Harness({ paused }: { paused: boolean }) {
        latest = useFeedPolling({
          activeQueryKey: "domain=ai&track=official",
          loadedCount: 20,
          initialLastSyncedAt: "2026-01-01T00:00:00Z",
          initialEvaluator: { mode: "rule", model: "rule" },
          initialBuildId: "b1",
          paused,
          onPollData: () => {
            pollDataCalls += 1;
          },
        });
        return React.createElement("div", { "data-status": latest.pollStatus });
      }

      const root = createRoot(env.createContainer());
      await act(async () => {
        root.render(React.createElement(Harness, { paused: false }));
      });

      // Trigger an automatic interval poll
      await act(async () => {
        env.runIntervals();
      });
      assert.equal(latest.pollStatus, "refreshing");
      assert.equal(capturedSignal?.aborted, false);

      // Pause while automatic request is in flight
      await act(async () => {
        root.render(React.createElement(Harness, { paused: true }));
      });

      assert.equal(capturedSignal?.aborted, true);
      assert.equal(latest.pollStatus, "fresh");
      assert.equal(pollDataCalls, 0);

      await act(async () => {
        root.unmount();
      });
    } finally {
      env.cleanup();
    }
  });

  test("still reports pollStatus error on genuine network failure", async () => {
    const env = setupPollingEnv(async () => {
      throw new Error("Network down");
    });

    try {
      let latest!: UseFeedPollingResult;
      function Harness() {
        latest = useFeedPolling({
          activeQueryKey: "domain=ai&track=official",
          loadedCount: 20,
          initialLastSyncedAt: "2026-01-01T00:00:00Z",
          initialEvaluator: { mode: "rule", model: "rule" },
          initialBuildId: "b1",
          paused: true,
        });
        return React.createElement("div", { "data-status": latest.pollStatus });
      }

      const root = createRoot(env.createContainer());
      await act(async () => {
        root.render(React.createElement(Harness));
      });

      await act(async () => {
        await latest.refreshFromServer();
      });
      assert.equal(latest.pollStatus, "error");

      await act(async () => {
        root.unmount();
      });
    } finally {
      env.cleanup();
    }
  });

  test("allows manual refreshFromServer while paused and preserves ETag caching", async () => {
    const receivedIfNoneMatch: Array<string | null> = [];
    const polledPayloads: UpdatesResponse[] = [];
    let callCount = 0;

    const env = setupPollingEnv(async (_input, init) => {
      callCount += 1;
      const headers = new Headers(init?.headers);
      receivedIfNoneMatch.push(headers.get("If-None-Match"));

      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            updates: [],
            lastSyncedAt: "2026-01-02T00:00:00Z",
            buildId: "b1",
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              ETag: '"etag-v2"',
            },
          }
        );
      }

      return new Response(null, { status: 304 });
    });

    try {
      let latest!: UseFeedPollingResult;
      function Harness() {
        latest = useFeedPolling({
          activeQueryKey: "domain=ai&track=official",
          loadedCount: 20,
          initialLastSyncedAt: "2026-01-01T00:00:00Z",
          initialEvaluator: { mode: "rule", model: "rule" },
          initialBuildId: "b1",
          paused: true,
          onPollData: (data) => {
            polledPayloads.push(data);
          },
        });
        return React.createElement("div", { "data-status": latest.pollStatus });
      }

      const root = createRoot(env.createContainer());
      await act(async () => {
        root.render(React.createElement(Harness));
      });

      // First manual refresh while paused fetches updates and stores ETag
      await act(async () => {
        await latest.refreshFromServer();
      });
      assert.equal(callCount, 1);
      assert.equal(receivedIfNoneMatch[0], null);
      assert.equal(latest.lastSyncedAt, "2026-01-02T00:00:00Z");
      assert.equal(latest.pollStatus, "fresh");
      assert.equal(polledPayloads.length, 1);
      assert.ok(latest.lastCheckedAt !== null);

      // Second manual refresh while paused sends cached ETag and handles 304
      await act(async () => {
        await latest.refreshFromServer();
      });
      assert.equal(callCount, 2);
      assert.equal(receivedIfNoneMatch[1], '"etag-v2"');
      assert.equal(latest.pollStatus, "fresh");
      assert.equal(polledPayloads.length, 1);

      await act(async () => {
        root.unmount();
      });
    } finally {
      env.cleanup();
    }
  });
});
