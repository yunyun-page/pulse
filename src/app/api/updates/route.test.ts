import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { NextRequest } from "next/server";
import { APP_BUILD_ID } from "@/lib/build-info";
import { buildUpdatesEtag } from "@/lib/http";
import type { StoreData } from "@/lib/types";
import { GET } from "./route";

const EXPECTED_CACHE_CONTROL = "public, max-age=30, stale-while-revalidate=120";

const SAMPLE_STORE: StoreData = {
  lastSyncedAt: "2026-12-21T17:39:54.899Z",
  snapshots: {},
  syncLogs: [
    {
      sourceId: "openai-codex",
      sourceName: "OpenAI Codex CLI",
      vendor: "OpenAI",
      type: "atom",
      domain: "ai",
      track: "official",
      status: "ok",
      fetchedCount: 1,
      newCount: 1,
    },
  ],
  evaluator: { mode: "gemini", model: "gemini-4-hydrogen" },
  updates: [
    {
      id: "stable-1",
      domain: "ai",
      track: "official",
      sourceId: "llama-cpp",
      sourceName: "llama.cpp",
      vendor: "llama.cpp",
      title: "llama.cpp b12974",
      headline: "llama.cpp b12974",
      summary: ["Fix long-running inference requests"],
      importance: "minor",
      audiences: ["developer"],
      category: "bugfix",
      url: "https://github.com/example/example/releases/tag/b12974",
      publishedAt: "2026-12-21T10:00:00.000Z",
      collectedAt: "2026-12-21T17:39:54.899Z",
      evaluatedBy: "rule",
    },
    {
      id: "openai-1",
      domain: "ai",
      track: "official",
      sourceId: "openai-codex",
      sourceName: "OpenAI Codex CLI",
      vendor: "OpenAI",
      title: "Codex CLI 0.14.0",
      headline: "Codex CLI 0.14.0",
      summary: ["Improved tool execution"],
      importance: "major",
      audiences: ["developer"],
      category: "coding_tool",
      url: "https://github.com/example/example/releases/tag/0.14.0",
      publishedAt: "2026-12-21T11:00:00.000Z",
      collectedAt: "2026-12-21T17:39:54.899Z",
      evaluatedBy: "rule",
    },
    {
      id: "rumor-1",
      domain: "ai",
      track: "rumor",
      sourceId: "reddit-openai",
      sourceName: "r/OpenAI",
      vendor: "OpenAI",
      title: "Next-gen reasoning model leak",
      headline: "Next-gen reasoning model leak",
      summary: ["Community report"],
      importance: "minor",
      audiences: ["general"],
      category: "new_model",
      url: "https://example.com/rumor-1",
      publishedAt: "2026-12-21T12:00:00.000Z",
      collectedAt: "2026-12-21T17:39:54.899Z",
      evaluatedBy: "gemini",
      rumor: {
        credibility: "medium",
        credibilityScore: 60,
        evidenceBasis: "single_source",
        rumorType: "insider_report",
        claim: "New model coming soon",
        evidenceSummary: "Single source",
        caveat: "Unconfirmed",
        evaluatedBy: "gemini",
      },
    },
  ],
};

async function withTempStore(
  store: StoreData,
  run: () => Promise<void>,
  filename = "store.json"
): Promise<void> {
  const prevCwd = process.cwd();
  const dir = await mkdtemp(path.join(tmpdir(), "pulse-updates-route-"));
  await mkdir(path.join(dir, "data"), { recursive: true });
  await writeFile(path.join(dir, "data", filename), JSON.stringify(store), "utf-8");
  process.chdir(dir);
  try {
    await run();
  } finally {
    process.chdir(prevCwd);
    await rm(dir, { recursive: true, force: true });
  }
}

