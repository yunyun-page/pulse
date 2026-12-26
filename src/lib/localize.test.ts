import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { localizeItem } from "./localize";
import type { UpdateItem } from "./types";

function makeItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "item-1",
    track: "rumor",
    sourceId: "src",
    sourceName: "Source",
    vendor: "OpenAI",
    title: "English title",
    headline: "English headline",
    summary: ["English summary"],
    importance: "minor",
    audiences: ["general"],
    category: "research",
    url: "https://example.com",
    publishedAt: "2026-01-01T00:00:00Z",
    collectedAt: "2026-01-01T01:00:00Z",
    evaluatedBy: "rule",
    rumor: {
      credibility: "medium",
      credibilityScore: 50,
      evidenceBasis: "single_source",
      rumorType: "insider_report",
      claim: "English claim",
      impact: "English impact",
      evidenceSummary: "English evidence",
      caveat: "English caveat",
      evaluatedBy: "rule",
    },
    ...overrides,
  };
}

describe("localizeItem", () => {
  test("returns the original item without fieldLangs for en", () => {
    const item = makeItem({
      devImpact: "English dev impact",
      translations: { ko: { headline: "한국어 헤드라인" } },
    });
    const localized = localizeItem(item, "en");
    assert.equal(localized, item);
    assert.equal(localized.fieldLangs, undefined);
  });

  test("marks all present English fields with lang='en' when no ko translation exists", () => {
    const item = makeItem({ devImpact: "English dev impact" });
    const localized = localizeItem(item, "ko");
    assert.notEqual(localized, item);
    assert.equal(localized.title, "English title");
    assert.equal(localized.headline, "English headline");
    assert.deepEqual(localized.summary, ["English summary"]);
    assert.equal(localized.devImpact, "English dev impact");
    assert.deepEqual(localized.fieldLangs, {
      title: "en",
      headline: "en",
      summary: "en",
      devImpact: "en",
      claim: "en",
      impact: "en",
      evidenceSummary: "en",
      caveat: "en",
    });
  });

  test("omits optional devImpact and rumor fields from fieldLangs when absent on item", () => {
    const item = makeItem({ rumor: undefined, devImpact: undefined });
    const localized = localizeItem(item, "ko");
    assert.deepEqual(localized.fieldLangs, {
      title: "en",
      headline: "en",
      summary: "en",
    });
  });

  test("substitutes usable ko fields and marks only fallback fields as en", () => {
    const item = makeItem({
      devImpact: "English dev impact",
      translations: {
        ko: {
          headline: "한국어 헤드라인",
          summary: ["한국어 요약"],
          devImpact: "한국어 개발자 참고",
          claim: "한국어 주장",
        },
      },
    });
    const localized = localizeItem(item, "ko");
    assert.equal(localized.headline, "한국어 헤드라인");
    assert.deepEqual(localized.summary, ["한국어 요약"]);
    assert.equal(localized.title, "English title");
    assert.equal(localized.devImpact, "한국어 개발자 참고");
    assert.equal(localized.rumor?.claim, "한국어 주장");
    assert.equal(localized.rumor?.impact, "English impact");
    assert.deepEqual(localized.fieldLangs, {
      title: "en",
      impact: "en",
      evidenceSummary: "en",
      caveat: "en",
    });
    // Non-text fields are untouched.
    assert.equal(localized.vendor, "OpenAI");
    assert.equal(localized.id, "item-1");
  });

  test("omits fieldLangs when all present fields have usable Korean translations", () => {
    const item = makeItem({
      devImpact: "English dev impact",
      translations: {
        ko: {
          title: "한국어 제목",
          headline: "한국어 헤드라인",
          summary: ["한국어 요약"],
          devImpact: "한국어 개발자 참고",
          claim: "한국어 주장",
          impact: "한국어 영향",
          evidenceSummary: "한국어 근거",
          caveat: "한국어 주의사항",
        },
      },
    });
    const localized = localizeItem(item, "ko");
    assert.equal(localized.fieldLangs, undefined);
  });

  test("treats whitespace-only strings and empty summaries as missing and marks them en", () => {
    const item = makeItem({
      devImpact: "English dev impact",
      translations: {
        ko: {
          headline: "   ",
          summary: [],
          title: "",
          devImpact: " \t ",
          claim: " ",
          impact: "",
          evidenceSummary: "한국어 근거",
          caveat: "한국어 주의사항",
        },
      },
    });
    const localized = localizeItem(item, "ko");
    assert.equal(localized.headline, "English headline");
    assert.deepEqual(localized.summary, ["English summary"]);
    assert.equal(localized.title, "English title");
    assert.equal(localized.devImpact, "English dev impact");
    assert.deepEqual(localized.fieldLangs, {
      title: "en",
      headline: "en",
      summary: "en",
      devImpact: "en",
      claim: "en",
      impact: "en",
    });
  });

  test("treats a summary of blank lines as missing and marks summary en", () => {
    const item = makeItem({
      translations: { ko: { summary: ["", "  "] } },
    });
    const localized = localizeItem(item, "ko");
    assert.deepEqual(localized.summary, ["English summary"]);
    assert.equal(localized.fieldLangs?.summary, "en");
  });
});
