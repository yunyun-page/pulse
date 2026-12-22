import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { collectFromSource, formatPricePerMillion } from "./collectors";
import type { SourceConfig } from "./types";

interface OpenRouterFixture {
  data: Array<{
    id: string;
    pricing?: { prompt?: string; completion?: string };
  }>;
}

const fixture = JSON.parse(
  readFileSync(new URL("../../tests/fixtures/openrouter-models.json", import.meta.url), "utf8")
) as OpenRouterFixture;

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

function makeSource(overrides: Partial<SourceConfig>): SourceConfig {
  return {
    id: "test-source",
    name: "Test Source",
    vendor: "TestVendor",
    url: "https://example.com/feed",
    type: "rss",
    domain: "ai",
    track: "official",
    defaultAudiences: ["developer"],
    defaultCategory: "new_feature",
    enabled: true,
    ...overrides,
  };
}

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

  const source = makeSource({ id: "test-rss", type: "rss", url: "https://example.com/rss.xml" });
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

  const source = makeSource({ id: "test-atom", type: "atom", url: "https://example.com/atom.xml" });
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

  const source = makeSource({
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

  const source = makeSource({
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
