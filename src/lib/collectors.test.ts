import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { performance } from "node:perf_hooks";
import { gzipSync } from "node:zlib";
import { XMLParser } from "fast-xml-parser";
import {
  AI_TOPIC_REGEX,
  collectFromSource,
  DEFAULT_MAX_RESPONSE_BYTES,
  fetchText,
  formatPricePerMillion,
  HARD_MAX_RESPONSE_BYTES,
  HARDWARE_TOPIC_REGEX,
  isBlockedIp,
  MAX_RESPONSE_BYTES,
  parseRssOrAtomFeed,
  type CollectSourceOutput,
  type PinnedAddress,
} from "./collectors";
import { compactWhitespace, sha256, stripHtml, toIsoDate } from "./text";
import type { RawCandidate, SourceConfig, SourceSnapshot, SourceType } from "./types";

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

test("benchmark: two consecutive sync passes transfer 0 body bytes on 304 pass 2", async () => {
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
  const localBaseUrl = `http://127.0.0.1:${port}`;
  const publicBaseUrl = "https://example.com";
  const sources = Object.entries(routes).map(([path, r]) =>
    makeSource(r.type, `${publicBaseUrl}${path}`)
  );

  const realFetch = globalThis.fetch;
  try {
    await withMockFetch(
      async (input, init) => {
        const reqUrl = new URL(
          typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
        );
        return realFetch(`${localBaseUrl}${reqUrl.pathname}${reqUrl.search}`, {
          headers: init?.headers,
          redirect: init?.redirect,
          signal: init?.signal,
        });
      },
      async () => {
        // Pass 1: Cold sync (HTTP 200 for all 6 collector types)
        currentPassBytes = 0;
        const pass1Outputs = await Promise.all(
          sources.map((src) => collectFromSource(src, undefined, 10))
        );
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
        const pass2Outputs = await Promise.all(
          sources.map((src, idx) => collectFromSource(src, pass1Outputs[idx].nextSnapshot, 10))
        );
        const pass2Bytes = currentPassBytes;

        assert.equal(status304Count, sources.length);
        assert.equal(pass2Bytes, 0);
        assert.ok(pass2Bytes < pass1Bytes, `Expected pass2Bytes (${pass2Bytes}) < pass1Bytes (${pass1Bytes})`);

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
      }
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});
const referenceXmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  trimValues: true,
});

const REF_AI_REGEX =
  /\b(ai|llm|openai|gpt-?\d|chatgpt|anthropic|claude|gemini|deepmind|deepseek|xai|grok|cursor|mistral|llama|qwen|ollama|nvidia|hugging\s*face|diffusion|agentic|mcp|inference|transformer)\b/i;

const REF_HARDWARE_REGEX =
  /\b(gpu|vram|blackwell|rubin|hopper|b200|gb200|b300|rtx|radeon|instinct|mi3\d\d|mi4\d\d|cuda|rocm|epyc|ryzen|xeon|apple\s*silicon|m[3-9]\s*(pro|max|ultra)?|mac\s*(studio|mini|pro|book)|unified\s*memory|mlx|npu|tpu|trainium|asic|hbm\d*|gddr\d*|tsmc|2nm|3nm|cowos|wafer|foundry|pcie|nvlink|infiniband|tensorrt|openvino|sglang|quantiz\w*|workstation|dgx|chip|silicon|semiconductor|fp4|fp8)\b/i;

function refAsArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function refExtractXmlText(val: unknown): string {
  if (typeof val === "string" || typeof val === "number") return String(val);
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj["#text"] === "string" || typeof obj["#text"] === "number") {
      return String(obj["#text"]);
    }
    if (typeof obj["@_href"] === "string") {
      return obj["@_href"];
    }
  }
  return "";
}

function refExtractAtomLink(linkField: unknown, fallbackUrl: string): string {
  const links = refAsArray(linkField);
  for (const link of links) {
    if (typeof link === "string" && link.startsWith("http")) return link;
    if (link && typeof link === "object") {
      const obj = link as Record<string, unknown>;
      const rel = obj["@_rel"];
      const href = obj["@_href"];
      if (typeof href === "string" && (!rel || rel === "alternate")) {
        return href;
      }
    }
  }
  const firstObj = links.find((l) => l && typeof l === "object") as Record<string, unknown> | undefined;
  if (firstObj && typeof firstObj["@_href"] === "string") {
    return firstObj["@_href"];
  }
  return fallbackUrl;
}

/**
 * Reference eager implementation matching the pre-optimization behavior for equivalence checks.
 */
function parseRssOrAtomEagerReference(
  xml: string,
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string
): CollectSourceOutput {
  const parsed = referenceXmlParser.parse(xml) as Record<string, unknown>;
  const rawItems: RawCandidate[] = [];

  if (parsed.rss && typeof parsed.rss === "object") {
    const channel = (parsed.rss as Record<string, unknown>).channel as Record<string, unknown> | undefined;
    const items = refAsArray(channel?.item as Record<string, unknown>[]);
    for (const item of items) {
      const title = compactWhitespace(stripHtml(refExtractXmlText(item.title)));
      const link = refExtractXmlText(item.link) || source.url;
      const guid = refExtractXmlText(item.guid) || link || title;
      const rawDesc =
        refExtractXmlText(item["content:encoded"]) ||
        refExtractXmlText(item.description) ||
        refExtractXmlText(item.summary);
      const rawText = stripHtml(rawDesc).slice(0, 2500);
      const publishedAt = toIsoDate(
        refExtractXmlText(item.pubDate) ||
          refExtractXmlText(item.published) ||
          refExtractXmlText(item["dc:date"])
      );
      if (!title) continue;
      rawItems.push({
        externalId: `${source.id}:${guid}`,
        title,
        url: link,
        publishedAt,
        rawText: rawText || title,
        contentHash: sha256(`${title}\n${rawText}`),
      });
    }
  } else if (parsed.feed && typeof parsed.feed === "object") {
    const entries = refAsArray((parsed.feed as Record<string, unknown>).entry as Record<string, unknown>[]);
    for (const entry of entries) {
      const title = compactWhitespace(stripHtml(refExtractXmlText(entry.title)));
      const link = refExtractAtomLink(entry.link, source.url);
      const id = refExtractXmlText(entry.id) || link || title;
      const rawBody = refExtractXmlText(entry.content) || refExtractXmlText(entry.summary);
      const rawText = stripHtml(rawBody).slice(0, 2500);
      const publishedAt = toIsoDate(
        refExtractXmlText(entry.published) || refExtractXmlText(entry.updated)
      );
      if (!title) continue;
      rawItems.push({
        externalId: `${source.id}:${id}`,
        title,
        url: link,
        publishedAt,
        rawText: rawText || title,
        contentHash: sha256(`${title}\n${rawText}`),
      });
    }
  } else {
    throw new Error("Unrecognized RSS/Atom XML root");
  }

  const topic = source.topicFilter ?? (source.aiFilter ? "ai" : undefined);
  const topicRegex =
    topic === "hardware" ? REF_HARDWARE_REGEX : topic === "ai" ? REF_AI_REGEX : null;
  const filteredItems = topicRegex
    ? rawItems.filter((item) => topicRegex.test(`${item.title}\n${item.rawText}`))
    : rawItems;

  filteredItems.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );
  const candidates = filteredItems.slice(0, limit);

  return {
    candidates,
    fetchedCount: filteredItems.length,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: sha256(candidates.map((c) => c.contentHash).join("|")),
      // PR #15: RSS/Atom snapshots no longer persist seenIds.
      seenIds: [],
    },
  };
}

function makeFeedSource(overrides: Partial<SourceConfig> = {}): SourceConfig {
  return {
    id: "test-source",
    name: "Test Source",
    vendor: "TestVendor",
    url: "https://example.com/feed.xml",
    type: "rss",
    track: "official",
    defaultAudiences: ["developer"],
    defaultCategory: "new_feature",
    enabled: true,
    ...overrides,
  };
}

