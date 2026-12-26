import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { APP_BUILD_ID } from "@/lib/build-info";
import {
  computeQueryEtag,
  parseUpdatesApiQuery,
  type FeedCounts,
} from "@/lib/feedQuery";
import { writeStore } from "@/lib/storage";
import type { StoreData, UpdateItem } from "@/lib/types";

interface ApiUpdatesBody {
  updates: UpdateItem[];
  total: number;
  hasMore: boolean;
  offset: number;
  limit: number;
  counts: FeedCounts;
  rumorVendors: string[];
}

async function readJson(res: Response): Promise<ApiUpdatesBody> {
  return (await res.json()) as ApiUpdatesBody;
}

function makeFixtureStore(): StoreData {
  const updates: UpdateItem[] = [];
  const vendors = ["OpenAI", "Anthropic", "Google", "Cursor"];

  for (let i = 0; i < 150; i++) {
    const isPre = i % 5 === 0; // 30 prereleases, 120 stable
    const vendor = vendors[i % vendors.length];
    updates.push({
      id: `off-${i}`,
      domain: "ai",
      track: "official",
      sourceId: `${vendor.toLowerCase()}-blog`,
      sourceName: vendor,
      vendor,
      title: isPre ? `${vendor} v1.${i}-rc.1` : `${vendor} v1.${i}`,
      headline: isPre ? `${vendor} release candidate ${i}` : `${vendor} release ${i}`,
      summary: [`Summary line for ${vendor} ${i}`],
      importance: i % 3 === 0 ? "major" : "minor",
      audiences: ["developer"],
      category: "new_feature",
      isPrerelease: isPre,
      url: `https://example.com/off-${i}`,
      publishedAt: new Date(Date.UTC(2026, 5, 1, 0, i)).toISOString(),
      collectedAt: new Date(Date.UTC(2026, 5, 1, 1, i)).toISOString(),
      evaluatedBy: "rule",
      translations:
        i === 3 ? { ko: { headline: "한국어 검색 테스트", summary: ["요약"] } } : undefined,
    });
  }

  for (let i = 0; i < 100; i++) {
    const vendor = i % 2 === 0 ? "OpenAI" : "DeepSeek";
    updates.push({
      id: `rum-${i}`,
      domain: "ai",
      track: "rumor",
      sourceId: "hn-ai",
      sourceName: "Hacker News",
      vendor,
      title: `${vendor} rumor ${i}`,
      headline: `${vendor} rumor ${i}`,
      summary: [`Rumor summary ${i}`],
      importance: "minor",
      audiences: ["developer"],
      category: "research",
      rumor: {
        credibility: i % 2 === 0 ? "high" : "low",
        credibilityScore: i % 2 === 0 ? 85 : 35,
        evidenceBasis: "multiple_reports",
        rumorType: i % 3 === 0 ? "unreleased_leak" : "insider_report",
        claim: `Claim ${i}`,
        evidenceSummary: `Evidence ${i}`,
        caveat: "Unconfirmed",
        evaluatedBy: "gemini",
        model: "gemini-2.5-flash",
      },
      url: `https://example.com/rum-${i}`,
      publishedAt: new Date(Date.UTC(2026, 5, 1, 0, i)).toISOString(),
      collectedAt: new Date(Date.UTC(2026, 5, 1, 1, i)).toISOString(),
      evaluatedBy: "gemini",
    });
  }

  return {
    lastSyncedAt: "2026-06-01T12:00:00.000Z",
    updates,
    snapshots: {},
    syncLogs: [],
    evaluator: { mode: "gemini", model: "gemini-2.5-flash" },
  };
}

async function withTempStore(fn: () => Promise<void>) {
  const prevCwd = process.cwd();
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "pulse-api-test-"));
  await mkdir(path.join(tempDir, "data"), { recursive: true });
  await writeFile(
    path.join(tempDir, "data", "store.json"),
    JSON.stringify(makeFixtureStore()),
    "utf-8"
  );
  process.chdir(tempDir);
  try {
    await fn();
  } finally {
    process.chdir(prevCwd);
    await rm(tempDir, { recursive: true, force: true });
  }
}

