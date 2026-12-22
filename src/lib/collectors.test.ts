import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { performance } from "node:perf_hooks";
import { collectFromSource, formatPricePerMillion } from "./collectors";
import type { SourceConfig, SourceSnapshot, SourceType } from "./types";

interface OpenRouterFixture {
  data: Array<{
    id: string;
    pricing?: { prompt?: string; completion?: string };
  }>;
}

const fixture = JSON.parse(
  readFileSync(new URL("../../tests/fixtures/openrouter-models.json", import.meta.url), "utf8")
) as OpenRouterFixture;

function makeSource(type: SourceType, url = "https://example.com/feed"): SourceConfig {
  return {
    id: `test-${type}`,
    name: `Test ${type}`,
    vendor: "TestVendor",
    url,
    type,
    domain: "ai",
    track: type === "hn_algolia" || type === "hf_daily_papers" ? "rumor" : "official",
    defaultAudiences: ["developer"],
    defaultCategory: "new_feature",
    enabled: true,
  };
}

async function withMockFetch(
  impl: typeof globalThis.fetch,
  fn: () => Promise<void>
): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Feed</title>
<item><title>AI Model Launch</title><link>https://example.com/1</link><guid>rss-1</guid><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate><description>Release notes</description></item>
</channel></rss>`;

const SAMPLE_ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Releases</title>
<entry><id>atom-1</id><title>v1.2.0</title><link rel="alternate" href="https://example.com/releases/1.2.0"/><updated>2026-12-21T00:00:00Z</updated><summary>Release summary</summary></entry>
</feed>`;