function makeLargeHtmlBody(index: number, extraText = ""): string {
  const chunk = `<section class="post"><h2>Section ${index}</h2><p>Release notes &amp; details for item ${index}. ${extraText}</p><script>console.log(${index})</script><style>.x{color:red}</style><ul><li>Point A</li><li>Point B</li></ul></section>`;
  return chunk.repeat(Math.ceil(15_000 / chunk.length));
}

function buildSyntheticRss(count: number, bodyFn?: (index: number) => string, titleFn?: (index: number) => string): string {
  const items: string[] = [];
  const baseMs = Date.UTC(2026, 5, 1, 0, 0, 0);
  for (let i = 0; i < count; i++) {
    const title = titleFn ? titleFn(i) : `Plain Release Note ${i}`;
    const body = bodyFn ? bodyFn(i) : makeLargeHtmlBody(i);
    const date = new Date(baseMs + i * 60_000).toUTCString();
    items.push(`
      <item>
        <title><![CDATA[${title}]]></title>
        <link>https://example.com/posts/${i}</link>
        <guid>guid-${i}</guid>
        <pubDate>${date}</pubDate>
        <description><![CDATA[${body}]]></description>
      </item>
    `);
  }
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Synthetic RSS</title>${items.join("")}</channel></rss>`;
}

function buildSyntheticAtom(count: number): string {
  const entries: string[] = [];
  const baseMs = Date.UTC(2026, 5, 1, 0, 0, 0);
  for (let i = 0; i < count; i++) {
    const updated = new Date(baseMs + i * 60_000).toISOString();
    entries.push(`
      <entry>
        <id>atom-${i}</id>
        <title>Atom Release ${i}</title>
        <link rel="alternate" href="https://example.com/atom/${i}" />
        <updated>${updated}</updated>
        <content type="html"><![CDATA[${makeLargeHtmlBody(i)}]]></content>
      </entry>
    `);
  }
  return `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Synthetic Atom</title>${entries.join("")}</feed>`;
}

test("parseRssOrAtomFeed matches eager reference output on unfiltered RSS with edge cases", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <channel>
        <title>Edge Case RSS</title>
        <item>
          <title><![CDATA[<br/>]]></title>
          <link>https://example.com/empty-title</link>
          <guid>empty-title</guid>
          <pubDate>Mon, 15 Jun 2026 12:00:00 GMT</pubDate>
          <description>Should be skipped before fetchedCount</description>
        </item>
        <item>
          <title><![CDATA[  &nbsp;  ]]></title>
          <link>https://example.com/nbsp-title</link>
          <guid>nbsp-title</guid>
          <pubDate>Mon, 15 Jun 2026 11:00:00 GMT</pubDate>
          <description>Also empty after stripping</description>
        </item>
        <item>
          <title><![CDATA[<b>Alpha &amp; Beta</b>   Release]]></title>
          <link>https://example.com/alpha</link>
          <guid>alpha-1</guid>
          <pubDate>Mon, 15 Jun 2026 10:00:00 GMT</pubDate>
          <content:encoded><![CDATA[<p>Hello &amp; welcome</p><script>bad()</script><div>Line 2</div>]]></content:encoded>
        </item>
        <item>
          <title>Empty Body Entry</title>
          <link>https://example.com/empty-body</link>
          <guid>empty-body</guid>
          <pubDate>Mon, 15 Jun 2026 10:00:00 GMT</pubDate>
          <description></description>
        </item>
        <item>
          <title>Html-Only Empty Body Entry</title>
          <link>https://example.com/html-empty-body</link>
          <guid>html-empty-body</guid>
          <pubDate>Mon, 15 Jun 2026 09:00:00 GMT</pubDate>
          <description><![CDATA[<div>   </div><br/>]]></description>
        </item>
        <item>
          <title>Older Entry</title>
          <link>https://example.com/older</link>
          <guid>older-1</guid>
          <dc:date>2026-06-14T08:00:00Z</dc:date>
          <summary><![CDATA[<p>Older summary text</p>]]></summary>
        </item>
      </channel>
    </rss>`;

  const source = makeFeedSource({ id: "rss-edge", type: "rss" });
  const prevSnapshot: SourceSnapshot = {
    sourceId: "rss-edge",
    lastCheckedAt: "2026-06-14T00:00:00.000Z",
    seenIds: ["rss-edge:existing-1"],
  };
  const nowIso = "2026-06-15T15:00:00.000Z";

  const expected = parseRssOrAtomEagerReference(xml, source, prevSnapshot, 3, nowIso);
  const actual = parseRssOrAtomFeed(xml, source, prevSnapshot, 3, nowIso);

  assert.deepEqual(actual, expected);
  assert.equal(actual.fetchedCount, 4);
  assert.equal(actual.candidates.length, 3);
  assert.equal(actual.candidates[0].title, "Alpha & Beta Release");
  // Stable sort order for identical timestamps: alpha-1 precedes empty-body
  assert.equal(actual.candidates[1].externalId, "rss-edge:empty-body");
  assert.equal(actual.candidates[1].rawText, "Empty Body Entry");
  // Hash must use pre-fallback empty stripped body ("Empty Body Entry\n")
  assert.equal(actual.candidates[1].contentHash, sha256("Empty Body Entry\n"));
  assert.equal(actual.candidates[2].rawText, "Html-Only Empty Body Entry");
  assert.equal(actual.candidates[2].contentHash, sha256("Html-Only Empty Body Entry\n"));
});

test("parseRssOrAtomFeed handles missing timestamps with valid ISO dates", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <item>
          <title>No Date Item</title>
          <link>https://example.com/no-date</link>
          <description><![CDATA[<p>Body</p>]]></description>
        </item>
      </channel>
    </rss>`;

  const source = makeFeedSource({ id: "rss-nodate", type: "rss" });
  const out = parseRssOrAtomFeed(xml, source, undefined, 5, "2026-06-15T15:00:00.000Z");

  assert.equal(out.fetchedCount, 1);
  assert.equal(out.candidates.length, 1);
  assert.ok(!Number.isNaN(Date.parse(out.candidates[0].publishedAt)));
});

test("parseRssOrAtomFeed matches eager reference output on unfiltered Atom feed", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Test Atom</title>
      <entry>
        <id>skip-me</id>
        <title><![CDATA[<p></p>]]></title>
        <link rel="alternate" href="https://example.com/skip" />
        <updated>2026-06-15T12:00:00Z</updated>
        <summary>Ignored</summary>
      </entry>
      <entry>
        <id>a-1</id>
        <title>First Atom Entry</title>
        <link rel="self" href="https://example.com/self/1" />
        <link rel="alternate" href="https://example.com/alt/1" />
        <published>2026-06-15T10:00:00Z</published>
        <content type="html"><![CDATA[<p>Atom <strong>HTML</strong> &amp; body</p>]]></content>
      </entry>
      <entry>
        <id>a-2</id>
        <title>Second Atom Entry</title>
        <link rel="alternate" href="https://example.com/alt/2" />
        <updated>2026-06-15T11:00:00Z</updated>
        <summary></summary>
      </entry>
      <entry>
        <id>a-3</id>
        <title>Third Atom Entry</title>
        <link rel="alternate" href="https://example.com/alt/3" />
        <updated>2026-06-14T09:00:00Z</updated>
        <summary><![CDATA[<div>Summary fallback</div>]]></summary>
      </entry>
    </feed>`;

  const source = makeFeedSource({ id: "atom-test", type: "atom" });
  const nowIso = "2026-06-15T15:00:00.000Z";

  const expected = parseRssOrAtomEagerReference(xml, source, undefined, 2, nowIso);
  const actual = parseRssOrAtomFeed(xml, source, undefined, 2, nowIso);

  assert.deepEqual(actual, expected);
  assert.equal(actual.fetchedCount, 3);
  assert.equal(actual.candidates.length, 2);
  assert.equal(actual.candidates[0].externalId, "atom-test:a-2");
  assert.equal(actual.candidates[0].contentHash, sha256("Second Atom Entry\n"));
  assert.equal(actual.candidates[1].url, "https://example.com/alt/1");
});

