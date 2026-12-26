import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { projectClientUpdate } from "./projection";
import type { CorroboratingSource, RumorEvaluation, UpdateItem } from "./types";

function makeCorroboration(
  overrides: Partial<CorroboratingSource> = {}
): CorroboratingSource {
  return {
    sourceId: "src-1",
    sourceName: "TechCrunch",
    title: "Rumor headline",
    url: "https://example.com/corroboration-1",
    publishedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeRumor(overrides: Partial<RumorEvaluation> = {}): RumorEvaluation {
  return {
    credibility: "medium",
    credibilityScore: 68,
    evidenceBasis: "multiple_reports",
    rumorType: "insider_report",
    claim: "New flagship model coming soon",
    impact: "Developers may see lower latency",
    evidenceSummary: "Two independent reports corroborate timing",
    caveat: "Launch window could slip",
    evaluatedBy: "gemini",
    model: "gemini-4-hydrogen",
    ...overrides,
  };
}

function makeItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "item-1",
    domain: "ai",
    track: "rumor",
    sourceId: "hn-ai",
    sourceName: "Hacker News",
    vendor: "OpenAI",
    title: "OpenAI rumor title",
    headline: "OpenAI rumor headline",
    summary: ["First summary bullet", "Second summary bullet"],
    importance: "major",
    audiences: ["developer", "general"],
    category: "new_model",
    devImpact: "API pricing may change",
    isPrerelease: false,
    rumor: makeRumor(),
    corroboratingSources: [makeCorroboration()],
    url: "https://example.com/item-1",
    publishedAt: "2026-12-01T00:00:00.000Z",
    collectedAt: "2026-12-01T01:00:00.000Z",
    evaluatedBy: "gemini",
    translations: {
      ko: {
        title: "OpenAI 루머 제목",
        headline: "OpenAI 루머 헤드라인",
        summary: ["첫 번째 요약", "   "],
        devImpact: "API 가격 변동 가능",
        claim: "차세대 모델 출시 임박",
        impact: "지연 시간 감소 예상",
        evidenceSummary: "복수 매체 보도",
        caveat: "일정 변경 가능",
      },
    },
    ...overrides,
  };
}

