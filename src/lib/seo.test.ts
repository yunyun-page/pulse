import test from "node:test";
import assert from "node:assert/strict";
import { XMLValidator } from "fast-xml-parser";
import { buildRssXml, escapeXml } from "./seo";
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