test("parseRssOrAtomFeed matches eager reference output on topic-filtered feeds", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <item>
          <title>OpenAI launches new SDK</title>
          <guid>ai-title-1</guid>
          <pubDate>Mon, 15 Jun 2026 12:00:00 GMT</pubDate>
          <description><![CDATA[<p>General release notes without keywords.</p>]]></description>
        </item>
        <item>
          <title>Weekly Engineering Update</title>
          <guid>ai-body-1</guid>
          <pubDate>Mon, 15 Jun 2026 11:00:00 GMT</pubDate>
          <description><![CDATA[<p>Added native Claude integration for workflows.</p>]]></description>
        </item>
        <item>
          <title>Gardening Tips</title>
          <guid>non-match-1</guid>
          <pubDate>Mon, 15 Jun 2026 10:00:00 GMT</pubDate>
          <description><![CDATA[<p>Water your tomatoes regularly.</p>]]></description>
        </item>
        <item>
          <title>Blackwell B200 Cluster Benchmark</title>
          <guid>hw-title-1</guid>
          <pubDate>Mon, 15 Jun 2026 09:00:00 GMT</pubDate>
          <description><![CDATA[<p>Detailed throughput numbers.</p>]]></description>
        </item>
        <item>
          <title>Quarterly Infrastructure Post</title>
          <guid>hw-body-1</guid>
          <pubDate>Mon, 15 Jun 2026 08:00:00 GMT</pubDate>
          <description><![CDATA[<p>Upgraded racks to PCIe Gen6 and HBM3E memory.</p>]]></description>
        </item>
      </channel>
    </rss>`;

  const nowIso = "2026-06-15T15:00:00.000Z";

  for (const overrides of [
    { id: "ai-flag", aiFilter: true },
    { id: "ai-topic", topicFilter: "ai" as const },
    { id: "hw-topic", topicFilter: "hardware" as const },
  ]) {
    const source = makeFeedSource(overrides);
    const expected = parseRssOrAtomEagerReference(xml, source, undefined, 2, nowIso);
    const actual = parseRssOrAtomFeed(xml, source, undefined, 2, nowIso);
    assert.deepEqual(actual, expected);
  }
});

test("parseRssOrAtomFeed defers body stripping on a 50-item unfiltered feed at limit 5", () => {
  const rssXml = buildSyntheticRss(50);
  const rssSource = makeFeedSource({ id: "rss-50", type: "rss" });
  const nowIso = "2026-06-15T15:00:00.000Z";

  let rssStripCalls = 0;
  const actualRss = parseRssOrAtomFeed(rssXml, rssSource, undefined, 5, nowIso, {
    stripHtml: (input) => {
      rssStripCalls++;
      return stripHtml(input);
    },
  });
  const expectedRss = parseRssOrAtomEagerReference(rssXml, rssSource, undefined, 5, nowIso);

  assert.deepEqual(actualRss, expectedRss);
  assert.equal(actualRss.fetchedCount, 50);
  assert.equal(actualRss.candidates.length, 5);
  assert.equal(rssStripCalls, 5, "only the 5 kept RSS bodies should be stripped");

  const atomXml = buildSyntheticAtom(50);
  const atomSource = makeFeedSource({ id: "atom-50", type: "atom" });
  let atomStripCalls = 0;
  const actualAtom = parseRssOrAtomFeed(atomXml, atomSource, undefined, 2, nowIso, {
    stripHtml: (input) => {
      atomStripCalls++;
      return stripHtml(input);
    },
  });
  const expectedAtom = parseRssOrAtomEagerReference(atomXml, atomSource, undefined, 2, nowIso);

  assert.deepEqual(actualAtom, expectedAtom);
  assert.equal(actualAtom.fetchedCount, 50);
  assert.equal(actualAtom.candidates.length, 2);
  assert.equal(atomStripCalls, 2, "only the 2 kept Atom bodies should be stripped");
});

test("parseRssOrAtomFeed avoids stripping discarded title-matched bodies and caches body-matched strips", () => {
  const nowIso = "2026-06-15T15:00:00.000Z";

  // All 50 items match via title -> only the 5 sliced entries should be stripped
  const titleMatchedXml = buildSyntheticRss(
    50,
    (i) => makeLargeHtmlBody(i),
    (i) => `OpenAI Update ${i}`
  );
  let titleMatchedStripCalls = 0;
  const titleMatchedOut = parseRssOrAtomFeed(
    titleMatchedXml,
    makeFeedSource({ id: "ai-title-50", topicFilter: "ai" }),
    undefined,
    5,
    nowIso,
    {
      stripHtml: (input) => {
        titleMatchedStripCalls++;
        return stripHtml(input);
      },
    }
  );
  assert.equal(titleMatchedOut.fetchedCount, 50);
  assert.equal(titleMatchedOut.candidates.length, 5);
  assert.equal(titleMatchedStripCalls, 5);

  // 10 items where titles do NOT match, but bodies match -> each body stripped at most once (cached)
  const bodyMatchedXml = buildSyntheticRss(
    10,
    (i) => makeLargeHtmlBody(i, "Mentions Anthropic Claude API"),
    (i) => `General Note ${i}`
  );
  let bodyMatchedStripCalls = 0;
  const bodyMatchedOut = parseRssOrAtomFeed(
    bodyMatchedXml,
    makeFeedSource({ id: "ai-body-10", topicFilter: "ai" }),
    undefined,
    5,
    nowIso,
    {
      stripHtml: (input) => {
        bodyMatchedStripCalls++;
        return stripHtml(input);
      },
    }
  );
  assert.equal(bodyMatchedOut.fetchedCount, 10);
  assert.equal(bodyMatchedOut.candidates.length, 5);
  assert.equal(bodyMatchedStripCalls, 10, "body-matched entries must reuse cached stripped text");
});

test("parseRssOrAtomFeed throws on unrecognized XML root", () => {
  assert.throws(
    () => parseRssOrAtomFeed("<unknown><item /></unknown>", makeFeedSource(), undefined, 5, "2026-06-15T15:00:00.000Z"),
    /Unrecognized RSS\/Atom XML root/
  );
});
test("collectFromSource rejects non-HTTP(S) schemes in RSS feeds and falls back to source.url", async () => {
  const MARKER_RSS = "data:text/plain,pulse-url-scheme-marker-rss";
  const MARKER_JS = 'javascript:void("pulse-url-scheme-marker-js")';
  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0">
      <channel>
        <title>Test RSS</title>
        <item>
          <title>Data URL Item</title>
          <link>${MARKER_RSS}</link>
          <pubDate>Sun, 20 Dec 2026 00:00:00 GMT</pubDate>
        </item>
        <item>
          <title>JS URL Item</title>
          <link>${MARKER_JS}</link>
          <pubDate>Sun, 20 Dec 2026 00:01:00 GMT</pubDate>
        </item>
        <item>
          <title>VBScript URL Item</title>
          <link>vbscript:msgbox(1)</link>
          <pubDate>Sun, 20 Dec 2026 00:02:00 GMT</pubDate>
        </item>
        <item>
          <title>File URL Item</title>
          <link>file:///etc/passwd</link>
          <pubDate>Sun, 20 Dec 2026 00:03:00 GMT</pubDate>
        </item>
        <item>
          <title>Valid HTTPS Item</title>
          <link>https://example.com/posts/valid</link>
          <pubDate>Sun, 20 Dec 2026 00:04:00 GMT</pubDate>
        </item>
      </channel>
    </rss>`;

  const source = makeFeedSource({ id: "test-rss", type: "rss", url: "https://example.com/rss.xml" });
  await withMockedFetch(
    () => new Response(rssXml, { status: 200, headers: { "Content-Type": "application/rss+xml" } }),
    async () => {
      const out = await collectFromSource(source, undefined, 10);
      assert.equal(out.candidates.length, 5);
      const byTitle = new Map(out.candidates.map((c) => [c.title, c.url]));
      assert.equal(byTitle.get("Data URL Item"), "https://example.com/rss.xml");
      assert.equal(byTitle.get("JS URL Item"), "https://example.com/rss.xml");
      assert.equal(byTitle.get("VBScript URL Item"), "https://example.com/rss.xml");
      assert.equal(byTitle.get("File URL Item"), "https://example.com/rss.xml");
      assert.equal(byTitle.get("Valid HTTPS Item"), "https://example.com/posts/valid");
      for (const c of out.candidates) {
        assert.ok(!c.url.includes("pulse-url-scheme-marker"));
      }
    }
  );
});


