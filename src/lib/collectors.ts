import { XMLParser } from "fast-xml-parser";
import { compactWhitespace, sha256, stripHtml, toIsoDate } from "./text";
import { sanitizeHttpUrl } from "./url";
import type { RawCandidate, SourceConfig, SourceSnapshot } from "./types";

const REQUEST_HEADERS = {
  "User-Agent": "PulseBot/0.1 (+https://pulse.yunyun.page)",
  Accept: "application/rss+xml, application/atom+xml, application/xml, application/json, text/html, */*",
};

const AI_TOPIC_REGEX =
  /\b(ai|llm|openai|gpt-?\d|chatgpt|anthropic|claude|gemini|deepmind|deepseek|xai|grok|cursor|mistral|llama|qwen|ollama|nvidia|hugging\s*face|diffusion|agentic|mcp|inference|transformer)\b/i;

const HARDWARE_TOPIC_REGEX =
  /\b(gpu|vram|blackwell|rubin|hopper|b200|gb200|b300|rtx|radeon|instinct|mi3\d\d|mi4\d\d|cuda|rocm|epyc|ryzen|xeon|apple\s*silicon|m[3-9]\s*(pro|max|ultra)?|mac\s*(studio|mini|pro|book)|unified\s*memory|mlx|npu|tpu|trainium|asic|hbm\d*|gddr\d*|tsmc|2nm|3nm|cowos|wafer|foundry|pcie|nvlink|infiniband|tensorrt|openvino|sglang|quantiz\w*|workstation|dgx|chip|silicon|semiconductor|fp4|fp8)\b/i;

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

export async function fetchText(
  url: string,
  validators?: ConditionalValidators,
  maxBytes: number = DEFAULT_MAX_RESPONSE_BYTES
): Promise<FetchTextResult> {
  const headers: Record<string, string> = { ...REQUEST_HEADERS };
  const prevEtag = validators?.etag?.trim() || undefined;
  const prevLastModified = validators?.lastModified?.trim() || undefined;
  if (prevEtag) {
    headers["If-None-Match"] = prevEtag;
  }
  if (prevLastModified) {
    headers["If-Modified-Since"] = prevLastModified;
  }

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(10000),
  });

  const responseEtag = res.headers.get("etag")?.trim() || undefined;
  const responseLastModified = res.headers.get("last-modified")?.trim() || undefined;

  if (res.status === 304) {
    return {
      notModified: true,
      etag: responseEtag ?? prevEtag,
      lastModified: responseLastModified ?? prevLastModified,
    };
  }

  if (!res.ok) {
    await res.body?.cancel?.().catch(() => {});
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
<<<<<<< HEAD
    text: await readResponseTextWithLimit(res, MAX_RESPONSE_BYTES),
=======
    text: await readResponseTextWithLimit(res, maxBytes),
>>>>>>> origin/stitch/fix-collector-response-size-limit-jm1-8dbefb4b-5969-45b8-bc6a-e6d8154dfff7
    etag: responseEtag,
    lastModified: responseLastModified,
  };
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
  const fetched = await fetchText(source.url, {
    etag: prevSnapshot?.etag,
    lastModified: prevSnapshot?.lastModified,
  });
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
  const fetched = await fetchText(source.url, {
    etag: prevSnapshot?.etag,
    lastModified: prevSnapshot?.lastModified,
  });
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

function toIndexSafeLower(input: string): string {
  const lower = input.toLowerCase();
  if (lower.length === input.length) return lower;
  return input.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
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

async function collectHtmlChangelog(
  source: SourceConfig,
  prevSnapshot: SourceSnapshot | undefined,
  limit: number,
  nowIso: string
): Promise<CollectSourceOutput> {
  const fetched = await fetchText(source.url, {
    etag: prevSnapshot?.etag,
    lastModified: prevSnapshot?.lastModified,
  });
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

  // Strategy 1: Parse <article> blocks commonly used by Cursor Changelog and similar sites.
  let pos = 0;
  while (pos < html.length && candidates.length < limit) {
    const openIdx = lowerHtml.indexOf("<article", pos);
    if (openIdx === -1) break;
    const afterOpen = openIdx + 8;
    if (afterOpen < lowerHtml.length && isWordCharCode(lowerHtml.charCodeAt(afterOpen))) {
      pos = afterOpen;
      continue;
    }
    const openTagEnd = html.indexOf(">", afterOpen);
    if (openTagEnd === -1) break;
    const closeIdx = lowerHtml.indexOf("</article>", openTagEnd + 1);
    if (closeIdx === -1) break;

    const block = html.slice(openTagEnd + 1, closeIdx);
    pos = closeIdx + 10;

    const hrefMatch = block.match(/href=["']([^"']*\/changelog[^"']*)["']/i);
    const headingHtml = extractFirstHeading(block);
    const timeMatch = block.match(/<time\b[^<>]*datetime=["']([^"']+)["'][^<>]*>/i);

    const title = compactWhitespace(stripHtml(headingHtml ?? ""));
    if (!title) continue;

    const rawHref = hrefMatch?.[1] ?? "/changelog";
    const resolvedUrl = sanitizeHttpUrl(rawHref, source.url, source.url);

    if (seenUrls.has(resolvedUrl + title)) continue;
    seenUrls.add(resolvedUrl + title);

    const rawText = stripHtml(block).slice(0, 2200);
    candidates.push({
      externalId: `${source.id}:${sha256(resolvedUrl + "::" + title).slice(0, 20)}`,
      title,
      url: resolvedUrl,
      publishedAt: toIsoDate(timeMatch?.[1]),
      rawText: rawText || title,
      contentHash: sha256(`${title}\n${rawText}`),
    });
  }

  // Strategy 2: Parse changelog anchor links if <article> tags are absent.
  if (candidates.length === 0) {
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
      const hrefMatch = openTag.match(/\bhref=["'](\/changelog\/[^"'#?]+)["']/i);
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
  const fetched = await fetchText(source.url, {
    etag: prevSnapshot?.etag,
    lastModified: prevSnapshot?.lastModified,
  });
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
  const fetched = await fetchText(source.url, {
    etag: prevSnapshot?.etag,
    lastModified: prevSnapshot?.lastModified,
  });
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
