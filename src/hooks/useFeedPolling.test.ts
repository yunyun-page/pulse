import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { parseUpdatesResponse } from "./useFeedPolling";

describe("parseUpdatesResponse", () => {
  test("rejects non-object payloads", () => {
    assert.equal(parseUpdatesResponse(null), null);
    assert.equal(parseUpdatesResponse("nope"), null);
    assert.equal(parseUpdatesResponse([1, 2]), null);
  });

  test("coerces item audiences/summary and drops unusable items", () => {
    const parsed = parseUpdatesResponse({
      updates: [
        { id: "a", vendor: "OpenAI", track: "official", audiences: ["developer", 3], summary: ["one", 2] },
        { id: "b", vendor: "OpenAI", track: "bogus" },
        "junk",
      ],
      syncLogs: [{ sourceId: "s1" }, { nope: true }],
      lastSyncedAt: "2026-01-01T00:00:00Z",
      evaluator: { mode: "openrouter", model: "x/y" },
      buildId: "b1",
    });
    assert.equal(parsed?.updates?.length, 1);
    assert.deepEqual(parsed?.updates?.[0].audiences, ["developer"]);
    assert.deepEqual(parsed?.updates?.[0].summary, ["one"]);
    assert.equal("syncLogs" in (parsed ?? {}), false);
    assert.equal(parsed?.evaluator?.model, "x/y");
    assert.equal(parsed?.buildId, "b1");
  });

  test("keeps usable ko translations and drops unusable ones", () => {
    const parsed = parseUpdatesResponse({
      updates: [
        {
          id: "a",
          vendor: "OpenAI",
          track: "official",
          audiences: [],
          summary: [],
          translations: {
            ko: { headline: "한국어", title: "  ", summary: ["요약", ""], claim: 42 },
          },
        },
        {
          id: "b",
          vendor: "OpenAI",
          track: "official",
          audiences: [],
          summary: [],
          translations: { ko: { headline: "   " } },
        },
      ],
    });
    assert.equal(parsed?.updates?.[0].translations?.ko?.headline, "한국어");
    assert.deepEqual(parsed?.updates?.[0].translations?.ko?.summary, ["요약"]);
    assert.equal(parsed?.updates?.[0].translations?.ko?.title, undefined);
    assert.equal(parsed?.updates?.[1].translations, undefined);
  });

  test("ignores malformed optional fields", () => {
    const parsed = parseUpdatesResponse({
      lastSyncedAt: 42,
      evaluator: { mode: "bogus", model: 7 },
      buildId: 9,
      total: -1,
      hasMore: "yes",
      counts: { officialStableCount: "bad" },
      rumorVendors: "OpenAI",
    });
    assert.equal(parsed?.lastSyncedAt, undefined);
    assert.equal(parsed?.evaluator, undefined);
    assert.equal(parsed?.buildId, undefined);
    assert.equal(parsed?.total, undefined);
    assert.equal(parsed?.hasMore, undefined);
    assert.equal(parsed?.counts, undefined);
    assert.equal(parsed?.rumorVendors, undefined);
  });

  test("parses pagination metadata, counts, and rumorVendors", () => {
    const parsed = parseUpdatesResponse({
      updates: [],
      total: 120,
      hasMore: true,
      counts: {
        officialStableCount: 120,
        officialTotalCount: 150,
        hiddenPrereleaseCount: 30,
        rumorCount: 100,
      },
      rumorVendors: ["OpenAI", 123, "DeepSeek"],
    });
    assert.equal(parsed?.total, 120);
    assert.equal(parsed?.hasMore, true);
    assert.deepEqual(parsed?.counts, {
      officialStableCount: 120,
      officialTotalCount: 150,
      hiddenPrereleaseCount: 30,
      rumorCount: 100,
    });
    assert.deepEqual(parsed?.rumorVendors, ["OpenAI", "DeepSeek"]);
  });
});