test("collectFromSource rejects non-HTTP(S) schemes in Atom feeds and falls back to source.url", async () => {
  const MARKER_ATOM = "data:text/plain,pulse-url-scheme-marker-atom";
  const atomXml = `<?xml version="1.0" encoding="UTF-8"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Test Atom</title>
      <entry>
        <id>urn:atom:1</id>
        <title>Data Atom Link</title>
        <link rel="alternate" href="${MARKER_ATOM}" />
        <updated>2026-12-20T00:00:00Z</updated>
      </entry>
      <entry>
        <id>urn:atom:2</id>
        <title>Custom HTTP Prefix Atom Link</title>
        <link href="http-custom:payload" />
        <updated>2026-12-20T00:01:00Z</updated>
      </entry>
      <entry>
        <id>urn:atom:3</id>
        <title>Valid Atom Link</title>
        <link rel="alternate" href="https://example.com/atom/valid" />
        <updated>2026-12-20T00:02:00Z</updated>
      </entry>
    </feed>`;

  const source = makeFeedSource({ id: "test-atom", type: "atom", url: "https://example.com/atom.xml" });
  await withMockedFetch(
    () => new Response(atomXml, { status: 200, headers: { "Content-Type": "application/atom+xml" } }),
    async () => {
      const out = await collectFromSource(source, undefined, 10);
      assert.equal(out.candidates.length, 3);
      const byTitle = new Map(out.candidates.map((c) => [c.title, c.url]));
      assert.equal(byTitle.get("Data Atom Link"), "https://example.com/atom.xml");
      assert.equal(byTitle.get("Custom HTTP Prefix Atom Link"), "https://example.com/atom.xml");
      assert.equal(byTitle.get("Valid Atom Link"), "https://example.com/atom/valid");
      for (const c of out.candidates) {
        assert.ok(!c.url.includes("pulse-url-scheme-marker-atom"));
      }
    }
  );
});


test("collectFromSource sanitizes HTML changelog URLs while preserving relative path resolution", async () => {
  const MARKER_HTML = "data:text/plain,/changelog#pulse-url-scheme-marker-html";
  const html = `<!doctype html>
    <html><body>
      <article>
        <a href="${MARKER_HTML}"><h2>Malicious Data Changelog</h2></a>
        <time datetime="2026-12-20T00:00:00Z"></time>
      </article>
      <article>
        <a href="http-custom:/changelog/evil"><h2>Custom Scheme Changelog</h2></a>
        <time datetime="2026-12-20T00:01:00Z"></time>
      </article>
      <article>
        <a href="/changelog/2026-12"><h2>Relative Changelog</h2></a>
        <time datetime="2026-12-20T00:02:00Z"></time>
      </article>
    </body></html>`;

  const source = makeFeedSource({
    id: "test-changelog",
    type: "html_changelog",
    url: "https://cursor.com/changelog",
  });
  await withMockedFetch(
    () => new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }),
    async () => {
      const out = await collectFromSource(source, undefined, 10);
      assert.equal(out.candidates.length, 3);
      const byTitle = new Map(out.candidates.map((c) => [c.title, c.url]));
      assert.equal(byTitle.get("Malicious Data Changelog"), "https://cursor.com/changelog");
      assert.equal(byTitle.get("Custom Scheme Changelog"), "https://cursor.com/changelog");
      assert.equal(byTitle.get("Relative Changelog"), "https://cursor.com/changelog/2026-12");
      for (const c of out.candidates) {
        assert.ok(!c.url.includes("pulse-url-scheme-marker-html"));
      }
    }
  );
});


test("collectFromSource rejects non-HTTP(S) schemes in HN Algolia hits", async () => {
  const payload = {
    hits: [
      {
        objectID: "101",
        title: "OpenAI launches new inference engine",
        url: "http-custom:payload",
        created_at: "2026-12-20T00:00:00Z",
      },
      {
        objectID: "102",
        title: "Anthropic Claude benchmark update",
        url: "javascript:alert(1)",
        created_at: "2026-12-20T00:01:00Z",
      },
      {
        objectID: "103",
        title: "DeepSeek releases open weights LLM",
        url: "https://deepseek.com/blog/release",
        created_at: "2026-12-20T00:02:00Z",
      },
    ],
  };

  const source = makeFeedSource({
    id: "test-hn",
    type: "hn_algolia",
    track: "rumor",
    url: "https://hn.algolia.com/api/v1/search_by_date?tags=story",
  });
  await withMockedFetch(
    () => new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } }),
    async () => {
      const out = await collectFromSource(source, undefined, 10);
      assert.equal(out.candidates.length, 3);
      const byId = new Map(out.candidates.map((c) => [c.externalId, c.url]));
      assert.equal(byId.get("test-hn:101"), "https://news.ycombinator.com/item?id=101");
      assert.equal(byId.get("test-hn:102"), "https://news.ycombinator.com/item?id=102");
      assert.equal(byId.get("test-hn:103"), "https://deepseek.com/blog/release");
    }
  );
});

async function withMockedFetch(
  responder: (url: string) => Response,
  fn: () => Promise<void>
): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    return responder(url);
  }) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

const PREV_SNAPSHOT_WITH_SEEN: SourceSnapshot = {
  sourceId: "test-source",
  lastCheckedAt: "2026-12-21T00:00:00.000Z",
  lastSuccessAt: "2026-12-21T00:00:00.000Z",
  seenIds: ["legacy-seen-1", "legacy-seen-2"],
};

async function withMockedFetchBody(
  body: string,
  fn: () => Promise<void>
): Promise<void> {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(body, { status: 200 })) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = prevFetch;
  }
}

