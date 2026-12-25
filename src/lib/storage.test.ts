import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  readSnapshots,
  readStore,
  readStoreMeta,
  resolveEvaluatorInfo,
  writeSnapshots,
  writeStore,
} from "./storage";
import type { SourceSnapshot, StoreData, UpdateItem } from "./types";

function makeStore(overrides: Partial<StoreData> = {}): StoreData {
  return {
    lastSyncedAt: null,
    updates: [],
    snapshots: {},
    syncLogs: [],
    ...overrides,
  };
}

function makeRumorItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "rumor-1",
    track: "rumor",
    sourceId: "src",
    sourceName: "Source",
    vendor: "OpenAI",
    title: "Rumor",
    headline: "Rumor",
    summary: [],
    importance: "minor",
    audiences: ["general"],
    category: "new_model",
    url: "https://example.com/rumor",
    publishedAt: "2026-12-15T00:00:00.000Z",
    collectedAt: "2026-12-15T00:00:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

test("resolveEvaluatorInfo returns the evaluator persisted by the sync runner", () => {
  const store = makeStore({
    evaluator: {
      mode: "gemini",
      model: "gemini-4-hydrogen",
      fallbackModels: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
    },
    updates: [makeRumorItem()],
  });

  assert.deepEqual(resolveEvaluatorInfo(store), {
    mode: "gemini",
    model: "gemini-4-hydrogen",
    fallbackModels: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
  });
});

test("resolveEvaluatorInfo derives the evaluator from the newest LLM rumor item when the store predates the field", () => {
  const store = makeStore({
    updates: [
      makeRumorItem({
        id: "rumor-rule",
        evaluatedBy: "rule",
        rumor: {
          credibility: "low",
          credibilityScore: 30,
          evidenceBasis: "speculation",
          rumorType: "community_buzz",
          claim: "Rule claim",
          evidenceSummary: "Rule evidence",
          caveat: "Rule caveat",
          evaluatedBy: "rule",
        },
      }),
      makeRumorItem({
        id: "rumor-gemini",
        evaluatedBy: "gemini",
        rumor: {
          credibility: "medium",
          credibilityScore: 60,
          evidenceBasis: "single_source",
          rumorType: "insider_report",
          claim: "Gemini claim",
          evidenceSummary: "Gemini evidence",
          caveat: "Gemini caveat",
          evaluatedBy: "gemini",
          model: "gemini-3.8-flash",
        },
      }),
    ],
  });

  assert.deepEqual(resolveEvaluatorInfo(store), {
    mode: "gemini",
    model: "gemini-3.8-flash",
  });
});

test("resolveEvaluatorInfo falls back to rule mode for an empty store", () => {
  assert.deepEqual(resolveEvaluatorInfo(makeStore()), {
    mode: "rule",
    model: "gemini-4-hydrogen",
  });
});

interface MockKvContext {
  kv: Map<string, string>;
  gets: string[];
  puts: string[];
}

