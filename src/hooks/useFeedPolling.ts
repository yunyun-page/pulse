"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  computeQueryEtag,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  parseUpdatesApiQuery,
  type FeedCounts,
} from "@/lib/feedQuery";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/config";
import type {
  ClientUpdateItem,
  Domain,
  EvaluatorInfo,
  LocalizedFieldLangs,
} from "@/lib/types";

export type { EvaluatorInfo };

export type PollStatus = "fresh" | "refreshing" | "error";

const POLL_INTERVAL_MS = 5 * 60 * 1000;
const VISIBILITY_THROTTLE_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

export interface UpdatesResponse {
  updates?: ClientUpdateItem[];
  total?: number;
  hasMore?: boolean;
  counts?: FeedCounts;
  rumorVendors?: string[];
  lastSyncedAt?: string | null;
  evaluator?: EvaluatorInfo;
  buildId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function parseCounts(raw: unknown): FeedCounts | undefined {
  if (!isRecord(raw)) return undefined;
  if (
    !isNonNegativeInt(raw.officialStableCount) ||
    !isNonNegativeInt(raw.officialTotalCount) ||
    !isNonNegativeInt(raw.hiddenPrereleaseCount) ||
    !isNonNegativeInt(raw.rumorCount)
  ) {
    return undefined;
  }
  return {
    officialStableCount: raw.officialStableCount,
    officialTotalCount: raw.officialTotalCount,
    hiddenPrereleaseCount: raw.hiddenPrereleaseCount,
    rumorCount: raw.rumorCount,
  };
}

const FIELD_LANG_KEYS: readonly (keyof LocalizedFieldLangs)[] = [
  "title",
  "headline",
  "summary",
  "devImpact",
  "claim",
  "impact",
  "evidenceSummary",
  "caveat",
];

function parseFieldLangs(raw: unknown): LocalizedFieldLangs | undefined {
  if (!isRecord(raw)) return undefined;
  const parsed: LocalizedFieldLangs = {};
  for (const key of FIELD_LANG_KEYS) {
    if (raw[key] === "en") {
      parsed[key] = "en";
    }
  }
  return Object.keys(parsed).length > 0 ? parsed : undefined;
}

/**
 * Runtime guard for the poll payload. The server is the usual source, but a
 * malformed body must not crash card rendering (`audiences.includes`,
 * `summary.map`, …): items keep their fields with audiences/summary coerced
 * to string arrays, and unusable entries are dropped.
 */
export function parseUpdatesResponse(raw: unknown): UpdatesResponse | null {
  if (!isRecord(raw)) return null;

  const result: UpdatesResponse = {};
  if (Array.isArray(raw.updates)) {
    result.updates = raw.updates.flatMap((item) => {
      if (!isRecord(item)) return [];
      if (
        typeof item.id !== "string" ||
        typeof item.vendor !== "string" ||
        (item.track !== "official" && item.track !== "rumor")
      ) {
        return [];
      }
      const { translations: _translations, fieldLangs: rawFieldLangs, ...rest } = item;
      const typed = rest as unknown as ClientUpdateItem;
      const fieldLangs = parseFieldLangs(rawFieldLangs);
      return [
        {
          ...typed,
          audiences: stringArray(item.audiences) as ClientUpdateItem["audiences"],
          summary: stringArray(item.summary),
          ...(fieldLangs ? { fieldLangs } : {}),
        },
      ];
    });
  }
  if (isNonNegativeInt(raw.total)) {
    result.total = raw.total;
  }
  if (typeof raw.hasMore === "boolean") {
    result.hasMore = raw.hasMore;
  }
  const parsedCounts = parseCounts(raw.counts);
  if (parsedCounts) {
    result.counts = parsedCounts;
  }
  if (Array.isArray(raw.rumorVendors)) {
    result.rumorVendors = stringArray(raw.rumorVendors);
  }
  if (typeof raw.lastSyncedAt === "string" || raw.lastSyncedAt === null) {
    result.lastSyncedAt = raw.lastSyncedAt;
  }
  if (
    isRecord(raw.evaluator) &&
    (raw.evaluator.mode === "openrouter" ||
      raw.evaluator.mode === "gemini" ||
      raw.evaluator.mode === "rule") &&
    typeof raw.evaluator.model === "string"
  ) {
    result.evaluator = {
      mode: raw.evaluator.mode,
      model: raw.evaluator.model,
    };
  }
  if (typeof raw.buildId === "string") result.buildId = raw.buildId;
  return result;
}

export interface UseFeedPollingArgs {
  /** Canonical query string for the active filter slice (without offset/limit). */
  activeQueryKey: string;
  /** Initial SSR canonical query string (used to seed the SSR ETag). */
  initialQueryKey?: string;
  /** Initial SSR ETag matching `offset=0&limit=DEFAULT_PAGE_SIZE`. */
  initialEtag?: string;
  /** Number of items currently loaded in the active slice (used to size the poll window). */
  loadedCount: number;
  initialLastSyncedAt: string | null;
  initialEvaluator: EvaluatorInfo;
  initialBuildId: string;
  /** When true, automatic interval and visibility polling are paused (manual refresh still works). */
  paused?: boolean;
  /** Invoked when a poll returns updated data for the active slice. */
  onPollData?: (data: UpdatesResponse, polledQueryKey: string) => void;
}

export interface RecordResponseMetaArgs {
  queryKey: string;
  offset: number;
  limit: number;
  etag?: string | null;
  data: UpdatesResponse;
}

export interface UseFeedPollingResult {
  lastSyncedAt: string | null;
  evaluator: EvaluatorInfo;
  availableBuildId: string | null;
  pollStatus: PollStatus;
  /** Epoch ms of the last successful poll (including 304s), null before the first. */
  lastCheckedAt: number | null;
  refreshFromServer: () => Promise<void>;
  recordResponseMetadata: (args: RecordResponseMetaArgs) => void;
}

interface CleanQueryVersion {
  lastSyncedAt: string | null;
  buildId: string;
}

function buildPollUrl(queryKey: string, limit: number): string {
  const params = new URLSearchParams(queryKey);
  params.set("offset", "0");
  params.set("limit", String(limit));
  return `/api/updates?${params.toString()}`;
}

export async function deriveExpandedPollEtag(args: {
  queryKey: string;
  limit: number;
  lastSyncedAt: string | null;
  buildId: string;
}): Promise<string | undefined> {
  if (
    typeof crypto === "undefined" ||
    typeof crypto?.subtle?.digest !== "function"
  ) {
    return undefined;
  }
  const params = new URLSearchParams(args.queryKey);
  params.set("offset", "0");
  params.set("limit", String(args.limit));

  const rawDomain = params.get("domain");
  const domain: Domain =
    rawDomain === "hardware" || rawDomain === "compute" ? "hardware" : "ai";
  const rawLocale = params.get("locale");
  const locale: Locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const query = parseUpdatesApiQuery(params);

  try {
    return await computeQueryEtag({
      domain,
      lastSyncedAt: args.lastSyncedAt,
      query,
      locale,
      buildId: args.buildId,
    });
  } catch {
    return undefined;
  }
}

/**
 * Polls `/api/updates` on an interval and on visibility regain for only the
 * active filter query and current loaded window (`offset=0`, `limit=loadedCount`).
 *
 * Status machine: fresh → refreshing → fresh | error. Failures keep the last
 * loaded data on screen and surface `error` instead of failing silently, so
 * the header can distinguish stale data from a healthy refresh. Conditional
 * requests use the server ETag per request URL; a 304 or an unchanged
 * `lastSyncedAt` skips state updates so memoized cards are not needlessly
 * re-rendered.
 */
export function useFeedPolling({
  activeQueryKey,
  initialQueryKey,
  initialEtag,
  loadedCount,
  initialLastSyncedAt,
  initialEvaluator,
  initialBuildId,
  paused = false,
  onPollData,
}: UseFeedPollingArgs): UseFeedPollingResult {
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    initialLastSyncedAt
  );
  const [evaluator, setEvaluator] = useState<EvaluatorInfo>(initialEvaluator);
  const [availableBuildId, setAvailableBuildId] = useState<string | null>(null);
  const [pollStatus, setPollStatus] = useState<PollStatus>("fresh");
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const isPollingRef = useRef(false);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const activeRequestModeRef = useRef<"auto" | "manual" | null>(null);
  const pauseAbortedControllerRef = useRef<AbortController | null>(null);
  const etagByUrlRef = useRef<Map<string, string> | null>(null);
  const queryVersionRef = useRef<Map<string, CleanQueryVersion | null> | null>(
    null
  );
  if (etagByUrlRef.current === null) {
    const initialMap = new Map<string, string>();
    const seedQueryKey = initialQueryKey ?? activeQueryKey;
    if (initialEtag) {
      initialMap.set(buildPollUrl(seedQueryKey, DEFAULT_PAGE_SIZE), initialEtag);
    }
    etagByUrlRef.current = initialMap;
  }
  if (queryVersionRef.current === null) {
    const versionMap = new Map<string, CleanQueryVersion | null>();
    versionMap.set(initialQueryKey ?? activeQueryKey, {
      lastSyncedAt: initialLastSyncedAt,
      buildId: initialBuildId,
    });
    queryVersionRef.current = versionMap;
  }
  const lastSyncedAtRef = useRef<string | null>(initialLastSyncedAt);
  const lastFetchedAtRef = useRef<number>(Date.now());
  const onPollDataRef = useRef(onPollData);
  onPollDataRef.current = onPollData;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const recordResponseMetadata = useCallback(
    ({ queryKey, offset, limit, etag, data }: RecordResponseMetaArgs) => {
      const etagMap = etagByUrlRef.current!;
      const versionMap = queryVersionRef.current!;
      const buildChanged = Boolean(
        data.buildId && initialBuildId && data.buildId !== initialBuildId
      );

      if (offset === 0) {
        if (etag) {
          etagMap.set(buildPollUrl(queryKey, limit), etag);
        }
        if (buildChanged) {
          versionMap.set(queryKey, null);
        } else {
          versionMap.set(queryKey, {
            lastSyncedAt:
              data.lastSyncedAt !== undefined
                ? data.lastSyncedAt
                : lastSyncedAtRef.current,
            buildId: data.buildId ?? initialBuildId,
          });
        }
      } else {
        const prevVersion = versionMap.get(queryKey);
        const sameSync =
          prevVersion !== undefined &&
          prevVersion !== null &&
          data.lastSyncedAt !== undefined &&
          data.lastSyncedAt === prevVersion.lastSyncedAt;
        const sameBuild =
          prevVersion !== undefined &&
          prevVersion !== null &&
          !buildChanged &&
          (data.buildId === undefined || data.buildId === prevVersion.buildId);
        if (!sameSync || !sameBuild) {
          versionMap.set(queryKey, null);
        }
      }

      if (!mountedRef.current) return;
      if (buildChanged && data.buildId) {
        setAvailableBuildId(data.buildId);
      }
      if (
        data.lastSyncedAt !== undefined &&
        data.lastSyncedAt !== lastSyncedAtRef.current
      ) {
        lastSyncedAtRef.current = data.lastSyncedAt;
        setLastSyncedAt(data.lastSyncedAt);
        if (data.evaluator) setEvaluator(data.evaluator);
      }
    },
    [initialBuildId]
  );