test("collectRssOrAtom emits empty seenIds for both RSS and Atom feeds", async () => {
  const rssXml = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>AI Model Launch</title><link>https://example.com/post-1</link><guid>post-1</guid><description>Details about the launch</description><pubDate>Mon, 22 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
  await withMockedFetchBody(rssXml, async () => {
    const out = await collectFromSource(
      makeFeedSource({ id: "openai-news", type: "rss" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });

  const atomXml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>tag:1</id><title>Release v2.0</title><link href="https://example.com/v2"/><updated>2026-12-22T00:00:00Z</updated><summary>Release notes</summary></entry></feed>`;
  await withMockedFetchBody(atomXml, async () => {
    const out = await collectFromSource(
      makeFeedSource({ id: "claude-code", type: "atom" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });
});

test("collectHtmlChangelog emits empty seenIds and still checks prevSnapshot.lastHash in Strategy 3", async () => {
  const articleHtml = `<html><body><article><h2>Cursor 1.2</h2><a href="/changelog/1-2">Read</a><time datetime="2026-12-22T00:00:00Z"></time><p>New agent features</p></article></body></html>`;
  await withMockedFetchBody(articleHtml, async () => {
    const out = await collectFromSource(
      makeFeedSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });

  // Strategy 3: no <article> and no /changelog/ links -> falls back to page hash comparison
  const plainHtml = `<html><body><main><div>Changelog updated with new runtime improvements</div></main></body></html>`;
  const pageHash = sha256(stripHtml(plainHtml).slice(0, 3000));

  await withMockedFetchBody(plainHtml, async () => {
    // Same lastHash -> no candidate emitted
    const unchanged = await collectFromSource(
      makeFeedSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      { ...PREV_SNAPSHOT_WITH_SEEN, lastHash: pageHash },
      5
    );
    assert.equal(unchanged.candidates.length, 0);
    assert.deepEqual(unchanged.nextSnapshot.seenIds, []);

    // Different lastHash -> page-change candidate emitted
    const changed = await collectFromSource(
      makeFeedSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      { ...PREV_SNAPSHOT_WITH_SEEN, lastHash: "different-hash" },
      5
    );
    assert.equal(changed.candidates.length, 1);
    assert.equal(changed.candidates[0].contentHash, pageHash);
    assert.deepEqual(changed.nextSnapshot.seenIds, []);
  });
});

test("collectHnAlgolia emits empty seenIds", async () => {
  const hnJson = JSON.stringify({
    hits: [
      {
        objectID: "42001",
        title: "OpenAI announces new LLM benchmark",
        url: "https://example.com/hn-story",
        points: 120,
        num_comments: 45,
        created_at: "2026-12-22T00:00:00.000Z",
      },
    ],
  });
  await withMockedFetchBody(hnJson, async () => {
    const out = await collectFromSource(
      makeFeedSource({ id: "hn-ai", type: "hn_algolia", track: "rumor" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });
});

test("collectHfDailyPapers emits empty seenIds", async () => {
  const hfJson = JSON.stringify([
    {
      publishedAt: "2026-12-22T00:00:00.000Z",
      paper: {
        id: "2612.12345",
        title: "Scaling Reasoning Transformers",
        summary: "An abstract about reasoning models.",
        upvotes: 88,
      },
    },
  ]);
  await withMockedFetchBody(hfJson, async () => {
    const out = await collectFromSource(
      makeFeedSource({ id: "hf-daily-papers", type: "hf_daily_papers", track: "rumor" }),
      PREV_SNAPSHOT_WITH_SEEN,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.deepEqual(out.nextSnapshot.seenIds, []);
  });
});

test("collectOpenRouterModels retains up to 1500 seenIds and detects newly added models on subsequent runs", async () => {
  const models = Array.from({ length: 1600 }, (_, i) => ({
    id: `vendor/model-${i}`,
    name: `Model ${i}`,
    created: 1766000000 + i,
    context_length: 128000,
    pricing: { prompt: "0.000001", completion: "0.000002" },
  }));

  await withMockedFetchBody(JSON.stringify({ data: models }), async () => {
    // First run (empty seenIds) takes top min(5, limit) and caps seenIds at 1500
    const first = await collectFromSource(
      makeFeedSource({ id: "openrouter-models", type: "openrouter_models" }),
      undefined,
      10
    );
    assert.equal(first.candidates.length, 5);
    assert.equal(first.nextSnapshot.seenIds.length, 1500);
    assert.equal(first.nextSnapshot.seenIds[0], "vendor/model-0");
  });

  // Subsequent run with one newly added model
  const nextModels = [
    { id: "vendor/brand-new-model", name: "Brand New", created: 1767000000 },
    { id: "vendor/existing-model", name: "Existing", created: 1766000000 },
  ];
  await withMockedFetchBody(JSON.stringify({ data: nextModels }), async () => {
    const second = await collectFromSource(
      makeFeedSource({ id: "openrouter-models", type: "openrouter_models" }),
      {
        sourceId: "openrouter-models",
        lastCheckedAt: "2026-12-21T00:00:00.000Z",
        seenIds: ["vendor/existing-model"],
      },
      10
    );
    assert.equal(second.candidates.length, 1);
    assert.equal(second.candidates[0].externalId, "openrouter-models:vendor/brand-new-model");
    assert.deepEqual(second.nextSnapshot.seenIds, [
      "vendor/brand-new-model",
      "vendor/existing-model",
    ]);
  });
});

test("collectHtmlChangelog extracts valid multi-line <article> and Strategy 2 <a href='/changelog/...'> entries", async () => {
  const multiLineArticleHtml = `<!doctype html><html><body>
    <article class="entry">
      <a href="/changelog/v3-0">
        <h2>
          Version 3.0
          <span>Major Update</span>
        </h2>
      </a>
      <time datetime="2026-12-23T00:00:00Z">Dec 23</time>
      <p>Multi-line changelog details.</p>
    </article>
  </body></html>`;

  await withMockedFetchBody(multiLineArticleHtml, async () => {
    const out = await collectFromSource(
      makeFeedSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      undefined,
      5
    );
    assert.equal(out.candidates.length, 1);
    assert.equal(out.candidates[0].title, "Version 3.0 Major Update");
    assert.equal(out.candidates[0].url, "https://cursor.com/changelog/v3-0");
    assert.equal(out.candidates[0].publishedAt, "2026-12-23T00:00:00.000Z");
  });

  const anchorOnlyHtml = `<!doctype html><html><body>
    <nav><a href="/docs">Docs</a></nav>
    <main>
      <a class="item" href="/changelog/2026-12-release">
        <span>December 2026</span>
        <strong>Release Notes</strong>
      </a>
      <a href="/changelog/2026-11-release">November 2026 Release</a>
    </main>
  </body></html>`;

  await withMockedFetchBody(anchorOnlyHtml, async () => {
    const out = await collectFromSource(
      makeFeedSource({ id: "cursor-changelog", type: "html_changelog", url: "https://cursor.com/changelog" }),
      undefined,
      5
    );
    assert.equal(out.candidates.length, 2);
    assert.equal(out.candidates[0].title, "December 2026 Release Notes");
    assert.equal(out.candidates[0].url, "https://cursor.com/changelog/2026-12-release");
    assert.equal(out.candidates[1].title, "November 2026 Release");
    assert.equal(out.candidates[1].url, "https://cursor.com/changelog/2026-11-release");
  });
});

test("ReDoS regression: collectFromSource handles 100 KB unclosed <script RSS and unclosed <article>/<a> HTML changelogs in linear time (under 500 ms)", async () => {
  const rssPayload = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Adversarial Feed</title><item><title>AI Unclosed Script Test</title><link>https://example.com/1</link><guid>adv-1</guid><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate><description>${"&lt;script".repeat(10_000)}</description></item></channel></rss>`;
  const unclosedArticleHtml = `<!doctype html><html><body>${"<article>".repeat(10_000)}</body></html>`;
  const unclosedLinkHtml = `<!doctype html><html><body>${'<a href="/changelog/x">'.repeat(5_000)}</body></html>`;

  const publicLookup = async (): Promise<PinnedAddress[]> => [
    { address: "93.184.216.34", family: 4 },
  ];

  await withMockFetch(
    async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/rss")) {
        return new Response(rssPayload, {
          status: 200,
          headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
        });
      }
      if (url.endsWith("/changelog-article")) {
        return new Response(unclosedArticleHtml, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
      if (url.endsWith("/changelog-link")) {
        return new Response(unclosedLinkHtml, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
      return new Response("not found", { status: 404 });
    },
    async () => {
      const tRss = performance.now();
      const rssOut = await fetchText("https://93.184.216.34/rss", undefined, { lookup: publicLookup });
      assert.equal(rssOut.notModified, false);
      if (!rssOut.notModified) {
        const parsed = parseRssOrAtomFeed(
          rssOut.text,
          makeSource("rss", "https://93.184.216.34/rss"),
          undefined,
          5,
          new Date().toISOString()
        );
        assert.equal(parsed.candidates.length, 1);
      }
      const dtRss = performance.now() - tRss;
      assert.ok(dtRss < 500, `100KB unclosed <script RSS took ${dtRss.toFixed(2)}ms (expected < 500ms)`);

      const tArticle = performance.now();
      await collectFromSource(makeSource("html_changelog", "https://93.184.216.34/changelog-article"), undefined, 5);
      const dtArticle = performance.now() - tArticle;
      assert.ok(dtArticle < 500, `100KB unclosed <article> HTML took ${dtArticle.toFixed(2)}ms (expected < 500ms)`);

      const tLink = performance.now();
      await collectFromSource(makeSource("html_changelog", "https://93.184.216.34/changelog-link"), undefined, 5);
      const dtLink = performance.now() - tLink;
      assert.ok(dtLink < 500, `100KB unclosed <a> HTML took ${dtLink.toFixed(2)}ms (expected < 500ms)`);
    }
  );
});

test("collectFromSource rejects responses exceeding MAX_RESPONSE_BYTES", async () => {
  await withMockFetch(
    async () =>
      new Response("too large", {
        status: 200,
        headers: { "Content-Length": String(MAX_RESPONSE_BYTES + 1) },
      }),
    async () => {
      await assert.rejects(
        () => collectFromSource(makeSource("html_changelog", "https://93.184.216.34/feed"), undefined, 5),
        /too large|exceeds|limit/i
      );
    }
  );
});

test("fetchText rejects oversized Content-Length before reading body and cancels stream", async () => {
  let bodyRead = false;
  let bodyCancelled = false;
  const publicLookup = async (): Promise<PinnedAddress[]> => [{ address: "93.184.216.34", family: 4 }];

  await withMockFetch(
    async () =>
      ({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: new Headers({ "content-length": "1025" }),
        body: {
          getReader() {
            bodyRead = true;
            throw new Error("body stream must not be read when Content-Length exceeds limit");
          },
          async cancel() {
            bodyCancelled = true;
          },
        },
        async text() {
          bodyRead = true;
          throw new Error("text() must not be called when Content-Length exceeds limit");
        },
      }) as unknown as Response,
    async () => {
      await assert.rejects(
        () => fetchText("https://example.com/oversized", undefined, { maxBytes: 1024, lookup: publicLookup }),
        /too large|exceeds|limit/i
      );
    }
  );

  assert.equal(bodyRead, false);
  assert.equal(bodyCancelled, true);
});

test("fetchText aborts oversized streamed response without Content-Length and cancels reader", async () => {
  let chunksPulled = 0;
  let streamCancelled = false;
  const publicLookup = async (): Promise<PinnedAddress[]> => [{ address: "93.184.216.34", family: 4 }];

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      chunksPulled++;
      controller.enqueue(new Uint8Array(64).fill(0x61));
    },
    cancel() {
      streamCancelled = true;
    },
  });

  await withMockFetch(
    async () => new Response(stream, { status: 200 }),
    async () => {
      await assert.rejects(
        () => fetchText("https://example.com/chunked", undefined, { maxBytes: 100, lookup: publicLookup }),
        /too large|exceeds|limit/i
      );
    }
  );

  assert.equal(streamCancelled, true);
  assert.ok(chunksPulled <= 3, `Expected stream to abort promptly, pulled ${chunksPulled} chunks`);
});

test("fetchText enforces byte limit on null-body fallback mock responses", async () => {
  const publicLookup = async (): Promise<PinnedAddress[]> => [{ address: "93.184.216.34", family: 4 }];

  await withMockFetch(
    async () =>
      ({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: new Headers(),
        body: null,
        async text() {
          return "한글".repeat(10); // 60 UTF-8 bytes
        },
      }) as unknown as Response,
    async () => {
      const okResult = await fetchText("https://example.com/null-body-ok", undefined, { maxBytes: 60, lookup: publicLookup });
      assert.equal(okResult.notModified, false);
      if (!okResult.notModified) {
        assert.equal(okResult.text, "한글".repeat(10));
      }

      await assert.rejects(
        () => fetchText("https://example.com/null-body-big", undefined, { maxBytes: 59, lookup: publicLookup }),
        /too large|exceeds|limit/i
      );
    }
  );
});

test("fetchText decodes multi-byte UTF-8 characters split across stream chunks within limit", async () => {
  const publicLookup = async (): Promise<PinnedAddress[]> => [{ address: "93.184.216.34", family: 4 }];
  const payload = "Pulse 업데이트 🚀 정상 동작";
  const encoded = new TextEncoder().encode(payload);
  // Split right inside multi-byte UTF-8 sequences
  const part1 = encoded.subarray(0, 7);
  const part2 = encoded.subarray(7, 17);
  const part3 = encoded.subarray(17);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(part1);
      controller.enqueue(part2);
      controller.enqueue(part3);
      controller.close();
    },
  });

  await withMockFetch(
    async () => new Response(stream, { status: 200 }),
    async () => {
      const result = await fetchText("https://example.com/utf8-split", undefined, { maxBytes: encoded.byteLength, lookup: publicLookup });
      assert.equal(result.notModified, false);
      if (!result.notModified) {
        assert.equal(result.text, payload);
      }
    }
  );
});

