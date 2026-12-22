import test from "node:test";
import assert from "node:assert/strict";
import { XMLValidator } from "fast-xml-parser";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OfficialCard, RumorCard } from "@/components/FeedCards";
import { getDictionary } from "./i18n/dictionaries";
import { buildCollectionJsonLd, buildRssXml, SITE_URL, escapeXml } from "./seo";
import type { UpdateItem } from "./types";


const XML_10_ILLEGAL_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

test("escapeXml strips XML 1.0 illegal control chars, non-characters, and lone surrogates while preserving valid text", () => {
  const raw =
    "A\u0000B\u0008C\u000BD\u000CE\u001FF\uFFFEG\uFFFFH\uD800I\uDC00J\t\n\r &<>\"' 한글 🚀";
  const escaped = escapeXml(raw);
  assert.equal(escaped, "ABCDEFGHIJ\t\n\r &amp;&lt;&gt;&quot;&apos; 한글 🚀");
  assert.equal(XML_10_ILLEGAL_CHARS.test(escaped), false);
});

test("buildRssXml strips raw control characters from UpdateItem fields and emits well-formed XML 1.0", () => {
  const item: UpdateItem = {
    id: "test-id-\u0008-1",
    domain: "ai",
    track: "official",
    sourceId: "test-source",
    sourceName: "Test Source",
    vendor: "Test\u0000Vendor",
    category: "new_model",
    importance: "major",
    audiences: ["developer"],
    title: "Release \u0008 Title & <Notes>",
    headline: "Release \u0008 Headline \u001F 🚀",
    url: "https://example.com/release?a=1&b=2\u000B",
    publishedAt: "2026-01-01T00:00:00.000Z",
    collectedAt: "2026-01-01T00:00:00.000Z",
    evaluatedBy: "rule",
    summary: ["First\u0000 line\twith\ntab", "Second\u000C line\uFFFE\uFFFF\uD800 한글"],
  };

  const xml = buildRssXml({
    title: "Pulse \u0008 Feed",
    description: "Description \u001F with <tags>",
    sitePath: "/ai",
    feedPath: "/ai/rss.xml",
    items: [item],
    lastBuildDate: "2026-01-01T00:00:00.000Z",
  });

  assert.equal(XML_10_ILLEGAL_CHARS.test(xml), false);
  assert.equal(XMLValidator.validate(xml), true);
  assert.match(xml, /<title>\[TestVendor\] Release  Headline  🚀<\/title>/);
  assert.match(xml, /<description>First line\twith\ntab Second line 한글<\/description>/);
  assert.match(xml, /<link>https:\/\/example\.com\/release\?a=1&amp;b=2<\/link>/);
  assert.match(xml, /<guid isPermaLink="false">test-id--1<\/guid>/);
});



// tsconfig uses "jsx": "preserve", so tsx compiles imported .tsx files using classic React.createElement.
(globalThis as typeof globalThis & { React: typeof React }).React = React;

const MARKER_DATA = "data:text/plain,pulse-url-scheme-marker-rss";
const MARKER_JS = 'javascript:void("pulse-url-scheme-marker-js")';
const MARKER_VBS = "vbscript:msgbox(1)";
const MARKER_CUSTOM = "http-custom:payload";

function makeOfficialItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "item-1",
    domain: "ai",
    track: "official",
    sourceId: "openai-blog",
    sourceName: "OpenAI News",
    vendor: "OpenAI",
    title: "GPT-5 Release",
    headline: "OpenAI releases GPT-5",
    summary: ["Faster reasoning and lower latency."],
    importance: "major",
    audiences: ["developer", "general"],
    category: "new_model",
    url: "https://openai.com/index/gpt-5",
    publishedAt: "2026-12-20T00:00:00.000Z",
    collectedAt: "2026-12-20T00:05:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

function makeRumorItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    ...makeOfficialItem({
      id: "rumor-1",
      track: "rumor",
      sourceId: "hn-ai",
      sourceName: "Hacker News",
      vendor: "Anthropic",
    }),
    rumor: {
      credibility: "medium",
      credibilityScore: 62,
      evidenceBasis: "multiple_reports",
      rumorType: "insider_report",
      claim: "New Claude model spotted in API logs",
      impact: "Potential latency improvements",
      evidenceSummary: "Two independent reports mention new model IDs.",
      caveat: "Not officially confirmed.",
      evaluatedBy: "rule",
    },
    ...overrides,
  };
}

