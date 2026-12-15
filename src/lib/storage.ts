import { getCloudflareEnv } from "./env";
import type { Domain, EvaluatorInfo, StoreData } from "./types";

function getKvStoreKey(domain: Domain): string {
  return domain === "hardware" ? "store:hw:v2" : "store:v2";
}

function getLocalStoreFilename(domain: Domain): string {
  return domain === "hardware" ? "store-hardware.json" : "store.json";
}

interface KvNamespaceLike {
  get(key: string, type: "json"): Promise<unknown>;
  get(key: string, type: "text"): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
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

function normalizeStore(parsed: Partial<StoreData> | null | undefined): StoreData {
  if (!parsed || typeof parsed !== "object") {
    return { ...DEFAULT_STORE, snapshots: {}, updates: [], syncLogs: [] };
  }
  return {
    lastSyncedAt: parsed.lastSyncedAt ?? null,
    updates: Array.isArray(parsed.updates) ? parsed.updates : [],
    snapshots:
      parsed.snapshots && typeof parsed.snapshots === "object" ? parsed.snapshots : {},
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

interface RestKvConfig {
  accountId: string;
  namespaceId: string;
  apiToken: string;
}

const KV_API_BASE = "https://api.cloudflare.com/client/v4";

/** KV access over the Cloudflare REST API, for non-Worker runtimes (CI sync). */
function getRestKvConfig(): RestKvConfig | null {
  if (typeof process === "undefined") return null;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const namespaceId = process.env.CLOUDFLARE_KV_NAMESPACE_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !namespaceId || !apiToken) return null;
  return { accountId, namespaceId, apiToken };
}

class RestKvNamespace implements KvNamespaceLike {
  constructor(private readonly config: RestKvConfig) {}

  private url(key: string): string {
    const { accountId, namespaceId } = this.config;
    return `${KV_API_BASE}/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${encodeURIComponent(key)}`;
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.config.apiToken}` };
  }

  async get(key: string, type: "json"): Promise<unknown>;
  async get(key: string, type: "text"): Promise<string | null>;
  async get(key: string, type: "json" | "text"): Promise<unknown> {
    const res = await fetch(this.url(key), { headers: this.headers() });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`KV REST get ${key} failed: ${res.status} ${await res.text()}`);
    }
    return type === "json" ? res.json() : res.text();
  }

  async put(
    key: string,
    value: string,
    options?: { expirationTtl?: number }
  ): Promise<void> {
    const ttl = options?.expirationTtl;
    const url = ttl ? `${this.url(key)}?expiration_ttl=${Math.ceil(ttl)}` : this.url(key);
    const res = await fetch(url, {
      method: "PUT",
      headers: { ...this.headers(), "Content-Type": "text/plain" },
      body: value,
    });
    if (!res.ok) {
      throw new Error(`KV REST put ${key} failed: ${res.status} ${await res.text()}`);
    }
  }

  async delete(key: string): Promise<void> {
    const res = await fetch(this.url(key), {
      method: "DELETE",
      headers: this.headers(),
    });
    if (res.status === 404) return;
    if (!res.ok) {
      throw new Error(`KV REST delete ${key} failed: ${res.status} ${await res.text()}`);
    }
  }
}

async function getKvBinding(): Promise<KvNamespaceLike | null> {
  const cfEnv = await getCloudflareEnv();
  const kv = cfEnv?.INTELLIGENCE_KV as KvNamespaceLike | undefined;
  if (kv && typeof kv.get === "function" && typeof kv.put === "function") {
    return kv;
  }
  const restConfig = getRestKvConfig();
  if (restConfig) {
    return new RestKvNamespace(restConfig);
  }
  return null;
}

export async function readStore(domain: Domain = "ai"): Promise<StoreData> {
  const kv = await getKvBinding();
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
  const kv = await getKvBinding();
  if (kv) {
    await kv.put(getKvStoreKey(domain), JSON.stringify(data));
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
  await writeFile(tempPath, JSON.stringify(data, null, 2), "utf-8");
  await rename(tempPath, storePath);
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
