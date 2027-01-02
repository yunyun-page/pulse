import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getSourcesByDomain } from "./sources";
import { readSnapshots, readStore } from "./storage";
import {
  isSourceDue,
  isTransientCollectionError,
  mapWithConcurrency,
  runSync,
} from "./sync";
import type { SourceSnapshot, StoreData } from "./types";

const VALID_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Feed</title>
<item><title>AI SDK Release</title><link>https://example.com/post-1</link><guid>item-1</guid><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate><description>AI model and LLM update</description></item>
</channel></rss>`;

const VALID_ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Releases</title>
<entry><id>atom-1</id><title>v2.0.0</title><link rel="alternate" href="https://example.com/v2"/><updated>2026-12-21T00:00:00Z</updated><summary>AI release</summary></entry>
</feed>`;

const VALID_OPENROUTER = JSON.stringify({
  data: [
    {
      id: "openai/gpt-5-mini",
      name: "GPT-5 Mini",
      created: 1766275200,
      description: "Fast reasoning model",
      context_length: 128000,
      pricing: { prompt: "0", completion: "0" },
    },
  ],
});

const VALID_HTML = `<!doctype html><html><body>
<article><a href="/changelog/v2"><h2>Version 2.0</h2></a><time datetime="2026-12-21T00:00:00Z">Dec 21</time><p>New features.</p></article>
</body></html>`;

test("isSourceDue honors pollIntervalMinutes against snapshot lastCheckedAt", () => {
  const now = Date.parse("2026-12-26T12:00:00.000Z");
  assert.equal(isSourceDue({}, { lastCheckedAt: "2026-12-26T11:59:00.000Z" }, now), true);
  assert.equal(
    isSourceDue(
      { pollIntervalMinutes: 60 },
      { lastCheckedAt: "2026-12-26T11:30:00.000Z" },
      now
    ),
    false
  );
  assert.equal(
    isSourceDue(
      { pollIntervalMinutes: 60 },
      { lastCheckedAt: "2026-12-26T10:59:00.000Z" },
      now
    ),
    true
  );
  assert.equal(isSourceDue({ pollIntervalMinutes: 60 }, undefined, now), true);
  assert.equal(
    isSourceDue({ pollIntervalMinutes: 60 }, { lastCheckedAt: "not-a-date" }, now),
    true
  );
});

test("runSync persists validators on 200, handles 304 as ok with 0 fetched, and preserves validators on transient error", async () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "pulse-sync-test-"));
  const originalCwd = process.cwd();
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };

  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_KV_NAMESPACE_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const officialSources = getSourcesByDomain("ai").filter(
    (s) => s.enabled && s.track === "official"
  );
  assert.ok(officialSources.length >= 2);

  const sourceByUrl = new Map(officialSources.map((s) => [s.url, s]));
  const errorSource = officialSources[0];
  const cachedSource = officialSources[1];

  let phase: "pass1_200" | "pass2_304_and_500" = "pass1_200";
  const seenConditionalHeaders = new Map<string, { ifNoneMatch?: string; ifModifiedSince?: string }>();

  globalThis.fetch = (async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const src = sourceByUrl.get(url);
    assert.ok(src, `Unexpected fetch URL: ${url}`);

    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (phase === "pass2_304_and_500") {
      seenConditionalHeaders.set(src.id, {
        ifNoneMatch: headers["If-None-Match"],
        ifModifiedSince: headers["If-Modified-Since"],
      });

      if (src.id === errorSource.id) {
        return new Response("Internal Server Error", {
          status: 500,
          statusText: "Internal Server Error",
        });
      }
      return new Response(null, { status: 304, statusText: "Not Modified" });
    }

    const body =
      src.type === "openrouter_models"
        ? VALID_OPENROUTER
        : src.type === "html_changelog"
          ? VALID_HTML
          : src.type === "atom"
            ? VALID_ATOM
            : VALID_RSS;

    return new Response(body, {
      status: 200,
      headers: {
        ETag: `"etag-${src.id}"`,
        "Last-Modified": "Mon, 21 Dec 2026 00:00:00 GMT",
      },
    });
  }) as typeof globalThis.fetch;

  try {
    process.chdir(tempDir);

    // Pass 1: HTTP 200 populates etag & lastModified in snapshots
    const pass1Result = await runSync({
      domain: "ai",
      track: "official",
      useLlm: false,
      maxTranslationsPerSync: 0,
    });
    assert.equal(pass1Result.reports.length, officialSources.length);
    assert.ok(pass1Result.reports.every((r) => r.status === "ok"));

    const snapshotsAfterPass1 = await readSnapshots("ai");
    const errorSnapBefore = snapshotsAfterPass1[errorSource.id];
    const cachedSnapBefore = snapshotsAfterPass1[cachedSource.id];
    assert.equal(errorSnapBefore?.etag, `"etag-${errorSource.id}"`);
    assert.equal(errorSnapBefore?.lastModified, "Mon, 21 Dec 2026 00:00:00 GMT");
    assert.equal(cachedSnapBefore?.etag, `"etag-${cachedSource.id}"`);
    assert.equal(cachedSnapBefore?.lastModified, "Mon, 21 Dec 2026 00:00:00 GMT");

    // Pass 2: errorSource returns 500, all other sources return 304
    phase = "pass2_304_and_500";
    const pass2Result = await runSync({
      domain: "ai",
      track: "official",
      useLlm: false,
      maxTranslationsPerSync: 0,
    });

    const errorReport = pass2Result.reports.find((r) => r.sourceId === errorSource.id);
    const cachedReport = pass2Result.reports.find((r) => r.sourceId === cachedSource.id);
    assert.ok(errorReport);
    assert.ok(cachedReport);

    assert.equal(errorReport.status, "error");
    assert.equal(errorReport.fetchedCount, 0);
    assert.equal(errorReport.newCount, 0);
    assert.match(errorReport.error ?? "", /HTTP 500/);

    assert.equal(cachedReport.status, "ok");
    assert.equal(cachedReport.fetchedCount, 0);
    assert.equal(cachedReport.newCount, 0);

    // Verify conditional headers were sent on Pass 2
    assert.equal(seenConditionalHeaders.get(cachedSource.id)?.ifNoneMatch, `"etag-${cachedSource.id}"`);
    assert.equal(
      seenConditionalHeaders.get(cachedSource.id)?.ifModifiedSince,
      "Mon, 21 Dec 2026 00:00:00 GMT"
    );

    const snapshotsAfterPass2 = await readSnapshots("ai");
    const errorSnapAfter = snapshotsAfterPass2[errorSource.id];
    const cachedSnapAfter = snapshotsAfterPass2[cachedSource.id];

    // Error branch must preserve validators, lastHash, and seenIds
    assert.equal(errorSnapAfter?.etag, errorSnapBefore.etag);
    assert.equal(errorSnapAfter?.lastModified, errorSnapBefore.lastModified);
    assert.equal(errorSnapAfter?.lastHash, errorSnapBefore.lastHash);
    assert.deepEqual(errorSnapAfter?.seenIds, errorSnapBefore.seenIds);
    assert.match(errorSnapAfter?.lastError ?? "", /HTTP 500/);

    // 304 branch must preserve validators, lastHash, and seenIds
    assert.equal(cachedSnapAfter?.etag, cachedSnapBefore.etag);
    assert.equal(cachedSnapAfter?.lastModified, cachedSnapBefore.lastModified);
    assert.equal(cachedSnapAfter?.lastHash, cachedSnapBefore.lastHash);
    assert.deepEqual(cachedSnapAfter?.seenIds, cachedSnapBefore.seenIds);
    assert.equal(cachedSnapAfter?.lastError, undefined);
  } finally {
    process.chdir(originalCwd);
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(tempDir, { recursive: true, force: true });
  }
});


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

