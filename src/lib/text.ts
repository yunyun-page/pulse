import { createHash } from "node:crypto";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

function decodeNumericEntity(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
    return "";
  }
  // Strip XML 1.0 illegal C0 control characters (keep \t, \n, \r),
  // UTF-16 surrogate code points, and non-characters U+FFFE / U+FFFF.
  if (
    code <= 0x08 ||
    code === 0x0b ||
    code === 0x0c ||
    (code >= 0x0e && code <= 0x1f) ||
    (code >= 0xd800 && code <= 0xdfff) ||
    code === 0xfffe ||
    code === 0xffff
  ) {
    return "";
  }
  return String.fromCodePoint(code);
}

/**
 * Decode common named and numeric HTML entities.
 */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#(?:x|X)[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return decodeNumericEntity(code);
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return decodeNumericEntity(code);
    }
    return NAMED_ENTITIES[entity] ?? full;
  });
}

export const MAX_STRIP_HTML_INPUT_CHARS = 250_000;
export const MAX_SUMMARY_LINE_INPUT_CHARS = 100_000;

export function toIndexSafeLower(input: string): string {
  const lower = input.toLowerCase();
  if (lower.length === input.length) return lower;
  return input.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

/**
 * Remove `<tagName ...>...</tagName>` blocks in a single linear O(N) pass.
 * Stops scanning immediately when an opening tag has no matching closing tag.
 */
function removeTagBlocks(input: string, tagName: string): string {
  const openNeedle = `<${tagName}`;
  const closeNeedle = `</${tagName}>`;
  const lower = toIndexSafeLower(input);

  let openIdx = lower.indexOf(openNeedle);
  if (openIdx === -1) return input;

  const parts: string[] = [];
  let pos = 0;

  while (openIdx !== -1) {
    const closeIdx = lower.indexOf(closeNeedle, openIdx + openNeedle.length);
    if (closeIdx === -1) {
      break;
    }
    parts.push(input.slice(pos, openIdx), " ");
    pos = closeIdx + closeNeedle.length;
    openIdx = lower.indexOf(openNeedle, pos);
  }

  if (pos === 0) return input;
  parts.push(input.slice(pos));
  return parts.join("");
}

/**
 * Strip HTML tags, decode entities, and normalize whitespace.
 */
export function stripHtml(input: string): string {
  const bounded =
    input.length > MAX_STRIP_HTML_INPUT_CHARS
      ? input.slice(0, MAX_STRIP_HTML_INPUT_CHARS)
      : input;
  const withoutScripts = removeTagBlocks(removeTagBlocks(bounded, "script"), "style");
  const withLineBreaks = withoutScripts
    .replace(/<\/(p|div|li|h[1-6]|tr|br\s*\/?)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n");
  const withoutTags = withLineBreaks.replace(/<[^<>]+>/g, " ");
  const decoded = decodeHtmlEntities(withoutTags);
  return decoded
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Collapse all whitespace into single spaces for compact text display.
 */
export function compactWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

const SUMMARY_HEADINGS = new Set([
  "what's changed",
  "whats changed",
  "patch changes",
  "changes",
  "full changelog",
  "new contributors",
  "contributors",
]);

const BOILERPLATE_PREFIX =
  /^(?:co-authored-by|signed-off-by|reviewed-by|acked-by|tested-by|reported-by|assisted-by|attestations?)\s*:/i;

/**
 * Truncate at a word boundary and append an ellipsis without exceeding maxChars.
 */
export function truncateAtWord(input: string, maxChars = 180): string {
  const text = compactWhitespace(input);
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, Math.max(1, maxChars - 1));
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace >= Math.floor(maxChars * 0.6) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[\s,;:.!?-]+$/, "")}…`;
}

function isAsciiLetter(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isWordCode(code: number): boolean {
  return isAsciiLetter(code) || (code >= 48 && code <= 57) || code === 95;
}

function isEmailLocalChar(code: number): boolean {
  return isWordCode(code) || code === 46 || code === 43 || code === 45; // . + -
}

function isEmailDomainChar(code: number): boolean {
  return isWordCode(code) || code === 46 || code === 45; // . -
}

/**
 * Strip inline email addresses matching /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi in O(N) time.
 */
function stripEmails(text: string): string {
  if (!text.includes("@")) return text;

  const parts: string[] = [];
  let cursor = 0;
  let searchFrom = 0;

  while (searchFrom < text.length) {
    const atIdx = text.indexOf("@", searchFrom);
    if (atIdx === -1) break;

    let localStart = atIdx;
    while (localStart > cursor && isEmailLocalChar(text.charCodeAt(localStart - 1))) {
      localStart--;
    }

    let domainEnd = atIdx + 1;
    while (domainEnd < text.length && isEmailDomainChar(text.charCodeAt(domainEnd))) {
      domainEnd++;
    }

    let matchEnd = -1;
    let scan = domainEnd;
    while (scan > atIdx + 1) {
      let end = scan;
      while (end > atIdx + 1 && !isAsciiLetter(text.charCodeAt(end - 1))) {
        end--;
      }
      let letterStart = end;
      while (letterStart > atIdx + 1 && isAsciiLetter(text.charCodeAt(letterStart - 1))) {
        letterStart--;
      }
      if (
        end - letterStart >= 2 &&
        letterStart > atIdx + 2 &&
        text.charCodeAt(letterStart - 1) === 46
      ) {
        matchEnd = end;
        break;
      }
      scan = letterStart;
    }

    if (localStart < atIdx && matchEnd !== -1) {
      parts.push(text.slice(cursor, localStart));
      cursor = matchEnd;
      searchFrom = matchEnd;
    } else {
      searchFrom = domainEnd;
    }
  }

  if (cursor === 0) return text;
  parts.push(text.slice(cursor));
  return parts.join("");
}

/**
 * Clean a single release-note line, dropping boilerplate, trailers, URLs, and emails.
 */
export function cleanSummaryLine(line: string): string | null {
  const boundedLine =
    line.length > MAX_SUMMARY_LINE_INPUT_CHARS
      ? line.slice(0, MAX_SUMMARY_LINE_INPUT_CHARS)
      : line;
  let text = compactWhitespace(boundedLine.replace(/^[\s>*#•\-–—]+/, ""));
  if (!text) return null;

  const normalized = text.toLowerCase();
  if (SUMMARY_HEADINGS.has(normalized)) return null;
  if (BOILERPLATE_PREFIX.test(text)) return null;
  if (/^updated?\s+dependencies?\b/i.test(text)) return null;
  if (/^(?:fixes|closes)\s+#\d+/i.test(text)) return null;
  if (/^https?:\/\/\S+$/i.test(text)) return null;
  if (/^<!--/.test(text)) return null;
  if (/^-{3,}$/.test(text)) return null;
  if (/^published on the official .+ channel\.?$/i.test(text)) return null;

  text = text
    .replace(/\s+by\s+@[\w-]+\s+in\s+https?:\/\/\S+/gi, "")
    .replace(
      /\b(?:co-authored-by|signed-off-by|reviewed-by|acked-by|tested-by|reported-by|assisted-by)\s*:.*$/gi,
      ""
    )
    .replace(/https?:\/\/\S+/gi, "");
  text = stripEmails(text).replace(/\s*\[\s*[0-9a-f]{7,40}\s*\]/gi, "");

  text = compactWhitespace(text);
  if (text.length < 12) return null;
  return truncateAtWord(text, 180);
}

/**
 * Clean and deduplicate summary lines for compact display.
 */
export function sanitizeSummaryLines(lines: string[], maxLines = 3): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    const cleaned = cleanSummaryLine(line);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= maxLines) break;
  }

  return result;
}

/**
 * Re-exported from `./devimpact` so server callers keep importing text helpers
 * from a single module. The implementation lives in a client-safe file.
 */
export { isGenericDevImpact } from "./devimpact";

/**
 * Compute a short SHA-256 hex digest for diff detection.
 */
export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

/**
 * Safely parse a date string into ISO-8601 format, falling back to now.
 */
export function toIsoDate(value?: string | number | null): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const d = new Date(value.trim());
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

const TRACKING_PARAMS = new Set([
  "ref",
  "source",
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "twclid",
  "ttclid",
  "igshid",
  "li_fat_id",
  "mc_cid",
  "mc_eid",
  "vero_id",
  "_ga",
]);

/**
 * Normalize a URL by stripping www., hash fragments, trailing slashes, and tracking parameters.
 */
export function canonicalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of Array.from(parsed.searchParams.keys())) {
      const lower = key.toLowerCase();
      if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    const pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    const search = parsed.searchParams.toString();
    return `${parsed.protocol}//${parsed.hostname}${pathname}${search ? `?${search}` : ""}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}
