import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent } from "undici";
import { XMLParser } from "fast-xml-parser";
import { compactWhitespace, sha256, stripHtml, toIndexSafeLower, toIsoDate } from "./text";
import { sanitizeHttpUrl } from "./url";
import type { RawCandidate, SourceConfig, SourceSnapshot } from "./types";

const REQUEST_HEADERS = {
  "User-Agent": "PulseBot/0.1 (+https://pulse.yunyun.page)",
  Accept: "application/rss+xml, application/atom+xml, application/xml, application/json, text/html, */*",
};

export const AI_TOPIC_REGEX =
  /\b(ai|llm|openai|gpt-?\d|chatgpt|anthropic|claude|opus|sonnet|gemini|deepmind|deepseek|xai|grok|cursor|mistral|llama|qwen|kimi|glm|codex|ollama|vllm|sglang|gguf|nvidia|hugging\s*face|diffusion|agentic|mcp|inference|transformer|multimodal|rlhf|reasoning|o[34](?:-mini|-pro)?|copilot)\b/i;

export const HARDWARE_TOPIC_REGEX =
  /\b(gpu|vram|blackwell|rubin|vera|hopper|b200|gb200|b300|rtx|radeon|instinct|mi3\d\d|mi4\d\d|cuda|rocm|epyc|ryzen|xeon|gaudi|core\s*ultra|apple\s*silicon|m[3-9]\s*(?:pro|max|ultra)?|mac\s*(?:studio|mini|pro|book)|unified\s*memory|mlx|npu|tpu|trainium|inferentia|asic|fpga|hbm\d*|gddr\d*|ddr5|nvme|cxl|tsmc|2nm|3nm|cowos|wafer|foundry|pcie|nvlink|infiniband|rdma|tensorrt|openvino|sglang|quantiz\w*|workstation|dgx|datacenter|data\s*center|server|rack|liquid\s*cooling|arm|neoverse|risc-?v|snapdragon|chip(?:let|s)?|silicon(?!\s+valley)|semiconductor|fp4|fp8)\b/i;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  trimValues: true,
});

export interface CollectSourceOutput {
  candidates: RawCandidate[];
  nextSnapshot: SourceSnapshot;
  fetchedCount: number;
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function extractXmlText(val: unknown): string {
  if (typeof val === "string" || typeof val === "number") return String(val);
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj["#text"] === "string" || typeof obj["#text"] === "number") {
      return String(obj["#text"]);
    }
    if (typeof obj["@_href"] === "string") {
      return obj["@_href"];
    }
  }
  return "";
}

function extractAtomLink(linkField: unknown, fallbackUrl: string): string {
  const links = asArray(linkField);
  for (const link of links) {
    if (typeof link === "string") {
      const safe = sanitizeHttpUrl(link);
      if (safe) return safe;
    }
    if (link && typeof link === "object") {
      const obj = link as Record<string, unknown>;
      const rel = obj["@_rel"];
      const href = obj["@_href"];
      if (typeof href === "string" && (!rel || rel === "alternate")) {
        const safe = sanitizeHttpUrl(href);
        if (safe) return safe;
      }
    }
  }
  for (const link of links) {
    if (link && typeof link === "object") {
      const href = (link as Record<string, unknown>)["@_href"];
      if (typeof href === "string") {
        const safe = sanitizeHttpUrl(href);
        if (safe) return safe;
      }
    }
  }
  return sanitizeHttpUrl(fallbackUrl);
}

export interface ConditionalValidators {
  etag?: string;
  lastModified?: string;
}

export type FetchTextResult =
  | {
      notModified: true;
      etag?: string;
      lastModified?: string;
    }
  | {
      notModified: false;
      text: string;
      etag?: string;
      lastModified?: string;
    };

function buildNotModifiedOutput(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  nowIso: string,
  validators: ConditionalValidators
): CollectSourceOutput {
  return {
    candidates: [],
    fetchedCount: 0,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: prevSnapshot?.lastHash,
      seenIds: prevSnapshot?.seenIds ?? [],
      ...(validators.etag ? { etag: validators.etag } : {}),
      ...(validators.lastModified ? { lastModified: validators.lastModified } : {}),
    },
  };
}

export const DEFAULT_MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
export const HARD_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
export const MAX_RESPONSE_BYTES = DEFAULT_MAX_RESPONSE_BYTES;
export const MAX_HTML_CHANGELOG_CHARS = 500_000;

async function readResponseTextWithLimit(
  res: Response,
  maxBytes: number
): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    const byteLength = new TextEncoder().encode(text).byteLength;
    if (byteLength > maxBytes) {
      throw new Error(`Response too large: body exceeds ${maxBytes} byte limit`);
    }
    return text;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let completed = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        completed = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        throw new Error(`Response too large: body exceeds ${maxBytes} byte limit`);
      }
      chunks.push(value);
    }
  } finally {
    if (!completed) {
      await reader.cancel().catch(() => {});
    }
    reader.releaseLock();
  }

  const decoder = new TextDecoder();
  let text = "";
  for (const chunk of chunks) {
    text += decoder.decode(chunk, { stream: true });
  }
  text += decoder.decode();
  return text;
}

