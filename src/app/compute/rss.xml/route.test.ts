import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "./route";
import type { StoreData } from "@/lib/types";

function withMockKv(
  initial: Record<string, string>,
  fn: (kv: Map<string, string>) => Promise<void>
): Promise<void> {
  const kv = new Map<string, string>(Object.entries(initial));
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
    const val = kv.get(key);
    if (val === undefined) {
      return new Response("Not Found", { status: 404 });
    }
    return new Response(val, {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  return fn(kv).finally(() => {
    globalThis.fetch = prevFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

function makeStore(overrides: Partial<StoreData> = {}): StoreData {
  return {
    lastSyncedAt: "2026-12-22T02:00:00.500Z",
    updates: [
      {
        id: "nvidia-blackwell-ultra",
        sourceId: "nvidia-blog",
        sourceName: "NVIDIA Blog",
        vendor: "NVIDIA",
        domain: "hardware",
        track: "official",
        category: "gpu_accelerator",
        title: "Blackwell Ultra Launch",
        headline: "Blackwell Ultra Launch",
        url: "https://blogs.nvidia.com/blackwell-ultra",
        publishedAt: "2026-12-22T01:45:00.000Z",
        collectedAt: "2026-12-22T01:50:00.000Z",
        summary: ["Next-generation AI compute architecture."],
        importance: "major",
        audiences: ["developer", "general"],
        evaluatedBy: "rule",
      },
    ],
    snapshots: {},
    syncLogs: [],
    ...overrides,
  };
}

test("GET /compute/rss.xml emits ETag and Last-Modified and returns 304 for matching validators", async () => {
  const initialStore = makeStore();

  await withMockKv({ "store:hw:v2": JSON.stringify(initialStore) }, async (kv) => {
    const res = await GET(new Request("https://pulse.yunyun.page/compute/rss.xml"));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/rss+xml; charset=utf-8");
    assert.equal(res.headers.get("cache-control"), "public, max-age=300");

    const etag = res.headers.get("etag");
    assert.ok(etag && etag.startsWith('W/"'), `expected weak ETag, got ${etag}`);

    const lastModified = res.headers.get("last-modified");
    assert.equal(lastModified, "Tue, 22 Dec 2026 02:00:00 GMT");

    const xml = await res.text();
    assert.ok(xml.includes("<rss version=\"2.0\""));
    assert.ok(xml.includes("Blackwell Ultra Launch"));

    // Matching If-None-Match returns 304 with empty body
    const etag304 = await GET(
      new Request("https://pulse.yunyun.page/compute/rss.xml", {
        headers: { "if-none-match": etag },
      })
    );
    assert.equal(etag304.status, 304);
    assert.equal(etag304.headers.get("etag"), etag);
    assert.equal(etag304.headers.get("last-modified"), lastModified);
    assert.equal(etag304.headers.get("cache-control"), "public, max-age=300");
    assert.equal(await etag304.text(), "");

    // Matching If-Modified-Since (with sub-second truncation on lastSyncedAt) returns 304
    const ims304 = await GET(
      new Request("https://pulse.yunyun.page/compute/rss.xml", {
        headers: { "if-modified-since": lastModified },
      })
    );
    assert.equal(ims304.status, 304);
    assert.equal(ims304.headers.get("etag"), etag);
    assert.equal(ims304.headers.get("last-modified"), lastModified);
    assert.equal(ims304.headers.get("cache-control"), "public, max-age=300");
    assert.equal(await ims304.text(), "");

    // Older If-Modified-Since returns 200
    const ims200 = await GET(
      new Request("https://pulse.yunyun.page/compute/rss.xml", {
        headers: { "if-modified-since": "Tue, 22 Dec 2026 01:59:59 GMT" },
      })
    );
    assert.equal(ims200.status, 200);
    assert.ok((await ims200.text()).includes("Blackwell Ultra Launch"));

    // RFC 9110 precedence: mismatched If-None-Match overrides matching If-Modified-Since
    const precedence200 = await GET(
      new Request("https://pulse.yunyun.page/compute/rss.xml", {
        headers: {
          "if-none-match": 'W/"stale-etag"',
          "if-modified-since": lastModified,
        },
      })
    );
    assert.equal(precedence200.status, 200);
    assert.ok((await precedence200.text()).includes("Blackwell Ultra Launch"));

    // Updating the store changes the ETag
    const updatedStore = makeStore({
      updates: [
        {
          ...initialStore.updates[0],
          id: "amd-mi400",
          title: "MI400 Launch",
          headline: "MI400 Launch",
        },
      ],
    });
    kv.set("store:hw:v2", JSON.stringify(updatedStore));

    const updatedRes = await GET(
      new Request("https://pulse.yunyun.page/compute/rss.xml", {
        headers: { "if-none-match": etag },
      })
    );
    assert.equal(updatedRes.status, 200);
    const updatedEtag = updatedRes.headers.get("etag");
    assert.ok(updatedEtag && updatedEtag !== etag, "expected ETag to change after store update");
  });
});

test("GET /compute/rss.xml falls back to first item publishedAt when lastSyncedAt is null and omits Last-Modified when none is valid", async () => {
  const fallbackStore = makeStore({
    lastSyncedAt: null,
  });

  await withMockKv({ "store:hw:v2": JSON.stringify(fallbackStore) }, async (kv) => {
    const res = await GET(new Request("https://pulse.yunyun.page/compute/rss.xml"));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("last-modified"), "Tue, 22 Dec 2026 01:45:00 GMT");

    kv.set(
      "store:hw:v2",
      JSON.stringify(
        makeStore({
          lastSyncedAt: "invalid-date",
          updates: [],
        })
      )
    );
    const emptyRes = await GET(new Request("https://pulse.yunyun.page/compute/rss.xml"));
    assert.equal(emptyRes.status, 200);
    assert.equal(emptyRes.headers.get("last-modified"), null);
  });
});
