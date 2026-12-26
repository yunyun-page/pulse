import test from "node:test";
import assert from "node:assert/strict";
import {
  createKvGeminiQuotaStore,
  createMemoryGeminiQuotaStore,
  getPacificDateKey,
  type KvNamespaceLike,
} from "./geminiQuota";

interface RestKvHarness {
  kv: Map<string, string>;
  gets: string[];
  puts: Array<{ key: string; url: string; body: string }>;
}

async function withMockedRestKv(
  env: Partial<Record<"CLOUDFLARE_ACCOUNT_ID" | "CLOUDFLARE_KV_NAMESPACE_ID" | "CLOUDFLARE_API_TOKEN", string | undefined>>,
  fn: (harness: RestKvHarness) => Promise<void>,
  options: { failStatus?: number } = {}
): Promise<void> {
  const kv = new Map<string, string>();
  const gets: string[] = [];
  const puts: Array<{ key: string; url: string; body: string }> = [];
  const prevFetch = globalThis.fetch;
  const prevEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  };

  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const key = decodeURIComponent(url.split("/values/")[1].split("?")[0]);
    const method = init?.method ?? "GET";
    if (options.failStatus) {
      return new Response("KV error", { status: options.failStatus });
    }
    if (method === "PUT") {
      const body = String(init?.body ?? "");
      puts.push({ key, url, body });
      kv.set(key, body);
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

test("createKvGeminiQuotaStore persists counters, exhaustion, and disablement over Cloudflare KV REST across runs", async () => {
  const nowMs = Date.UTC(2026, 11, 24, 18, 0, 0);
  const dateKey = getPacificDateKey(nowMs);
  const model = "gemini-3.5-flash";
  const exhaustedUntilMs = nowMs + 6 * 60 * 60 * 1000;
  const disabledUntilMs = nowMs + 7 * 24 * 60 * 60 * 1000;

  await withMockedRestKv(
    {
      CLOUDFLARE_ACCOUNT_ID: "acc",
      CLOUDFLARE_KV_NAMESPACE_ID: "ns",
      CLOUDFLARE_API_TOKEN: "tok",
    },
    async ({ kv, gets, puts }) => {
      // Simulated CI run 1
      const run1Store = createKvGeminiQuotaStore();
      await run1Store.recordAttempt(model, nowMs);
      await run1Store.recordAttempt(model, nowMs);
      await run1Store.markExhausted(model, exhaustedUntilMs, nowMs);
      await run1Store.markDisabled(model, disabledUntilMs, nowMs);

      const dailyKey = `gemini:quota:${dateKey}:${model}`;
      const disabledKey = `gemini:disabled:${model}`;
      assert.ok(puts.some((p) => p.key === dailyKey && p.url.includes("expiration_ttl=")));
      assert.ok(puts.some((p) => p.key === disabledKey && p.url.includes("expiration_ttl=")));
      assert.deepEqual(JSON.parse(kv.get(dailyKey)!), {
        count: 2,
        exhaustedUntilMs,
      });
      assert.deepEqual(JSON.parse(kv.get(disabledKey)!), {
        disabledUntilMs,
      });

      // Simulated CI run 2: fresh store instance with empty in-memory cache
      gets.length = 0;
      const run2Store = createKvGeminiQuotaStore();
      const loaded = await run2Store.get(model, nowMs);
      assert.deepEqual(loaded, {
        count: 2,
        exhaustedUntilMs,
        disabledUntilMs,
      });
      assert.deepEqual(gets.sort(), [disabledKey, dailyKey].sort());
    }
  );
});

test("createKvGeminiQuotaStore falls back to memory with zero REST calls when Cloudflare env vars are absent", async () => {
  const nowMs = Date.UTC(2026, 11, 24, 18, 0, 0);
  const model = "gemini-3.5-flash";

  await withMockedRestKv(
    {
      CLOUDFLARE_ACCOUNT_ID: undefined,
      CLOUDFLARE_KV_NAMESPACE_ID: undefined,
      CLOUDFLARE_API_TOKEN: undefined,
    },
    async ({ gets, puts }) => {
      const store = createKvGeminiQuotaStore();
      assert.equal(await store.get(model, nowMs), null);
      await store.recordAttempt(model, nowMs);
      await store.markExhausted(model, nowMs + 10_000, nowMs);
      await store.markDisabled(model, nowMs + 60_000, nowMs);

      assert.deepEqual(await store.get(model, nowMs), {
        count: 1,
        exhaustedUntilMs: nowMs + 10_000,
        disabledUntilMs: nowMs + 60_000,
      });
      assert.equal(gets.length, 0);
      assert.equal(puts.length, 0);
    }
  );
});

test("createKvGeminiQuotaStore falls back to memory best-effort when KV REST returns HTTP errors", async () => {
  const nowMs = Date.UTC(2026, 11, 24, 18, 0, 0);
  const model = "gemini-3.5-flash";

  await withMockedRestKv(
    {
      CLOUDFLARE_ACCOUNT_ID: "acc",
      CLOUDFLARE_KV_NAMESPACE_ID: "ns",
      CLOUDFLARE_API_TOKEN: "tok",
    },
    async () => {
      const fallback = createMemoryGeminiQuotaStore();
      const store = createKvGeminiQuotaStore(fallback);

      await assert.doesNotReject(() => store.recordAttempt(model, nowMs));
      await assert.doesNotReject(() => store.markExhausted(model, nowMs + 30_000, nowMs));
      await assert.doesNotReject(() => store.markDisabled(model, nowMs + 120_000, nowMs));

      assert.deepEqual(await store.get(model, nowMs), {
        count: 1,
        exhaustedUntilMs: nowMs + 30_000,
        disabledUntilMs: nowMs + 120_000,
      });
    },
    { failStatus: 503 }
  );
});

test("createKvGeminiQuotaStore preserves kvOverride precedence over REST credentials", async () => {
  const nowMs = Date.UTC(2026, 11, 24, 18, 0, 0);
  const model = "gemini-3.5-flash";

  await withMockedRestKv(
    {
      CLOUDFLARE_ACCOUNT_ID: "acc",
      CLOUDFLARE_KV_NAMESPACE_ID: "ns",
      CLOUDFLARE_API_TOKEN: "tok",
    },
    async ({ gets, puts }) => {
      // Explicit null override bypasses REST credentials and uses memory fallback
      const nullOverrideStore = createKvGeminiQuotaStore(createMemoryGeminiQuotaStore(), null);
      await nullOverrideStore.recordAttempt(model, nowMs);
      assert.equal((await nullOverrideStore.get(model, nowMs))?.count, 1);
      assert.equal(gets.length, 0);
      assert.equal(puts.length, 0);

      // Custom KvNamespaceLike override bypasses REST credentials
      const customMap = new Map<string, string>();
      const customKv: KvNamespaceLike = {
        async get(key: string, type: "json" | "text"): Promise<any> {
          const val = customMap.get(key);
          if (val === undefined) return null;
          return type === "text" ? val : JSON.parse(val);
        },
        async put(key, value) {
          customMap.set(key, value);
        },
        async delete(key) {
          customMap.delete(key);
        },
      };
      const overrideStore = createKvGeminiQuotaStore(createMemoryGeminiQuotaStore(), customKv);
      await overrideStore.recordAttempt(model, nowMs);
      assert.equal((await overrideStore.get(model, nowMs))?.count, 1);
      assert.equal(customMap.size, 1);
      assert.equal(gets.length, 0);
      assert.equal(puts.length, 0);
    }
  );
});
