import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { readStore, writeStore } from "./storage";
import { backfillMissingTranslations } from "./translationBackfill";
import type { LlmBatchCaller } from "./translator";
import type { StoreData, UpdateItem } from "./types";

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
    url: `https://example.com/${id}`,
    publishedAt: "2026-01-01T00:00:00Z",
    collectedAt: "2026-01-01T01:00:00Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

function makeStore(updates: UpdateItem[]): StoreData {
  return { lastSyncedAt: null, updates, snapshots: {}, syncLogs: [] };
}

function translateEchoCaller(
  calls: string[][] = []
): LlmBatchCaller {
  return async (params) => {
    calls.push(params.inputJsons);
    const items = params.inputJsons.flatMap((json) =>
      (JSON.parse(json).items as Array<{ id: string }>).map((item) => ({
        id: item.id,
        titleKo: `제목 ${item.id}`,
        headlineKo: `헤드라인 ${item.id}`,
        summaryKo: [`요약 ${item.id}`],
      }))
    );
    return { items: items as never[], modelUsed: "fake-model" };
  };
}

async function withTempStore(
  store: StoreData,
  run: () => Promise<void>
): Promise<void> {
  const tempDir = mkdtempSync(path.join(tmpdir(), "pulse-backfill-test-"));
  const originalCwd = process.cwd();
  const savedEnv = {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_KV_NAMESPACE_ID: process.env.CLOUDFLARE_KV_NAMESPACE_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  };
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_KV_NAMESPACE_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;

  try {
    process.chdir(tempDir);
    await writeStore(store, "ai");
    await run();
  } finally {
    process.chdir(originalCwd);
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(tempDir, { recursive: true, force: true });
  }
}

test("backfillMissingTranslations translates only items missing ko and persists them", async () => {
  const existingKo = { headline: "기존 헤드라인" };
  const store = makeStore([
    makeItem("missing-1"),
    makeItem("already-ko", { translations: { ko: existingKo } }),
    makeItem("missing-2"),
  ]);

  await withTempStore(store, async () => {
    const calls: string[][] = [];
    const result = await backfillMissingTranslations({
      domain: "ai",
      callBatch: translateEchoCaller(calls),
    });

    assert.equal(result.totalItems, 3);
    assert.equal(result.missingBefore, 2);
    assert.equal(result.attempted, 2);
    assert.equal(result.translated, 2);
    assert.equal(result.remaining, 0);

    const sentIds = calls
      .flat()
      .flatMap((json) => (JSON.parse(json).items as Array<{ id: string }>).map((i) => i.id));
    assert.deepEqual(sentIds, ["missing-1", "missing-2"]);

    const persisted = await readStore("ai");
    assert.equal(persisted.updates[0].translations?.ko?.headline, "헤드라인 missing-1");
    assert.deepEqual(persisted.updates[1].translations?.ko, existingKo);
    assert.equal(persisted.updates[2].translations?.ko?.headline, "헤드라인 missing-2");
  });
});

test("backfillMissingTranslations respects limit and chunkSize and reports remaining", async () => {
  const store = makeStore(
    Array.from({ length: 5 }, (_, i) => makeItem(`id-${i}`))
  );

  await withTempStore(store, async () => {
    const calls: string[][] = [];
    const result = await backfillMissingTranslations({
      domain: "ai",
      limit: 3,
      chunkSize: 2,
      callBatch: translateEchoCaller(calls),
    });

    assert.equal(result.missingBefore, 5);
    assert.equal(result.attempted, 3);
    assert.equal(result.translated, 3);
    assert.equal(result.remaining, 2);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].length, 1); // 2 items -> 1 input chunk
    assert.equal(calls[1].length, 1); // 1 item -> 1 input chunk

    const persisted = await readStore("ai");
    assert.equal(persisted.updates.filter((item) => item.translations?.ko).length, 3);
  });
});

test("backfillMissingTranslations keeps store intact when translation fails", async () => {
  const store = makeStore([makeItem("a"), makeItem("b")]);

  await withTempStore(store, async () => {
    const failingCaller: LlmBatchCaller = async () => {
      throw new Error("400 invalid schema");
    };
    const result = await backfillMissingTranslations({
      domain: "ai",
      callBatch: failingCaller,
    });

    assert.equal(result.attempted, 2);
    assert.equal(result.translated, 0);
    assert.equal(result.remaining, 2);

    const persisted = await readStore("ai");
    assert.equal(persisted.updates.length, 2);
    assert.ok(persisted.updates.every((item) => !item.translations));
  });
});
