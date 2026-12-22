import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { NextRequest } from "next/server";
import { GET } from "./route";
import type { StoreData, UpdateItem } from "@/lib/types";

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

async function withTempStore(store: StoreData, fn: () => Promise<void>) {
  const originalCwd = process.cwd();
  const dir = await mkdtemp(path.join(tmpdir(), "pulse-updates-route-"));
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
    syncLogs: [],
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
    await withTempStore(sampleStore, async () => {
      const enRes = await GET(
        new NextRequest("http://localhost/api/updates?domain=ai&locale=en")
      );
      assert.equal(enRes.status, 200);
      const enEtag = enRes.headers.get("ETag");
      assert.ok(enEtag);

      const enBody = (await enRes.json()) as Record<string, unknown>;
      assert.equal("sources" in enBody, false);
      assert.equal("vendors" in enBody, false);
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

      // Korean locale produces a distinct ETag and preserves usable translations.ko.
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
      const koOfficial = koBody.updates.find((u) => u.id === "official-1");
      assert.deepEqual(koOfficial?.translations, {
        ko: {
          headline: "OpenAI 기능 출시",
          summary: ["한국어 요약"],
        },
      });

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
    await withTempStore(sampleStore, async () => {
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
});
