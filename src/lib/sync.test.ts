import test from "node:test";
import assert from "node:assert/strict";
import { runSync } from "./sync";
import type { SourceSnapshot, StoreData } from "./types";

test("runSync migrates legacy snapshots, preserves seenIds on error only for openrouter_models, and writes snapshots before store", async () => {
  const legacySnapshots: Record<string, SourceSnapshot> = {
    "openrouter-models": {
      sourceId: "openrouter-models",
      lastCheckedAt: "2026-12-21T00:00:00.000Z",
      lastSuccessAt: "2026-12-21T00:00:00.000Z",
      lastHash: "or-hash",
      seenIds: ["openai/gpt-5", "anthropic/claude-4"],
    },
    "openai-news": {
      sourceId: "openai-news",
      lastCheckedAt: "2026-12-21T00:00:00.000Z",
      lastSuccessAt: "2026-12-21T00:00:00.000Z",
      lastHash: "openai-hash",
      seenIds: ["openai-news:legacy-1", "openai-news:legacy-2"],
    },
    "cursor-changelog": {
      sourceId: "cursor-changelog",
      lastCheckedAt: "2026-12-21T00:00:00.000Z",
      lastSuccessAt: "2026-12-21T00:00:00.000Z",
      lastHash: "cursor-page-hash",
      seenIds: ["cursor-changelog:legacy-1"],
    },
    "hn-ai": {
      sourceId: "hn-ai",
      lastCheckedAt: "2026-12-21T00:00:00.000Z",
      lastSuccessAt: "2026-12-21T00:00:00.000Z",
      lastHash: "hn-hash",
      seenIds: ["hn-ai:legacy-rumor-id"],
    },
  };

  const legacyStore: StoreData = {
    lastSyncedAt: "2026-12-21T00:00:00.000Z",
    updates: [],
    snapshots: legacySnapshots,
    syncLogs: [],
  };

  const kv = new Map<string, string>([["store:v2", JSON.stringify(legacyStore)]]);
  const kvWrites: string[] = [];

  const prevFetch = globalThis.fetch;
  const prevEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
  };

  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_KV_NAMESPACE_ID = "test-ns";
  process.env.CLOUDFLARE_API_TOKEN = "test-token";
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/storage/kv/namespaces/")) {
      const key = decodeURIComponent(url.split("/values/")[1].split("?")[0]);
      const method = init?.method ?? "GET";
      if (method === "PUT") {
        kvWrites.push(key);
        kv.set(key, String(init?.body ?? ""));
        return new Response("{}", { status: 200 });
      }
      if (method === "DELETE") {
        kv.delete(key);
        return new Response("{}", { status: 200 });
      }
      const val = kv.get(key);
      if (val === undefined) return new Response("Not Found", { status: 404 });
      return new Response(val, { status: 200, headers: { "Content-Type": "application/json" } });
    }

    // Simulate collector HTTP failures for all upstream sources during this official-only sync
    return new Response("Upstream unavailable", { status: 503, statusText: "Service Unavailable" });
  }) as typeof fetch;

  try {
    await runSync({ domain: "ai", track: "official", useLlm: false, maxTranslationsPerSync: 0 });

    // Verify write order: snapshots:v2 MUST be written before store:v2
    const snapWriteIdx = kvWrites.indexOf("snapshots:v2");
    const storeWriteIdx = kvWrites.indexOf("store:v2");
    assert.ok(snapWriteIdx !== -1, "snapshots:v2 must be written");
    assert.ok(storeWriteIdx !== -1, "store:v2 must be written");
    assert.ok(
      snapWriteIdx < storeWriteIdx,
      `snapshots:v2 must be written before store:v2 (writes: ${kvWrites.join(", ")})`
    );

    // Verify store:v2 has zero snapshots bytes
    const persistedStore = JSON.parse(kv.get("store:v2")!) as Record<string, unknown>;
    assert.equal("snapshots" in persistedStore, false, "store:v2 must not contain snapshots");

    // Verify snapshots:v2 preserves seenIds ONLY for openrouter_models
    const persistedSnapshots = JSON.parse(kv.get("snapshots:v2")!) as Record<
      string,
      SourceSnapshot
    >;
    assert.deepEqual(persistedSnapshots["openrouter-models"].seenIds, [
      "openai/gpt-5",
      "anthropic/claude-4",
    ]);
    assert.deepEqual(persistedSnapshots["openai-news"].seenIds, []);
    assert.deepEqual(persistedSnapshots["cursor-changelog"].seenIds, []);
    assert.equal(persistedSnapshots["cursor-changelog"].lastHash, "cursor-page-hash");
    // Untouched rumor source from legacy store should also have its write-only seenIds stripped
    assert.deepEqual(persistedSnapshots["hn-ai"].seenIds, []);
  } finally {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
