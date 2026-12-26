import { getKvBinding, type KvNamespaceLike } from "./kv";
import type { Domain, EvaluatorInfo, SourceSnapshot, StoreData } from "./types";

function getKvStoreKey(domain: Domain): string {
  return domain === "hardware" ? "store:hw:v2" : "store:v2";
}

function getKvSnapshotsKey(domain: Domain): string {
  return domain === "hardware" ? "snapshots:hw:v2" : "snapshots:v2";
}

function getLocalStoreFilename(domain: Domain): string {
  return domain === "hardware" ? "store-hardware.json" : "store.json";
}

function getLocalSnapshotsFilename(domain: Domain): string {
  return domain === "hardware" ? "snapshots-hardware.json" : "snapshots.json";
}

const SYNC_LOCK_TTL_MS = 15 * 60 * 1000;

const DEFAULT_STORE: StoreData = {
  lastSyncedAt: null,
  updates: [],
  snapshots: {},
  syncLogs: [],
};

function normalizeEvaluator(raw: unknown): EvaluatorInfo | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const candidate = raw as Partial<EvaluatorInfo>;
  if (candidate.mode !== "gemini" && candidate.mode !== "openrouter" && candidate.mode !== "rule") {
    return undefined;
  }
  if (typeof candidate.model !== "string" || !candidate.model.trim()) return undefined;
  const fallbackModels = Array.isArray(candidate.fallbackModels)
    ? candidate.fallbackModels.filter(
        (model): model is string => typeof model === "string" && model.trim() !== ""
      )
    : undefined;
  return {
    mode: candidate.mode,
    model: candidate.model,
    ...(fallbackModels?.length ? { fallbackModels } : {}),
  };
}

function normalizeSnapshots(raw: unknown): Record<string, SourceSnapshot> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  return raw as Record<string, SourceSnapshot>;
}

function normalizeStore(parsed: Partial<StoreData> | null | undefined): StoreData {
  if (!parsed || typeof parsed !== "object") {
    return { ...DEFAULT_STORE, snapshots: {}, updates: [], syncLogs: [] };
  }
  return {
    lastSyncedAt: parsed.lastSyncedAt ?? null,
    updates: Array.isArray(parsed.updates) ? parsed.updates : [],
    snapshots: normalizeSnapshots(parsed.snapshots),
    syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs : [],
    evaluator: normalizeEvaluator(parsed.evaluator),
  };
}

/** Model shown only for rule-mode fallback; matches the pre-migration default. */
const FALLBACK_EVALUATOR_MODEL = "gemini-4-hydrogen";

/**
 * Evaluator summary for Worker runtime display. The sync runner persists the
 * authoritative value into the store; for stores written before that field
 * existed, derive it from the newest LLM-evaluated rumor item instead of
 * reading any LLM provider key at runtime.
 */
export function resolveEvaluatorInfo(store: StoreData): EvaluatorInfo {
  if (store.evaluator) return store.evaluator;

  const rumors = store.updates.filter((item) => item.track === "rumor");
  const llmItem =
    rumors.find((item) => item.rumor && item.rumor.evaluatedBy !== "rule") ??
    rumors.find((item) => item.evaluatedBy !== "rule");
  if (llmItem) {
    return {
      mode: llmItem.rumor?.evaluatedBy ?? llmItem.evaluatedBy,
      model: llmItem.rumor?.model ?? FALLBACK_EVALUATOR_MODEL,
    };
  }

  const firstRumor = rumors[0];
  if (firstRumor) {
    return {
      mode: firstRumor.rumor?.evaluatedBy ?? firstRumor.evaluatedBy,
      model: firstRumor.rumor?.model ?? FALLBACK_EVALUATOR_MODEL,
    };
  }

  return { mode: "rule", model: FALLBACK_EVALUATOR_MODEL };
}

