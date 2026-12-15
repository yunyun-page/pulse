import test from "node:test";
import assert from "node:assert/strict";
import { resolveEvaluatorInfo } from "./storage";
import type { StoreData, UpdateItem } from "./types";

function makeStore(overrides: Partial<StoreData> = {}): StoreData {
  return {
    lastSyncedAt: null,
    updates: [],
    snapshots: {},
    syncLogs: [],
    ...overrides,
  };
}

function makeRumorItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "rumor-1",
    track: "rumor",
    sourceId: "src",
    sourceName: "Source",
    vendor: "OpenAI",
    title: "Rumor",
    headline: "Rumor",
    summary: [],
    importance: "minor",
    audiences: ["general"],
    category: "new_model",
    url: "https://example.com/rumor",
    publishedAt: "2026-12-15T00:00:00.000Z",
    collectedAt: "2026-12-15T00:00:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

test("resolveEvaluatorInfo returns the evaluator persisted by the sync runner", () => {
  const store = makeStore({
    evaluator: {
      mode: "gemini",
      model: "gemini-4-hydrogen",
      fallbackModels: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
    },
    updates: [makeRumorItem()],
  });

  assert.deepEqual(resolveEvaluatorInfo(store), {
    mode: "gemini",
    model: "gemini-4-hydrogen",
    fallbackModels: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
  });
});

test("resolveEvaluatorInfo derives the evaluator from the newest LLM rumor item when the store predates the field", () => {
  const store = makeStore({
    updates: [
      makeRumorItem({
        id: "rumor-rule",
        evaluatedBy: "rule",
        rumor: {
          credibility: "low",
          credibilityScore: 30,
          evidenceBasis: "speculation",
          rumorType: "community_buzz",
          claim: "Rule claim",
          evidenceSummary: "Rule evidence",
          caveat: "Rule caveat",
          evaluatedBy: "rule",
        },
      }),
      makeRumorItem({
        id: "rumor-gemini",
        evaluatedBy: "gemini",
        rumor: {
          credibility: "medium",
          credibilityScore: 60,
          evidenceBasis: "single_source",
          rumorType: "insider_report",
          claim: "Gemini claim",
          evidenceSummary: "Gemini evidence",
          caveat: "Gemini caveat",
          evaluatedBy: "gemini",
          model: "gemini-3.8-flash",
        },
      }),
    ],
  });

  assert.deepEqual(resolveEvaluatorInfo(store), {
    mode: "gemini",
    model: "gemini-3.8-flash",
  });
});

test("resolveEvaluatorInfo falls back to rule mode for an empty store", () => {
  assert.deepEqual(resolveEvaluatorInfo(makeStore()), {
    mode: "rule",
    model: "gemini-4-hydrogen",
  });
});
