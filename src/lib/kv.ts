import { getCloudflareEnv } from "./env";

export interface KvNamespaceLike {
  get(key: string, type: "json"): Promise<unknown>;
  get(key: string, type: "text"): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface RestKvConfig {
  accountId: string;
  namespaceId: string;
  apiToken: string;
}

const KV_API_BASE = "https://api.cloudflare.com/client/v4";

/** KV access over the Cloudflare REST API, for non-Worker runtimes (CI sync). */
export function getRestKvConfig(): RestKvConfig | null {
  if (typeof process === "undefined") return null;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const namespaceId = process.env.CLOUDFLARE_KV_NAMESPACE_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !namespaceId || !apiToken) return null;
  return { accountId, namespaceId, apiToken };
}

export class RestKvNamespace implements KvNamespaceLike {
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

export async function getKvBinding(): Promise<KvNamespaceLike | null> {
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
