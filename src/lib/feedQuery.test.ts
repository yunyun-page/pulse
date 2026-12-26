import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  buildFeedQueryKey,
  computeFeedSummary,
  computeQueryEtag,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  parseLimit,
  parseOffset,
  parseUpdatesApiQuery,
  parseVendorsParam,
  prepareInitialFeedData,
  queryFeedUpdates,
  reconcilePolledUpdates,
} from "./feedQuery";
import { filterUpdates } from "./filter";
import { isPrereleaseItem } from "./prerelease";
import type { RumorEvaluation, UpdateItem } from "./types";

function makeRumor(overrides: Partial<RumorEvaluation> = {}): RumorEvaluation {
  return {
    credibility: "medium",
    credibilityScore: 65,
    evidenceBasis: "single_source",
    rumorType: "insider_report",
    claim: "Upcoming release claim",
    impact: "Potential workflow shift",
    evidenceSummary: "Reported by a known source",
    caveat: "Unconfirmed",
    evaluatedBy: "gemini",
    model: "gemini-2.5-flash",
    ...overrides,
  };
}

function makeItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "item-1",
    domain: "ai",
    track: "official",
    sourceId: "openai-blog",
    sourceName: "OpenAI",
    vendor: "OpenAI",
    title: "OpenAI release v1.0",
    headline: "OpenAI release v1.0",
    summary: ["General release summary"],
    importance: "minor",
    audiences: ["developer"],
    category: "new_feature",
    url: "https://example.com/item-1",
    publishedAt: "2026-06-01T00:00:00.000Z",
    collectedAt: "2026-06-01T01:00:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

function makeLargeStoreUpdates(): UpdateItem[] {
  const vendors = ["OpenAI", "Anthropic", "Google", "Cursor", "Ollama"];
  const items: UpdateItem[] = [];

  // 120 official stable + 30 official prereleases = 150 official
  for (let i = 0; i < 150; i++) {
    const isPre = i % 5 === 0; // 30 prereleases
    const vendor = vendors[i % vendors.length];
    items.push(
      makeItem({
        id: `official-${i}`,
        track: "official",
        vendor,
        title: isPre ? `${vendor} SDK v2.${i}-beta.1` : `${vendor} SDK v2.${i}`,
        headline: isPre ? `${vendor} beta preview ${i}` : `${vendor} stable release ${i}`,
        isPrerelease: isPre,
        importance: i % 4 === 0 ? "major" : "minor",
        audiences: i % 3 === 0 ? ["general"] : ["developer"],
        translations:
          i === 7
            ? { ko: { headline: "한국어 전용 모델 출시", summary: ["새로운 추론 엔진"] } }
            : undefined,
      })
    );
  }

  // 100 rumors
  const rumorVendors = ["OpenAI", "DeepSeek", "Meta", "xAI"];
  for (let i = 0; i < 100; i++) {
    const vendor = rumorVendors[i % rumorVendors.length];
    items.push(
      makeItem({
        id: `rumor-${i}`,
        track: "rumor",
        vendor,
        title: `${vendor} rumor signal ${i}`,
        headline: `${vendor} rumor headline ${i}`,
        rumor: makeRumor({
          credibility: i % 4 === 0 ? "high" : i % 4 === 1 ? "medium" : "low",
          rumorType: i % 3 === 0 ? "unreleased_leak" : "insider_report",
        }),
      })
    );
  }

  return items;
}

describe("feedQuery parameter parsers", () => {
  test("parseLimit defaults to 20 and caps at 100", () => {
    assert.equal(parseLimit(null), DEFAULT_PAGE_SIZE);
    assert.equal(parseLimit(""), DEFAULT_PAGE_SIZE);
    assert.equal(parseLimit("0"), DEFAULT_PAGE_SIZE);
    assert.equal(parseLimit("-5"), DEFAULT_PAGE_SIZE);
    assert.equal(parseLimit("abc"), DEFAULT_PAGE_SIZE);
    assert.equal(parseLimit("15"), 15);
    assert.equal(parseLimit("250"), MAX_PAGE_SIZE);
  });

  test("parseOffset defaults to 0 and clamps negatives", () => {
    assert.equal(parseOffset(null), 0);
    assert.equal(parseOffset("-10"), 0);
    assert.equal(parseOffset("notanumber"), 0);
    assert.equal(parseOffset("40"), 40);
  });

  test("parseVendorsParam distinguishes absent vs empty vs populated", () => {
    assert.equal(parseVendorsParam(null), undefined);
    assert.deepEqual(parseVendorsParam(""), []);
    assert.deepEqual(parseVendorsParam("Google, OpenAI, Google "), [
      "Google",
      "OpenAI",
    ]);
  });
});

