import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  TRANSLATION_MODEL_CHAIN,
  translateBatch,
  type LlmBatchCaller,
} from "./translator";
import type { JsonBatchSchema } from "./summarizer";
import type { UpdateItem } from "./types";

function makeItem(id: string, overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id,
    track: "official",
    sourceId: "src",
    sourceName: "Source",
    vendor: "OpenAI",
    title: `Title ${id}`,
    headline: `Headline ${id}`,
    summary: [`Summary ${id}`],
    importance: "minor",
    audiences: ["general"],
    category: "new_model",
    url: "https://example.com",
    publishedAt: "2026-01-01T00:00:00Z",
    collectedAt: "2026-01-01T01:00:00Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

function fakeCaller(
  handler: (inputJsons: string[]) => unknown[]
): {
  caller: LlmBatchCaller;
  calls: string[][];
  chains: Array<string[] | undefined>;
  schemas: JsonBatchSchema[];
} {
  const calls: string[][] = [];
  const chains: Array<string[] | undefined> = [];
  const schemas: JsonBatchSchema[] = [];
  const caller: LlmBatchCaller = async (params) => {
    calls.push(params.inputJsons);
    chains.push(params.modelChain);
    schemas.push(params.schema);
    return {
      items: handler(params.inputJsons) as never[],
      modelUsed: "fake-model",
    };
  };
  return { caller, calls, chains, schemas };
}

/** Every `required` keyword must name fields declared in the same object's `properties`. */
function collectRequiredViolations(node: unknown, path = "$"): string[] {
  if (!node || typeof node !== "object") return [];
  const record = node as Record<string, unknown>;
  const violations: string[] = [];
  if (Array.isArray(record.required)) {
    const properties =
      record.properties && typeof record.properties === "object"
        ? (record.properties as Record<string, unknown>)
        : {};
    for (const field of record.required) {
      if (typeof field === "string" && !(field in properties)) {
        violations.push(`${path}.required contains "${field}" not in properties`);
      }
    }
  }
  for (const [key, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      value.forEach((child, index) =>
        violations.push(...collectRequiredViolations(child, `${path}.${key}[${index}]`))
      );
    } else {
      violations.push(...collectRequiredViolations(value, `${path}.${key}`));
    }
  }
  return violations;
}

describe("translateBatch", () => {
  test("maps a full Korean result onto the item id", async () => {
    const { caller, chains } = fakeCaller(() => [
      {
        id: "a",
        titleKo: "제목 a",
        headlineKo: "헤드라인 a",
        summaryKo: ["요약 a"],
        devImpactKo: "",
        claimKo: "",
        impactKo: "",
        evidenceSummaryKo: "",
        caveatKo: "",
      },
    ]);
    const result = await translateBatch([makeItem("a")], { callBatch: caller });
    // Lite is tried first, with the premium chain as fallback.
    assert.deepEqual(chains, [TRANSLATION_MODEL_CHAIN]);
    assert.equal(result.get("a")?.headline, "헤드라인 a");
    assert.deepEqual(result.get("a")?.summary, ["요약 a"]);
    assert.equal(result.get("a")?.claim, undefined);
  });

  test("keeps partial translations and drops empty fields", async () => {
    const { caller } = fakeCaller(() => [
      { id: "a", headlineKo: "헤드라인만", summaryKo: [" ", ""], titleKo: 42 },
    ]);
    const result = await translateBatch([makeItem("a")], { callBatch: caller });
    assert.equal(result.get("a")?.headline, "헤드라인만");
    assert.equal(result.get("a")?.summary, undefined);
    assert.equal(result.get("a")?.title, undefined);
  });

  test("ignores results for unknown ids and empty results", async () => {
    const { caller } = fakeCaller(() => [
      { id: "unknown", headlineKo: "남의 것" },
      { id: "a", headlineKo: "   " },
    ]);
    const result = await translateBatch([makeItem("a")], { callBatch: caller });
    assert.equal(result.size, 0);
  });

  test("returns an empty map when the caller throws", async () => {
    const caller: LlmBatchCaller = async () => {
      throw new Error("429 rate limited");
    };
    const result = await translateBatch([makeItem("a")], { callBatch: caller });
    assert.equal(result.size, 0);
  });

  test("respects the per-run cap and chunks input", async () => {
    const { caller, calls } = fakeCaller(() => []);
    const items = Array.from({ length: 25 }, (_, i) => makeItem(`id-${i}`));
    await translateBatch(items, { callBatch: caller, maxItems: 12 });
    const sentIds = calls
      .flat()
      .flatMap((json) => (JSON.parse(json).items as Array<{ id: string }>).map((i) => i.id));
    assert.equal(sentIds.length, 12);
    assert.equal(calls[0].length, 2); // 12 items in chunks of 10
  });

  test("sends a schema whose required fields are all declared in properties", async () => {
    const { caller, schemas } = fakeCaller(() => []);
    await translateBatch([makeItem("a")], { callBatch: caller });
    assert.equal(schemas.length, 1);
    assert.deepEqual(collectRequiredViolations(schemas[0]), []);
    const itemsSchema = schemas[0].properties.items as Record<string, unknown>;
    assert.equal(itemsSchema.required, undefined);
    assert.deepEqual(schemas[0].required, ["items"]);
  });

  test("sends rumor fields for signal items", async () => {
    const { caller, calls } = fakeCaller(() => []);
    const item = makeItem("r1", {
      track: "rumor",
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
    });
    await translateBatch([item], { callBatch: caller });
    const payload = JSON.parse(calls[0][0]).items[0];
    assert.equal(payload.claim, "English claim");
    assert.equal(payload.caveat, "English caveat");
  });
});
