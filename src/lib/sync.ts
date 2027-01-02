import { collectFromSource } from "./collectors";
import { getSourcesByDomain } from "./sources";
import {
  readSnapshots,
  readStore,
  writeSnapshots,
  writeStore,
  acquireSyncLock,
  releaseSyncLock,
} from "./storage";
import {
  buildOfficialItem,
  evaluateRumorBatch,
  getRumorEvaluatorInfo,
  type ExistingRumorContext,
} from "./summarizer";
import { MAX_TRANSLATIONS_PER_SYNC, translateBatch } from "./translator";
import { canonicalizeUrl } from "./text";
import { normalizeStoredOfficialItem, selectOfficialItemsForStorage } from "./releases";
import type {
  CorroboratingSource,
  Domain,
  RawCandidate,
  RumorEvaluation,
  SourceConfig,
  SourceSnapshot,
  SyncResult,
  SyncSourceReport,
  Track,
  UpdateItem,
} from "./types";

export interface RunSyncOptions {
  domain?: Domain;
  track?: Track | "all";
  limitPerSource?: number;
  officialLimit?: number;
  rumorLimit?: number;
  maxLlmRumors?: number;
  /** Cap on Korean translations generated per sync run. */
  maxTranslationsPerSync?: number;
  useLlm?: boolean;
  /** Maximum number of sources collected concurrently. */
  concurrency?: number;
  /** Maximum retries on transient errors (5xx / network timeout). */
  maxRetries?: number;
  /** Delay between retry attempts in milliseconds. */
  retryDelayMs?: number;
  /** @deprecated Use maxLlmRumors instead. */
  maxGeminiRumors?: number;
  /** @deprecated Use useLlm instead. */
  useGemini?: boolean;
}

const MAX_OFFICIAL_ITEMS = 150;
const MAX_RUMOR_ITEMS = 100;
const MAX_UPGRADE_RUMORS_PER_SYNC = 12;
const RECENT_RUMOR_WINDOW_MS = 72 * 60 * 60 * 1000;
export const DEFAULT_COLLECT_CONCURRENCY = 6;
export const DEFAULT_COLLECT_MAX_RETRIES = 1;
export const DEFAULT_COLLECT_RETRY_DELAY_MS = 200;

const TRANSIENT_ERROR_PATTERN =
  /\bHTTP 5\d\d\b|TimeoutError|AbortError|timed out|fetch failed|ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR_/i;