describe("computeFeedSummary & queryFeedUpdates", () => {
  test("computes accurate summary counts and rumor vendors", () => {
    const updates = makeLargeStoreUpdates();
    const summary = computeFeedSummary(updates);

    assert.deepEqual(summary.counts, {
      officialStableCount: 120,
      officialTotalCount: 150,
      hiddenPrereleaseCount: 30,
      rumorCount: 100,
    });
    assert.deepEqual(summary.rumorVendors, ["OpenAI", "DeepSeek", "Meta", "xAI"]);
  });

  test("paginates official stable items and matches full-array filtering", () => {
    const updates = makeLargeStoreUpdates();
    const page1 = queryFeedUpdates(
      updates,
      parseUpdatesApiQuery(new URLSearchParams("track=official&limit=20&offset=0"))
    );
    const page2 = queryFeedUpdates(
      updates,
      parseUpdatesApiQuery(new URLSearchParams("track=official&limit=20&offset=20"))
    );

    const expectedAll = filterUpdates(
      updates.filter((u) => u.track !== "official" || !isPrereleaseItem(u)),
      { track: "official" }
    );

    assert.equal(page1.updates.length, 20);
    assert.equal(page1.total, 120);
    assert.equal(page1.hasMore, true);
    assert.deepEqual(
      page1.updates.map((i) => i.id),
      expectedAll.slice(0, 20).map((i) => i.id)
    );
    assert.deepEqual(
      page2.updates.map((i) => i.id),
      expectedAll.slice(20, 40).map((i) => i.id)
    );
    const overlap = page1.updates.filter((a) =>
      page2.updates.some((b) => b.id === a.id)
    );
    assert.equal(overlap.length, 0);
  });

  test("supports includePrereleases, pinned vendors, rumor filters, and Korean search", () => {
    const updates = makeLargeStoreUpdates();

    const withPre = queryFeedUpdates(
      updates,
      parseUpdatesApiQuery(
        new URLSearchParams("track=official&includePrereleases=1&limit=100")
      )
    );
    assert.equal(withPre.total, 150);
    assert.equal(withPre.updates.length, 100);
    assert.equal(withPre.hasMore, true);

    const pinned = queryFeedUpdates(
      updates,
      parseUpdatesApiQuery(
        new URLSearchParams("track=official&vendors=OpenAI,Cursor&limit=100")
      )
    );
    assert.ok(pinned.updates.length > 0);
    assert.ok(
      pinned.updates.every((i) => i.vendor === "OpenAI" || i.vendor === "Cursor")
    );

    const emptyPinned = queryFeedUpdates(
      updates,
      parseUpdatesApiQuery(new URLSearchParams("track=official&vendors="))
    );
    assert.equal(emptyPinned.total, 0);
    assert.equal(emptyPinned.updates.length, 0);
    assert.equal(emptyPinned.hasMore, false);

    const rumorFiltered = queryFeedUpdates(
      updates,
      parseUpdatesApiQuery(
        new URLSearchParams(
          "track=rumor&credibility=high&rumorType=unreleased_leak&limit=50"
        )
      )
    );
    assert.ok(rumorFiltered.updates.length > 0);
    assert.ok(
      rumorFiltered.updates.every(
        (i) =>
          i.track === "rumor" &&
          i.rumor?.credibility === "high" &&
          i.rumor?.rumorType === "unreleased_leak"
      )
    );

    const koSearch = queryFeedUpdates(
      updates,
      parseUpdatesApiQuery(new URLSearchParams("track=official&q=추론 엔진"))
    );
    assert.deepEqual(
      koSearch.updates.map((i) => i.id),
      ["official-7"]
    );
  });

  test("prepareInitialFeedData slices 250-item store to PAGE_SIZE and preserves JSON-LD", () => {
    const updates = makeLargeStoreUpdates();
    const initial = prepareInitialFeedData({
      store: { updates },
      domain: "ai",
    });

    assert.equal(initial.initialUpdates.length, DEFAULT_PAGE_SIZE);
    assert.equal(initial.initialTotal, 120);
    assert.equal(initial.initialHasMore, true);
    assert.deepEqual(initial.initialCounts, {
      officialStableCount: 120,
      officialTotalCount: 150,
      hiddenPrereleaseCount: 30,
      rumorCount: 100,
    });
    assert.equal(initial.jsonLdItems.length, 20);
    assert.ok(
      initial.jsonLdItems.every(
        (i) => i.track === "official" && !isPrereleaseItem(i)
      )
    );
  });

  test("prepareInitialFeedData respects deep-link searchParams while keeping official JSON-LD", () => {
    const updates = makeLargeStoreUpdates();
    const initial = prepareInitialFeedData({
      store: { updates },
      domain: "ai",
      searchParams: { track: "rumor", credibility: "high" },
    });

    assert.equal(initial.initialFilters.track, "rumor");
    assert.equal(initial.initialFilters.credibility, "high");
    assert.equal(initial.initialUpdates.length, DEFAULT_PAGE_SIZE);
    assert.ok(
      initial.initialUpdates.every(
        (i) => i.track === "rumor" && i.rumor?.credibility === "high"
      )
    );
    // JSON-LD always represents top 20 official stable items.
    assert.equal(initial.jsonLdItems.length, 20);
    assert.ok(initial.jsonLdItems.every((i) => i.track === "official"));
  });

  test("computeQueryEtag differentiates domain, lastSyncedAt, locale, query params, offset, limit, buildId, and handles Korean text safely", async () => {
    const q1 = parseUpdatesApiQuery(
      new URLSearchParams("track=official&offset=0&limit=20")
    );
    const q2 = parseUpdatesApiQuery(
      new URLSearchParams("track=official&offset=20&limit=20")
    );
    const q3 = parseUpdatesApiQuery(
      new URLSearchParams("track=rumor&q=한국어&offset=0&limit=20")
    );
    const q4 = parseUpdatesApiQuery(
      new URLSearchParams("track=official&offset=0&limit=50")
    );

    const e1 = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: q1,
      buildId: "b1",
    });
    const e2 = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: q2,
      buildId: "b1",
    });
    const e3 = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: q3,
      buildId: "b1",
    });
    const e4 = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: q4,
      buildId: "b1",
    });
    const eDomain = await computeQueryEtag({
      domain: "hardware",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: q1,
      buildId: "b1",
    });
    const eSynced = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:30:00Z",
      locale: "en",
      query: q1,
      buildId: "b1",
    });
    const eLocale = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "ko",
      query: q1,
      buildId: "b1",
    });
    const eBuild = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: q1,
      buildId: "b2",
    });

    assert.notEqual(e1, e2);
    assert.notEqual(e1, e3);
    assert.notEqual(e1, e4);
    assert.notEqual(e1, eDomain);
    assert.notEqual(e1, eSynced);
    assert.notEqual(e1, eLocale);
    assert.notEqual(e1, eBuild);
    assert.match(e3, /^W\/"[\x21-\x7e]+"$/);
  });

  test("prepareInitialFeedData normalizes pinnedVendors order to match parseVendorsParam", async () => {
    const updates = makeLargeStoreUpdates();
    const initial = prepareInitialFeedData({
      store: { updates },
      domain: "ai",
      searchParams: { subscribed: "1" },
    });

    assert.deepEqual(initial.initialQuery.vendors, [
      "Anthropic",
      "Cursor",
      "Google",
      "OpenAI",
    ]);

    const apiQueryKey = buildFeedQueryKey({
      domain: "ai",
      locale: "en",
      filters: initial.initialFilters,
      pinnedVendors: ["OpenAI", "Anthropic", "Google", "Cursor"],
    });
    const apiParams = new URLSearchParams(apiQueryKey);
    apiParams.set("offset", "0");
    apiParams.set("limit", String(DEFAULT_PAGE_SIZE));
    const parsedApiQuery = parseUpdatesApiQuery(apiParams);

    assert.deepEqual(initial.initialQuery, parsedApiQuery);

    const ssrEtag = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: initial.initialQuery,
      buildId: "b1",
    });
    const apiEtag = await computeQueryEtag({
      domain: "ai",
      lastSyncedAt: "2026-06-01T00:00:00Z",
      locale: "en",
      query: parsedApiQuery,
      buildId: "b1",
    });
    assert.equal(ssrEtag, apiEtag);
  });

  test("buildFeedQueryKey normalizes pinned vendor ordering", () => {
    const filters = {
      track: "official" as const,
      query: "",
      vendor: "all",
      audience: "all" as const,
      majorOnly: false,
      subscribedOnly: true,
      includePrereleases: false,
      credibility: "all" as const,
      rumorType: "all" as const,
    };
    const k1 = buildFeedQueryKey({
      domain: "ai",
      filters,
      pinnedVendors: ["OpenAI", "Anthropic"],
    });
    const k2 = buildFeedQueryKey({
      domain: "ai",
      filters,
      pinnedVendors: ["Anthropic", "OpenAI"],
    });
    assert.equal(k1, k2);
  });
});

describe("reconcilePolledUpdates", () => {
  const loaded = Array.from({ length: 140 }, (_, i) =>
    makeItem({ id: `loaded-${i}` })
  );
  const polled = Array.from({ length: 100 }, (_, i) =>
    makeItem({ id: `polled-${i}` })
  );

  test("adopts the polled page when it covers everything loaded", () => {
    const small = loaded.slice(0, 30);
    assert.deepEqual(reconcilePolledUpdates(small, polled, 200), polled);
  });

  test("keeps the loaded list when the poll window is capped below the loaded count", () => {
    // Regression: a poll limited to MAX_PAGE_SIZE must not truncate 140 loaded items to 100.
    const reconciled = reconcilePolledUpdates(loaded, polled, 200);
    assert.equal(reconciled.length, 140);
    assert.deepEqual(reconciled, loaded);
  });

  test("adopts the polled page when the server total shrank to the poll window", () => {
    assert.deepEqual(reconcilePolledUpdates(loaded, polled, 100), polled);
  });
});