const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECT_HOPS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export interface PinnedAddress {
  address: string;
  family: 4 | 6;
}

export interface FetchTextOptions {
  lookup?: (hostname: string) => Promise<PinnedAddress[]>;
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
  /** Extra request headers merged over the default bot headers. */
  headers?: Record<string, string>;
}

function sourceFetchOptions(source: SourceConfig): FetchTextOptions | undefined {
  if (!source.headers && source.timeoutMs === undefined && source.maxBytes === undefined) {
    return undefined;
  }
  const options: FetchTextOptions = {};
  if (source.headers) options.headers = source.headers;
  if (source.timeoutMs !== undefined) options.timeoutMs = source.timeoutMs;
  if (source.maxBytes !== undefined) {
    options.maxBytes = Math.max(1, Math.min(source.maxBytes, HARD_MAX_RESPONSE_BYTES));
  }
  return options;
}

type UndiciRequestInit = RequestInit & {
  dispatcher?: Agent;
};

function stripBracketsAndZone(rawHost: string): string {
  let host = rawHost.trim();
  if (host.startsWith("[") && host.endsWith("]")) {
    host = host.slice(1, -1);
  }
  const zoneIdx = host.indexOf("%");
  if (zoneIdx !== -1) {
    host = host.slice(0, zoneIdx);
  }
  return host;
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return [octets[0], octets[1], octets[2], octets[3]];
}

function isBlockedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) return true;
  const [a, b] = octets;

  if (a === 0) return true; // 0.0.0.0/8 (unspecified)
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a >= 224) return true; // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved/broadcast)

  return false;
}