test("collectFromSource rejects 12 MiB plain and ~12 KiB gzipped RSS payloads while accepting normal gzipped RSS", async () => {
  const oversizedDescription = "A".repeat(12 * 1024 * 1024);
  const rawRssWith12MiBDescription = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Big Feed</title><item><title>AI Oversized Item</title><link>https://example.com/big</link><guid>big-1</guid><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate><description>${oversizedDescription}</description></item></channel></rss>`;
  const rawBuffer = Buffer.from(rawRssWith12MiBDescription, "utf8");
  const gzippedBuffer = gzipSync(rawBuffer, { level: 6 });
  const smallGzippedBuffer = gzipSync(Buffer.from(SAMPLE_RSS, "utf8"), { level: 6 });

  assert.ok(rawBuffer.byteLength > DEFAULT_MAX_RESPONSE_BYTES);
  assert.ok(
    gzippedBuffer.byteLength < DEFAULT_MAX_RESPONSE_BYTES,
    `Expected gzipped wire size (${gzippedBuffer.byteLength}) to be below default cap (${DEFAULT_MAX_RESPONSE_BYTES})`
  );

  const toDecompressedStream = (compressed: Buffer) => {
    const compressedStream = new ReadableStream<BufferSource>({
      start(controller) {
        controller.enqueue(new Uint8Array(compressed));
        controller.close();
      },
    });
    return compressedStream.pipeThrough(new DecompressionStream("gzip"));
  };

  await withMockFetch(
    async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/plain")) {
        return new Response(rawBuffer, {
          status: 200,
          headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
            "Content-Length": String(rawBuffer.byteLength),
          },
        });
      }
      if (url.endsWith("/gzip")) {
        return new Response(toDecompressedStream(gzippedBuffer), {
          status: 200,
          headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
          },
        });
      }
      if (url.endsWith("/gzip-ok")) {
        return new Response(toDecompressedStream(smallGzippedBuffer), {
          status: 200,
          headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
          },
        });
      }
      return new Response("Not found", { status: 404 });
    },
    async () => {
      const plainSource = makeSource("rss", "https://93.184.216.34/plain");
      const gzipSource = makeSource("rss", "https://93.184.216.34/gzip");
      const okGzipSource = makeSource("rss", "https://93.184.216.34/gzip-ok");

      await assert.rejects(
        () => collectFromSource(plainSource, undefined, 5),
        /too large|exceeds|limit/i
      );
      await assert.rejects(
        () => collectFromSource(gzipSource, undefined, 5),
        /too large|exceeds|limit/i
      );

      const okOut = await collectFromSource(okGzipSource, undefined, 5);
      assert.equal(okOut.candidates.length, 1);
      assert.equal(okOut.candidates[0].title, "AI Model Launch");
    }
  );
});