export async function readStore(domain: Domain = "ai"): Promise<StoreData> {
  const kv: KvNamespaceLike | null = await getKvBinding();
  if (kv) {
    const parsed = (await kv.get(getKvStoreKey(domain), "json")) as Partial<StoreData> | null;
    return normalizeStore(parsed);
  }

  const [{ readFile }, path] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
  ]);
  const storePath = path.join(process.cwd(), "data", getLocalStoreFilename(domain));
  try {
    const raw = await readFile(storePath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return normalizeStore(parsed);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return { ...DEFAULT_STORE, snapshots: {}, updates: [], syncLogs: [] };
    }
    throw err;
  }
}

export async function writeStore(data: StoreData, domain: Domain = "ai"): Promise<void> {
  const { snapshots: _omittedSnapshots, ...persistedStore } = data;
  const kv = await getKvBinding();
  if (kv) {
    await kv.put(getKvStoreKey(domain), JSON.stringify(persistedStore));
    return;
  }

  const [{ mkdir, rename, writeFile }, path] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
  ]);
  const dataDir = path.join(process.cwd(), "data");
  const storePath = path.join(dataDir, getLocalStoreFilename(domain));
  await mkdir(dataDir, { recursive: true });
  const tempPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, JSON.stringify(persistedStore, null, 2), "utf-8");
  await rename(tempPath, storePath);
}

export async function readSnapshots(
  domain: Domain = "ai"
): Promise<Record<string, SourceSnapshot>> {
  const kv = await getKvBinding();
  if (kv) {
    const parsed = await kv.get(getKvSnapshotsKey(domain), "json");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, SourceSnapshot>;
    }
    // Legacy migration fallback: read snapshots from the monolithic store key once.
    const legacy = (await kv.get(getKvStoreKey(domain), "json")) as Partial<StoreData> | null;
    return normalizeSnapshots(legacy?.snapshots);
  }

  const [{ readFile }, path] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
  ]);
  const dataDir = path.join(process.cwd(), "data");
  const snapshotsPath = path.join(dataDir, getLocalSnapshotsFilename(domain));
  try {
    const raw = await readFile(snapshotsPath, "utf-8");
    return normalizeSnapshots(JSON.parse(raw));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT") {
      throw err;
    }
  }

  const legacyStorePath = path.join(dataDir, getLocalStoreFilename(domain));
  try {
    const raw = await readFile(legacyStorePath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return normalizeSnapshots(parsed.snapshots);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      return {};
    }
    throw err;
  }
}

export async function writeSnapshots(
  snapshots: Record<string, SourceSnapshot>,
  domain: Domain = "ai"
): Promise<void> {
  const kv = await getKvBinding();
  if (kv) {
    await kv.put(getKvSnapshotsKey(domain), JSON.stringify(snapshots));
    return;
  }

  const [{ mkdir, rename, writeFile }, path] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
  ]);
  const dataDir = path.join(process.cwd(), "data");
  const snapshotsPath = path.join(dataDir, getLocalSnapshotsFilename(domain));
  await mkdir(dataDir, { recursive: true });
  const tempPath = `${snapshotsPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, JSON.stringify(snapshots, null, 2), "utf-8");
  await rename(tempPath, snapshotsPath);
}

/**
 * Best-effort cross-instance sync guard.
 *
 * KV `get` + `put` is not atomic, so this narrows the window in which a cron
 * run and a manual `npm run sync` can both read-modify-write the same store.
 * The TTL ensures a crashed run cannot wedge the lock forever.
 */
export async function acquireSyncLock(
  domain: Domain = "ai",
  ttlMs = SYNC_LOCK_TTL_MS
): Promise<boolean> {
  const kv = await getKvBinding();
  if (!kv) return true;

  const key = `sync:lock:${domain}`;
  const existing = await kv.get(key, "text");
  if (existing) return false;

  await kv.put(key, new Date().toISOString(), {
    expirationTtl: Math.max(60, Math.ceil(ttlMs / 1000)),
  });
  return true;
}

export async function releaseSyncLock(domain: Domain = "ai"): Promise<void> {
  const kv = await getKvBinding();
  if (!kv) return;
  await kv.delete(`sync:lock:${domain}`);
}
