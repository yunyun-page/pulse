import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeHttpUrl } from "./url";

test("sanitizeHttpUrl allows valid http and https URLs", () => {
  assert.equal(
    sanitizeHttpUrl("https://openai.com/index/gpt-5"),
    "https://openai.com/index/gpt-5"
  );
  assert.equal(
    sanitizeHttpUrl("  http://example.com/news?id=1#top  "),
    "http://example.com/news?id=1#top"
  );
  assert.equal(
    sanitizeHttpUrl("HTTPS://Example.COM/Path"),
    "https://example.com/Path"
  );
});

test("sanitizeHttpUrl rejects non-HTTP(S) schemes and falls back", () => {
  const fallback = "https://pulse.yunyun.page/ai";
  const disallowed = [
    "data:text/plain,pulse-url-scheme-marker-rss",
    'javascript:void("pulse-url-scheme-marker-js")',
    "JAVASCRIPT:alert(1)",
    "java\tscript:alert(1)",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "http-custom:payload",
    "blob:https://example.com/123",
    "ftp://example.com/file",
  ];

  for (const url of disallowed) {
    assert.equal(sanitizeHttpUrl(url), "", `expected empty string for ${url}`);
    assert.equal(
      sanitizeHttpUrl(url, fallback),
      fallback,
      `expected fallback for ${url}`
    );
  }
});

test("sanitizeHttpUrl resolves relative URLs when baseUrl is provided and still rejects unsafe schemes", () => {
  const base = "https://cursor.com/changelog";
  assert.equal(
    sanitizeHttpUrl("/changelog/0-50", base, base),
    "https://cursor.com/changelog/0-50"
  );
  assert.equal(
    sanitizeHttpUrl("https://cursor.com/changelog/0-51", base, base),
    "https://cursor.com/changelog/0-51"
  );
  assert.equal(
    sanitizeHttpUrl("data:text/plain,/changelog#marker", base, base),
    base
  );
  assert.equal(
    sanitizeHttpUrl("javascript:void('/changelog')", base, base),
    base
  );
  assert.equal(sanitizeHttpUrl("http-custom:/changelog", base, base), base);
});

test("sanitizeHttpUrl validates fallbackUrl and handles null/empty inputs", () => {
  assert.equal(sanitizeHttpUrl(null, "https://example.com"), "https://example.com/");
  assert.equal(sanitizeHttpUrl(undefined, "https://example.com"), "https://example.com/");
  assert.equal(sanitizeHttpUrl("   ", "https://example.com"), "https://example.com/");
  assert.equal(sanitizeHttpUrl("javascript:alert(1)", "javascript:fallback"), "");
  assert.equal(sanitizeHttpUrl("not a url"), "");
});
