"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type FeedCounts,
} from "@/lib/feedQuery";
import type {
  ClientUpdateItem,
  EvaluatorInfo,
  LocalizedFields,
  SyncSourceReport,
  UpdateItem,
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
  syncLogs?: SyncSourceReport[];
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

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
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

/** Keep only usable Korean translation fields; drop the bundle when empty. */
function parseKoTranslations(
  raw: unknown
): ClientUpdateItem["translations"] | undefined {
  if (!isRecord(raw)) return undefined;
  const ko: LocalizedFields = {};
  for (const key of [
    "title",
    "headline",
    "devImpact",
    "claim",
    "impact",
    "evidenceSummary",
    "caveat",
  ] as const) {
    const value = optionalString(raw[key]);
    if (value !== undefined) ko[key] = value;
  }
  const summary = stringArray(raw.summary).filter((line) => line.trim());
  if (summary.length > 0) ko.summary = summary;
  return Object.keys(ko).length > 0 ? { ko } : undefined;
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
      const typed = item as unknown as ClientUpdateItem;
      return [
        {
          ...typed,
          audiences: stringArray(item.audiences) as ClientUpdateItem["audiences"],
          summary: stringArray(item.summary),
          translations: parseKoTranslations(
            isRecord(item.translations) ? item.translations.ko : undefined
          ),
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
  if (Array.isArray(raw.syncLogs)) {
    result.syncLogs = raw.syncLogs.filter(
      (log): log is SyncSourceReport =>
        isRecord(log) && typeof log.sourceId === "string"
    );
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
  /** Number of items currently loaded in the active slice (used to size the poll window). */
  loadedCount: number;
  initialLastSyncedAt: string | null;
  initialSyncLogs: SyncSourceReport[];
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
  syncLogs: SyncSourceReport[];
  evaluator: EvaluatorInfo;
  availableBuildId: string | null;
  pollStatus: PollStatus;
  /** Epoch ms of the last successful poll (including 304s), null before the first. */
  lastCheckedAt: number | null;
  refreshFromServer: () => Promise<void>;
  recordResponseMetadata: (args: RecordResponseMetaArgs) => void;
}

function buildPollUrl(queryKey: string, limit: number): string {
  const params = new URLSearchParams(queryKey);
  params.set("offset", "0");
  params.set("limit", String(limit));
  return `/api/updates?${params.toString()}`;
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
  loadedCount,
  initialLastSyncedAt,
  initialSyncLogs,
  initialEvaluator,
  initialBuildId,
  paused = false,
  onPollData,
}: UseFeedPollingArgs): UseFeedPollingResult {
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    initialLastSyncedAt
  );
  const [syncLogs, setSyncLogs] = useState<SyncSourceReport[]>(initialSyncLogs);
  const [evaluator, setEvaluator] = useState<EvaluatorInfo>(initialEvaluator);
  const [availableBuildId, setAvailableBuildId] = useState<string | null>(null);
  const [pollStatus, setPollStatus] = useState<PollStatus>("fresh");
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const isPollingRef = useRef(false);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const activeRequestModeRef = useRef<"auto" | "manual" | null>(null);
  const pauseAbortedControllerRef = useRef<AbortController | null>(null);
  const etagByUrlRef = useRef<Map<string, string>>(new Map());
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
      if (offset === 0 && etag) {
        etagByUrlRef.current.set(buildPollUrl(queryKey, limit), etag);
      }
      if (!mountedRef.current) return;
      if (data.buildId && initialBuildId && data.buildId !== initialBuildId) {
        setAvailableBuildId(data.buildId);
      }
      if (
        data.lastSyncedAt !== undefined &&
        data.lastSyncedAt !== lastSyncedAtRef.current
      ) {
        lastSyncedAtRef.current = data.lastSyncedAt;
        setLastSyncedAt(data.lastSyncedAt);
        if (Array.isArray(data.syncLogs)) setSyncLogs(data.syncLogs);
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
        const pollLimit = Math.min(
          MAX_PAGE_SIZE,
          Math.max(DEFAULT_PAGE_SIZE, loadedCount)
        );
        const url = buildPollUrl(activeQueryKey, pollLimit);
        const cachedEtag = etagByUrlRef.current.get(url);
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
          etagByUrlRef.current.set(url, nextEtag);
        }
        const data = parseUpdatesResponse(await res.json());
        if (pauseAbortedControllerRef.current === controller) {
          if (mountedRef.current) setPollStatus("fresh");
          return;
        }
        if (!data) throw new Error("Poll failed: malformed response");

        const unchanged =
          data.lastSyncedAt !== undefined &&
          data.lastSyncedAt === lastSyncedAtRef.current &&
          (!data.buildId || !initialBuildId || data.buildId === initialBuildId);
        if (!unchanged && mountedRef.current) {
          if (Array.isArray(data.syncLogs)) setSyncLogs(data.syncLogs);
          if (data.lastSyncedAt !== undefined) {
            lastSyncedAtRef.current = data.lastSyncedAt;
            setLastSyncedAt(data.lastSyncedAt);
          }
          if (data.evaluator) setEvaluator(data.evaluator);
          onPollDataRef.current?.(data, activeQueryKey);
        }
        if (data.buildId && initialBuildId && data.buildId !== initialBuildId) {
          if (mountedRef.current) setAvailableBuildId(data.buildId);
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
    syncLogs,
    evaluator,
    availableBuildId,
    pollStatus,
    lastCheckedAt,
    refreshFromServer,
    recordResponseMetadata,
  };
}