test("isBlockedIp rejects all private, loopback, metadata, CGNAT, unspecified, unique-local, and IPv4-mapped IPv6 ranges", () => {
  const blocked = [
    // Loopback
    "127.0.0.1",
    "127.255.255.254",
    "::1",
    "[::1]",
    // RFC1918
    "10.0.0.1",
    "10.255.255.255",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.0.1",
    "192.168.255.254",
    // Link-local / cloud metadata
    "169.254.169.254",
    "169.254.0.1",
    "fe80::1",
    "[fe80::1%eth0]",
    "febf::1234",
    // CGNAT
    "100.64.0.1",
    "100.127.255.254",
    // Unspecified
    "0.0.0.0",
    "0.1.2.3",
    "::",
    // Unique local
    "fc00::1",
    "fd12:3456:789a::1",
    // IPv4-mapped IPv6 (dotted-quad and normalized hex)
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "::ffff:93.184.216.34",
    "[::ffff:7f00:1]",
    // Multicast / broadcast
    "224.0.0.1",
    "255.255.255.255",
    "ff02::1",
    // Unparseable / non-IP fails closed
    "not-an-ip",
  ];

  for (const ip of blocked) {
    assert.equal(isBlockedIp(ip), true, `Expected ${ip} to be blocked`);
  }

  const allowed = [
    "1.1.1.1",
    "8.8.8.8",
    "93.184.216.34",
    "100.63.255.255",
    "100.128.0.1",
    "172.15.255.255",
    "172.32.0.1",
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
  ];

  for (const ip of allowed) {
    assert.equal(isBlockedIp(ip), false, `Expected ${ip} to be allowed`);
  }
});

test("fetchText follows safe HTTPS redirects with redirect: manual and strips conditional headers cross-origin", async () => {
  const seenCalls: Array<{
    url: string;
    redirect: RequestRedirect | undefined;
    headers: Record<string, string>;
    hasDispatcher: boolean;
  }> = [];

  const mockLookup = async (hostname: string): Promise<PinnedAddress[]> => {
    if (hostname === "origin-a.example") return [{ address: "93.184.216.34", family: 4 }];
    if (hostname === "origin-b.example") return [{ address: "1.1.1.1", family: 4 }];
    throw new Error(`Unexpected hostname: ${hostname}`);
  };

  await withMockFetch(
    async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      seenCalls.push({
        url,
        redirect: init?.redirect,
        headers: { ...((init?.headers ?? {}) as Record<string, string>) },
        hasDispatcher: Boolean((init as Record<string, unknown> | undefined)?.dispatcher),
      });

      if (url === "https://origin-a.example/start") {
        return new Response(null, {
          status: 301,
          headers: { Location: "/same-origin-next" },
        });
      }
      if (url === "https://origin-a.example/same-origin-next") {
        return new Response(null, {
          status: 302,
          headers: { Location: "https://origin-b.example/canonical-feed" },
        });
      }
      if (url === "https://origin-b.example/canonical-feed") {
        return new Response("canonical-body", {
          status: 200,
          headers: { ETag: '"final-etag"' },
        });
      }
      return new Response("not found", { status: 404 });
    },
    async () => {
      const result = await fetchText(
        "https://origin-a.example/start",
        {
          etag: '"v1"',
          lastModified: "Mon, 21 Dec 2026 00:00:00 GMT",
        },
        { lookup: mockLookup }
      );
      assert.equal(result.notModified, false);
      if (!result.notModified) {
        assert.equal(result.text, "canonical-body");
        assert.equal(result.etag, '"final-etag"');
      }
    }
  );

  assert.equal(seenCalls.length, 3);
  for (const call of seenCalls) {
    assert.equal(call.redirect, "manual");
    assert.equal(call.hasDispatcher, true);
  }
  // Hop 0 and same-origin Hop 1 keep conditional headers
  assert.equal(seenCalls[0].headers["If-None-Match"], '"v1"');
  assert.equal(seenCalls[0].headers["If-Modified-Since"], "Mon, 21 Dec 2026 00:00:00 GMT");
  assert.equal(seenCalls[1].headers["If-None-Match"], '"v1"');
  assert.equal(seenCalls[1].headers["If-Modified-Since"], "Mon, 21 Dec 2026 00:00:00 GMT");
  // Cross-origin Hop 2 strips conditional headers
  assert.equal(seenCalls[2].headers["If-None-Match"], undefined);
  assert.equal(seenCalls[2].headers["If-Modified-Since"], undefined);
});

test("fetchText blocks non-https schemes, credentials, literal private IPs, and DNS resolving to private ranges", async () => {
  let fetchCalls = 0;
  const mockLookup = async (hostname: string): Promise<PinnedAddress[]> => {
    if (hostname === "public.example") return [{ address: "93.184.216.34", family: 4 }];
    if (hostname === "private-dns.example") return [{ address: "10.0.0.5", family: 4 }];
    if (hostname === "metadata-dns.example") return [{ address: "169.254.169.254", family: 4 }];
    if (hostname === "mixed-dns.example") {
      return [
        { address: "93.184.216.34", family: 4 },
        { address: "127.0.0.1", family: 4 },
      ];
    }
    return [{ address: "127.0.0.1", family: 4 }];
  };

  await withMockFetch(
    async () => {
      fetchCalls++;
      return new Response("should not be reached", { status: 200 });
    },
    async () => {
      const blockedInitialUrls = [
        "http://public.example/feed",
        "file:///etc/passwd",
        "https://user:pass@public.example/feed",
        "https://user@public.example/feed",
        "https://127.0.0.1/internal",
        "https://169.254.169.254/latest/meta-data/",
        "https://10.0.0.1/admin",
        "https://[::1]/internal",
        "https://[::ffff:127.0.0.1]/internal",
        "https://private-dns.example/feed",
        "https://metadata-dns.example/feed",
        "https://mixed-dns.example/feed",
      ];

      for (const badUrl of blockedInitialUrls) {
        await assert.rejects(
          () => fetchText(badUrl, undefined, { lookup: mockLookup }),
          /Blocked/
        );
      }
    }
  );

  assert.equal(fetchCalls, 0, "Zero fetch calls should be made for blocked initial targets");

  // Also test redirects from a safe HTTPS URL to blocked targets
  const blockedRedirectTargets = [
    "http://public.example/downgrade",
    "file:///etc/passwd",
    "https://user:pass@public.example/creds",
    "https://127.0.0.1/secret",
    "https://169.254.169.254/latest/meta-data/",
    "https://[::1]/secret",
    "https://[::ffff:127.0.0.1]/secret",
    "https://private-dns.example/secret",
    "https://mixed-dns.example/secret",
  ];

  for (const target of blockedRedirectTargets) {
    const requestedUrls: string[] = [];
    await withMockFetch(
      async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        requestedUrls.push(url);
        return new Response(null, {
          status: 302,
          headers: { Location: target },
        });
      },
      async () => {
        await assert.rejects(
          () => fetchText("https://public.example/start", undefined, { lookup: mockLookup }),
          /Blocked/
        );
      }
    );
    assert.deepEqual(
      requestedUrls,
      ["https://public.example/start"],
      `Blocked redirect target ${target} must never be fetched`
    );
  }
});

