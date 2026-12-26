import type { Domain, SourceConfig, SyncSourceReport } from "./types";

/**
 * Client-side loader and cache for `GET /api/sources?domain=<domain>`.
 *
 * Intentionally never imports `./sources` so the full source catalog stays out
 * of client JS bundles.
 */

export interface SourceWithReport extends SourceConfig {
  lastReport: SyncSourceReport | null;
}

export interface SourcesApiResponse {
  domain: Domain;
  lastSyncedAt: string | null;
  sources: SourceWithReport[];
}

export interface SourcesSummary {
  officialSources: SourceWithReport[];
  rumorSources: SourceWithReport[];
  okSourceCount: number;
  hasSyncRuns: boolean;
}

interface CachedSourcesEntry {
  requestedSyncedAt: string | null;
  responseSyncedAt: string | null;
  etag: string | null;
  sources: SourceWithReport[];
}

const VALID_SOURCE_TYPES = new Set<string>([
  "rss",
  "atom",
  "openrouter_models",
  "html_changelog",
  "hn_algolia",
  "hf_daily_papers",
]);

const cacheByDomain = new Map<Domain, CachedSourcesEntry>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseReport(raw: unknown): SyncSourceReport | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.sourceId !== "string" ||
    (raw.status !== "ok" && raw.status !== "error") ||
    typeof raw.fetchedCount !== "number"
  ) {
    return null;
  }
  return raw as unknown as SyncSourceReport;
}

export function parseSourcesResponse(raw: unknown): SourcesApiResponse | null {
  if (!isRecord(raw)) return null;
  if (raw.domain !== "ai" && raw.domain !== "hardware") return null;
  if (typeof raw.lastSyncedAt !== "string" && raw.lastSyncedAt !== null) {
    return null;
  }
  if (!Array.isArray(raw.sources)) return null;

  const sources: SourceWithReport[] = [];
  for (const item of raw.sources) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== "string" ||
      typeof item.name !== "string" ||
      typeof item.vendor !== "string" ||
      typeof item.url !== "string" ||
      typeof item.type !== "string" ||
      !VALID_SOURCE_TYPES.has(item.type) ||
      (item.track !== "official" && item.track !== "rumor")
    ) {
      continue;
    }
    const typed = item as unknown as SourceConfig;
    sources.push({
      ...typed,
      lastReport: parseReport(item.lastReport),
    });
  }

  return {
    domain: raw.domain,
    lastSyncedAt: raw.lastSyncedAt,
    sources,
  };
}

function isCacheFresh(
  entry: CachedSourcesEntry | undefined,
  lastSyncedAt: string | null
): boolean {
  if (!entry) return false;
  return (
    entry.requestedSyncedAt === lastSyncedAt ||
    (lastSyncedAt !== null && entry.responseSyncedAt === lastSyncedAt)
  );
}

/**
 * Returns cached sources for `(domain, lastSyncedAt)` when already fresh,
 * allowing `SourcesModal` to render synchronously on reopen without a loading flash.
 */
export function getCachedSources(
  domain: Domain,
  lastSyncedAt: string | null
): SourceWithReport[] | null {
  const entry = cacheByDomain.get(domain);
  return entry && isCacheFresh(entry, lastSyncedAt) ? entry.sources : null;
}

export interface FetchDomainSourcesArgs {
  domain: Domain;
  lastSyncedAt: string | null;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

/**
 * Fetches `GET /api/sources?domain=<domain>` with client caching keyed by
 * `(domain, lastSyncedAt)` and conditional `If-None-Match` 304 revalidation.
 */
export async function fetchDomainSources({
  domain,
  lastSyncedAt,
  signal,
  fetchImpl = fetch,
}: FetchDomainSourcesArgs): Promise<SourceWithReport[]> {
  const cached = cacheByDomain.get(domain);
  if (cached && isCacheFresh(cached, lastSyncedAt)) {
    return cached.sources;
  }

  const headers = cached?.etag ? { "If-None-Match": cached.etag } : undefined;
  const res = await fetchImpl(
    `/api/sources?domain=${encodeURIComponent(domain)}`,
    {
      cache: "no-cache",
      headers,
      signal,
    }
  );

  if (res.status === 304 && cached) {
    const nextEtag = res.headers.get("ETag") ?? cached.etag;
    cacheByDomain.set(domain, {
      requestedSyncedAt: lastSyncedAt,
      responseSyncedAt: cached.responseSyncedAt,
      etag: nextEtag,
      sources: cached.sources,
    });
    return cached.sources;
  }

  if (!res.ok) {
    throw new Error(`Sources request failed: ${res.status}`);
  }

  const parsed = parseSourcesResponse(await res.json());
  if (!parsed) {
    throw new Error("Sources request returned malformed response");
  }

  cacheByDomain.set(domain, {
    requestedSyncedAt: lastSyncedAt,
    responseSyncedAt: parsed.lastSyncedAt,
    etag: res.headers.get("ETag") ?? null,
    sources: parsed.sources,
  });

  return parsed.sources;
}

/**
 * Derives modal groupings and sync health counts from `/api/sources` items.
 */
export function summarizeSources(
  sources: readonly SourceWithReport[]
): SourcesSummary {
  const officialSources: SourceWithReport[] = [];
  const rumorSources: SourceWithReport[] = [];
  let okSourceCount = 0;
  let hasSyncRuns = false;

  for (const src of sources) {
    if (src.track === "official") {
      officialSources.push(src);
    } else {
      rumorSources.push(src);
    }
    if (src.lastReport !== null) {
      hasSyncRuns = true;
      if (src.lastReport.status === "ok") {
        okSourceCount += 1;
      }
    }
  }

  return {
    officialSources,
    rumorSources,
    okSourceCount,
    hasSyncRuns,
  };
}

/** Clears the in-memory client cache (for unit tests). */
export function clearSourcesClientCache(): void {
  cacheByDomain.clear();
}
