import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { installDomEnvironment } from "../../tests/domHarness";
import {
  parseUpdatesResponse,
  useFeedPolling,
  type UpdatesResponse,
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
          initialSyncLogs: [],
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
          initialSyncLogs: [],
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
          initialSyncLogs: [],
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
          initialSyncLogs: [],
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
