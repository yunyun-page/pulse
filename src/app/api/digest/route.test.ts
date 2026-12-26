import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { GET } from "./route";
import type { StoreData, UpdateItem } from "@/lib/types";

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

function makeItem(id: string, overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id,
    domain: "ai",
    track: "official",
    sourceId: "openai-news",
    sourceName: "OpenAI News",
    vendor: "OpenAI",
    title: `Title ${id}`,
    headline: `Headline ${id}`,
    summary: ["A substantive change"],
    importance: "major",
    audiences: ["developer"],
    category: "new_model",
    url: `https://example.com/${id}`,
    publishedAt: "2026-12-25T12:00:00.000Z",
    collectedAt: "2026-12-25T12:05:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

function makeStore(updates: UpdateItem[]): StoreData {
  return {
    lastSyncedAt: "2026-12-26T00:00:00.000Z",
    updates,
    snapshots: {},
    syncLogs: [],
  };
}

test("GET /api/digest returns ranked entries, group quotas, ETag 304 and client projection", async () => {
  const store = makeStore([
    makeItem("model-1", { category: "new_model" }),
    makeItem("model-2", { category: "new_model" }),
    makeItem("model-3", { category: "new_model" }),
    makeItem("tool-1", { category: "coding_tool" }),
    makeItem("hw-1", {
      domain: "hardware",
      vendor: "NVIDIA",
      category: "gpu_accelerator",
    }),
  ]);

  await withMockKv({ "store:v2": JSON.stringify(store) }, async () => {
    const res = await GET(
      new NextRequest("https://pulse.yunyun.page/api/digest?domain=ai&limit_models=2")
    );
    assert.equal(res.status, 200);
    const etag = res.headers.get("etag");
    assert.ok(etag && etag.startsWith('W/"digest-'));
    const body = (await res.json()) as {
      entries: Array<{ group: string; item: Record<string, unknown> }>;
      totalCandidates: number;
    };
    assert.equal(body.entries.filter((e) => e.group === "models").length, 2);
    assert.equal(body.entries.some((e) => e.item.id === "hw-1"), false);
    assert.equal("collectedAt" in body.entries[0].item, false);

    const res304 = await GET(
      new NextRequest("https://pulse.yunyun.page/api/digest?domain=ai&limit_models=2", {
        headers: { "if-none-match": etag },
      })
    );
    assert.equal(res304.status, 304);
  });
});