const SAMPLE_OPENROUTER = JSON.stringify({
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

const SAMPLE_HTML = `<!doctype html><html><body>
<article><a href="/changelog/v2"><h2>Version 2.0</h2></a><time datetime="2026-12-21T00:00:00Z">Dec 21</time><p>New editor features.</p></article>
</body></html>`;

const SAMPLE_HN = JSON.stringify({
  hits: [
    {
      objectID: "42001",
      title: "New LLM inference benchmark",
      url: "https://example.com/llm-bench",
      points: 120,
      num_comments: 45,
      author: "alice",
      created_at: "2026-12-21T00:00:00.000Z",
    },
  ],
});

const SAMPLE_HF = JSON.stringify([
  {
    publishedAt: "2026-12-21T00:00:00.000Z",
    paper: {
      id: "2612.00001",
      title: "Efficient Transformer Caching",
      summary: "Paper abstract",
      publishedAt: "2026-12-21T00:00:00.000Z",
      upvotes: 88,
    },
  },
]);

test("OpenRouter sentinel pricing is shown as dynamic instead of a negative dollar amount", () => {
  const flint = fixture.data.find((model) => model.id === "~recursive/flint-latest");
  assert.ok(flint);
  assert.equal(formatPricePerMillion(flint!.pricing?.prompt), "Dynamic (auto-routed)");
  assert.equal(formatPricePerMillion(flint!.pricing?.completion), "Dynamic (auto-routed)");
});

test("zero pricing is free and regular pricing is formatted per million tokens", () => {
  const free = fixture.data.find((model) => model.id === "openai/gpt-5-mini");
  const paid = fixture.data.find((model) => model.id === "example/paid-model");
  assert.equal(formatPricePerMillion(free?.pricing?.prompt), "Free ($0)");
  assert.equal(formatPricePerMillion(paid?.pricing?.prompt), "$2.00/1M");
  assert.equal(formatPricePerMillion(paid?.pricing?.completion), "$8.00/1M");
});

test("missing or invalid pricing falls back to TBD", () => {
  assert.equal(formatPricePerMillion(undefined), "TBD");
  assert.equal(formatPricePerMillion(null), "TBD");
  assert.equal(formatPricePerMillion(""), "TBD");
  assert.equal(formatPricePerMillion("not-a-number"), "TBD");
});

test("numeric zero is treated as free rather than missing", () => {
  assert.equal(formatPricePerMillion(0), "Free ($0)");
  assert.equal(formatPricePerMillion("0"), "Free ($0)");
});

test("collectFromSource sends conditional validators and omits Cache-Control: no-cache", async () => {
  const seenHeaders: Array<Record<string, string>> = [];
  const source = makeSource("rss");

  await withMockFetch(
    async (_input, init) => {
      seenHeaders.push({ ...((init?.headers ?? {}) as Record<string, string>) });
      return new Response(SAMPLE_RSS, {
        status: 200,
        headers: {
          ETag: 'W/"etag-v1"',
          "Last-Modified": "Mon, 21 Dec 2026 00:00:00 GMT",
        },
      });
    },
    async () => {
      const first = await collectFromSource(source, undefined, 5);
      assert.equal(first.nextSnapshot.etag, 'W/"etag-v1"');
      assert.equal(first.nextSnapshot.lastModified, "Mon, 21 Dec 2026 00:00:00 GMT");

      await collectFromSource(source, first.nextSnapshot, 5);
    }
  );

  assert.equal(seenHeaders.length, 2);
  assert.equal(seenHeaders[0]["Cache-Control"], undefined);
  assert.equal(seenHeaders[0]["If-None-Match"], undefined);
  assert.equal(seenHeaders[0]["If-Modified-Since"], undefined);

  assert.equal(seenHeaders[1]["Cache-Control"], undefined);
  assert.equal(seenHeaders[1]["If-None-Match"], 'W/"etag-v1"');
  assert.equal(seenHeaders[1]["If-Modified-Since"], "Mon, 21 Dec 2026 00:00:00 GMT");
});

test("HTTP 304 fast path skips body parsing and preserves snapshot state across all collector types", async () => {
  const types: SourceType[] = [
    "rss",
    "atom",
    "openrouter_models",
    "html_changelog",
    "hn_algolia",
    "hf_daily_papers",
  ];

  for (const type of types) {
    let textCalled = false;
    const prevSnapshot: SourceSnapshot = {
      sourceId: `test-${type}`,
      lastCheckedAt: "2026-12-20T00:00:00.000Z",
      lastSuccessAt: "2026-12-20T00:00:00.000Z",
      lastHash: `hash-${type}`,
      seenIds: [`${type}:item-1`, `${type}:item-2`],
      lastError: "previous transient failure",
      etag: `"etag-${type}"`,
      lastModified: "Sun, 20 Dec 2026 00:00:00 GMT",
    };

    await withMockFetch(
      async (_input, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        assert.equal(headers["If-None-Match"], `"etag-${type}"`);
        assert.equal(headers["If-Modified-Since"], "Sun, 20 Dec 2026 00:00:00 GMT");

        return {
          ok: false,
          status: 304,
          statusText: "Not Modified",
          headers: new Headers(),
          async text() {
            textCalled = true;
            throw new Error("text() must not be called on HTTP 304");
          },
        } as unknown as Response;
      },
      async () => {
        const out = await collectFromSource(makeSource(type), prevSnapshot, 5);
        assert.equal(textCalled, false, `text() was called for ${type} on 304`);
        assert.deepEqual(out.candidates, []);
        assert.equal(out.fetchedCount, 0);
        assert.equal(out.nextSnapshot.sourceId, prevSnapshot.sourceId);
        assert.equal(out.nextSnapshot.lastHash, prevSnapshot.lastHash);
        assert.deepEqual(out.nextSnapshot.seenIds, prevSnapshot.seenIds);
        assert.equal(out.nextSnapshot.etag, prevSnapshot.etag);
        assert.equal(out.nextSnapshot.lastModified, prevSnapshot.lastModified);
        assert.equal(out.nextSnapshot.lastError, undefined);
        assert.ok(out.nextSnapshot.lastSuccessAt);
      }
    );
  }
});

test("HTTP 200 captures validators and clears stale validators when upstream omits them", async () => {
  const source = makeSource("openrouter_models");
  let callCount = 0;

  await withMockFetch(
    async () => {
      callCount++;
      if (callCount === 1) {
        return new Response(SAMPLE_OPENROUTER, {
          status: 200,
          headers: {
            ETag: '"or-v1"',
            "Last-Modified": "Mon, 21 Dec 2026 01:00:00 GMT",
          },
        });
      }
      return new Response(SAMPLE_OPENROUTER, {
        status: 200,
        headers: {
          ETag: '"or-v2"',
        },
      });
    },
    async () => {
      const pass1 = await collectFromSource(source, undefined, 5);
      assert.equal(pass1.nextSnapshot.etag, '"or-v1"');
      assert.equal(pass1.nextSnapshot.lastModified, "Mon, 21 Dec 2026 01:00:00 GMT");

      const pass2 = await collectFromSource(source, pass1.nextSnapshot, 5);
      assert.equal(pass2.nextSnapshot.etag, '"or-v2"');
      assert.equal(pass2.nextSnapshot.lastModified, undefined);
    }
  );
});

test("non-304 HTTP error statuses throw errors", async () => {
  for (const status of [404, 429, 500, 503]) {
    await withMockFetch(
      async () => new Response("upstream error", { status, statusText: "Upstream Error" }),
      async () => {
        await assert.rejects(
          () => collectFromSource(makeSource("rss"), undefined, 5),
          new RegExp(`HTTP ${status}`)
        );
      }
    );
  }
});

test("benchmark: two consecutive sync passes transfer 0 body bytes and run faster on 304 pass 2", async () => {
  const largeRssItems = Array.from({ length: 250 }, (_, i) =>
    `<item><title>AI Release ${i}</title><link>https://example.com/rss/${i}</link><guid>rss-${i}</guid><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate><description>Detailed release notes for AI update ${i} with model benchmarks and API improvements.</description></item>`
  ).join("");
  const largeAtomEntries = Array.from({ length: 250 }, (_, i) =>
    `<entry><id>atom-${i}</id><title>Release v1.${i}.0</title><link rel="alternate" href="https://example.com/atom/${i}"/><updated>2026-12-21T00:00:00Z</updated><summary>Changelog entry ${i} covering runtime optimizations.</summary></entry>`
  ).join("");
  const largeOpenRouter = JSON.stringify({
    data: Array.from({ length: 300 }, (_, i) => ({
      id: `vendor/model-${i}`,
      name: `Model ${i}`,
      created: 1766275200 - i * 60,
      description: `Production model ${i} supporting long context and structured outputs.`,
      context_length: 128000,
      pricing: { prompt: "0.000001", completion: "0.000002" },
    })),
  });
  const largeHtml = `<!doctype html><html><body>${Array.from({ length: 150 }, (_, i) =>
    `<article><a href="/changelog/v${i}"><h2>Version ${i}</h2></a><time datetime="2026-12-21T00:00:00Z">Dec 21</time><p>Changelog details for version ${i}.</p></article>`
  ).join("")}</body></html>`;
  const largeHn = JSON.stringify({
    hits: Array.from({ length: 250 }, (_, i) => ({
      objectID: String(50000 + i),
      title: `LLM inference optimization post ${i}`,
      url: `https://example.com/hn/${i}`,
      points: 100 + i,
      num_comments: 20,
      author: "researcher",
      created_at: "2026-12-21T00:00:00.000Z",
    })),
  });
  const largeHf = JSON.stringify(
    Array.from({ length: 200 }, (_, i) => ({
      publishedAt: "2026-12-21T00:00:00.000Z",
      paper: {
        id: `2612.${String(i).padStart(5, "0")}`,
        title: `Transformer Scaling Paper ${i}`,
        summary: `Abstract describing conditional caching and efficiency gains for run ${i}.`,
        publishedAt: "2026-12-21T00:00:00.000Z",
        upvotes: 10 + i,
      },
    }))
  );

  const routes: Record<string, { type: SourceType; body: string; etag: string; lastModified: string }> = {
    "/rss": {
      type: "rss",
      body: `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Feed</title>${largeRssItems}</channel></rss>`,
      etag: '"bench-rss-v1"',
      lastModified: "Mon, 21 Dec 2026 00:00:00 GMT",
    },
    "/atom": {
      type: "atom",
      body: `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title>${largeAtomEntries}</feed>`,
      etag: '"bench-atom-v1"',
      lastModified: "Mon, 21 Dec 2026 00:00:00 GMT",
    },
    "/openrouter": {
      type: "openrouter_models",
      body: largeOpenRouter,
      etag: '"bench-or-v1"',
      lastModified: "Mon, 21 Dec 2026 00:00:00 GMT",
    },
    "/changelog": {
      type: "html_changelog",
      body: largeHtml,
      etag: '"bench-html-v1"',
      lastModified: "Mon, 21 Dec 2026 00:00:00 GMT",
    },
    "/hn": {
      type: "hn_algolia",
      body: largeHn,
      etag: '"bench-hn-v1"',
      lastModified: "Mon, 21 Dec 2026 00:00:00 GMT",
    },
    "/hf": {
      type: "hf_daily_papers",
      body: largeHf,
      etag: '"bench-hf-v1"',
      lastModified: "Mon, 21 Dec 2026 00:00:00 GMT",
    },
  };

  let currentPassBytes = 0;
  let status304Count = 0;

  const server = createServer((req, res) => {
    const entry = routes[req.url ?? ""];
    if (!entry) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    if (
      req.headers["if-none-match"] === entry.etag &&
      req.headers["if-modified-since"] === entry.lastModified
    ) {
      status304Count++;
      res.writeHead(304, {
        ETag: entry.etag,
        "Last-Modified": entry.lastModified,
      });
      res.end();
      return;
    }

    const buf = Buffer.from(entry.body, "utf8");
    currentPassBytes += buf.byteLength;
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Length": String(buf.byteLength),
      ETag: entry.etag,
      "Last-Modified": entry.lastModified,
    });
    res.end(buf);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  const sources = Object.entries(routes).map(([path, r]) =>
    makeSource(r.type, `${baseUrl}${path}`)
  );

  try {
    // Pass 1: Cold sync (HTTP 200 for all 6 collector types)
    currentPassBytes = 0;
    const pass1Start = performance.now();
    const pass1Outputs = await Promise.all(
      sources.map((src) => collectFromSource(src, undefined, 10))
    );
    const pass1Ms = performance.now() - pass1Start;
    const pass1Bytes = currentPassBytes;

    assert.ok(pass1Bytes > 100_000, `Expected >100KB on pass 1, got ${pass1Bytes}`);
    assert.equal(status304Count, 0);
    for (const out of pass1Outputs) {
      assert.ok(out.fetchedCount > 0);
      assert.ok(out.candidates.length > 0);
      assert.ok(out.nextSnapshot.etag);
      assert.ok(out.nextSnapshot.lastModified);
    }

    // Pass 2: Warm sync (HTTP 304 for all 6 collector types)
    currentPassBytes = 0;
    const pass2Start = performance.now();
    const pass2Outputs = await Promise.all(
      sources.map((src, idx) => collectFromSource(src, pass1Outputs[idx].nextSnapshot, 10))
    );
    const pass2Ms = performance.now() - pass2Start;
    const pass2Bytes = currentPassBytes;

    assert.equal(status304Count, sources.length);
    assert.equal(pass2Bytes, 0);
    assert.ok(pass2Bytes < pass1Bytes, `Expected pass2Bytes (${pass2Bytes}) < pass1Bytes (${pass1Bytes})`);
    assert.ok(pass2Ms < pass1Ms, `Expected pass2Ms (${pass2Ms.toFixed(2)}ms) < pass1Ms (${pass1Ms.toFixed(2)}ms)`);

    for (let i = 0; i < sources.length; i++) {
      assert.deepEqual(pass2Outputs[i].candidates, []);
      assert.equal(pass2Outputs[i].fetchedCount, 0);
      assert.deepEqual(pass2Outputs[i].nextSnapshot.seenIds, pass1Outputs[i].nextSnapshot.seenIds);
      assert.equal(pass2Outputs[i].nextSnapshot.lastHash, pass1Outputs[i].nextSnapshot.lastHash);
      assert.equal(pass2Outputs[i].nextSnapshot.etag, pass1Outputs[i].nextSnapshot.etag);
      assert.equal(
        pass2Outputs[i].nextSnapshot.lastModified,
        pass1Outputs[i].nextSnapshot.lastModified
      );
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});