export function isTransientCollectionError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  const message = err instanceof Error ? err.message : String(err);
  return TRANSIENT_ERROR_PATTERN.test(`${name} ${message}`);
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  if (items.length === 0) return results;

  const workerCount = Math.min(items.length, Math.max(1, Math.floor(concurrency)));
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) return;
      try {
        results[idx] = {
          status: "fulfilled",
          value: await worker(items[idx], idx),
        };
      } catch (reason) {
        results[idx] = {
          status: "rejected",
          reason,
        };
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

async function collectWithRetry(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  maxRetries: number,
  retryDelayMs: number
) {
  let attempt = 0;
  while (true) {
    try {
      return await collectFromSource(source, prevSnapshot, limit);
    } catch (err) {
      if (attempt >= maxRetries || !isTransientCollectionError(err)) {
        throw err;
      }
      attempt++;
      if (retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }
}

/**
 * Sources may declare a minimum collection interval (`pollIntervalMinutes`)
 * to avoid hammering slow-moving upstreams every scheduler tick. Sources
 * without the field (or invalid snapshot timestamps) are always due.
 */
export function isSourceDue(
  source: Pick<SourceConfig, "pollIntervalMinutes">,
  snapshot: Pick<SourceSnapshot, "lastCheckedAt"> | undefined,
  nowMs: number
): boolean {
  const intervalMs = (source.pollIntervalMinutes ?? 0) * 60_000;
  if (intervalMs <= 0) return true;
  if (!snapshot?.lastCheckedAt) return true;
  const lastCheckedMs = Date.parse(snapshot.lastCheckedAt);
  if (!Number.isFinite(lastCheckedMs)) return true;
  return nowMs - lastCheckedMs >= intervalMs;
}

function ensureCorroboratingSources(item: UpdateItem): CorroboratingSource[] {
  if (Array.isArray(item.corroboratingSources) && item.corroboratingSources.length > 0) {
    return item.corroboratingSources;
  }
  return [
    {
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      title: item.title,
      url: item.url,
      publishedAt: item.publishedAt,
    },
  ];
}

function mergeCorroboratingSource(
  target: UpdateItem,
  incoming: CorroboratingSource,
  updatedRumor?: Partial<RumorEvaluation>,
  updatedSummary?: string[]
): boolean {
  const existing = ensureCorroboratingSources(target);
  const incomingKey = `${incoming.sourceId}::${canonicalizeUrl(incoming.url)}`;
  const alreadyHas = existing.some(
    (s) => `${s.sourceId}::${canonicalizeUrl(s.url)}` === incomingKey
  );

  const nextSources = alreadyHas ? existing : [...existing, incoming].slice(0, 10);
  target.corroboratingSources = nextSources;

  if (target.rumor) {
    const mergedRumor: RumorEvaluation = {
      ...target.rumor,
      ...updatedRumor,
    };
    if (nextSources.length >= 2) {
      mergedRumor.evidenceBasis = "multiple_reports";
    }
    target.rumor = mergedRumor;
    target.evaluatedBy = mergedRumor.evaluatedBy;
  }

  if (updatedSummary && updatedSummary.length > 0) {
    target.summary = updatedSummary;
  }

  return !alreadyHas;
}

function buildRecentRumorContext(
  items: Iterable<UpdateItem>,
  excludeIds = new Set<string>()
): ExistingRumorContext[] {
  const cutoff = Date.now() - RECENT_RUMOR_WINDOW_MS;
  return Array.from(items)
    .filter(
      (u) =>
        u.track === "rumor" &&
        !excludeIds.has(u.id) &&
        new Date(u.publishedAt).getTime() >= cutoff
    )
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .slice(0, 30)
    .map((u) => ({
      id: u.id,
      vendor: u.vendor,
      headline: u.headline,
      claim: u.rumor?.claim ?? u.headline,
      sourceName: u.sourceName,
    }));
}

/**
 * Acquire the per-domain sync lock, then run one sync pass.
 * Throwing here is intentional: the scheduled-sync runner logs and skips the tick.
 */
export async function runSync(options: RunSyncOptions = {}): Promise<SyncResult> {
  const domain = options.domain ?? "ai";
  const acquired = await acquireSyncLock(domain);
  if (!acquired) {
    throw new Error(`[sync:${domain}] another sync is already in progress`);
  }
  try {
    return await runSyncInternal(options);
  } finally {
    await releaseSyncLock(domain);
  }
}

async function runSyncInternal(options: RunSyncOptions = {}): Promise<SyncResult> {
  const {
    domain = "ai",
    track = "all",
    limitPerSource,
    officialLimit = 5,
    rumorLimit = 2,
  } = options;
  const maxLlmRumors = options.maxLlmRumors ?? options.maxGeminiRumors ?? 24;
  const useLlm = options.useLlm ?? options.useGemini ?? true;
  const maxTranslations =
    options.maxTranslationsPerSync ?? MAX_TRANSLATIONS_PER_SYNC;
  const concurrency = options.concurrency ?? DEFAULT_COLLECT_CONCURRENCY;
  const maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_COLLECT_MAX_RETRIES);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? DEFAULT_COLLECT_RETRY_DELAY_MS);

  const [store, snapshots] = await Promise.all([
    readStore(domain),
    readSnapshots(domain),
  ]);
  const syncedAt = new Date().toISOString();
  const domainSources = getSourcesByDomain(domain);

  const existingById = new Map<string, UpdateItem>(store.updates.map((u) => [u.id, u]));
  const existingRumorByUrl = new Map<string, UpdateItem>();
  for (const item of store.updates) {
    if (item.track !== "rumor") continue;
    for (const src of ensureCorroboratingSources(item)) {
      const key = canonicalizeUrl(src.url);
      if (key && !existingRumorByUrl.has(key)) {
        existingRumorByUrl.set(key, item);
      }
    }
    const primaryKey = canonicalizeUrl(item.url);
    if (primaryKey && !existingRumorByUrl.has(primaryKey)) {
      existingRumorByUrl.set(primaryKey, item);
    }
  }

  const nowMs = Date.parse(syncedAt);
  const targetSources = domainSources.filter(
    (s) =>
      s.enabled &&
      (track === "all" || s.track === track) &&
      isSourceDue(s, snapshots[s.id], nowMs)
  );

  const settled = await mapWithConcurrency(
    targetSources,
    concurrency,
    async (source) => {
      const perSourceLimit =
        limitPerSource ?? (source.track === "official" ? officialLimit : rumorLimit);
      const startedAt = Date.now();
      const output = await collectWithRetry(
        source,
        snapshots[source.id],
        perSourceLimit,
        maxRetries,
        retryDelayMs
      );
      return { source, output, durationMs: Date.now() - startedAt };
    }
  );

  const reportBySourceId = new Map<string, SyncSourceReport>(
    store.syncLogs.map((log) => [log.sourceId, log])
  );
  const newOfficial: Array<{ source: SourceConfig; candidate: RawCandidate }> = [];
  const newRumors: Array<{ source: SourceConfig; candidate: RawCandidate }> = [];
  const queuedRumorByUrl = new Map<string, { source: SourceConfig; candidate: RawCandidate }>();
  const pendingUrlMerges: Array<{ targetId: string; source: CorroboratingSource }> = [];
  const currentReports: SyncSourceReport[] = [];
  let mergedDuplicatesCount = 0;

  for (let i = 0; i < targetSources.length; i++) {
    const source = targetSources[i];
    const result = settled[i];

    if (result.status === "fulfilled") {
      const { output, durationMs } = result.value;
      snapshots[source.id] = output.nextSnapshot;

      let sourceNewCount = 0;
      for (const candidate of output.candidates) {
        if (existingById.has(candidate.externalId)) continue;

        if (source.track === "official") {
          newOfficial.push({ source, candidate });
          sourceNewCount++;
          continue;
        }

        // Stage 1: Canonical URL deduplication against stored rumors and current batch
        const canonical = canonicalizeUrl(candidate.url);
        const existingTarget = canonical ? existingRumorByUrl.get(canonical) : undefined;
        if (existingTarget) {
          const added = mergeCorroboratingSource(existingTarget, {
            sourceId: source.id,
            sourceName: source.name,
            title: candidate.title,
            url: candidate.url,
            publishedAt: candidate.publishedAt,
          });
          if (added) mergedDuplicatesCount++;
          continue;
        }

        const queuedTarget = canonical ? queuedRumorByUrl.get(canonical) : undefined;
        if (queuedTarget) {
          pendingUrlMerges.push({
            targetId: queuedTarget.candidate.externalId,
            source: {
              sourceId: source.id,
              sourceName: source.name,
              title: candidate.title,
              url: candidate.url,
              publishedAt: candidate.publishedAt,
            },
          });
          mergedDuplicatesCount++;
          continue;
        }

        if (canonical) {
          queuedRumorByUrl.set(canonical, { source, candidate });
        }
        newRumors.push({ source, candidate });
        sourceNewCount++;
      }

      const report: SyncSourceReport = {
        sourceId: source.id,
        sourceName: source.name,
        vendor: source.vendor,
        type: source.type,
        domain,
        track: source.track,
        status: "ok",
        fetchedCount: output.fetchedCount,
        newCount: sourceNewCount,
        durationMs,
        lastSuccessAt: output.nextSnapshot.lastSuccessAt,
      };
      reportBySourceId.set(source.id, report);
      currentReports.push(report);
    } else {
      const errorMessage =
        result.reason instanceof Error ? result.reason.message : String(result.reason);
      const prev = snapshots[source.id];
      snapshots[source.id] = {
        sourceId: source.id,
        lastCheckedAt: syncedAt,
        lastSuccessAt: prev?.lastSuccessAt,
        lastHash: prev?.lastHash,
        seenIds: source.type === "openrouter_models" ? (prev?.seenIds ?? []) : [],
        lastError: errorMessage,
        ...(prev?.etag ? { etag: prev.etag } : {}),
        ...(prev?.lastModified ? { lastModified: prev.lastModified } : {}),
      };
      const report: SyncSourceReport = {
        sourceId: source.id,
        sourceName: source.name,
        vendor: source.vendor,
        type: source.type,
        domain,
        track: source.track,
        status: "error",
        fetchedCount: 0,
        newCount: 0,
        ...(prev?.lastSuccessAt ? { lastSuccessAt: prev.lastSuccessAt } : {}),
        error: errorMessage,
      };
      reportBySourceId.set(source.id, report);
      currentReports.push(report);
    }
  }

  let totalNew = 0;
  const newItemIds = new Set<string>();

  for (const { source, candidate } of newOfficial) {
    const item = buildOfficialItem(source, candidate);
    existingById.set(item.id, item);
    newItemIds.add(item.id);
    totalNew++;
  }

  // Sort newest rumors first so LLM quota prioritizes the freshest signals.
  newRumors.sort(
    (a, b) =>
      new Date(b.candidate.publishedAt).getTime() - new Date(a.candidate.publishedAt).getTime()
  );

  const evaluatorInfo = await getRumorEvaluatorInfo();
  // Persisted so the Worker runtime can display the evaluator summary from
  // KV without holding any LLM provider secrets.
  store.evaluator = evaluatorInfo;
  const canUseLlm = useLlm && evaluatorInfo.mode !== "rule";

  const llmBudgetItems = newRumors.slice(0, maxLlmRumors);
  const overflowRumorItems = newRumors.slice(maxLlmRumors);

  // Gather older rule-evaluated rumors upfront so new + upgrade items share one
  // evaluateRumorBatch run (fewer OpenRouter requests and shared RPM pacing/circuit breaker).
  const remainingBudget = Math.max(0, maxLlmRumors - llmBudgetItems.length);
  const upgradeEntries: Array<{ source: SourceConfig; candidate: RawCandidate }> = [];
  const upgradeIds = new Set<string>();
  const priorById = new Map<string, UpdateItem>();
  const upgradeIdByUrl = new Map<string, string>();

  if (canUseLlm && remainingBudget > 0 && (track === "all" || track === "rumor")) {
    const sourceMap = new Map(domainSources.map((s) => [s.id, s]));
    const upgradeLimit = Math.min(MAX_UPGRADE_RUMORS_PER_SYNC, remainingBudget);
    const toUpgrade = Array.from(existingById.values())
      .filter((u) => u.track === "rumor" && u.evaluatedBy === "rule")
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, upgradeLimit);

    for (const item of toUpgrade) {
      const src = sourceMap.get(item.sourceId);
      if (!src) continue;
      upgradeIds.add(item.id);
      priorById.set(item.id, item);
      upgradeIdByUrl.set(item.url, item.id);
      upgradeEntries.push({
        source: src,
        candidate: {
          externalId: item.id,
          title: item.title,
          url: item.url,
          publishedAt: item.publishedAt,
          rawText: [item.headline, ...item.summary, item.rumor?.evidenceSummary ?? ""]
            .filter(Boolean)
            .join("\n"),
          contentHash: item.id,
        },
      });
    }
  }

  const recentRumorsContext = buildRecentRumorContext(existingById.values(), upgradeIds);

  // Stage 2: LLM synthesis + semantic cross-source clustering (unified new + upgrade batch)
  const primaryEval = await evaluateRumorBatch(
    [...llmBudgetItems, ...upgradeEntries],
    canUseLlm,
    recentRumorsContext,
    domain
  );
  const overflowEval = await evaluateRumorBatch(overflowRumorItems, false, [], domain);

  for (const item of primaryEval.items) {
    if (upgradeIds.has(item.id)) {
      const prior = priorById.get(item.id);
      if (prior?.corroboratingSources && prior.corroboratingSources.length > 1) {
        item.corroboratingSources = prior.corroboratingSources;
        if (item.rumor) {
          item.rumor.evidenceBasis = "multiple_reports";
        }
      }
      existingById.set(item.id, item);
      newItemIds.add(item.id);
    } else {
      existingById.set(item.id, item);
      newItemIds.add(item.id);
      totalNew++;
    }
  }

  for (const item of overflowEval.items) {
    existingById.set(item.id, item);
    newItemIds.add(item.id);
    totalNew++;
  }

  for (const merge of pendingUrlMerges) {
    const target = existingById.get(merge.targetId);
    if (target) {
      mergeCorroboratingSource(target, merge.source);
    }
  }

  for (const merge of primaryEval.merges) {
    const target = existingById.get(merge.targetId);
    if (target) {
      const added = mergeCorroboratingSource(
        target,
        merge.source,
        merge.updatedRumor,
        merge.updatedSummary
      );
      const upgradedDuplicateId = upgradeIdByUrl.get(merge.source.url);
      if (upgradedDuplicateId && upgradedDuplicateId !== target.id) {
        existingById.delete(upgradedDuplicateId);
        mergedDuplicatesCount++;
      } else if (added) {
        mergedDuplicatesCount++;
      }
    }
  }

  const rumorsEvaluatedCount = primaryEval.llmEvaluatedCount;
  const rumorModel = primaryEval.modelUsed;

  const allItems = Array.from(existingById.values())
    .map((item) => normalizeStoredOfficialItem(item))
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  const officialUpdates = selectOfficialItemsForStorage(
    allItems.filter((u) => u.track === "official"),
    MAX_OFFICIAL_ITEMS
  );
  const rumorUpdates = allItems.filter((u) => u.track === "rumor").slice(0, MAX_RUMOR_ITEMS);

  store.lastSyncedAt = syncedAt;
  store.updates = [...officialUpdates, ...rumorUpdates].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );
  store.syncLogs = domainSources.map((s) => reportBySourceId.get(s.id)).filter(
    (r): r is SyncSourceReport => Boolean(r)
  );

  // Korean translation post-process for items generated in this run. Existing
  // items are never backfilled; failures leave items English-only, which the
  // UI falls back to per field.
  try {
    const translationTargets = store.updates
      .filter((item) => newItemIds.has(item.id) && !item.translations?.ko)
      .slice(0, Math.max(0, maxTranslations));
    if (translationTargets.length > 0) {
      const translated = await translateBatch(translationTargets, {
        maxItems: maxTranslations,
      });
      for (const item of translationTargets) {
        const ko = translated.get(item.id);
        if (ko) item.translations = { ko };
      }
    }
  } catch {
    // Keep the English items; translation is best-effort.
  }

  const openRouterSourceIds = new Set(
    domainSources.filter((s) => s.type === "openrouter_models").map((s) => s.id)
  );
  for (const [sourceId, snap] of Object.entries(snapshots)) {
    if (!openRouterSourceIds.has(sourceId) && snap.seenIds.length > 0) {
      snapshots[sourceId] = { ...snap, seenIds: [] };
    }
  }

  await writeSnapshots(snapshots, domain);
  await writeStore(store, domain);

  const totalFetched = currentReports.reduce((acc, r) => acc + r.fetchedCount, 0);
  return {
    syncedAt,
    totalFetched,
    totalNew,
    rumorsEvaluatedCount,
    mergedDuplicatesCount,
    rumorModel,
    reports: currentReports,
  };
}