  const executeRefresh = useCallback(
    async (mode: "auto" | "manual") => {
      if (isPollingRef.current) return;
      isPollingRef.current = true;
      activeRequestModeRef.current = mode;
      const controller = new AbortController();
      abortRef.current = controller;
      const timeoutId = window.setTimeout(
        () => controller.abort(),
        REQUEST_TIMEOUT_MS
      );
      setPollStatus("refreshing");
      try {
        const etagMap = etagByUrlRef.current!;
        const versionMap = queryVersionRef.current!;
        const pollLimit = Math.min(
          MAX_PAGE_SIZE,
          Math.max(DEFAULT_PAGE_SIZE, loadedCount)
        );
        const url = buildPollUrl(activeQueryKey, pollLimit);
        let cachedEtag = etagMap.get(url);
        if (!cachedEtag && pollLimit > DEFAULT_PAGE_SIZE) {
          const cleanVersion = versionMap.get(activeQueryKey);
          if (
            cleanVersion &&
            cleanVersion.lastSyncedAt === lastSyncedAtRef.current &&
            cleanVersion.buildId === initialBuildId
          ) {
            cachedEtag = await deriveExpandedPollEtag({
              queryKey: activeQueryKey,
              limit: pollLimit,
              lastSyncedAt: cleanVersion.lastSyncedAt,
              buildId: cleanVersion.buildId,
            });
            if (cachedEtag) {
              etagMap.set(url, cachedEtag);
            }
          }
        }
        const res = await fetch(url, {
          cache: "no-cache",
          headers: cachedEtag ? { "If-None-Match": cachedEtag } : undefined,
          signal: controller.signal,
        });

        if (pauseAbortedControllerRef.current === controller) {
          if (mountedRef.current) setPollStatus("fresh");
          return;
        }

        if (res.status === 304) {
          if (mountedRef.current) {
            const now = Date.now();
            lastFetchedAtRef.current = now;
            setLastCheckedAt(now);
            setPollStatus("fresh");
          }
          return;
        }
        if (!res.ok) {
          throw new Error(`Poll failed: ${res.status}`);
        }

        const nextEtag = res.headers.get("ETag");
        if (nextEtag) {
          etagMap.set(url, nextEtag);
        }
        const data = parseUpdatesResponse(await res.json());
        if (pauseAbortedControllerRef.current === controller) {
          if (mountedRef.current) setPollStatus("fresh");
          return;
        }
        if (!data) throw new Error("Poll failed: malformed response");

        const buildChanged = Boolean(
          data.buildId && initialBuildId && data.buildId !== initialBuildId
        );
        const unchanged =
          data.lastSyncedAt !== undefined &&
          data.lastSyncedAt === lastSyncedAtRef.current &&
          !buildChanged;
        if (!unchanged && mountedRef.current) {
          if (data.lastSyncedAt !== undefined) {
            lastSyncedAtRef.current = data.lastSyncedAt;
            setLastSyncedAt(data.lastSyncedAt);
          }
          if (data.evaluator) setEvaluator(data.evaluator);
          onPollDataRef.current?.(data, activeQueryKey);
        }
        if (buildChanged && data.buildId) {
          versionMap.set(activeQueryKey, null);
          if (mountedRef.current) setAvailableBuildId(data.buildId);
        } else {
          versionMap.set(activeQueryKey, {
            lastSyncedAt:
              data.lastSyncedAt !== undefined
                ? data.lastSyncedAt
                : lastSyncedAtRef.current,
            buildId: data.buildId ?? initialBuildId,
          });
        }

        if (mountedRef.current) {
          const now = Date.now();
          lastFetchedAtRef.current = now;
          setLastCheckedAt(now);
          setPollStatus("fresh");
        }
      } catch {
        if (!mountedRef.current) return;
        if (pauseAbortedControllerRef.current === controller) {
          setPollStatus("fresh");
        } else {
          setPollStatus("error");
        }
      } finally {
        window.clearTimeout(timeoutId);
        isPollingRef.current = false;
        if (abortRef.current === controller) {
          abortRef.current = null;
          activeRequestModeRef.current = null;
        }
        if (pauseAbortedControllerRef.current === controller) {
          pauseAbortedControllerRef.current = null;
        }
      }
    },
    [activeQueryKey, loadedCount, initialBuildId]
  );

  const refreshFromServer = useCallback(
    () => executeRefresh("manual"),
    [executeRefresh]
  );

  useEffect(() => {
    if (paused) {
      if (abortRef.current && activeRequestModeRef.current === "auto") {
        pauseAbortedControllerRef.current = abortRef.current;
        abortRef.current.abort();
      }
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void executeRefresh("auto");
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchedAtRef.current >= VISIBILITY_THROTTLE_MS
      ) {
        void executeRefresh("auto");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [paused, executeRefresh]);

  return {
    lastSyncedAt,
    evaluator,
    availableBuildId,
    pollStatus,
    lastCheckedAt,
    refreshFromServer,
    recordResponseMetadata,
  };
}