function parseIpv6ToBigInt(ip: string): bigint | null {
  let addr = ip.toLowerCase();

  // Handle embedded dotted-quad IPv4 suffix (e.g., ::ffff:127.0.0.1)
  if (addr.includes(".")) {
    const lastColon = addr.lastIndexOf(":");
    if (lastColon === -1) return null;
    const ipv4Part = addr.slice(lastColon + 1);
    const octets = parseIpv4Octets(ipv4Part);
    if (!octets) return null;
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    addr = `${addr.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const doubleColonParts = addr.split("::");
  if (doubleColonParts.length > 2) return null;

  const leftGroups = doubleColonParts[0] ? doubleColonParts[0].split(":") : [];
  const rightGroups =
    doubleColonParts.length === 2 && doubleColonParts[1]
      ? doubleColonParts[1].split(":")
      : [];

  let groups: string[];
  if (doubleColonParts.length === 2) {
    const missing = 8 - (leftGroups.length + rightGroups.length);
    if (missing < 1) return null;
    groups = [...leftGroups, ...Array<string>(missing).fill("0"), ...rightGroups];
  } else {
    if (leftGroups.length !== 8) return null;
    groups = leftGroups;
  }

  let value = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    value = (value << 16n) | BigInt(parseInt(group, 16));
  }
  return value;
}

function isBlockedIpv6(ip: string): boolean {
  const value = parseIpv6ToBigInt(ip);
  if (value === null) return true;

  if (value === 0n) return true; // :: (unspecified)
  if (value === 1n) return true; // ::1 (loopback)
  if ((value >> 32n) === 0xffffn) return true; // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if ((value >> 118n) === 0x3fan) return true; // fe80::/10 (link-local)
  if ((value >> 121n) === 0x7en) return true; // fc00::/7 (unique local)
  if ((value >> 120n) === 0xffn) return true; // ff00::/8 (multicast)

  return false;
}

export function isBlockedIp(rawIp: string): boolean {
  const normalized = stripBracketsAndZone(rawIp);
  const family = isIP(normalized);
  if (family === 4) return isBlockedIpv4(normalized);
  if (family === 6) return isBlockedIpv6(normalized);
  return true;
}

function parseAndValidateHttpsUrl(rawUrl: string, baseUrl?: URL): URL {
  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "https:") {
    throw new Error(`Blocked unsafe URL scheme "${parsed.protocol}" (only https: is allowed)`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("Blocked URL with embedded credentials");
  }
  if (!parsed.hostname) {
    throw new Error("Blocked URL with empty hostname");
  }
  return parsed;
}

async function defaultDnsLookup(hostname: string): Promise<PinnedAddress[]> {
  const records = await dnsLookup(hostname, { all: true, verbatim: true });
  return records
    .filter((r): r is { address: string; family: 4 | 6 } => r.family === 4 || r.family === 6)
    .map((r) => ({ address: r.address, family: r.family }));
}

async function resolveWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason ?? new Error("Request timed out"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      }
    );
  });
}

async function resolveAndValidateHost(
  hostname: string,
  lookupFn: (hostname: string) => Promise<PinnedAddress[]>,
  signal: AbortSignal
): Promise<PinnedAddress[]> {
  const host = stripBracketsAndZone(hostname);
  const literalFamily = isIP(host);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedIp(host)) {
      throw new Error(`Blocked private or reserved IP address: ${host}`);
    }
    return [{ address: host, family: literalFamily }];
  }

  const resolved = await resolveWithAbort(lookupFn(host), signal);
  if (!resolved.length) {
    throw new Error(`DNS resolution returned no addresses for host: ${host}`);
  }

  for (const record of resolved) {
    if (isBlockedIp(record.address)) {
      throw new Error(
        `Blocked resolved private or reserved IP address "${record.address}" for host "${host}"`
      );
    }
  }

  return resolved;
}

function createPinnedAgent(expectedHost: string, addresses: PinnedAddress[]): Agent {
  const normalizedExpected = expectedHost.toLowerCase();
  return new Agent({
    connect: {
      lookup(hostname, options, callback) {
        if (stripBracketsAndZone(hostname).toLowerCase() !== normalizedExpected) {
          callback(
            new Error(`Unexpected DNS lookup for "${hostname}" (expected "${expectedHost}")`),
            "",
            4
          );
          return;
        }

        const requestedFamily =
          typeof options === "object" && options !== null ? options.family : options;
        const filtered =
          requestedFamily === 4 || requestedFamily === 6
            ? addresses.filter((a) => a.family === requestedFamily)
            : addresses;

        if (!filtered.length) {
          callback(
            new Error(`No validated IPv${requestedFamily} address available for "${hostname}"`),
            "",
            4
          );
          return;
        }

        const wantAll = typeof options === "object" && options !== null && Boolean(options.all);
        if (wantAll) {
          callback(null, filtered);
        } else {
          callback(null, filtered[0].address, filtered[0].family);
        }
      },
    },
  });
}

export async function fetchText(
  url: string,
  validators?: ConditionalValidators,
  optionsOrMaxBytes?: FetchTextOptions | number
): Promise<FetchTextResult> {
  const options = typeof optionsOrMaxBytes === "object" ? optionsOrMaxBytes : undefined;
  const maxBytes =
    typeof optionsOrMaxBytes === "number"
      ? optionsOrMaxBytes
      : options?.maxBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const lookupFn = options?.lookup ?? defaultDnsLookup;
  const timeoutMs = options?.timeoutMs ?? FETCH_TIMEOUT_MS;
  const maxRedirects = options?.maxRedirects ?? MAX_REDIRECT_HOPS;
  const signal = AbortSignal.timeout(timeoutMs);

  const prevEtag = validators?.etag?.trim() || undefined;
  const prevLastModified = validators?.lastModified?.trim() || undefined;

  let currentUrl = parseAndValidateHttpsUrl(url);
  let includeConditionalHeaders = true;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    signal.throwIfAborted();
    const expectedHost = stripBracketsAndZone(currentUrl.hostname);
    const pinnedAddresses = await resolveAndValidateHost(currentUrl.hostname, lookupFn, signal);

    const headers: Record<string, string> = { ...REQUEST_HEADERS, ...(options?.headers ?? {}) };
    if (includeConditionalHeaders) {
      if (prevEtag) {
        headers["If-None-Match"] = prevEtag;
      }
      if (prevLastModified) {
        headers["If-Modified-Since"] = prevLastModified;
      }
    }

    const agent = createPinnedAgent(expectedHost, pinnedAddresses);
    try {
      const fetchInit: UndiciRequestInit = {
        headers,
        redirect: "manual",
        signal,
        dispatcher: agent,
      };
      const res = await fetch(currentUrl.toString(), fetchInit);

      if (REDIRECT_STATUSES.has(res.status)) {
        await res.body?.cancel().catch(() => {});
        if (hop >= maxRedirects) {
          throw new Error(`Too many redirects (exceeded maximum of ${maxRedirects} hops)`);
        }

        const location = res.headers.get("location")?.trim();
        if (!location) {
          throw new Error(`HTTP ${res.status} redirect missing Location header`);
        }

        const nextUrl = parseAndValidateHttpsUrl(location, currentUrl);
        if (nextUrl.origin !== currentUrl.origin) {
          includeConditionalHeaders = false;
        }
        currentUrl = nextUrl;
        continue;
      }

      const responseEtag = res.headers.get("etag")?.trim() || undefined;
      const responseLastModified = res.headers.get("last-modified")?.trim() || undefined;

      if (res.status === 304) {
        await res.body?.cancel().catch(() => {});
        return {
          notModified: true,
          etag: responseEtag ?? prevEtag,
          lastModified: responseLastModified ?? prevLastModified,
        };
      }

      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }

      const rawContentLength = res.headers.get("content-length")?.trim();
      if (rawContentLength && /^\d+$/.test(rawContentLength)) {
        const contentLength = Number(rawContentLength);
        if (contentLength > maxBytes) {
          await res.body?.cancel?.().catch(() => {});
          throw new Error(
            `Response too large: Content-Length ${contentLength} exceeds ${maxBytes} byte limit`
          );
        }
      }

      return {
        notModified: false,
        text: await readResponseTextWithLimit(res, maxBytes),
        etag: responseEtag,
        lastModified: responseLastModified,
      };
    } finally {
      await agent.close().catch(() => {});
    }
  }

  throw new Error(`Too many redirects (exceeded maximum of ${maxRedirects} hops)`);
}

export interface ParseRssOrAtomOptions {
  stripHtml?: (input: string) => string;
}

interface LightweightFeedEntry {
  externalId: string;
  title: string;
  url: string;
  publishedAt: string;
  publishedAtMs: number;
  rawBody: string;
  strippedBody?: string;
}

function normalizeFeedTitle(
  rawTitle: string,
  stripHtmlFn: (input: string) => string
): string {
  if (!rawTitle) return "";
  const cleaned =
    rawTitle.includes("<") || rawTitle.includes("&") ? stripHtmlFn(rawTitle) : rawTitle;
  return compactWhitespace(cleaned);
}

export function parseRssOrAtomFeed(
  xml: string,
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string,
  options?: ParseRssOrAtomOptions
): CollectSourceOutput {
  const stripHtmlFn = options?.stripHtml ?? stripHtml;
  const parsed = xmlParser.parse(xml) as Record<string, unknown>;

  const rawEntries: LightweightFeedEntry[] = [];

  if (parsed.rss && typeof parsed.rss === "object") {
    const channel = (parsed.rss as Record<string, unknown>).channel as Record<string, unknown> | undefined;
    const items = asArray(channel?.item as Record<string, unknown>[]);
    for (const item of items) {
      const title = normalizeFeedTitle(extractXmlText(item.title), stripHtmlFn);
      if (!title) continue;

      const link = sanitizeHttpUrl(extractXmlText(item.link), source.url);
      const guid = extractXmlText(item.guid) || link || title;
      const rawBody =
        extractXmlText(item["content:encoded"]) ||
        extractXmlText(item.description) ||
        extractXmlText(item.summary);
      const publishedAt = toIsoDate(
        extractXmlText(item.pubDate) ||
          extractXmlText(item.published) ||
          extractXmlText(item["dc:date"])
      );

      rawEntries.push({
        externalId: `${source.id}:${guid}`,
        title,
        url: link,
        publishedAt,
        publishedAtMs: Date.parse(publishedAt),
        rawBody,
      });
    }
  } else if (parsed.feed && typeof parsed.feed === "object") {
    const entries = asArray((parsed.feed as Record<string, unknown>).entry as Record<string, unknown>[]);
    for (const entry of entries) {
      const title = normalizeFeedTitle(extractXmlText(entry.title), stripHtmlFn);
      if (!title) continue;

      const link = extractAtomLink(entry.link, source.url);
      const id = extractXmlText(entry.id) || link || title;
      const rawBody =
        extractXmlText(entry.content) ||
        extractXmlText(entry.summary);
      const publishedAt = toIsoDate(
        extractXmlText(entry.published) || extractXmlText(entry.updated)
      );

      rawEntries.push({
        externalId: `${source.id}:${id}`,
        title,
        url: link,
        publishedAt,
        publishedAtMs: Date.parse(publishedAt),
        rawBody,
      });
    }
  } else {
    throw new Error("Unrecognized RSS/Atom XML root");
  }

  const topic = source.topicFilter ?? (source.aiFilter ? "ai" : undefined);
  const topicRegex =
    topic === "hardware" ? HARDWARE_TOPIC_REGEX : topic === "ai" ? AI_TOPIC_REGEX : null;

  let filteredEntries: LightweightFeedEntry[];
  if (!topicRegex) {
    filteredEntries = rawEntries;
  } else {
    filteredEntries = [];
    for (const entry of rawEntries) {
      if (topicRegex.test(entry.title)) {
        filteredEntries.push(entry);
        continue;
      }
      const strippedBody = entry.rawBody ? stripHtmlFn(entry.rawBody).slice(0, 2500) : "";
      if (topicRegex.test(`${entry.title}\n${strippedBody}`)) {
        entry.strippedBody = strippedBody;
        filteredEntries.push(entry);
      }
    }
  }

  const fetchedCount = filteredEntries.length;
  filteredEntries.sort((a, b) => b.publishedAtMs - a.publishedAtMs);

  const sliced = filteredEntries.slice(0, limit);
  const candidates: RawCandidate[] = sliced.map((entry) => {
    const strippedBody =
      entry.strippedBody ?? (entry.rawBody ? stripHtmlFn(entry.rawBody).slice(0, 2500) : "");
    return {
      externalId: entry.externalId,
      title: entry.title,
      url: entry.url,
      publishedAt: entry.publishedAt,
      rawText: strippedBody || entry.title,
      contentHash: sha256(`${entry.title}\n${strippedBody}`),
    };
  });

  return {
    candidates,
    fetchedCount,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: sha256(candidates.map((c) => c.contentHash).join("|")),
      seenIds: [],
    },
  };
}

async function collectRssOrAtom(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string
): Promise<CollectSourceOutput> {
  const fetched = await fetchText(
    source.url,
    {
      etag: prevSnapshot?.etag,
      lastModified: prevSnapshot?.lastModified,
    },
    sourceFetchOptions(source)
  );
  if (fetched.notModified) {
    return buildNotModifiedOutput(source, prevSnapshot, nowIso, fetched);
  }
  const output = parseRssOrAtomFeed(fetched.text, source, prevSnapshot, limit, nowIso);
  return {
    ...output,
    nextSnapshot: {
      ...output.nextSnapshot,
      ...(fetched.etag ? { etag: fetched.etag } : {}),
      ...(fetched.lastModified ? { lastModified: fetched.lastModified } : {}),
    },
  };
}

interface OpenRouterModel {
  id: string;
  name?: string;
  created?: number;
  description?: string;
  context_length?: number;
  pricing?: {
    prompt?: string;
    completion?: string;
  };
}

export function formatPricePerMillion(perToken?: string | number | null): string {
  if (perToken === undefined || perToken === null || perToken === "") return "TBD";
  const num = Number.parseFloat(String(perToken));
  if (!Number.isFinite(num)) return "TBD";
  if (num < 0) return "Dynamic (auto-routed)";
  if (num === 0) return "Free ($0)";
  const perMillion = num * 1_000_000;
  return `$${perMillion < 0.01 ? perMillion.toFixed(4) : perMillion.toFixed(2)}/1M`;
}

async function collectOpenRouterModels(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string
): Promise<CollectSourceOutput> {
  const fetched = await fetchText(
    source.url,
    {
      etag: prevSnapshot?.etag,
      lastModified: prevSnapshot?.lastModified,
    },
    sourceFetchOptions(source)
  );
  if (fetched.notModified) {
    return buildNotModifiedOutput(source, prevSnapshot, nowIso, fetched);
  }
  const json = JSON.parse(fetched.text) as { data?: OpenRouterModel[] };
  const models = Array.isArray(json.data) ? json.data : [];

  const sorted = [...models].sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
  const prevSeen = new Set(prevSnapshot?.seenIds ?? []);
  const isFirstRun = prevSeen.size === 0;

  const targetModels = isFirstRun
    ? sorted.slice(0, Math.min(5, limit))
    : sorted.filter((m) => !prevSeen.has(m.id)).slice(0, limit);

  const candidates: RawCandidate[] = targetModels.map((m) => {
    const ctx = m.context_length ? `${m.context_length.toLocaleString("en-US")} tokens` : "N/A";
    const promptPrice = formatPricePerMillion(m.pricing?.prompt);
    const completionPrice = formatPricePerMillion(m.pricing?.completion);
    const desc = compactWhitespace(m.description ?? "").slice(0, 800);
    const rawText = [
      `Model ID: ${m.id}`,
      `Context Length: ${ctx}`,
      `Pricing: Input ${promptPrice}, Output ${completionPrice}`,
      desc ? `Description: ${desc}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const displayName = m.name || m.id;
    return {
      externalId: `${source.id}:${m.id}`,
      title: `New Model on OpenRouter: ${displayName}`,
      url: `https://openrouter.ai/${m.id}`,
      publishedAt: toIsoDate(m.created),
      rawText,
      contentHash: sha256(`${m.id}:${promptPrice}:${completionPrice}:${ctx}`),
    };
  });

  const allIds = models.map((m) => m.id);
  return {
    candidates,
    fetchedCount: models.length,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: sha256(allIds.slice(0, 50).join("|")),
      seenIds: allIds.slice(0, 1500),
      ...(fetched.etag ? { etag: fetched.etag } : {}),
      ...(fetched.lastModified ? { lastModified: fetched.lastModified } : {}),
    },
  };
}

