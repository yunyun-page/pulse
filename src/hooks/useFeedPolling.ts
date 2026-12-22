"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/config";
import type {
  ClientUpdateItem,
  Domain,
  EvaluatorInfo,
  LocalizedFields,
  SyncSourceReport,
} from "@/lib/types";

export type { EvaluatorInfo };

export type PollStatus = "fresh" | "refreshing" | "error";

const POLL_INTERVAL_MS = 5 * 60 * 1000;
const VISIBILITY_THROTTLE_MS = 30 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

interface UpdatesResponse {
  updates?: ClientUpdateItem[];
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
  domain: Domain;
  locale?: Locale;
  /** When set, only this vendor's items are requested from the API. */
  vendorScope?: string;
  initialUpdates: ClientUpdateItem[];
  initialLastSyncedAt: string | null;
  initialSyncLogs: SyncSourceReport[];
  initialEvaluator: EvaluatorInfo;
  initialBuildId: string;
}

export interface UseFeedPollingResult {
  updates: ClientUpdateItem[];
  lastSyncedAt: string | null;
  syncLogs: SyncSourceReport[];
  evaluator: EvaluatorInfo;
  availableBuildId: string | null;
  pollStatus: PollStatus;
  /** Epoch ms of the last successful poll (including 304s), null before the first. */
  lastCheckedAt: number | null;
  refreshFromServer: () => Promise<void>;
}

/**
 * Polls `/api/updates` on an interval and on visibility regain.
 *
 * Status machine: fresh → refreshing → fresh | error. Failures keep the last
 * loaded data on screen and surface `error` instead of failing silently, so
 * the header can distinguish stale data from a healthy refresh. Conditional
 * requests use the server ETag; a 304 or an unchanged `lastSyncedAt` skips
 * state updates so memoized cards are not needlessly re-rendered.
 */
export function useFeedPolling({
  domain,
  locale = DEFAULT_LOCALE,
  vendorScope,
  initialUpdates,
  initialLastSyncedAt,
  initialSyncLogs,
  initialEvaluator,
  initialBuildId,
}: UseFeedPollingArgs): UseFeedPollingResult {
  const [updates, setUpdates] = useState<ClientUpdateItem[]>(initialUpdates);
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
  const etagRef = useRef<string | null>(null);
  const lastSyncedAtRef = useRef<string | null>(initialLastSyncedAt);
  const lastFetchedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const refreshFromServer = useCallback(async () => {
    if (isPollingRef.current) return;
    isPollingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS
    );
    setPollStatus("refreshing");
    try {
      const apiDomain = domain === "hardware" ? "compute" : "ai";
      const params = new URLSearchParams({ domain: apiDomain, locale });
      if (vendorScope) params.set("vendor", vendorScope);
      const res = await fetch(`/api/updates?${params.toString()}`, {
        cache: "no-cache",
        headers: etagRef.current ? { "If-None-Match": etagRef.current } : undefined,
        signal: controller.signal,
      });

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

      etagRef.current = res.headers.get("ETag") ?? etagRef.current;
      const data = parseUpdatesResponse(await res.json());
      if (!data) throw new Error("Poll failed: malformed response");

      const unchanged =
        data.lastSyncedAt !== undefined &&
        data.lastSyncedAt === lastSyncedAtRef.current &&
        (!data.buildId || !initialBuildId || data.buildId === initialBuildId);
      if (!unchanged && mountedRef.current) {
        if (Array.isArray(data.updates)) setUpdates(data.updates);
        if (Array.isArray(data.syncLogs)) setSyncLogs(data.syncLogs);
        if (data.lastSyncedAt !== undefined) {
          lastSyncedAtRef.current = data.lastSyncedAt;
          setLastSyncedAt(data.lastSyncedAt);
        }
        if (data.evaluator) setEvaluator(data.evaluator);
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
      if (mountedRef.current) setPollStatus("error");
    } finally {
      window.clearTimeout(timeoutId);
      isPollingRef.current = false;
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [domain, locale, vendorScope, initialBuildId]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshFromServer();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchedAtRef.current >= VISIBILITY_THROTTLE_MS
      ) {
        void refreshFromServer();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshFromServer]);

  return {
    updates,
    lastSyncedAt,
    syncLogs,
    evaluator,
    availableBuildId,
    pollStatus,
    lastCheckedAt,
    refreshFromServer,
  };
}
