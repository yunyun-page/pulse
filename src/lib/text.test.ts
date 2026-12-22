import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanSummaryLine,
  decodeHtmlEntities,
  isGenericDevImpact,
  sanitizeSummaryLines,
  stripHtml,
  truncateAtWord,
} from "./text";

test("decodeHtmlEntities decodes valid named, decimal, and hexadecimal entities", () => {
  assert.equal(
    decodeHtmlEntities("AT&amp;T &lt;AI&gt; &quot;Pulse&quot; &apos;v1&apos; &mdash; &hellip;"),
    'AT&T <AI> "Pulse" \'v1\' — …'
  );
  assert.equal(decodeHtmlEntities("&unknown;"), "&unknown;");
  assert.equal(decodeHtmlEntities("&#65; &#x42; &#128640; &#x1F680;"), "A B 🚀 🚀");
  assert.equal(
    decodeHtmlEntities("&#x1;&#xD7FF;&#xE000;&#x10FFFF;"),
    `${String.fromCodePoint(0x1)}${String.fromCodePoint(0xd7ff)}${String.fromCodePoint(0xe000)}${String.fromCodePoint(0x10ffff)}`
  );
});

test("decodeHtmlEntities preserves out-of-range, surrogate, and NUL numeric entities without throwing", () => {
  const huge = `&#${"9".repeat(400)};`;
  assert.equal(decodeHtmlEntities("&#x110000;"), "&#x110000;");
  assert.equal(decodeHtmlEntities("&#9999999;"), "&#9999999;");
  assert.equal(decodeHtmlEntities("&#xFFFFFFFF;"), "&#xFFFFFFFF;");
  assert.equal(decodeHtmlEntities("&#999999999999999999999;"), "&#999999999999999999999;");
  assert.equal(decodeHtmlEntities(huge), huge);
  assert.equal(decodeHtmlEntities("&#xD800; &#xDFFF; &#55296;"), "&#xD800; &#xDFFF; &#55296;");
  assert.equal(decodeHtmlEntities("&#0; &#x0;"), "&#0; &#x0;");
  assert.equal(
    decodeHtmlEntities("ok &#65; bad &#x110000; &amp; &#9999999;"),
    "ok A bad &#x110000; & &#9999999;"
  );
});

test("stripHtml handles malformed numeric HTML entities safely", () => {
  assert.equal(
    stripHtml("<p>pulse-entity-test &#x110000; and &#9999999; &amp; &#xD800;</p>"),
    "pulse-entity-test &#x110000; and &#9999999; & &#xD800;"
  );
});

test("truncateAtWord cuts on a word boundary and stays within the limit", () => {
  const input =
    "A very long sentence that should be cut cleanly at a word boundary without splitting identifiers";
  const result = truncateAtWord(input, 40);
  assert.ok(result.length <= 40);
  assert.ok(result.endsWith("…"));
  const cut = result.slice(0, -1);
  assert.ok(input.startsWith(cut));
  assert.equal(input[cut.length], " ");
});

test("cleanSummaryLine drops release-note boilerplate", () => {
  assert.equal(cleanSummaryLine("What's Changed"), null);
  assert.equal(cleanSummaryLine("Patch Changes"), null);
  assert.equal(cleanSummaryLine("Updated dependencies [b039b9a]"), null);
  assert.equal(cleanSummaryLine("Co-authored-by: Jane <jane@example.com>"), null);
  assert.equal(cleanSummaryLine("https://llama.app"), null);
  assert.equal(cleanSummaryLine("Signed-off-by: Example Bot <bot@example.com>"), null);
});

test("cleanSummaryLine keeps substantive lines and strips inline trailers", () => {
  const result = cleanSummaryLine(
    "Fix long-running inference requests when the context window is nearly full by @jane in https://github.com/example/pull/1"
  );
  assert.ok(result);
  assert.match(result!, /Fix long-running inference requests/);
  assert.doesNotMatch(result!, /github\.com|@jane/);
});

test("sanitizeSummaryLines deduplicates and caps output", () => {
  const result = sanitizeSummaryLines(
    [
      "Fix long-running inference requests when the context window is nearly full",
      "Fix long-running inference requests when the context window is nearly full",
      "Add support for the new quantized model format",
      "Improve driver compatibility on older kernels",
      "This fourth line should not appear",
    ],
    3
  );
  assert.equal(result.length, 3);
  assert.equal(new Set(result).size, 3);
});

test("isGenericDevImpact detects only the old fixed templates", () => {
  assert.equal(
    isGenericDevImpact("Check model specifications, pricing, or API documentation updates."),
    true
  );
  assert.equal(
    isGenericDevImpact("Review llama.cpp release notes for SDK, CLI, or workflow changes."),
    true
  );
  assert.equal(isGenericDevImpact("Breaking: the /v1/chat/completions payload changed."), false);
  assert.equal(isGenericDevImpact(undefined), false);
});
