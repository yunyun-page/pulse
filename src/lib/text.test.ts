import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  canonicalizeUrl,
  cleanSummaryLine,
  decodeHtmlEntities,
  isGenericDevImpact,
  MAX_STRIP_HTML_INPUT_CHARS,
  sanitizeSummaryLines,
  stripHtml,
  truncateAtWord,
} from "./text";

test("decodeHtmlEntities strips XML 1.0 illegal control chars, surrogates, non-characters, and out-of-range entities", () => {
  assert.equal(
    decodeHtmlEntities(
      "A&#x00;B&#x08;C&#x0B;D&#x0C;E&#x1F;F&#8;G&#xD800;H&#xDFFF;I&#xFFFE;J&#xFFFF;K&#x110000;L&#999999999999999999999;M"
    ),
    "ABCDEFGHIJKLM"
  );
});

test("decodeHtmlEntities preserves allowed whitespace, named entities, Korean, and emoji", () => {
  assert.equal(
    decodeHtmlEntities("Line1&#x09;Tab&#x0A;Line2&#x0D;CR &amp; &#54620;&#44544; &#x1F680;"),
    "Line1\tTab\nLine2\rCR & 한글 🚀"
  );
  assert.equal(decodeHtmlEntities("unknown &notreal; entity"), "unknown &notreal; entity");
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

test("stripHtml removes script/style blocks, converts line breaks, strips tags, and decodes entities", () => {
  const html =
    '<div><h1>Release &amp; Notes</h1><SCRIPT type="text/javascript">alert("bad")</SCRIPT><style>.hidden { display: none; }</style><p>First line<br/>Second line &mdash; ok</p><ul><li>Item <b>one</b></li><li>Item two</li></ul></div>';
  const result = stripHtml(html);
  assert.equal(result, "Release & Notes\nFirst line\nSecond line — ok\nItem one \nItem two");
  assert.ok(!result.includes("alert"));
  assert.ok(!result.includes("display: none"));
});

test("cleanSummaryLine strips inline emails while preserving surrounding release-note text", () => {
  const result = cleanSummaryLine(
    "Fix streaming timeout reported by jane.doe+1@example.co.uk and bob_smith@sub.domain.org."
  );
  assert.equal(result, "Fix streaming timeout reported by and .");

  const withHandle = cleanSummaryLine(
    "Improve tokenizer throughput thanks to @contributor and team@invalid."
  );
  assert.equal(withHandle, "Improve tokenizer throughput thanks to @contributor and team@invalid.");
});

test("ReDoS regression: stripHtml handles unclosed script/style tags and repeated '<' in linear time", () => {
  const unclosedScript = "<script".repeat(10_000);
  const t1 = performance.now();
  const res1 = stripHtml(unclosedScript);
  const dt1 = performance.now() - t1;
  assert.ok(res1.length > 0);
  assert.ok(dt1 < 50, `stripHtml(unclosed <script) took ${dt1.toFixed(2)}ms (expected < 50ms)`);

  const unclosedStyle = "<style".repeat(10_000);
  const t2 = performance.now();
  const res2 = stripHtml(unclosedStyle);
  const dt2 = performance.now() - t2;
  assert.ok(res2.length > 0);
  assert.ok(dt2 < 50, `stripHtml(unclosed <style) took ${dt2.toFixed(2)}ms (expected < 50ms)`);

  const repeatedLt = "<".repeat(20_000);
  const t3 = performance.now();
  const res3 = stripHtml(repeatedLt);
  const dt3 = performance.now() - t3;
  assert.equal(res3.length, 20_000);
  assert.ok(dt3 < 50, `stripHtml(repeated '<') took ${dt3.toFixed(2)}ms (expected < 50ms)`);
});

test("ReDoS regression: cleanSummaryLine handles long non-email word runs and adversarial '@' runs in linear time", () => {
  const longWord = "a".repeat(40_000);
  const t1 = performance.now();
  const res1 = cleanSummaryLine(longWord);
  const dt1 = performance.now() - t1;
  assert.ok(res1 && res1.length <= 180);
  assert.ok(dt1 < 50, `cleanSummaryLine(40k 'a') took ${dt1.toFixed(2)}ms (expected < 50ms)`);

  const adversarialAt = "Fix crash " + "a@" + "b.".repeat(20_000);
  const t2 = performance.now();
  const res2 = cleanSummaryLine(adversarialAt);
  const dt2 = performance.now() - t2;
  assert.ok(res2 && res2.startsWith("Fix crash"));
  assert.ok(dt2 < 50, `cleanSummaryLine(adversarial '@') took ${dt2.toFixed(2)}ms (expected < 50ms)`);
});

test("stripHtml enforces input size cap before sanitization", () => {
  const oversized = "x".repeat(MAX_STRIP_HTML_INPUT_CHARS + 50_000);
  const result = stripHtml(oversized);
  assert.equal(result.length, MAX_STRIP_HTML_INPUT_CHARS);
});

test("canonicalizeUrl strips extended tracking parameters and fragments", () => {
  assert.equal(
    canonicalizeUrl(
      "https://www.Example.com/post/?utm_source=x&msclkid=abc&ttclid=def&twclid=ghi&igshid=jkl&li_fat_id=mno&_ga=1&id=42#section"
    ),
    "https://example.com/post?id=42"
  );
});
