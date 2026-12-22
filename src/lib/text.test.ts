import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanSummaryLine,
  decodeHtmlEntities,
  isGenericDevImpact,
  sanitizeSummaryLines,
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
