import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { getSourcesByDomain } from "./sources";
import { readStore } from "./storage";
import { runSync } from "./sync";

const VALID_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Feed</title>
<item><title>AI SDK Release</title><link>https://example.com/post-1</link><guid>item-1</guid><pubDate>Mon, 21 Dec 2026 00:00:00 GMT</pubDate><description>AI model and LLM update</description></item>
</channel></rss>`;

const VALID_ATOM = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Releases</title>
<entry><id>atom-1</id><title>v2.0.0</title><link rel="alternate" href="https://example.com/v2"/><updated>2026-12-21T00:00:00Z</updated><summary>AI release</summary></entry>
</feed>`;

const VALID_OPENROUTER = JSON.stringify({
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

const VALID_HTML = `<!doctype html><html><body>
<article><a href="/changelog/v2"><h2>Version 2.0</h2></a><time datetime="2026-12-21T00:00:00Z">Dec 21</time><p>New features.</p></article>
</body></html>`;

test("runSync persists validators on 200, handles 304 as ok with 0 fetched, and preserves validators on transient error", async () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "pulse-sync-test-"));
  const originalCwd = process.cwd();
  const originalFetch = globalThis.fetch;
  const savedEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };

  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_KV_NAMESPACE_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const officialSources = getSourcesByDomain("ai").filter(
    (s) => s.enabled && s.track === "official"
  );
  assert.ok(officialSources.length >= 2);

  const sourceByUrl = new Map(officialSources.map((s) => [s.url, s]));
  const errorSource = officialSources[0];
  const cachedSource = officialSources[1];

  let phase: "pass1_200" | "pass2_304_and_500" = "pass1_200";
  const seenConditionalHeaders = new Map<string, { ifNoneMatch?: string; ifModifiedSince?: string }>();

  globalThis.fetch = (async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const src = sourceByUrl.get(url);
    assert.ok(src, `Unexpected fetch URL: ${url}`);

    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (phase === "pass2_304_and_500") {
      seenConditionalHeaders.set(src.id, {
        ifNoneMatch: headers["If-None-Match"],
        ifModifiedSince: headers["If-Modified-Since"],
      });

      if (src.id === errorSource.id) {
        return new Response("Internal Server Error", {
          status: 500,
          statusText: "Internal Server Error",
        });
      }
      return new Response(null, { status: 304, statusText: "Not Modified" });
    }

    const body =
      src.type === "openrouter_models"
        ? VALID_OPENROUTER
        : src.type === "html_changelog"
          ? VALID_HTML
          : src.type === "atom"
            ? VALID_ATOM
            : VALID_RSS;

    return new Response(body, {
      status: 200,
      headers: {
        ETag: `"etag-${src.id}"`,
        "Last-Modified": "Mon, 21 Dec 2026 00:00:00 GMT",
      },
    });
  }) as typeof globalThis.fetch;

  try {
    process.chdir(tempDir);

    // Pass 1: HTTP 200 populates etag & lastModified in store.snapshots
    const pass1Result = await runSync({
      domain: "ai",
      track: "official",
      useLlm: false,
      maxTranslationsPerSync: 0,
    });
    assert.equal(pass1Result.reports.length, officialSources.length);
    assert.ok(pass1Result.reports.every((r) => r.status === "ok"));

    const storeAfterPass1 = await readStore("ai");
    const errorSnapBefore = storeAfterPass1.snapshots[errorSource.id];
    const cachedSnapBefore = storeAfterPass1.snapshots[cachedSource.id];
    assert.equal(errorSnapBefore?.etag, `"etag-${errorSource.id}"`);
    assert.equal(errorSnapBefore?.lastModified, "Mon, 21 Dec 2026 00:00:00 GMT");
    assert.equal(cachedSnapBefore?.etag, `"etag-${cachedSource.id}"`);
    assert.equal(cachedSnapBefore?.lastModified, "Mon, 21 Dec 2026 00:00:00 GMT");

    // Pass 2: errorSource returns 500, all other sources return 304
    phase = "pass2_304_and_500";
    const pass2Result = await runSync({
      domain: "ai",
      track: "official",
      useLlm: false,
      maxTranslationsPerSync: 0,
    });

    const errorReport = pass2Result.reports.find((r) => r.sourceId === errorSource.id);
    const cachedReport = pass2Result.reports.find((r) => r.sourceId === cachedSource.id);
    assert.ok(errorReport);
    assert.ok(cachedReport);

    assert.equal(errorReport.status, "error");
    assert.equal(errorReport.fetchedCount, 0);
    assert.equal(errorReport.newCount, 0);
    assert.match(errorReport.error ?? "", /HTTP 500/);

    assert.equal(cachedReport.status, "ok");
    assert.equal(cachedReport.fetchedCount, 0);
    assert.equal(cachedReport.newCount, 0);

    // Verify conditional headers were sent on Pass 2
    assert.equal(seenConditionalHeaders.get(cachedSource.id)?.ifNoneMatch, `"etag-${cachedSource.id}"`);
    assert.equal(
      seenConditionalHeaders.get(cachedSource.id)?.ifModifiedSince,
      "Mon, 21 Dec 2026 00:00:00 GMT"
    );

    const storeAfterPass2 = await readStore("ai");
    const errorSnapAfter = storeAfterPass2.snapshots[errorSource.id];
    const cachedSnapAfter = storeAfterPass2.snapshots[cachedSource.id];

    // Error branch must preserve validators, lastHash, and seenIds
    assert.equal(errorSnapAfter?.etag, errorSnapBefore.etag);
    assert.equal(errorSnapAfter?.lastModified, errorSnapBefore.lastModified);
    assert.equal(errorSnapAfter?.lastHash, errorSnapBefore.lastHash);
    assert.deepEqual(errorSnapAfter?.seenIds, errorSnapBefore.seenIds);
    assert.match(errorSnapAfter?.lastError ?? "", /HTTP 500/);

    // 304 branch must preserve validators, lastHash, and seenIds
    assert.equal(cachedSnapAfter?.etag, cachedSnapBefore.etag);
    assert.equal(cachedSnapAfter?.lastModified, cachedSnapBefore.lastModified);
    assert.equal(cachedSnapAfter?.lastHash, cachedSnapBefore.lastHash);
    assert.deepEqual(cachedSnapAfter?.seenIds, cachedSnapBefore.seenIds);
    assert.equal(cachedSnapAfter?.lastError, undefined);
  } finally {
    process.chdir(originalCwd);
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(tempDir, { recursive: true, force: true });
  }
});