function isWordCharCode(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 95
  );
}

/**
 * Extract the inner HTML of the first <h1>, <h2>, or <h3> element in O(N) time.
 */
function extractFirstHeading(block: string): string | null {
  const lower = toIndexSafeLower(block);
  let pos = 0;

  while (pos < lower.length) {
    const openIdx = lower.indexOf("<h", pos);
    if (openIdx === -1 || openIdx + 2 >= lower.length) return null;
    const levelCode = lower.charCodeAt(openIdx + 2);
    if (levelCode < 49 || levelCode > 51) {
      pos = openIdx + 2;
      continue;
    }

    const openTagEnd = block.indexOf(">", openIdx + 3);
    if (openTagEnd === -1) return null;

    let closeIdx = -1;
    for (const closeTag of ["</h1>", "</h2>", "</h3>"]) {
      const idx = lower.indexOf(closeTag, openTagEnd + 1);
      if (idx !== -1 && (closeIdx === -1 || idx < closeIdx)) {
        closeIdx = idx;
      }
    }
    if (closeIdx === -1) return null;
    return block.slice(openTagEnd + 1, closeIdx);
  }

  return null;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extract innermost (leaf) <article> inner HTML blocks in a single linear O(N) pass.
 * Handles nested <article> layouts (e.g. Anthropic News/Engineering) safely.
 */
function extractLeafArticleBlocks(html: string, lowerHtml: string): string[] {
  const stack: Array<{ contentStart: number; hasChild: boolean }> = [];
  const results: string[] = [];
  let pos = 0;

  while (pos < lowerHtml.length) {
    const nextOpen = lowerHtml.indexOf("<article", pos);
    const nextClose = lowerHtml.indexOf("</article>", pos);

    if (nextOpen !== -1 && (nextClose === -1 || nextOpen < nextClose)) {
      const afterOpen = nextOpen + 8;
      if (afterOpen < lowerHtml.length && isWordCharCode(lowerHtml.charCodeAt(afterOpen))) {
        pos = afterOpen;
        continue;
      }
      const openTagEnd = html.indexOf(">", afterOpen);
      if (openTagEnd === -1) break;
      if (stack.length > 0) {
        stack[stack.length - 1].hasChild = true;
      }
      stack.push({ contentStart: openTagEnd + 1, hasChild: false });
      pos = openTagEnd + 1;
    } else if (nextClose !== -1) {
      const frame = stack.pop();
      if (frame && !frame.hasChild) {
        results.push(html.slice(frame.contentStart, nextClose));
      }
      pos = nextClose + 10;
    } else {
      break;
    }
  }

  return results;
}

function extractArticleHref(block: string, source: SourceConfig): string {
  if (source.articleHrefPrefix) {
    const escaped = escapeRegExp(source.articleHrefPrefix);
    const prefixRe = new RegExp(`\\bhref=["'](${escaped}[^"'#?]*)["']`, "i");
    const match = block.match(prefixRe);
    if (match?.[1]) return match[1];
  }

  if (source.url.toLowerCase().includes("/changelog")) {
    const changelogMatch = block.match(/\bhref=["']([^"']*\/changelog[^"']*)["']/i);
    if (changelogMatch?.[1]) return changelogMatch[1];
  }

  const wrappingHeadingMatch = block.match(
    /<a\b[^<>]*\bhref=["']([^"'#][^"']*)["'][^<>]*>\s*<h[1-3]\b/i
  );
  if (wrappingHeadingMatch?.[1]) return wrappingHeadingMatch[1];

  const insideHeadingMatch = block.match(
    /<h[1-3]\b[^<>]*>\s*<a\b[^<>]*\bhref=["']([^"'#][^"']*)["']/i
  );
  if (insideHeadingMatch?.[1]) return insideHeadingMatch[1];

  const anyHrefMatch = block.match(/\bhref=["']([^"'#][^"']*)["']/i);
  if (anyHrefMatch?.[1]) return anyHrefMatch[1];

  return source.url;
}

function extractArticleDate(block: string): string | undefined {
  const attrMatch = block.match(/<time\b[^<>]*\bdatetime=["']([^"']+)["'][^<>]*>/i);
  if (attrMatch?.[1]) return attrMatch[1];

  const textMatch = block.match(/<time\b[^<>]*>([^<>]{3,60})<\/time>/i);
  if (textMatch?.[1]) {
    const raw = compactWhitespace(textMatch[1]);
    if (!raw) return undefined;
    // Append UTC for date-only plain text (e.g. "Dec 21, 2026") so parsing is timezone-independent.
    if (!/(?:[zZ]|[+-]\d{2}:?\d{2}|\b(?:UTC|GMT)\b|\d{1,2}:\d{2})/.test(raw)) {
      const utcCandidate = `${raw} UTC`;
      if (!Number.isNaN(Date.parse(utcCandidate))) return utcCandidate;
    }
    return raw;
  }

  return undefined;
}

async function collectHtmlChangelog(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string
): Promise<CollectSourceOutput> {
  const fetched = await fetchText(
    source.url,
    {
      etag: prevSnapshot?.etag,
      lastModified: prevSnapshot?.lastModified,
    },
    sourceFetchOptions(source)
  );
  if (fetched.notModified) {
    return buildNotModifiedOutput(source, prevSnapshot, nowIso, fetched);
  }
  const html =
    fetched.text.length > MAX_HTML_CHANGELOG_CHARS
      ? fetched.text.slice(0, MAX_HTML_CHANGELOG_CHARS)
      : fetched.text;
  const lowerHtml = toIndexSafeLower(html);
  const candidates: RawCandidate[] = [];
  const seenUrls = new Set<string>();

  // Strategy 1: Parse leaf <article> blocks (supports nested layouts such as Anthropic News).
  const articleBlocks = extractLeafArticleBlocks(html, lowerHtml);
  for (const block of articleBlocks) {
    if (candidates.length >= limit) break;

    const headingHtml = extractFirstHeading(block);
    const title = compactWhitespace(stripHtml(headingHtml ?? ""));
    if (!title) continue;

    const rawHref = extractArticleHref(block, source);
    const resolvedUrl = sanitizeHttpUrl(rawHref, source.url, source.url);

    if (seenUrls.has(resolvedUrl + title)) continue;
    seenUrls.add(resolvedUrl + title);

    const rawDate = extractArticleDate(block);
    const rawText = stripHtml(block).slice(0, 2200);
    candidates.push({
      externalId: `${source.id}:${sha256(resolvedUrl + "::" + title).slice(0, 20)}`,
      title,
      url: resolvedUrl,
      publishedAt: toIsoDate(rawDate),
      rawText: rawText || title,
      contentHash: sha256(`${title}\n${rawText}`),
    });
  }

  // Strategy 2: Parse anchor links matching articleHrefPrefix (or /changelog/) if <article> tags are absent.
  if (candidates.length === 0) {
    const linkPrefix = source.articleHrefPrefix ?? "/changelog/";
    const escapedPrefix = escapeRegExp(linkPrefix);
    const linkHrefRegex = new RegExp(`\\bhref=["'](${escapedPrefix}[^"'#?]+)["']`, "i");

    let linkPos = 0;
    while (linkPos < html.length && candidates.length < limit) {
      const openIdx = lowerHtml.indexOf("<a", linkPos);
      if (openIdx === -1) break;
      const afterOpen = openIdx + 2;
      if (afterOpen < lowerHtml.length && isWordCharCode(lowerHtml.charCodeAt(afterOpen))) {
        linkPos = afterOpen;
        continue;
      }
      const openTagEnd = html.indexOf(">", afterOpen);
      if (openTagEnd === -1) break;

      const openTag = html.slice(openIdx, openTagEnd + 1);
      const hrefMatch = openTag.match(linkHrefRegex);
      if (!hrefMatch) {
        linkPos = openTagEnd + 1;
        continue;
      }

      const closeIdx = lowerHtml.indexOf("</a>", openTagEnd + 1);
      if (closeIdx === -1) break;

      const relHref = hrefMatch[1];
      const anchorInner = html.slice(openTagEnd + 1, closeIdx);
      linkPos = closeIdx + 4;

      const anchorText = compactWhitespace(stripHtml(anchorInner));
      if (!anchorText || anchorText.length < 4) continue;
      const resolvedUrl = sanitizeHttpUrl(relHref, source.url, source.url);
      if (seenUrls.has(resolvedUrl)) continue;
      seenUrls.add(resolvedUrl);

      candidates.push({
        externalId: `${source.id}:${relHref}`,
        title: anchorText.slice(0, 140),
        url: resolvedUrl,
        publishedAt: nowIso,
        rawText: anchorText,
        contentHash: sha256(`${resolvedUrl}\n${anchorText}`),
      });
    }
  }

  // Strategy 3: Fallback page-section hash diff.
  if (candidates.length === 0) {
    const plain = stripHtml(html).slice(0, 3000);
    const pageHash = sha256(plain);
    if (plain && pageHash !== prevSnapshot?.lastHash) {
      candidates.push({
        externalId: `${source.id}:${pageHash.slice(0, 16)}`,
        title: `${source.name} page change detected`,
        url: sanitizeHttpUrl(source.url),
        publishedAt: nowIso,
        rawText: plain.slice(0, 1500),
        contentHash: pageHash,
      });
    }
  }

  return {
    candidates,
    fetchedCount: candidates.length,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: sha256(candidates.map((c) => c.contentHash).join("|")),
      seenIds: [],
      ...(fetched.etag ? { etag: fetched.etag } : {}),
      ...(fetched.lastModified ? { lastModified: fetched.lastModified } : {}),
    },
  };
}

interface HnHit {
  objectID?: string;
  title?: string;
  url?: string | null;
  story_text?: string | null;
  author?: string;
  points?: number;
  num_comments?: number;
  created_at?: string;
}

async function collectHnAlgolia(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string
): Promise<CollectSourceOutput> {
  const fetched = await fetchText(
    source.url,
    {
      etag: prevSnapshot?.etag,
      lastModified: prevSnapshot?.lastModified,
    },
    sourceFetchOptions(source)
  );
  if (fetched.notModified) {
    return buildNotModifiedOutput(source, prevSnapshot, nowIso, fetched);
  }
  const json = JSON.parse(fetched.text) as { hits?: HnHit[] };
  const hits = Array.isArray(json.hits) ? json.hits : [];

  const hnTopicRegex =
    source.topicFilter === "hardware" ? HARDWARE_TOPIC_REGEX : AI_TOPIC_REGEX;

  const aiHits = hits.filter((hit) => {
    const title = compactWhitespace(hit.title ?? "");
    if (!title) return false;
    const body = stripHtml(hit.story_text ?? "");
    return hnTopicRegex.test(`${title}\n${body}`);
  });

  const candidates: RawCandidate[] = aiHits.slice(0, limit).map((hit) => {
    const id = String(hit.objectID ?? sha256(hit.title ?? nowIso).slice(0, 12));
    const title = compactWhitespace(hit.title ?? "Untitled HN Story");
    const hnUrl = `https://news.ycombinator.com/item?id=${id}`;
    const targetUrl = sanitizeHttpUrl(hit.url, hnUrl);
    const body = stripHtml(hit.story_text ?? "").slice(0, 1500);
    const rawText = [
      `Engagement: ${hit.points ?? 0} points, ${hit.num_comments ?? 0} comments on Hacker News`,
      hit.author ? `Author: ${hit.author}` : "",
      `HN Discussion: ${hnUrl}`,
      body ? `Excerpt: ${body}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    return {
      externalId: `${source.id}:${id}`,
      title,
      url: targetUrl,
      publishedAt: toIsoDate(hit.created_at),
      rawText,
      contentHash: sha256(`${id}:${title}:${body.slice(0, 200)}`),
    };
  });

  return {
    candidates,
    fetchedCount: aiHits.length,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: sha256(candidates.map((c) => c.contentHash).join("|")),
      seenIds: [],
      ...(fetched.etag ? { etag: fetched.etag } : {}),
      ...(fetched.lastModified ? { lastModified: fetched.lastModified } : {}),
    },
  };
}

interface HfDailyPaperEntry {
  publishedAt?: string;
  title?: string;
  summary?: string;
  paper?: {
    id?: string;
    title?: string;
    summary?: string;
    publishedAt?: string;
    upvotes?: number;
  };
}

async function collectHfDailyPapers(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string
): Promise<CollectSourceOutput> {
  const fetched = await fetchText(
    source.url,
    {
      etag: prevSnapshot?.etag,
      lastModified: prevSnapshot?.lastModified,
    },
    sourceFetchOptions(source)
  );
  if (fetched.notModified) {
    return buildNotModifiedOutput(source, prevSnapshot, nowIso, fetched);
  }
  const entries = JSON.parse(fetched.text) as HfDailyPaperEntry[];
  const list = Array.isArray(entries) ? entries : [];

  const sorted = [...list].sort(
    (a, b) => (b.paper?.upvotes ?? 0) - (a.paper?.upvotes ?? 0)
  );

  const candidates: RawCandidate[] = [];
  for (const entry of sorted.slice(0, limit)) {
    const paper = entry.paper;
    const paperId = paper?.id?.trim();
    const title = compactWhitespace(paper?.title ?? entry.title ?? "");
    if (!paperId || !title) continue;

    const abstractText = compactWhitespace(paper?.summary ?? entry.summary ?? "").slice(0, 1800);
    const upvotes = paper?.upvotes ?? 0;
    const rawText = [
      `Hugging Face Daily Papers (${upvotes} upvotes)`,
      abstractText ? `Abstract: ${abstractText}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    candidates.push({
      externalId: `${source.id}:${paperId}`,
      title,
      url: `https://huggingface.co/papers/${paperId}`,
      publishedAt: toIsoDate(paper?.publishedAt ?? entry.publishedAt),
      rawText,
      contentHash: sha256(`${paperId}:${title}`),
    });
  }

  return {
    candidates,
    fetchedCount: list.length,
    nextSnapshot: {
      sourceId: source.id,
      lastCheckedAt: nowIso,
      lastSuccessAt: nowIso,
      lastHash: sha256(candidates.map((c) => c.contentHash).join("|")),
      seenIds: [],
      ...(fetched.etag ? { etag: fetched.etag } : {}),
      ...(fetched.lastModified ? { lastModified: fetched.lastModified } : {}),
    },
  };
}

export async function collectFromSource(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit = 5
): Promise<CollectSourceOutput> {
  const nowIso = new Date().toISOString();

  switch (source.type) {
    case "rss":
    case "atom":
      return collectRssOrAtom(source, prevSnapshot, limit, nowIso);
    case "openrouter_models":
      return collectOpenRouterModels(source, prevSnapshot, limit, nowIso);
    case "html_changelog":
      return collectHtmlChangelog(source, prevSnapshot, limit, nowIso);
    case "hn_algolia":
      return collectHnAlgolia(source, prevSnapshot, limit, nowIso);
    case "hf_daily_papers":
      return collectHfDailyPapers(source, prevSnapshot, limit, nowIso);
  }
}
