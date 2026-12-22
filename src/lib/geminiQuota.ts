import { getCloudflareEnv } from "./env";

/**
 * Persistent per-model Gemini quota state.
 *
 * Gemini free-tier RPD quotas reset at midnight Pacific time, so daily
 * counters are keyed by Pacific date. The default store persists to the
 * INTELLIGENCE_KV binding when available (Cloudflare Workers) and falls back
 * to an in-memory map otherwise (local CLI runs). All operations are
 * best-effort: quota bookkeeping must never break a sync.
 */

export interface GeminiQuotaState {
  count: number;
  exhaustedUntilMs: number;
  disabledUntilMs: number;
}

export interface GeminiQuotaStore {
  get(model: string, nowMs: number): Promise<GeminiQuotaState | null>;
  recordAttempt(model: string, nowMs: number): Promise<void>;
  markExhausted(model: string, untilMs: number, nowMs: number): Promise<void>;
  markDisabled(model: string, untilMs: number, nowMs: number): Promise<void>;
}

const PACIFIC_TIME_ZONE = "America/Los_Angeles";

interface PacificParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getPacificParts(nowMs: number): PacificParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  const values: Record<string, string> = {};
  for (const part of parts) values[part.type] = part.value;
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour) % 24,
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

export function getPacificDateKey(nowMs: number): string {
  const p = getPacificParts(nowMs);
  const mm = String(p.month).padStart(2, "0");
  const dd = String(p.day).padStart(2, "0");
  return `${p.year}${mm}${dd}`;
}

function pacificOffsetMs(atMs: number): number {
  const p = getPacificParts(atMs);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(atMs / 1000) * 1000;
}

/** UTC instant of the next midnight Pacific time strictly after nowMs (DST-aware). */
export function getNextPacificMidnightMs(nowMs: number): number {
  const p = getPacificParts(nowMs);
  const midnightAsUtc = Date.UTC(p.year, p.month - 1, p.day + 1, 0, 0, 0);
  let candidate = midnightAsUtc - pacificOffsetMs(nowMs);
  // Recompute at the candidate instant: a DST transition between now and
  // midnight changes the Pacific offset.
  candidate = midnightAsUtc - pacificOffsetMs(candidate);
  return candidate;
}

function emptyState(): GeminiQuotaState {
  return { count: 0, exhaustedUntilMs: 0, disabledUntilMs: 0 };
}

export function createMemoryGeminiQuotaStore(): GeminiQuotaStore {
  const daily = new Map<string, GeminiQuotaState>();
  const disabled = new Map<string, number>();
  const dailyKey = (model: string, nowMs: number) =>
    `${getPacificDateKey(nowMs)}:${model}`;

  return {
    async get(model, nowMs) {
      const state = daily.get(dailyKey(model, nowMs));
      const disabledUntilMs = disabled.get(model) ?? 0;
      if (!state && disabledUntilMs === 0) return null;
      return {
        count: state?.count ?? 0,
        exhaustedUntilMs: state?.exhaustedUntilMs ?? 0,
        disabledUntilMs,
      };
    },
    async recordAttempt(model, nowMs) {
      const key = dailyKey(model, nowMs);
      const state = daily.get(key) ?? emptyState();
      state.count++;
      daily.set(key, state);
    },
    async markExhausted(model, untilMs, nowMs) {
      const key = dailyKey(model, nowMs);
      const state = daily.get(key) ?? emptyState();
      state.exhaustedUntilMs = Math.max(state.exhaustedUntilMs, untilMs);
      daily.set(key, state);
    },
    async markDisabled(model, untilMs, _nowMs) {
      disabled.set(model, Math.max(disabled.get(model) ?? 0, untilMs));
    },
  };
}