test("buildCollectionJsonLd sanitizes unsafe item URLs to SITE_URL", () => {
  const safeItem = makeOfficialItem({ id: "safe", url: "https://openai.com/index/gpt-5" });
  const dataItem = makeOfficialItem({ id: "bad-data", url: MARKER_DATA });
  const jsItem = makeOfficialItem({ id: "bad-js", url: MARKER_JS });
  const customItem = makeOfficialItem({ id: "bad-custom", url: MARKER_CUSTOM });

  const jsonLd = buildCollectionJsonLd({
    name: "Pulse AI",
    description: "Test",
    path: "/ai",
    items: [safeItem, dataItem, jsItem, customItem],
  });

  const serialized = JSON.stringify(jsonLd);
  assert.ok(!serialized.includes("pulse-url-scheme-marker-rss"));
  assert.ok(!serialized.includes("pulse-url-scheme-marker-js"));
  assert.ok(!serialized.includes(MARKER_CUSTOM));

  const mainEntity = jsonLd.mainEntity as {
    itemListElement: Array<{ url: string }>;
  };
  assert.equal(mainEntity.itemListElement[0].url, "https://openai.com/index/gpt-5");
  assert.equal(mainEntity.itemListElement[1].url, `${SITE_URL}/`);
  assert.equal(mainEntity.itemListElement[2].url, `${SITE_URL}/`);
  assert.equal(mainEntity.itemListElement[3].url, `${SITE_URL}/`);
});

test("buildRssXml sanitizes unsafe item URLs in link and fallback guid", () => {
  const safeItem = makeOfficialItem({ id: "safe", url: "https://openai.com/index/gpt-5" });
  const dataItem = makeOfficialItem({ id: "", url: MARKER_DATA });
  const jsItem = makeOfficialItem({ id: "bad-js", url: MARKER_JS });

  const rssXml = buildRssXml({
    title: "Pulse AI",
    description: "Test",
    sitePath: "/ai",
    feedPath: "/ai/rss.xml",
    items: [safeItem, dataItem, jsItem],
  });

  assert.ok(rssXml.includes("<link>https://openai.com/index/gpt-5</link>"));
  assert.ok(rssXml.includes(`<link>${SITE_URL}/</link>`));
  assert.ok(!rssXml.includes("pulse-url-scheme-marker-rss"));
  assert.ok(!rssXml.includes("pulse-url-scheme-marker-js"));
  assert.ok(!rssXml.includes("data:text/plain"));
  assert.ok(!rssXml.includes("javascript:"));
});

test("OfficialCard omits unsafe anchor hrefs and preserves valid HTTPS links", () => {
  const dict = getDictionary("en");

  const safeHtml = renderToStaticMarkup(
    React.createElement(OfficialCard, {
      item: makeOfficialItem({ url: "https://openai.com/index/gpt-5" }),
      dict,
    })
  );
  assert.ok(safeHtml.includes('href="https://openai.com/index/gpt-5"'));

  for (const unsafeUrl of [MARKER_DATA, MARKER_JS, MARKER_VBS, MARKER_CUSTOM]) {
    const unsafeHtml = renderToStaticMarkup(
      React.createElement(OfficialCard, {
        item: makeOfficialItem({ url: unsafeUrl }),
        dict,
      })
    );
    assert.ok(!unsafeHtml.includes("href="), `unexpected href for ${unsafeUrl}`);
    assert.ok(!unsafeHtml.includes("pulse-url-scheme-marker"));
    assert.ok(!unsafeHtml.includes("javascript:"));
    assert.ok(!unsafeHtml.includes("data:text/plain"));
  }
});

test("RumorCard neutralizes unsafe item URLs and corroborating source URLs", () => {
  const dict = getDictionary("en");

  // Single-source unsafe URL -> omits anchor
  const singleUnsafeHtml = renderToStaticMarkup(
    React.createElement(RumorCard, {
      item: makeRumorItem({ url: MARKER_DATA }),
      evaluatorModel: "test-model",
      dict,
    })
  );
  assert.ok(!singleUnsafeHtml.includes("href="));
  assert.ok(!singleUnsafeHtml.includes("pulse-url-scheme-marker-rss"));

  // Corroborated rumor with one safe URL and one unsafe URL
  const mixedCorroborationHtml = renderToStaticMarkup(
    React.createElement(RumorCard, {
      item: makeRumorItem({
        url: MARKER_JS,
        corroboratingSources: [
          {
            sourceId: "src-safe",
            sourceName: "Safe Source",
            title: "Safe Report",
            url: "https://news.ycombinator.com/item?id=12345",
            publishedAt: "2026-12-20T00:00:00.000Z",
          },
          {
            sourceId: "src-unsafe",
            sourceName: "Unsafe Source",
            title: "Unsafe Report",
            url: MARKER_DATA,
            publishedAt: "2026-12-20T00:01:00.000Z",
          },
        ],
      }),
      evaluatorModel: "test-model",
      dict,
    })
  );
  assert.ok(
    mixedCorroborationHtml.includes('href="https://news.ycombinator.com/item?id=12345"')
  );
  assert.ok(mixedCorroborationHtml.includes("Unsafe Source"));
  assert.ok(!mixedCorroborationHtml.includes("pulse-url-scheme-marker-rss"));
  assert.ok(!mixedCorroborationHtml.includes("pulse-url-scheme-marker-js"));
  assert.ok(!mixedCorroborationHtml.includes("data:text/plain"));
});
