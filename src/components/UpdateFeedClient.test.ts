import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { buildSearchHaystack, filterUpdates } from "@/lib/filter";
import type { UpdateItem } from "@/lib/types";

function makeItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  const base: UpdateItem = {
    id: "item-1",
    domain: "ai",
    track: "official",
    sourceId: "fixture",
    sourceName: "Fixture",
    vendor: "OpenAI",
    title: "OpenAI ships a new model",
    headline: "OpenAI ships a new model",
    summary: ["A substantive release note line"],
    importance: "minor",
    audiences: ["developer"],
    category: "new_feature",
    url: "https://example.com/1",
    publishedAt: new Date(Date.UTC(2026, 0, 1)).toISOString(),
    collectedAt: new Date(Date.UTC(2026, 0, 2)).toISOString(),
    evaluatedBy: "rule",
  };
  return { ...base, ...overrides };
}

/**
 * Mirrors React's useMemo dependency comparison (Object.is per slot) so we can
 * assert exact Map reuse and invalidation across renders in Node.
 */
function createSearchIndexMemo() {
  let prevDeps: readonly [readonly UpdateItem[], boolean] | null = null;
  let prevValue: Map<string, string> | undefined;
  let buildCount = 0;

  return {
    compute(updates: readonly UpdateItem[], deferredSearchQuery: string) {
      const hasSearchQuery = deferredSearchQuery.trim().length > 0;
      const deps = [updates, hasSearchQuery] as const;
      if (
        prevDeps === null ||
        !Object.is(prevDeps[0], deps[0]) ||
        !Object.is(prevDeps[1], deps[1])
      ) {
        prevDeps = deps;
        if (!hasSearchQuery) {
          prevValue = undefined;
        } else {
          buildCount += 1;
          const index = new Map<string, string>();
          for (const item of updates) {
            index.set(item.id, buildSearchHaystack(item));
          }
          prevValue = index;
        }
      }
      return prevValue;
    },
    get buildCount() {
      return buildCount;
    },
  };
}

describe("UpdateFeedClient searchIndex memoization", () => {
  test("reuses one searchIndex across consecutive non-empty queries and matches fresh filtering", () => {
    const updates = [
      makeItem({ id: "a", vendor: "OpenAI", title: "GPT-5 reasoning update" }),
      makeItem({
        id: "b",
        vendor: "Google",
        title: "Gemini 2.5 Pro release",
        translations: { ko: { headline: "제미나이 2.5 프로 출시" } },
      }),
      makeItem({ id: "c", vendor: "Anthropic", title: "Claude Code tooling" }),
    ];

    const memo = createSearchIndexMemo();
    const queries = ["g", "ge", "gem", "gemi", "gemin", "gemini", "  gemini  ", "제미나이", "claude"];

    const firstIndex = memo.compute(updates, queries[0]);
    assert.ok(firstIndex instanceof Map);
    assert.equal(memo.buildCount, 1);

    for (const query of queries) {
      const currentIndex = memo.compute(updates, query);
      assert.strictEqual(currentIndex, firstIndex);
      assert.equal(memo.buildCount, 1);

      const indexedIds = filterUpdates(updates, {
        query,
        searchIndex: currentIndex,
      }).map((item) => item.id);
      const freshIds = filterUpdates(updates, { query }).map((item) => item.id);
      assert.deepEqual(indexedIds, freshIds);
    }
  });

  test("returns undefined for empty and whitespace-only queries and releases index on clear", () => {
    const updates = [makeItem({ id: "a", title: "OpenAI release" })];
    const memo = createSearchIndexMemo();

    assert.equal(memo.compute(updates, ""), undefined);
    assert.equal(memo.compute(updates, "   "), undefined);
    assert.equal(memo.compute(updates, "\t\n "), undefined);
    assert.equal(memo.buildCount, 0);

    const activeIndex = memo.compute(updates, "open");
    assert.ok(activeIndex instanceof Map);
    assert.equal(memo.buildCount, 1);

    assert.equal(memo.compute(updates, "   "), undefined);
    assert.equal(memo.compute(updates, ""), undefined);
    assert.equal(memo.buildCount, 1);

    const rebuiltIndex = memo.compute(updates, "openai");
    assert.ok(rebuiltIndex instanceof Map);
    assert.notStrictEqual(rebuiltIndex, activeIndex);
    assert.equal(memo.buildCount, 2);
  });

  test("rebuilds searchIndex when updates receives a new array reference", () => {
    const initialUpdates = [
      makeItem({ id: "a", title: "Alpha release" }),
      makeItem({ id: "b", title: "Beta release" }),
    ];
    const memo = createSearchIndexMemo();

    const firstIndex = memo.compute(initialUpdates, "gamma");
    assert.ok(firstIndex instanceof Map);
    assert.equal(memo.buildCount, 1);
    assert.deepEqual(
      filterUpdates(initialUpdates, { query: "gamma", searchIndex: firstIndex }).map((i) => i.id),
      []
    );

    const refreshedUpdates = [
      ...initialUpdates,
      makeItem({ id: "c", title: "Gamma release" }),
    ];
    const nextIndex = memo.compute(refreshedUpdates, "gamma");
    assert.ok(nextIndex instanceof Map);
    assert.notStrictEqual(nextIndex, firstIndex);
    assert.equal(memo.buildCount, 2);
    assert.deepEqual(
      filterUpdates(refreshedUpdates, { query: "gamma", searchIndex: nextIndex }).map((i) => i.id),
      ["c"]
    );
  });

  test("UpdateFeedClient searchIndex useMemo depends on [updates, hasSearchQuery]", () => {
    const source = readFileSync(
      new URL("./UpdateFeedClient.tsx", import.meta.url),
      "utf8"
    );
    assert.match(
      source,
      /const\s+hasSearchQuery\s*=\s*deferredSearchQuery\.trim\(\)\.length\s*>\s*0;/
    );
    assert.match(
      source,
      /const\s+searchIndex\s*=\s*useMemo\(\(\)\s*=>\s*\{[\s\S]*?if\s*\(!hasSearchQuery\)\s*return\s+undefined;[\s\S]*?\},\s*\[updates,\s*hasSearchQuery\]\);/
    );
  });
});