test("isTransientCollectionError classifies transient server/network failures only", () => {
  assert.equal(isTransientCollectionError(new Error("HTTP 500 Internal Server Error")), true);
  assert.equal(isTransientCollectionError(new Error("HTTP 503 Service Unavailable")), true);
  assert.equal(isTransientCollectionError(new Error("fetch failed")), true);
  const timeoutErr = new Error("The operation was aborted due to timeout");
  timeoutErr.name = "TimeoutError";
  assert.equal(isTransientCollectionError(timeoutErr), true);

  assert.equal(isTransientCollectionError(new Error("HTTP 404 Not Found")), false);
  assert.equal(isTransientCollectionError(new Error("HTTP 429 Too Many Requests")), false);
  assert.equal(isTransientCollectionError(new Error("Blocked private or reserved IP address: 127.0.0.1")), false);
  assert.equal(isTransientCollectionError(new Error("Unrecognized RSS/Atom XML root")), false);
});

test("mapWithConcurrency enforces concurrency limit and preserves result order", async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const items = [10, 20, 30, 40, 50, 60];

  const results = await mapWithConcurrency(items, 2, async (item, idx) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, idx % 2 === 0 ? 15 : 5));
    inFlight--;
    if (item === 40) throw new Error("boom");
    return item * 2;
  });

  assert.ok(maxInFlight <= 2, `Expected maxInFlight <= 2, got ${maxInFlight}`);
  assert.equal(results.length, items.length);
  assert.deepEqual(
    results.map((r) => (r.status === "fulfilled" ? r.value : "ERR")),
    [20, 40, 60, "ERR", 100, 120]
  );
});

test("runSync retries transient 503 once and recovers to ok", async () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "pulse-sync-retry-test-"));
  const originalCwd = process.cwd();
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };

  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_KV_NAMESPACE_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const officialSources = getSourcesByDomain("ai").filter(
    (s) => s.enabled && s.track === "official"
  );
  const flakySource = officialSources[0];
  let flakyAttempts = 0;

  globalThis.fetch = (async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url === flakySource.url) {
      flakyAttempts++;
      if (flakyAttempts === 1) {
        return new Response("Service Unavailable", {
          status: 503,
          statusText: "Service Unavailable",
        });
      }
      return new Response(VALID_RSS, { status: 200 });
    }
    return new Response(null, { status: 304, statusText: "Not Modified" });
  }) as typeof globalThis.fetch;

  try {
    process.chdir(tempDir);
    const result = await runSync({
      domain: "ai",
      track: "official",
      useLlm: false,
      maxTranslationsPerSync: 0,
      maxRetries: 1,
      retryDelayMs: 1,
    });
    const report = result.reports.find((r) => r.sourceId === flakySource.id);
    assert.ok(report);
    assert.equal(flakyAttempts, 2);
    assert.equal(report.status, "ok");
    assert.equal(report.fetchedCount, 1);
  } finally {
    process.chdir(originalCwd);
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(tempDir, { recursive: true, force: true });
  }
});