async function withRestKv(
  initial: Record<string, string>,
  fn: (ctx: MockKvContext) => Promise<void>
): Promise<void> {
  const kv = new Map<string, string>(Object.entries(initial));
  const gets: string[] = [];
  const puts: string[] = [];
  const prevFetch = globalThis.fetch;
  const prevEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  };

  process.env.CLOUDFLARE_ACCOUNT_ID = "acc";
  process.env.CLOUDFLARE_KV_NAMESPACE_ID = "ns";
  process.env.CLOUDFLARE_API_TOKEN = "tok";

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const key = decodeURIComponent(url.split("/values/")[1].split("?")[0]);
    const method = init?.method ?? "GET";
    if (method === "PUT") {
      puts.push(key);
      kv.set(key, String(init?.body ?? ""));
      return new Response("{}", { status: 200 });
    }
    if (method === "DELETE") {
      kv.delete(key);
      return new Response("{}", { status: 200 });
    }
    gets.push(key);
    const val = kv.get(key);
    if (val === undefined) return new Response("Not Found", { status: 404 });
    return new Response(val, { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    await fn({ kv, gets, puts });
  } finally {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("writeStore omits snapshots from serialized store:v2 and store:hw:v2 and readStore does not read snapshots keys", async () => {
  await withRestKv({}, async ({ kv, gets, puts }) => {
    const aiSnapshot: SourceSnapshot = {
      sourceId: "openrouter-models",
      lastCheckedAt: "2026-12-22T00:00:00.000Z",
      seenIds: ["openai/gpt-5"],
    };

    await writeStore(
      makeStore({
        lastSyncedAt: "2026-12-22T00:00:00.000Z",
        snapshots: { "openrouter-models": aiSnapshot },
      }),
      "ai"
    );
    await writeStore(
      makeStore({
        lastSyncedAt: "2026-12-22T00:00:00.000Z",
        snapshots: { "nvidia-blog": { ...aiSnapshot, sourceId: "nvidia-blog" } },
      }),
      "hardware"
    );

    assert.deepEqual(puts, ["store:v2", "store:meta:v1", "store:hw:v2", "store:meta:hw:v1"]);
    const rawAi = kv.get("store:v2")!;
    const rawHw = kv.get("store:hw:v2")!;
    assert.equal("snapshots" in JSON.parse(rawAi), false);
    assert.equal("snapshots" in JSON.parse(rawHw), false);
    assert.deepEqual(JSON.parse(kv.get("store:meta:v1")!), {
      lastSyncedAt: "2026-12-22T00:00:00.000Z",
    });
    assert.deepEqual(JSON.parse(kv.get("store:meta:hw:v1")!), {
      lastSyncedAt: "2026-12-22T00:00:00.000Z",
    });

    gets.length = 0;
    const loadedAi = await readStore("ai");
    const loadedHw = await readStore("hardware");
    assert.deepEqual(gets, ["store:v2", "store:hw:v2"]);
    assert.deepEqual(loadedAi.snapshots, {});
    assert.deepEqual(loadedHw.snapshots, {});

    gets.length = 0;
    assert.deepEqual(await readStoreMeta("ai"), {
      lastSyncedAt: "2026-12-22T00:00:00.000Z",
    });
    assert.deepEqual(await readStoreMeta("hardware"), {
      lastSyncedAt: "2026-12-22T00:00:00.000Z",
    });
    assert.deepEqual(gets, ["store:meta:v1", "store:meta:hw:v1"]);
  });
});

test("readStoreMeta returns null when metadata key is absent or invalid and normalizes null lastSyncedAt", async () => {
  await withRestKv(
    {
      "store:v2": JSON.stringify(makeStore({ lastSyncedAt: "2026-12-22T00:00:00.000Z" })),
    },
    async ({ kv, gets }) => {
      assert.equal(await readStoreMeta("ai"), null);
      assert.equal(await readStoreMeta("hardware"), null);
      assert.deepEqual(gets, ["store:meta:v1", "store:meta:hw:v1"]);

      kv.set("store:meta:v1", JSON.stringify({ lastSyncedAt: null }));
      kv.set("store:meta:hw:v1", JSON.stringify({ lastSyncedAt: "" }));
      assert.deepEqual(await readStoreMeta("ai"), { lastSyncedAt: null });
      assert.equal(await readStoreMeta("hardware"), null);
    }
  );
});

test("readSnapshots migrates legacy snapshots from store:v2 and store:hw:v2 once, then reads dedicated keys", async () => {
  const legacyAiSnapshots: Record<string, SourceSnapshot> = {
    "openrouter-models": {
      sourceId: "openrouter-models",
      lastCheckedAt: "2026-12-21T00:00:00.000Z",
      seenIds: ["openai/gpt-5", "anthropic/claude-4"],
    },
    "cursor-changelog": {
      sourceId: "cursor-changelog",
      lastCheckedAt: "2026-12-21T00:00:00.000Z",
      lastHash: "legacy-page-hash",
      seenIds: ["legacy-id"],
    },
  };
  const legacyHwSnapshots: Record<string, SourceSnapshot> = {
    "nvidia-blog": {
      sourceId: "nvidia-blog",
      lastCheckedAt: "2026-12-21T00:00:00.000Z",
      lastHash: "hw-hash",
      seenIds: ["hw-legacy-id"],
    },
  };

  await withRestKv(
    {
      "store:v2": JSON.stringify(makeStore({ snapshots: legacyAiSnapshots })),
      "store:hw:v2": JSON.stringify(makeStore({ snapshots: legacyHwSnapshots })),
    },
    async ({ kv, gets, puts }) => {
      // First run: snapshots:v2 and snapshots:hw:v2 are absent -> fall back to legacy store keys
      const migratedAi = await readSnapshots("ai");
      const migratedHw = await readSnapshots("hardware");
      assert.deepEqual(migratedAi, legacyAiSnapshots);
      assert.deepEqual(migratedHw, legacyHwSnapshots);
      assert.deepEqual(gets, ["snapshots:v2", "store:v2", "snapshots:hw:v2", "store:hw:v2"]);

      // Persist to dedicated keys
      const nextAi: Record<string, SourceSnapshot> = {
        "openrouter-models": legacyAiSnapshots["openrouter-models"],
        "cursor-changelog": { ...legacyAiSnapshots["cursor-changelog"], seenIds: [] },
      };
      const nextHw: Record<string, SourceSnapshot> = {
        "nvidia-blog": { ...legacyHwSnapshots["nvidia-blog"], seenIds: [] },
      };
      await writeSnapshots(nextAi, "ai");
      await writeSnapshots(nextHw, "hardware");
      assert.deepEqual(puts, ["snapshots:v2", "snapshots:hw:v2"]);
      assert.ok(kv.has("snapshots:v2"));
      assert.ok(kv.has("snapshots:hw:v2"));

      // Subsequent runs: read only from dedicated keys, never touching store:v2 / store:hw:v2
      gets.length = 0;
      assert.deepEqual(await readSnapshots("ai"), nextAi);
      assert.deepEqual(await readSnapshots("hardware"), nextHw);
      assert.deepEqual(gets, ["snapshots:v2", "snapshots:hw:v2"]);
    }
  );
});

test("local filesystem storage splits snapshots into data/snapshots*.json and migrates legacy data/store*.json", async () => {
  const prevCwd = process.cwd();
  const prevEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  };
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_KV_NAMESPACE_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;

  const tmpDir = await mkdtemp(path.join(os.tmpdir(), "pulse-storage-test-"));
  try {
    process.chdir(tmpDir);
    const dataDir = path.join(tmpDir, "data");
    await mkdir(dataDir, { recursive: true });

    const legacySnap: Record<string, SourceSnapshot> = {
      "openrouter-models": {
        sourceId: "openrouter-models",
        lastCheckedAt: "2026-12-21T00:00:00.000Z",
        seenIds: ["openai/gpt-5"],
      },
    };
    await writeFile(
      path.join(dataDir, "store.json"),
      JSON.stringify(makeStore({ snapshots: legacySnap })),
      "utf-8"
    );

    // Fallback read from data/store.json when data/snapshots.json does not exist
    assert.deepEqual(await readSnapshots("ai"), legacySnap);

    // Writing snapshots creates data/snapshots.json and data/snapshots-hardware.json
    await writeSnapshots(legacySnap, "ai");
    await writeSnapshots({}, "hardware");
    const aiSnapFile = JSON.parse(
      await readFile(path.join(dataDir, "snapshots.json"), "utf-8")
    );
    const hwSnapFile = JSON.parse(
      await readFile(path.join(dataDir, "snapshots-hardware.json"), "utf-8")
    );
    assert.deepEqual(aiSnapFile, legacySnap);
    assert.deepEqual(hwSnapFile, {});

    // readStoreMeta returns null before local store-meta*.json files exist
    assert.equal(await readStoreMeta("ai"), null);
    assert.equal(await readStoreMeta("hardware"), null);

    // writeStore omits snapshots from data/store.json and data/store-hardware.json
    // and writes matching data/store-meta*.json files
    await writeStore(
      makeStore({ lastSyncedAt: "2026-12-22T01:00:00.000Z", snapshots: legacySnap }),
      "ai"
    );
    await writeStore(
      makeStore({ lastSyncedAt: "2026-12-22T02:00:00.000Z", snapshots: legacySnap }),
      "hardware"
    );
    const aiStoreFile = JSON.parse(await readFile(path.join(dataDir, "store.json"), "utf-8"));
    const hwStoreFile = JSON.parse(
      await readFile(path.join(dataDir, "store-hardware.json"), "utf-8")
    );
    const aiMetaFile = JSON.parse(
      await readFile(path.join(dataDir, "store-meta.json"), "utf-8")
    );
    const hwMetaFile = JSON.parse(
      await readFile(path.join(dataDir, "store-meta-hardware.json"), "utf-8")
    );
    assert.equal("snapshots" in aiStoreFile, false);
    assert.equal("snapshots" in hwStoreFile, false);
    assert.deepEqual(aiMetaFile, { lastSyncedAt: "2026-12-22T01:00:00.000Z" });
    assert.deepEqual(hwMetaFile, { lastSyncedAt: "2026-12-22T02:00:00.000Z" });
    assert.deepEqual(await readStoreMeta("ai"), {
      lastSyncedAt: "2026-12-22T01:00:00.000Z",
    });
    assert.deepEqual(await readStoreMeta("hardware"), {
      lastSyncedAt: "2026-12-22T02:00:00.000Z",
    });
  } finally {
    process.chdir(prevCwd);
    await rm(tmpDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