describe("projectClientUpdate", () => {
  test("strips collectedAt, sourceId, domain, top-level evaluatedBy, single-element corroboratingSources, and translations for en", () => {
    const raw = makeItem();
    const projected = projectClientUpdate(raw, "en");
    const record = projected as Record<string, unknown>;

    assert.equal("collectedAt" in record, false);
    assert.equal("sourceId" in record, false);
    assert.equal("domain" in record, false);
    assert.equal("evaluatedBy" in record, false);
    assert.equal("corroboratingSources" in record, false);
    assert.equal("translations" in record, false);

    // Client-consumed fields and nested rumor.evaluatedBy are preserved.
    assert.equal(projected.id, raw.id);
    assert.equal(projected.track, raw.track);
    assert.equal(projected.sourceName, raw.sourceName);
    assert.equal(projected.vendor, raw.vendor);
    assert.equal(projected.title, raw.title);
    assert.equal(projected.headline, raw.headline);
    assert.deepEqual(projected.summary, raw.summary);
    assert.equal(projected.importance, raw.importance);
    assert.deepEqual(projected.audiences, raw.audiences);
    assert.equal(projected.category, raw.category);
    assert.equal(projected.devImpact, raw.devImpact);
    assert.equal(projected.isPrerelease, raw.isPrerelease);
    assert.equal(projected.url, raw.url);
    assert.equal(projected.publishedAt, raw.publishedAt);
    assert.deepEqual(projected.rumor, raw.rumor);
    assert.equal(projected.rumor?.evaluatedBy, "gemini");
  });

  test("omits empty corroboratingSources and preserves multi-element corroboratingSources unchanged", () => {
    const empty = projectClientUpdate(
      makeItem({ corroboratingSources: [] }),
      "en"
    );
    assert.equal("corroboratingSources" in (empty as Record<string, unknown>), false);

    const sources = [
      makeCorroboration({ sourceId: "src-1", sourceName: "The Verge" }),
      makeCorroboration({
        sourceId: "src-2",
        sourceName: "The Information",
        url: "https://example.com/corroboration-2",
      }),
    ];
    const multi = projectClientUpdate(
      makeItem({ corroboratingSources: sources }),
      "en"
    );
    assert.deepEqual(multi.corroboratingSources, sources);
  });

  test("localizes top-level and rumor fields for ko locale and omits translations", () => {
    const raw = makeItem();
    const projected = projectClientUpdate(raw, "ko");
    const record = projected as Record<string, unknown>;

    assert.equal("translations" in record, false);
    assert.equal(projected.title, "OpenAI 루머 제목");
    assert.equal(projected.headline, "OpenAI 루머 헤드라인");
    assert.deepEqual(projected.summary, ["첫 번째 요약"]);
    assert.equal(projected.devImpact, "API 가격 변동 가능");
    assert.equal(projected.rumor?.claim, "차세대 모델 출시 임박");
    assert.equal(projected.rumor?.impact, "지연 시간 감소 예상");
    assert.equal(projected.rumor?.evidenceSummary, "복수 매체 보도");
    assert.equal(projected.rumor?.caveat, "일정 변경 가능");

    // Non-text fields and nested rumor metadata are preserved.
    assert.equal(projected.id, raw.id);
    assert.equal(projected.vendor, raw.vendor);
    assert.equal(projected.rumor?.credibility, raw.rumor?.credibility);
    assert.equal(projected.rumor?.evaluatedBy, "gemini");

    // Source UpdateItem is not mutated.
    assert.equal(raw.title, "OpenAI rumor title");
    assert.equal(raw.headline, "OpenAI rumor headline");
    assert.equal(raw.rumor?.claim, "New flagship model coming soon");
    assert.ok(raw.translations?.ko);
  });

  test("falls back per field to English for missing or blank ko translations and omits translations", () => {
    const raw = makeItem({
      translations: {
        ko: {
          title: "   ",
          headline: "  한국어 헤드라인  ",
          summary: ["  한국어 요약  ", "", "  "],
          claim: "한국어 주장",
          caveat: "",
        },
      },
    });

    const projected = projectClientUpdate(raw, "ko");
    assert.equal("translations" in (projected as Record<string, unknown>), false);
    assert.equal(projected.title, raw.title);
    assert.equal(projected.headline, "한국어 헤드라인");
    assert.deepEqual(projected.summary, ["한국어 요약"]);
    assert.equal(projected.devImpact, raw.devImpact);
    assert.equal(projected.rumor?.claim, "한국어 주장");
    assert.equal(projected.rumor?.impact, raw.rumor?.impact);
    assert.equal(projected.rumor?.evidenceSummary, raw.rumor?.evidenceSummary);
    assert.equal(projected.rumor?.caveat, raw.rumor?.caveat);
  });

  test("preserves English fields and omits translations for ko when no usable Korean fields exist", () => {
    const rawBlank = makeItem({
      translations: {
        ko: {
          title: "  ",
          headline: "",
          summary: ["", "   "],
        },
      },
    });
    const blank = projectClientUpdate(rawBlank, "ko");
    assert.equal("translations" in (blank as Record<string, unknown>), false);
    assert.equal(blank.title, rawBlank.title);
    assert.equal(blank.headline, rawBlank.headline);
    assert.deepEqual(blank.summary, rawBlank.summary);

    const rawMissing = makeItem({ translations: undefined });
    const missing = projectClientUpdate(rawMissing, "ko");
    assert.equal("translations" in (missing as Record<string, unknown>), false);
    assert.equal(missing.title, rawMissing.title);
    assert.equal(missing.headline, rawMissing.headline);
    assert.deepEqual(missing.summary, rawMissing.summary);
  });

  test("does not create a rumor object on official items when ko rumor fields exist", () => {
    const official = makeItem({
      track: "official",
      rumor: undefined,
      translations: {
        ko: {
          headline: "공식 한국어 헤드라인",
          claim: "무시되어야 하는 루머 주장",
        },
      },
    });
    const projected = projectClientUpdate(official, "ko");
    assert.equal("translations" in (projected as Record<string, unknown>), false);
    assert.equal(projected.headline, "공식 한국어 헤드라인");
    assert.equal(projected.rumor, undefined);
  });
});
