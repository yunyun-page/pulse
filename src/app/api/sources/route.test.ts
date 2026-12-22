import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "./route";
import type { StoreData } from "@/lib/types";

function withMockKv(
  initial: Record<string, string>,
  fn: (requestedKeys: string[]) => Promise<void>
): Promise<void> {
  const kv = new Map<string, string>(Object.entries(initial));
  const requestedKeys: string[] = [];
  const prevFetch = globalThis.fetch;
  const prevEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  };

  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_KV_NAMESPACE_ID = "test-ns";
  process.env.CLOUDFLARE_API_TOKEN = "test-token";

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const key = decodeURIComponent(url.split("/values/")[1].split("?")[0]);
    requestedKeys.push(key);
    const val = kv.get(key);
    if (val === undefined) {
      return new Response("Not Found", { status: 404 });
    }
    return new Response(val, {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  return fn(requestedKeys).finally(() => {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

test("GET /api/sources omits snapshot/seenIds, sets Cache-Control and weak ETag, and supports 304", async () => {
  const storePayload: StoreData = {
    lastSyncedAt: "2026-12-22T01:00:00.000Z",
    updates: [],
    snapshots: {
      "openai-news": {
        sourceId: "openai-news",
        lastCheckedAt: "2026-12-22T01:00:00.000Z",
        seenIds: ["should-never-appear-in-api-sources"],
      },
    },
    syncLogs: [
      {
        sourceId: "openai-news",
        sourceName: "OpenAI News",
        vendor: "OpenAI",
        type: "rss",
        domain: "ai",
        track: "official",
        status: "ok",
        fetchedCount: 12,
        newCount: 2,
      },
    ],
  };

  await withMockKv({ "store:v2": JSON.stringify(storePayload) }, async (requestedKeys) => {
    const res = await GET(new NextRequest("https://pulse.yunyun.page/api/sources?domain=ai"));
    assert.equal(res.status, 200);
    assert.equal(
      res.headers.get("cache-control"),
      "public, max-age=30, stale-while-revalidate=120"
    );

    const etag = res.headers.get("etag");
    assert.ok(etag && etag.startsWith('W/"'), `expected weak ETag, got ${etag}`);

    const text = await res.text();
    assert.ok(!text.includes("seenIds"), "response must not include seenIds");
    assert.ok(!text.includes("should-never-appear-in-api-sources"));

    const json = JSON.parse(text) as {
      domain: string;
      lastSyncedAt: string | null;
      sources: Array<Record<string, unknown>>;
    };
    assert.equal(json.domain, "ai");
    assert.equal(json.lastSyncedAt, "2026-12-22T01:00:00.000Z");
    assert.ok(json.sources.length > 0);
    for (const src of json.sources) {
      assert.equal("snapshot" in src, false, "source entry should omit snapshot");
    }
    const openai = json.sources.find((s) => s.id === "openai-news");
    assert.ok(openai);
    assert.deepEqual(openai.lastReport, storePayload.syncLogs[0]);

    // Must not issue any extra KV read for snapshots:v2
    assert.deepEqual(requestedKeys, ["store:v2"]);

    // Matching If-None-Match returns 304 Not Modified
    const notModified = await GET(
      new NextRequest("https://pulse.yunyun.page/api/sources?domain=ai", {
        headers: { "if-none-match": etag },
      })
    );
    assert.equal(notModified.status, 304);
    assert.equal(notModified.headers.get("etag"), etag);
    assert.equal(
      notModified.headers.get("cache-control"),
      "public, max-age=30, stale-while-revalidate=120"
    );
    assert.equal(await notModified.text(), "");

    // Non-matching If-None-Match returns 200
    const mismatch = await GET(
      new NextRequest("https://pulse.yunyun.page/api/sources?domain=ai", {
        headers: { "if-none-match": 'W/"different-etag"' },
      })
    );
    assert.equal(mismatch.status, 200);
  });
});

test("GET /api/sources?domain=compute maps to hardware domain and reads store:hw:v2 only", async () => {
  const hwStore = {
    lastSyncedAt: "2026-12-22T02:00:00.000Z",
    updates: [],
    syncLogs: [],
  };

  await withMockKv({ "store:hw:v2": JSON.stringify(hwStore) }, async (requestedKeys) => {
    const res = await GET(
      new NextRequest("https://pulse.yunyun.page/api/sources?domain=compute")
    );
    assert.equal(res.status, 200);
    const json = (await res.json()) as {
      domain: string;
      lastSyncedAt: string | null;
      sources: Array<Record<string, unknown>>;
    };
    assert.equal(json.domain, "hardware");
    assert.equal(json.lastSyncedAt, "2026-12-22T02:00:00.000Z");
    assert.ok(json.sources.length > 0);
    assert.deepEqual(requestedKeys, ["store:hw:v2"]);
  });
});