describe("GET /api/updates", () => {
  test("paginates with default limit=20, offset=0, counts, hasMore, and caps limit at 100", async () => {
    await withTempStore(async () => {
      const res1 = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&track=official")
      );
      assert.equal(res1.status, 200);
      assert.equal(
        res1.headers.get("Cache-Control"),
        "public, max-age=30, stale-while-revalidate=120"
      );
      const body1 = await readJson(res1);
      assert.equal(body1.updates.length, 20);
      assert.equal(body1.total, 120);
      assert.equal(body1.hasMore, true);
      assert.deepEqual(body1.counts, {
        officialStableCount: 120,
        officialTotalCount: 150,
        hiddenPrereleaseCount: 30,
        rumorCount: 100,
      });
      assert.deepEqual(body1.rumorVendors, ["OpenAI", "DeepSeek"]);

      const res2 = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&track=official&offset=20&limit=20"
        )
      );
      const body2 = await readJson(res2);
      assert.equal(body2.updates.length, 20);
      const ids1 = new Set(body1.updates.map((u: UpdateItem) => u.id));
      assert.ok(body2.updates.every((u: UpdateItem) => !ids1.has(u.id)));

      const resCapped = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&track=official&limit=500"
        )
      );
      const bodyCapped = await readJson(resCapped);
      assert.equal(bodyCapped.updates.length, 100);
      assert.equal(bodyCapped.limit, 100);
      assert.equal(bodyCapped.hasMore, true);
    });
  });

  test("filters by includePrereleases, vendors, rumorType, and Korean search", async () => {
    await withTempStore(async () => {
      const resPre = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&track=official&includePrereleases=1&limit=100"
        )
      );
      const bodyPre = await readJson(resPre);
      assert.equal(bodyPre.total, 150);

      const resVendors = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&track=official&vendors=OpenAI,Anthropic&limit=100"
        )
      );
      const bodyVendors = await readJson(resVendors);
      assert.ok(bodyVendors.updates.length > 0);
      assert.ok(
        bodyVendors.updates.every(
          (u: UpdateItem) => u.vendor === "OpenAI" || u.vendor === "Anthropic"
        )
      );

      const resRumor = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&track=rumor&credibility=high&rumorType=unreleased_leak"
        )
      );
      const bodyRumor = await readJson(resRumor);
      assert.ok(bodyRumor.updates.length > 0);
      assert.ok(
        bodyRumor.updates.every(
          (u: UpdateItem) =>
            u.track === "rumor" &&
            u.rumor?.credibility === "high" &&
            u.rumor?.rumorType === "unreleased_leak"
        )
      );

      const resKo = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&track=official&q=%ED%95%9C%EA%B5%AD%EC%96%B4"
        )
      );
      const bodyKo = await readJson(resKo);
      assert.deepEqual(
        bodyKo.updates.map((u: UpdateItem) => u.id),
        ["off-3"]
      );
    });
  });

  test("computes query-scoped ETags and returns 304 on matching If-None-Match", async () => {
    await withTempStore(async () => {
      const url1 = "http://localhost/api/updates?domain=ai&track=official&offset=0&limit=20";
      const url2 = "http://localhost/api/updates?domain=ai&track=official&offset=20&limit=20";

      const res1 = await GET(new NextRequest(url1));
      const etag1 = res1.headers.get("ETag");
      assert.ok(etag1);

      const res2 = await GET(new NextRequest(url2));
      const etag2 = res2.headers.get("ETag");
      assert.ok(etag2);
      assert.notEqual(etag1, etag2);

      const res304 = await GET(
        new NextRequest(url1, { headers: { "if-none-match": etag1 } })
      );
      assert.equal(res304.status, 304);
      assert.equal(res304.headers.get("ETag"), etag1);
      assert.equal(
        res304.headers.get("Cache-Control"),
        "public, max-age=30, stale-while-revalidate=120"
      );

      // Sending page 1's ETag to page 2 must NOT return 304.
      const resMismatch = await GET(
        new NextRequest(url2, { headers: { "if-none-match": etag1 } })
      );
      assert.equal(resMismatch.status, 200);
    });
  });
});

function makeStoreItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "item-1",
    domain: "ai",
    track: "official",
    sourceId: "openai-blog",
    sourceName: "OpenAI Blog",
    vendor: "OpenAI",
    title: "OpenAI launches feature",
    headline: "OpenAI launches feature",
    summary: ["Summary line"],
    importance: "major",
    audiences: ["developer"],
    category: "new_feature",
    url: "https://example.com/openai-1",
    publishedAt: "2026-12-01T10:00:00.000Z",
    collectedAt: "2026-12-01T10:05:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

