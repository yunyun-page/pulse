import {
  acquireSyncLock,
  readStore,
  releaseSyncLock,
  writeStore,
} from "./storage";
import { translateBatch, type LlmBatchCaller } from "./translator";
import type { Domain } from "./types";

export interface BackfillTranslationsOptions {
  domain?: Domain;
  /** Max missing-translation items to process in this run (default: all). */
  limit?: number;
  /** Items per translateBatch call; each chunk is persisted immediately. */
  chunkSize?: number;
  /** Injection seam for tests; forwarded to translateBatch. */
  callBatch?: LlmBatchCaller;
}

export interface BackfillTranslationsResult {
  domain: Domain;
  totalItems: number;
  missingBefore: number;
  attempted: number;
  translated: number;
  remaining: number;
}

export const BACKFILL_TRANSLATION_CHUNK_SIZE = 50;

/**
 * One-off backfill for stores populated while translation was broken: finds
 * items without `translations.ko` and translates them in chunks, persisting
 * after each chunk so partial progress survives a timeout. Holds the sync
 * lock so a scheduled sync cannot read-modify-write the same store.
 */
export async function backfillMissingTranslations(
  options: BackfillTranslationsOptions = {}
): Promise<BackfillTranslationsResult> {
  const domain = options.domain ?? "ai";
  const limit = Math.max(0, options.limit ?? Number.POSITIVE_INFINITY);
  const chunkSize = Math.max(1, options.chunkSize ?? BACKFILL_TRANSLATION_CHUNK_SIZE);

  const acquired = await acquireSyncLock(domain);
  if (!acquired) {
    throw new Error(`[backfill:${domain}] another sync is already in progress`);
  }
  try {
    const store = await readStore(domain);
    const missing = store.updates.filter((item) => !item.translations?.ko);
    const targets = missing.slice(0, limit);

    let attempted = 0;
    let translatedCount = 0;
    for (let i = 0; i < targets.length; i += chunkSize) {
      const chunk = targets.slice(i, i + chunkSize);
      attempted += chunk.length;
      const translated = await translateBatch(chunk, {
        maxItems: chunk.length,
        callBatch: options.callBatch,
      });
      if (translated.size === 0) break;

      for (const item of chunk) {
        const ko = translated.get(item.id);
        if (!ko) continue;
        item.translations = { ...(item.translations ?? {}), ko };
        translatedCount++;
      }
      await writeStore(store, domain);
    }

    return {
      domain,
      totalItems: store.updates.length,
      missingBefore: missing.length,
      attempted,
      translated: translatedCount,
      remaining: missing.length - translatedCount,
    };
  } finally {
    await releaseSyncLock(domain);
  }
}
