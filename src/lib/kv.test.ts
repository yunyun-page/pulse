import test from "node:test";
import assert from "node:assert/strict";
import { getKvBinding, getRestKvConfig, RestKvNamespace } from "./kv";

async function withRestEnv(
  env: Partial<Record<"CLOUDFLARE_ACCOUNT_ID" | "CLOUDFLARE_KV_NAMESPACE_ID" | "CLOUDFLARE_API_TOKEN", string | undefined>>,
  fn: () => Promise<void>
): Promise<void> {
  const prev = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  };
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

test("getRestKvConfig returns null when any credential is missing or blank", async () => {
  await withRestEnv(
    {
      CLOUDFLARE_ACCOUNT_ID: undefined,
      CLOUDFLARE_KV_NAMESPACE_ID: undefined,
      CLOUDFLARE_API_TOKEN: undefined,
    },
    async () => {
      assert.equal(getRestKvConfig(), null);
      assert.equal(await getKvBinding(), null);
    }
  );

  await withRestEnv(
    {
      CLOUDFLARE_ACCOUNT_ID: "acc",
      CLOUDFLARE_KV_NAMESPACE_ID: "   ",
      CLOUDFLARE_API_TOKEN: "tok",
    },
    async () => {
      assert.equal(getRestKvConfig(), null);
      assert.equal(await getKvBinding(), null);
    }
  );
});

test("getRestKvConfig trims credentials and getKvBinding returns RestKvNamespace in Node.js", async () => {
  await withRestEnv(
    {
      CLOUDFLARE_ACCOUNT_ID: " acc-1 ",
      CLOUDFLARE_KV_NAMESPACE_ID: " ns-1 ",
      CLOUDFLARE_API_TOKEN: " tok-1 ",
    },
    async () => {
      assert.deepEqual(getRestKvConfig(), {
        accountId: "acc-1",
        namespaceId: "ns-1",
        apiToken: "tok-1",
      });
      const binding = await getKvBinding();
      assert.ok(binding instanceof RestKvNamespace);
    }
  );
});

test("RestKvNamespace performs REST get, put with expiration_ttl, and delete", async () => {
  const store = new Map<string, string>();
  const requests: Array<{ url: string; method: string; auth: string | null; body?: string }> = [];
  const prevFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    requests.push({
      url,
      method,
      auth: headers.get("Authorization"),
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    const key = decodeURIComponent(url.split("/values/")[1].split("?")[0]);
    if (method === "PUT") {
      store.set(key, String(init?.body ?? ""));
      return new Response("{}", { status: 200 });
    }
    if (method === "DELETE") {
      if (!store.has(key)) return new Response("Not Found", { status: 404 });
      store.delete(key);
      return new Response("{}", { status: 200 });
    }
    const val = store.get(key);
    if (val === undefined) return new Response("Not Found", { status: 404 });
    return new Response(val, { status: 200 });
  }) as typeof fetch;

  try {
    const kv = new RestKvNamespace({
      accountId: "acc",
      namespaceId: "ns",
      apiToken: "secret",
    });

    assert.equal(await kv.get("missing:key", "json"), null);
    await kv.put("gemini:quota:20261224:model-a", JSON.stringify({ count: 2 }), {
      expirationTtl: 120.2,
    });
    assert.deepEqual(await kv.get("gemini:quota:20261224:model-a", "json"), { count: 2 });
    assert.equal(
      await kv.get("gemini:quota:20261224:model-a", "text"),
      JSON.stringify({ count: 2 })
    );

    await kv.delete("gemini:quota:20261224:model-a");
    // Deleting an already-absent key is a no-op (404 ignored)
    await kv.delete("gemini:quota:20261224:model-a");
    assert.equal(await kv.get("gemini:quota:20261224:model-a", "text"), null);

    const putReq = requests.find((r) => r.method === "PUT");
    assert.ok(putReq);
    assert.equal(putReq.auth, "Bearer secret");
    assert.match(putReq.url, /\/values\/gemini%3Aquota%3A20261224%3Amodel-a\?expiration_ttl=121$/);
  } finally {
    globalThis.fetch = prevFetch;
  }
});
