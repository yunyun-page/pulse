import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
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
    if (val === undefined) return new Response("Not Found", { status: 404 });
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

const store: StoreData = {
  lastSyncedAt: "2026-12-26T00:00:00.000Z",
  updates: [
    {
      id: "openai-gpt-6",
      domain: "ai",
      track: "official",
      sourceId: "openai-news",
      sourceName: "OpenAI News",
      vendor: "OpenAI",
      title: "GPT-6",
      headline: "OpenAI releases GPT-6",
      summary: ["Model release"],
      importance: "major",
      audiences: ["developer", "general"],
      category: "new_model",
      url: "https://openai.com/gpt-6",
      publishedAt: "2026-12-25T00:00:00.000Z",
      collectedAt: "2026-12-25T00:05:00.000Z",
      evaluatedBy: "rule",
    },
  ],
  snapshots: {},
  syncLogs: [],
};

test("GET /api/export returns JSON export with download headers and ETag", async () => {
  await withMockKv({ "store:v2": JSON.stringify(store) }, async () => {
    const res = await GET(new NextRequest("https://pulse.yunyun.page/api/export?domain=ai"));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-disposition") ?? "", /pulse-ai-export\.json/);
    assert.ok(res.headers.get("etag")?.startsWith('W/"export-ai-json-'));
    const body = (await res.json()) as { updates: Array<{ id: string }> };
    assert.equal(body.updates[0].id, "openai-gpt-6");
  });
});

test("GET /api/export?format=opml emits OPML outlines for domain sources", async () => {
  await withMockKv({ "store:v2": JSON.stringify(store) }, async () => {
    const res = await GET(
      new NextRequest("https://pulse.yunyun.page/api/export?domain=ai&format=opml")
    );
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /text\/x-opml/);
    const xml = await res.text();
    assert.match(xml, /<opml version="2.0">/);
    assert.match(xml, /text="OpenAI News"/);
    assert.match(xml, /xmlUrl="https:\/\/openai\.com\/news\/rss\.xml"/);
  });
});