test("fetchText allows up to 5 redirect hops and rejects chains exceeding 5 hops or redirect loops", async () => {
  const mockLookup = async (): Promise<PinnedAddress[]> => [
    { address: "93.184.216.34", family: 4 },
  ];

  // Exactly 5 redirects succeeds
  await withMockFetch(
    async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const hopMatch = /\/hop-(\d+)$/.exec(url);
      const hop = hopMatch ? Number(hopMatch[1]) : 0;
      if (hop < 5) {
        return new Response(null, {
          status: 302,
          headers: { Location: `https://public.example/hop-${hop + 1}` },
        });
      }
      return new Response("ok-after-5-hops", { status: 200 });
    },
    async () => {
      const out = await fetchText("https://public.example/hop-0", undefined, {
        lookup: mockLookup,
      });
      assert.equal(out.notModified, false);
      if (!out.notModified) {
        assert.equal(out.text, "ok-after-5-hops");
      }
    }
  );

  // 6 redirects fails with clear error
  await withMockFetch(
    async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const hopMatch = /\/hop-(\d+)$/.exec(url);
      const hop = hopMatch ? Number(hopMatch[1]) : 0;
      if (hop < 6) {
        return new Response(null, {
          status: 302,
          headers: { Location: `https://public.example/hop-${hop + 1}` },
        });
      }
      return new Response("should-not-reach-hop-6", { status: 200 });
    },
    async () => {
      await assert.rejects(
        () => fetchText("https://public.example/hop-0", undefined, { lookup: mockLookup }),
        /Too many redirects/
      );
    }
  );

  // Redirect loop (A -> B -> A) fails with clear error
  await withMockFetch(
    async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const next = url.endsWith("/a") ? "https://public.example/b" : "https://public.example/a";
      return new Response(null, { status: 302, headers: { Location: next } });
    },
    async () => {
      await assert.rejects(
        () => fetchText("https://public.example/a", undefined, { lookup: mockLookup }),
        /Too many redirects/
      );
    }
  );
});

test("loopback redirect SSRF verification: internal server receives zero hits and html_changelog Strategy 3 leaks nothing", async () => {
  let internalHits = 0;
  const internalServer = createServer((_req, res) => {
    internalHits++;
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("INTERNAL_CANARY_MARKER_918");
  });

  await new Promise<void>((resolve) => internalServer.listen(0, "127.0.0.1", resolve));
  const { port: internalPort } = internalServer.address() as AddressInfo;

  const upstreamServer = createServer((_req, res) => {
    res.writeHead(302, {
      Location: `http://127.0.0.1:${internalPort}/internal-status`,
    });
    res.end();
  });

  await new Promise<void>((resolve) => upstreamServer.listen(0, "127.0.0.1", resolve));
  const { port: upstreamPort } = upstreamServer.address() as AddressInfo;

  try {
    // Direct loopback sources (html_changelog & rss) must be rejected with zero internal hits
    await assert.rejects(
      () =>
        collectFromSource(
          makeSource("html_changelog", `http://127.0.0.1:${upstreamPort}/changelog`),
          undefined,
          5
        ),
      /Blocked/
    );

    await assert.rejects(
      () =>
        collectFromSource(
          makeSource("rss", `http://127.0.0.1:${upstreamPort}/feed.xml`),
          undefined,
          5
        ),
      /Blocked/
    );

    // Public HTTPS html_changelog source redirecting to the internal loopback server
    // must also be rejected before connecting, keeping Strategy 3 isolated
    await withMockFetch(
      async (input) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        assert.equal(url, "https://example.com/changelog");
        return new Response(null, {
          status: 302,
          headers: {
            Location: `http://127.0.0.1:${internalPort}/internal-status`,
          },
        });
      },
      async () => {
        await assert.rejects(
          () =>
            collectFromSource(
              makeSource("html_changelog", "https://example.com/changelog"),
              undefined,
              5
            ),
          /Blocked/
        );
      }
    );

    assert.equal(internalHits, 0, `Expected 0 hits to internal server, got ${internalHits}`);
  } finally {
    await Promise.all([
      new Promise<void>((resolve, reject) =>
        upstreamServer.close((err) => (err ? reject(err) : resolve()))
      ),
      new Promise<void>((resolve, reject) =>
        internalServer.close((err) => (err ? reject(err) : resolve()))
      ),
    ]);
  }
});

test("topic regexes avoid Silicon Valley false positives and match expanded AI/hardware terms", () => {
  assert.equal(HARDWARE_TOPIC_REGEX.test("Silicon Valley's obsession with AI looks like religion"), false);
  assert.equal(HARDWARE_TOPIC_REGEX.test("Apple Silicon M4 Max unified memory benchmark"), true);
  assert.equal(HARDWARE_TOPIC_REGEX.test("TSMC 2nm CoWoS packaging capacity"), true);
  assert.equal(HARDWARE_TOPIC_REGEX.test("AWS Trainium3 server rack efficiency"), true);
  assert.equal(HARDWARE_TOPIC_REGEX.test("DDR5 CXL memory expansion cards"), true);

  assert.equal(AI_TOPIC_REGEX.test("Introducing Claude Opus 5.6 and Sonnet 5.6"), true);
  assert.equal(AI_TOPIC_REGEX.test("DeepSeek reasoning benchmarks"), true);
  assert.equal(AI_TOPIC_REGEX.test("GitHub Copilot workspace update"), true);
});

test("collectFromSource html_changelog handles nested <article>, plain <time>, and wrapping heading anchors", async () => {
  const html = `<!doctype html><html><body>
    <article data-page-top-spacer="condensed">
      <h1>News</h1>
      <article class="featured">
        <header><p><a href="/news/announcements">Announcements</a></p><time>Dec 21, 2026</time></header>
        <a href="/claude-opus-5-6-and-sonnet-5-6"><h2>Introducing Claude Opus 5.6</h2></a>
        <p>More intelligent models for coding and analysis.</p>
      </article>
      <article class="tile">
        <header><p><a href="/engineering">Engineering</a></p><time>Nov 25, 2026</time></header>
        <a href="/research/migrating-api-to-rust"><h2>Migrating our Messages API to Rust</h2></a>
        <p>How we migrated our Messages API from Python to Rust.</p>
      </article>
    </article>
  </body></html>`;

  const source: SourceConfig = {
    id: "anthropic-news",
    name: "Anthropic News",
    vendor: "Anthropic",
    url: "https://www.anthropic.com/news",
    type: "html_changelog",
    track: "official",
    defaultAudiences: ["general", "developer"],
    defaultCategory: "new_model",
    enabled: true,
  };

  await withMockFetch(
    async () => new Response(html, { status: 200, headers: { "Content-Type": "text/html" } }),
    async () => {
      const out = await collectFromSource(source, undefined, 5);
      assert.equal(out.candidates.length, 2);
      assert.equal(out.candidates[0].title, "Introducing Claude Opus 5.6");
      assert.equal(out.candidates[0].url, "https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6");
      assert.equal(out.candidates[0].publishedAt.slice(0, 10), "2026-12-21");
      assert.equal(out.candidates[1].title, "Migrating our Messages API to Rust");
      assert.equal(out.candidates[1].url, "https://www.anthropic.com/research/migrating-api-to-rust");
      assert.equal(out.candidates[1].publishedAt.slice(0, 10), "2026-11-25");
    }
  );
});

test("SourceConfig.maxBytes allows responses over 5MB up to HARD_MAX_RESPONSE_BYTES and blocks above it", async () => {
  const padSize = DEFAULT_MAX_RESPONSE_BYTES + 200_000;
  const bigRss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Big</title><item><title>AI Launch</title><link>https://example.com/big</link><description>${"x".repeat(padSize)}</description></item></channel></rss>`;

  const allowedSource: SourceConfig = {
    ...makeSource("rss"),
    maxBytes: 8 * 1024 * 1024,
  };

  await withMockFetch(
    async () => new Response(bigRss, { status: 200, headers: { "Content-Type": "application/rss+xml" } }),
    async () => {
      const out = await collectFromSource(allowedSource, undefined, 5);
      assert.equal(out.candidates.length, 1);
    }
  );

  const overCapSource: SourceConfig = {
    ...makeSource("rss"),
    maxBytes: HARD_MAX_RESPONSE_BYTES * 2,
  };

  await withMockFetch(
    async () =>
      new Response("", {
        status: 200,
        headers: { "Content-Length": String(HARD_MAX_RESPONSE_BYTES + 1) },
      }),
    async () => {
      await assert.rejects(
        () => collectFromSource(overCapSource, undefined, 5),
        /Response too large/
      );
    }
  );
});