describe("GET /api/updates", () => {
  test("returns 304 Not Modified with identical ETag and Cache-Control on unfiltered match", async () => {
    await withTempStore(SAMPLE_STORE, async () => {
      const expectedEtag = buildUpdatesEtag(
        SAMPLE_STORE.lastSyncedAt,
        SAMPLE_STORE.updates.length,
        APP_BUILD_ID
      );

      const res304 = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai", {
          headers: { "if-none-match": expectedEtag },
        })
      );
      assert.equal(res304.status, 304);
      assert.equal(res304.headers.get("etag"), expectedEtag);
      assert.equal(res304.headers.get("cache-control"), EXPECTED_CACHE_CONTROL);
      assert.equal((await res304.text()).length, 0);

      const res200 = await GET(new NextRequest("http://localhost/api/updates?domain=ai"));
      assert.equal(res200.status, 200);
      assert.equal(res200.headers.get("etag"), expectedEtag);
      assert.equal(res200.headers.get("cache-control"), EXPECTED_CACHE_CONTROL);

      const body = (await res200.json()) as {
        domain: string;
        updates: unknown[];
        total: number;
        lastSyncedAt: string | null;
        buildId: string;
        vendors: string[];
        sources: unknown[];
        evaluator: { mode: string; model: string };
      };
      assert.equal(body.domain, "ai");
      assert.equal(body.total, SAMPLE_STORE.updates.length);
      assert.equal(body.updates.length, SAMPLE_STORE.updates.length);
      assert.equal(body.lastSyncedAt, SAMPLE_STORE.lastSyncedAt);
      assert.equal(body.buildId, APP_BUILD_ID);
      assert.ok(body.vendors.length > 0);
      assert.ok(body.sources.length > 0);
      assert.deepEqual(body.evaluator, SAMPLE_STORE.evaluator);
    });
  });

  test("returns 304 on matching vendor-filtered ETag and 200 when mismatched", async () => {
    await withTempStore(SAMPLE_STORE, async () => {
      const openAiUpdates = SAMPLE_STORE.updates.filter((item) => item.vendor === "OpenAI");
      const vendorEtag = buildUpdatesEtag(
        SAMPLE_STORE.lastSyncedAt,
        openAiUpdates.length,
        APP_BUILD_ID
      );
      const unfilteredEtag = buildUpdatesEtag(
        SAMPLE_STORE.lastSyncedAt,
        SAMPLE_STORE.updates.length,
        APP_BUILD_ID
      );

      const res304 = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&vendor=OpenAI", {
          headers: { "if-none-match": vendorEtag },
        })
      );
      assert.equal(res304.status, 304);
      assert.equal(res304.headers.get("etag"), vendorEtag);
      assert.equal(res304.headers.get("cache-control"), EXPECTED_CACHE_CONTROL);
      assert.equal((await res304.text()).length, 0);

      const res200 = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&vendor=OpenAI", {
          headers: { "if-none-match": unfilteredEtag },
        })
      );
      assert.equal(res200.status, 200);
      assert.equal(res200.headers.get("etag"), vendorEtag);
      assert.equal(res200.headers.get("cache-control"), EXPECTED_CACHE_CONTROL);
      const body = (await res200.json()) as { total: number; updates: Array<{ vendor: string }> };
      assert.equal(body.total, openAiUpdates.length);
      assert.ok(body.updates.every((item) => item.vendor === "OpenAI"));
    });
  });

  test("handles query and track filters with matching 304 and mismatched 200", async () => {
    await withTempStore(SAMPLE_STORE, async () => {
      const matchingEtag = buildUpdatesEtag(SAMPLE_STORE.lastSyncedAt, 1, APP_BUILD_ID);

      const res304 = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&track=official&q=codex", {
          headers: { "if-none-match": matchingEtag },
        })
      );
      assert.equal(res304.status, 304);
      assert.equal(res304.headers.get("etag"), matchingEtag);

      const res200 = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&track=official&q=codex", {
          headers: { "if-none-match": 'W/"stale-etag"' },
        })
      );
      assert.equal(res200.status, 200);
      const body = (await res200.json()) as { total: number; updates: Array<{ id: string }> };
      assert.equal(body.total, 1);
      assert.equal(body.updates[0].id, "openai-1");
    });
  });

  test("regression: checks If-None-Match before evaluator, sources, and vendor derivation", async () => {
    const routeSource = await readFile(
      path.join(process.cwd(), "src/app/api/updates/route.ts"),
      "utf-8"
    );
    const etagCheckIndex = routeSource.indexOf("ifNoneMatchMatches(");
    const evaluatorIndex = routeSource.indexOf("resolveEvaluatorInfo(store)");
    const sourcesIndex = routeSource.indexOf("getSourcesByDomain(domain)");
    const vendorsIndex = routeSource.indexOf("const vendors =");

    assert.ok(etagCheckIndex > 0, "Expected ifNoneMatchMatches check in route.ts");
    assert.ok(
      etagCheckIndex < evaluatorIndex,
      "ifNoneMatchMatches must run before resolveEvaluatorInfo"
    );
    assert.ok(
      etagCheckIndex < sourcesIndex,
      "ifNoneMatchMatches must run before getSourcesByDomain"
    );
    assert.ok(
      etagCheckIndex < vendorsIndex,
      "ifNoneMatchMatches must run before vendor set construction"
    );
    assert.ok(
      routeSource.includes("hasActiveFilters"),
      "Unfiltered requests must bypass filterUpdates before computing ETag"
    );
  });
});