export interface KvNamespaceLike {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

async function getKvBinding(): Promise<KvNamespaceLike | null> {
  const env = await getCloudflareEnv();
  const kv = env?.INTELLIGENCE_KV as KvNamespaceLike | undefined;
  return kv && typeof kv.get === "function" && typeof kv.put === "function" ? kv : null;
}

interface KvDailyState {
  count: number;
  exhaustedUntilMs: number;
}

function dailyTtlSeconds(nowMs: number): number {
  const resetMs = getNextPacificMidnightMs(nowMs) + 2 * 60 * 60 * 1000;
  return Math.max(60, Math.ceil((resetMs - nowMs) / 1000));
}

export function createKvGeminiQuotaStore(
  memoryFallback: GeminiQuotaStore = createMemoryGeminiQuotaStore(),
  kvOverride?: KvNamespaceLike | null
): GeminiQuotaStore {
  const dailyKey = (model: string, nowMs: number) =>
    `gemini:quota:${getPacificDateKey(nowMs)}:${model}`;
  const disabledKey = (model: string) => `gemini:disabled:${model}`;
  const dailyCache = new Map<string, KvDailyState>();
  const pendingWrites = new Map<string, Promise<void>>();

  async function resolveKv(): Promise<KvNamespaceLike | null> {
    if (kvOverride !== undefined) return kvOverride;
    return getKvBinding();
  }

  function enqueueWrite(key: string, task: () => Promise<void>): Promise<void> {
    const prev = pendingWrites.get(key) ?? Promise.resolve();
    const next = prev.then(task, task);
    const cleanup: Promise<void> = next.finally(() => {
      if (pendingWrites.get(key) === cleanup) {
        pendingWrites.delete(key);
      }
    });
    pendingWrites.set(key, cleanup);
    return next;
  }

  async function readDaily(kv: KvNamespaceLike, model: string, nowMs: number): Promise<KvDailyState> {
    const key = dailyKey(model, nowMs);
    const raw = (await kv.get(key, "json")) as Partial<KvDailyState> | null;
    const state: KvDailyState = {
      count: typeof raw?.count === "number" ? raw.count : 0,
      exhaustedUntilMs: typeof raw?.exhaustedUntilMs === "number" ? raw.exhaustedUntilMs : 0,
    };
    dailyCache.set(key, state);
    return state;
  }

  async function writeDaily(
    kv: KvNamespaceLike,
    model: string,
    nowMs: number,
    state: KvDailyState
  ): Promise<void> {
    await kv.put(dailyKey(model, nowMs), JSON.stringify(state), {
      expirationTtl: dailyTtlSeconds(nowMs),
    });
  }

  return {
    async get(model, nowMs) {
      try {
        const kv = await resolveKv();
        if (!kv) return memoryFallback.get(model, nowMs);
        const [daily, disabledRaw] = await Promise.all([
          readDaily(kv, model, nowMs),
          kv.get(disabledKey(model), "json") as Promise<{ disabledUntilMs?: unknown } | null>,
        ]);
        const disabledUntilMs =
          typeof disabledRaw?.disabledUntilMs === "number" ? disabledRaw.disabledUntilMs : 0;
        if (daily.count === 0 && daily.exhaustedUntilMs === 0 && disabledUntilMs === 0) {
          return null;
        }
        return { count: daily.count, exhaustedUntilMs: daily.exhaustedUntilMs, disabledUntilMs };
      } catch {
        return memoryFallback.get(model, nowMs);
      }
    },
    async recordAttempt(model, nowMs) {
      const key = dailyKey(model, nowMs);
      return enqueueWrite(key, async () => {
        try {
          const kv = await resolveKv();
          if (!kv) return memoryFallback.recordAttempt(model, nowMs);
          const daily = dailyCache.get(key) ?? (await readDaily(kv, model, nowMs));
          const next: KvDailyState = {
            count: daily.count + 1,
            exhaustedUntilMs: daily.exhaustedUntilMs,
          };
          dailyCache.set(key, next);
          await writeDaily(kv, model, nowMs, next);
        } catch {
          await memoryFallback.recordAttempt(model, nowMs).catch(() => {});
        }
      });
    },
    async markExhausted(model, untilMs, nowMs) {
      const key = dailyKey(model, nowMs);
      return enqueueWrite(key, async () => {
        try {
          const kv = await resolveKv();
          if (!kv) return memoryFallback.markExhausted(model, untilMs, nowMs);
          const daily = dailyCache.get(key) ?? (await readDaily(kv, model, nowMs));
          const next: KvDailyState = {
            count: daily.count,
            exhaustedUntilMs: Math.max(daily.exhaustedUntilMs, untilMs),
          };
          dailyCache.set(key, next);
          await writeDaily(kv, model, nowMs, next);
        } catch {
          await memoryFallback.markExhausted(model, untilMs, nowMs).catch(() => {});
        }
      });
    },
    async markDisabled(model, untilMs, nowMs) {
      try {
        const kv = await resolveKv();
        if (!kv) return memoryFallback.markDisabled(model, untilMs, nowMs);
        await kv.put(disabledKey(model), JSON.stringify({ disabledUntilMs: untilMs }), {
          expirationTtl: Math.max(60, Math.ceil((untilMs - nowMs) / 1000)),
        });
      } catch {
        await memoryFallback.markDisabled(model, untilMs, nowMs).catch(() => {});
      }
    },
  };
}

let defaultQuotaStore: GeminiQuotaStore | null = null;

export function getDefaultGeminiQuotaStore(): GeminiQuotaStore {
  if (!defaultQuotaStore) defaultQuotaStore = createKvGeminiQuotaStore();
  return defaultQuotaStore;
}
