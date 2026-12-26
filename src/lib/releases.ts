import { sanitizeSummaryLines, isGenericDevImpact } from "./text";
import { isPrereleaseItem, isPrereleaseVersion } from "./prerelease";
import type { UpdateItem } from "./types";

export { isPrereleaseItem, isPrereleaseVersion } from "./prerelease";

export const MAX_STABLE_OFFICIAL_ITEMS = 120;
export const MAX_PRERELEASE_ITEMS = 30;

/**
 * Normalize an official item before storage so stale KV entries also get cleaned.
 * Rumors are returned unchanged.
 */
export function normalizeStoredOfficialItem(item: UpdateItem): UpdateItem {
  if (item.track !== "official") return item;

  const prerelease = item.isPrerelease ?? isPrereleaseVersion(item.title, item.headline);
  const devImpact = isGenericDevImpact(item.devImpact) ? undefined : item.devImpact;

  return {
    ...item,
    isPrerelease: prerelease,
    importance: prerelease ? "patch" : item.importance,
    summary: sanitizeSummaryLines(item.summary ?? []),
    devImpact,
  };
}

function publishedTime(item: UpdateItem): number {
  const time = Date.parse(item.publishedAt);
  return Number.isFinite(time) ? time : 0;
}

/**
 * Detect bare version/build tags (e.g. "b13716", "v0.40.26-rc1",
 * "rust-v0.177.0-alpha.2") that carry no human-readable context.
 */
export function isBareReleaseTitle(title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (!/\d/.test(trimmed)) return false;
  return /^[A-Za-z0-9._+-]+$/.test(trimmed);
}

/**
 * Build a context-rich headline for official release items.
 *
 * Raw release notes often use only a version tag as the title (e.g. "b13716"
 * or "v0.40.26"). Combine the source name, version tag and the first
 * substantive change line so feeds read like a human-curated changelog
 * instead of a list of bare build numbers. Human-written titles and titles
 * without a substantive summary are returned unchanged.
 */
export function buildOfficialHeadline(args: {
  sourceName: string;
  title: string;
  headline: string;
  summary: readonly string[];
  isPrerelease: boolean;
}): string {
  const { sourceName, title, headline, summary, isPrerelease } = args;
  const baseTitle = (title || headline).trim();
  if (!baseTitle || !isBareReleaseTitle(baseTitle)) return headline;

  const firstLine = summary.map((line) => line.trim()).find((line) => line.length > 0);
  if (!firstLine) return headline;

  const normalizedTitle = baseTitle.toLowerCase();
  const normalizedLine = firstLine.toLowerCase();
  // Skip when the headline already carries the change text.
  if (normalizedLine.includes(normalizedTitle)) return headline;
  if (headline.trim().toLowerCase() !== normalizedTitle) return headline;

  const context = firstLine.length > 96 ? `${firstLine.slice(0, 95).trimEnd()}…` : firstLine;
  const tag = isPrerelease ? `${baseTitle} (pre-release)` : baseTitle;
  return `${sourceName} ${tag} — ${context}`;
}

/**
 * Keep a bounded official feed with separate slots for stable and pre-release items.
 */
export function selectOfficialItemsForStorage(items: UpdateItem[], max = 150): UpdateItem[] {
  const sorted = [...items].sort((a, b) => publishedTime(b) - publishedTime(a));
  const prerelease = sorted.filter(isPrereleaseItem).slice(0, MAX_PRERELEASE_ITEMS);
  const stableLimit = Math.min(
    MAX_STABLE_OFFICIAL_ITEMS + Math.max(0, MAX_PRERELEASE_ITEMS - prerelease.length),
    Math.max(0, max - prerelease.length)
  );
  const stable = sorted.filter((item) => !isPrereleaseItem(item)).slice(0, stableLimit);
  return [...stable, ...prerelease].sort((a, b) => publishedTime(b) - publishedTime(a));
}
