import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { XMLParser } from "fast-xml-parser";
import { formatPricePerMillion, parseRssOrAtomFeed, type CollectSourceOutput } from "./collectors";
import { compactWhitespace, sha256, stripHtml, toIsoDate } from "./text";
import type { RawCandidate, SourceConfig, SourceSnapshot } from "./types";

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
  const seenSet = new Set(prevSnapshot?.seenIds ?? []);
  for (const c of candidates) {
    seenSet.add(c.externalId);
  }

  return {
    candidates,
    fetchedCount: filteredItems.length,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: sha256(candidates.map((c) => c.contentHash).join("|")),
      seenIds: Array.from(seenSet).slice(-500),
    },
  };
}

function makeSource(overrides: Partial<SourceConfig> = {}): SourceConfig {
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

  const source = makeSource({ id: "rss-edge", type: "rss" });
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

  const source = makeSource({ id: "rss-nodate", type: "rss" });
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

  const source = makeSource({ id: "atom-test", type: "atom" });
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
    const source = makeSource(overrides);
    const expected = parseRssOrAtomEagerReference(xml, source, undefined, 2, nowIso);
    const actual = parseRssOrAtomFeed(xml, source, undefined, 2, nowIso);
    assert.deepEqual(actual, expected);
  }
});

test("parseRssOrAtomFeed defers body stripping on a 50-item unfiltered feed at limit 5", () => {
  const rssXml = buildSyntheticRss(50);
  const rssSource = makeSource({ id: "rss-50", type: "rss" });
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
  const atomSource = makeSource({ id: "atom-50", type: "atom" });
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
    makeSource({ id: "ai-title-50", topicFilter: "ai" }),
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
    makeSource({ id: "ai-body-10", topicFilter: "ai" }),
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
    () => parseRssOrAtomFeed("<unknown><item /></unknown>", makeSource(), undefined, 5, "2026-06-15T15:00:00.000Z"),
    /Unrecognized RSS\/Atom XML root/
  );
});