async function withTempStoreData(store: StoreData, fn: () => Promise<void>) {
  const originalCwd = process.cwd();
  const dir = await mkdtemp(path.join(os.tmpdir(), "pulse-updates-route-"));
  await mkdir(path.join(dir, "data"), { recursive: true });
  await writeFile(
    path.join(dir, "data", "store.json"),
    JSON.stringify(store),
    "utf-8"
  );
  process.chdir(dir);
  try {
    await fn();
  } finally {
    process.chdir(originalCwd);
    await rm(dir, { recursive: true, force: true });
  }
}

describe("GET /api/updates", () => {
  const sampleStore: StoreData = {
    lastSyncedAt: "2026-12-01T12:00:00.000Z",
    snapshots: {},
    syncLogs: [
      {
        sourceId: "openai-blog",
        sourceName: "OpenAI Blog",
        vendor: "OpenAI",
        type: "rss",
        domain: "ai",
        track: "official",
        status: "ok",
        fetchedCount: 5,
        newCount: 1,
      },
    ],
    evaluator: { mode: "gemini", model: "gemini-4-hydrogen" },
    updates: [
      makeStoreItem({
        id: "official-1",
        sourceId: "openai-blog",
        vendor: "OpenAI",
        translations: {
          ko: {
            headline: "OpenAI 기능 출시",
            summary: ["한국어 요약"],
          },
        },
      }),
      makeStoreItem({
        id: "rumor-single",
        track: "rumor",
        sourceId: "hn-ai",
        sourceName: "Hacker News",
        vendor: "Anthropic",
        evaluatedBy: "gemini",
        rumor: {
          credibility: "medium",
          credibilityScore: 62,
          evidenceBasis: "single_source",
          rumorType: "insider_report",
          claim: "Single source claim",
          evidenceSummary: "Single report",
          caveat: "Unconfirmed",
          evaluatedBy: "gemini",
          model: "gemini-4-hydrogen",
        },
        corroboratingSources: [
          {
            sourceId: "hn-ai",
            sourceName: "Hacker News",
            title: "OpenAI launches feature",
            url: "https://example.com/single",
            publishedAt: "2026-12-01T10:00:00.000Z",
          },
        ],
      }),
      makeStoreItem({
        id: "rumor-multi",
        track: "rumor",
        sourceId: "verge-ai",
        sourceName: "The Verge",
        vendor: "Google",
        evaluatedBy: "gemini",
        rumor: {
          credibility: "high",
          credibilityScore: 84,
          evidenceBasis: "multiple_reports",
          rumorType: "insider_report",
          claim: "Multi source claim",
          evidenceSummary: "Two reports",
          caveat: "Subject to change",
          evaluatedBy: "gemini",
          model: "gemini-4-hydrogen",
        },
        corroboratingSources: [
          {
            sourceId: "verge-ai",
            sourceName: "The Verge",
            title: "Report 1",
            url: "https://example.com/multi-1",
            publishedAt: "2026-12-01T10:00:00.000Z",
          },
          {
            sourceId: "techcrunch-ai",
            sourceName: "TechCrunch",
            title: "Report 2",
            url: "https://example.com/multi-2",
            publishedAt: "2026-12-01T10:10:00.000Z",
          },
        ],
      }),
    ],
  };

  test("omits top-level sources/vendors, strips unused item fields, and uses locale-distinct ETags", async () => {
    await withTempStoreData(sampleStore, async () => {
      const enRes = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&locale=en")
      );
      assert.equal(enRes.status, 200);
      const enEtag = enRes.headers.get("ETag");
      assert.ok(enEtag);

      const enBody = (await enRes.json()) as Record<string, unknown>;
      assert.equal("sources" in enBody, false);
      assert.equal("vendors" in enBody, false);
      assert.equal("syncLogs" in enBody, false);
      assert.equal(enBody.total, 3);

      const enUpdates = enBody.updates as Array<Record<string, unknown>>;
      assert.equal(enUpdates.length, 3);
      for (const item of enUpdates) {
        assert.equal("collectedAt" in item, false);
        assert.equal("sourceId" in item, false);
        assert.equal("domain" in item, false);
        assert.equal("evaluatedBy" in item, false);
        assert.equal("translations" in item, false);
      }

      const singleRumor = enUpdates.find((u) => u.id === "rumor-single");
      assert.ok(singleRumor);
      assert.equal("corroboratingSources" in singleRumor, false);
      assert.equal(
        (singleRumor.rumor as Record<string, unknown>).evaluatedBy,
        "gemini"
      );

      const multiRumor = enUpdates.find((u) => u.id === "rumor-multi");
      assert.ok(multiRumor);
      assert.equal(
        (multiRumor.corroboratingSources as unknown[]).length,
        2
      );

      // Korean locale produces a distinct ETag, localizes top-level fields, and omits translations.
      const koRes = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&locale=ko")
      );
      assert.equal(koRes.status, 200);
      const koEtag = koRes.headers.get("ETag");
      assert.ok(koEtag);
      assert.notEqual(koEtag, enEtag);

      const koBody = (await koRes.json()) as {
        updates: Array<Record<string, unknown>>;
      };
      for (const item of koBody.updates) {
        assert.equal("translations" in item, false);
      }
      const koOfficial = koBody.updates.find((u) => u.id === "official-1");
      assert.ok(koOfficial);
      assert.equal(koOfficial.headline, "OpenAI 기능 출시");
      assert.deepEqual(koOfficial.summary, ["한국어 요약"]);
      // Untranslated fields fall back to the English original.
      assert.equal(koOfficial.title, "OpenAI launches feature");

      // Server-side bilingual search matches both Korean and English terms on locale=ko.
      const koSearchEn = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&locale=ko&q=launches"
        )
      );
      const koSearchEnBody = (await koSearchEn.json()) as {
        updates: Array<Record<string, unknown>>;
      };
      assert.equal(koSearchEnBody.updates.some((u) => u.id === "official-1"), true);
      const matchedFromEn = koSearchEnBody.updates.find((u) => u.id === "official-1");
      assert.equal(matchedFromEn?.headline, "OpenAI 기능 출시");
      assert.equal("translations" in (matchedFromEn ?? {}), false);

      const koSearchKo = await GET(
        new NextRequest(
          `http://localhost/api/updates?domain=ai&locale=ko&q=${encodeURIComponent("기능 출시")}`
        )
      );
      const koSearchKoBody = (await koSearchKo.json()) as {
        updates: Array<Record<string, unknown>>;
      };
      assert.equal(koSearchKoBody.updates.length, 1);
      assert.equal(koSearchKoBody.updates[0]?.id, "official-1");
      assert.equal(koSearchKoBody.updates[0]?.headline, "OpenAI 기능 출시");
      assert.equal("translations" in koSearchKoBody.updates[0], false);

      // Conditional 304 respects locale-specific ETag and does not mix locales.
      const ko304 = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&locale=ko", {
          headers: { "if-none-match": koEtag },
        })
      );
      assert.equal(ko304.status, 304);

      const koWithEnEtag = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&locale=ko", {
          headers: { "if-none-match": enEtag },
        })
      );
      assert.equal(koWithEnEtag.status, 200);
    });
  });

  test("filters by ?sourceId= on raw store items before projection", async () => {
    await withTempStoreData(sampleStore, async () => {
      const res = await GET(
        new NextRequest(
          "http://localhost/api/updates?domain=ai&sourceId=openai-blog"
        )
      );
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        total: number;
        updates: Array<Record<string, unknown>>;
      };
      assert.equal(body.total, 1);
      assert.equal(body.updates[0]?.id, "official-1");
      assert.equal("sourceId" in body.updates[0], false);
    });
  });

  test("conditional 304 reads only store:meta:v1, unconditional skips meta, writeStore invalidates, and missing meta falls back to store", async () => {
    const kv = new Map<string, string>();
    const gets: string[] = [];
    const puts: string[] = [];
    const prevFetch = globalThis.fetch;
    const prevEnv = {
      CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
      CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
      CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    };

    process.env.CLOUDFLARE_ACCOUNT_ID = "acc";
    process.env.CLOUDFLARE_KV_NAMESPACE_ID = "ns";
    process.env.CLOUDFLARE_API_TOKEN = "tok";

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const key = decodeURIComponent(url.split("/values/")[1].split("?")[0]);
      const method = init?.method ?? "GET";
      if (method === "PUT") {
        puts.push(key);
        kv.set(key, String(init?.body ?? ""));
        return new Response("{}", { status: 200 });
      }
      if (method === "DELETE") {
        kv.delete(key);
        return new Response("{}", { status: 200 });
      }
      gets.push(key);
      const val = kv.get(key);
      if (val === undefined) return new Response("Not Found", { status: 404 });
      return new Response(val, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    try {
      const initialStore = makeFixtureStore();
      await writeStore(initialStore, "ai");
      assert.deepEqual(puts, ["store:v2", "store:meta:v1"]);

      const url = "http://localhost/api/updates?domain=ai&track=official&offset=0&limit=20";

      // 1. Unconditional request must NOT read store:meta:v1.
      gets.length = 0;
      const res200 = await GET(new NextRequest(url));
      assert.equal(res200.status, 200);
      assert.deepEqual(gets, ["store:v2"]);
      const etag1 = res200.headers.get("ETag");
      assert.ok(etag1);

      // 2. Regression: matching conditional 304 must read ONLY store:meta:v1 and NEVER store:v2.
      gets.length = 0;
      const res304 = await GET(
        new NextRequest(url, { headers: { "if-none-match": etag1 } })
      );
      assert.equal(res304.status, 304);
      assert.equal(res304.headers.get("ETag"), etag1);
      assert.equal(
        res304.headers.get("Cache-Control"),
        "public, max-age=30, stale-while-revalidate=120"
      );
      assert.deepEqual(gets, ["store:meta:v1"]);

      // 3. Updating lastSyncedAt via writeStore invalidates old ETag and returns 200 with updated items.
      const updatedStore: StoreData = {
        ...initialStore,
        lastSyncedAt: "2026-06-01T12:30:00.000Z",
        updates: [
          makeStoreItem({
            id: "off-new",
            headline: "Brand new release",
            publishedAt: "2026-06-01T12:25:00.000Z",
          }),
          ...initialStore.updates,
        ],
      };
      await writeStore(updatedStore, "ai");

      gets.length = 0;
      const resAfterSync = await GET(
        new NextRequest(url, { headers: { "if-none-match": etag1 } })
      );
      assert.equal(resAfterSync.status, 200);
      assert.deepEqual(gets, ["store:meta:v1", "store:v2"]);
      const etag2 = resAfterSync.headers.get("ETag");
      assert.ok(etag2);
      assert.notEqual(etag2, etag1);
      const bodyAfterSync = await readJson(resAfterSync);
      assert.equal(bodyAfterSync.updates[0]?.id, "off-new");

      // 4. Cold migration: when store:meta:v1 is absent, fallback reads store:v2 and still returns 304 on match.
      kv.delete("store:meta:v1");
      gets.length = 0;
      const resFallback304 = await GET(
        new NextRequest(url, { headers: { "if-none-match": etag2 } })
      );
      assert.equal(resFallback304.status, 304);
      assert.equal(resFallback304.headers.get("ETag"), etag2);
      assert.deepEqual(gets, ["store:meta:v1", "store:v2"]);
    } finally {
      globalThis.fetch = prevFetch;
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  test("returns 304 before evaluator resolution, filtering, or client projection", async () => {
    // Sentinel store: omits `evaluator` (forcing resolveEvaluatorInfo to scan updates)
    // and places a null entry in `updates` so any access in resolveEvaluatorInfo,
    // queryFeedUpdates, or projectClientUpdate throws a TypeError.
    const sentinelStore: StoreData = {
      lastSyncedAt: "2026-12-01T12:00:00.000Z",
      snapshots: {},
      syncLogs: [],
      updates: [null as unknown as UpdateItem],
    };

    await withTempStoreData(sentinelStore, async () => {
      const url =
        "http://localhost/api/updates?domain=ai&track=official&locale=en&offset=0&limit=20";
      const parsedUrl = new URL(url);
      const expectedEtag = await computeQueryEtag({
        domain: "ai",
        lastSyncedAt: sentinelStore.lastSyncedAt,
        query: parseUpdatesApiQuery(parsedUrl.searchParams),
        locale: "en",
        buildId: APP_BUILD_ID,
      });

      const res304 = await GET(
        new NextRequest(url, { headers: { "if-none-match": expectedEtag } })
      );
      assert.equal(res304.status, 304);
      assert.equal(res304.headers.get("ETag"), expectedEtag);
      assert.equal(
        res304.headers.get("Cache-Control"),
        "public, max-age=30, stale-while-revalidate=120"
      );
      assert.equal(await res304.text(), "");

      // Without If-None-Match, GET proceeds past the 304 guard and touches store.updates.
      await assert.rejects(() => GET(new NextRequest(url)), TypeError);
    });
  });
});
