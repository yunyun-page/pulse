import { parseUpdatesApiQuery, queryFeedUpdates } from "./feedQuery";
import type { UpdateItem } from "./types";

const FILTER_PARAM_KEYS = [
  "track",
  "audience",
  "importance",
  "credibility",
  "rumorType",
  "vendor",
  "sourceId",
  "q",
  "includePrereleases",
  "prerelease",
  "vendors",
  "limit",
] as const;

/**
 * Select items for an RSS feed endpoint.
 *
 * With no filter parameters the full feed is returned (matching the historic
 * behavior). Any recognized query parameter activates the same filtering
 * contract as `/api/updates` (track/vendor/credibility/q/limit...), so feeds
 * can be personalized without a server-side subscription store.
 */
export function selectRssItems(
  updates: readonly UpdateItem[],
  searchParams: URLSearchParams
): UpdateItem[] {
  const hasFilter = FILTER_PARAM_KEYS.some((key) => searchParams.has(key));
  if (!hasFilter) return [...updates];

  const query = parseUpdatesApiQuery(searchParams);
  const limit = searchParams.has("limit") ? query.limit : 50;
  return queryFeedUpdates(updates, { ...query, limit, offset: 0 }).updates;
}

/** Stable suffix for ETags: empty when no filters are active. */
export function rssQuerySignature(searchParams: URLSearchParams): string {
  const hasFilter = FILTER_PARAM_KEYS.some((key) => searchParams.has(key));
  if (!hasFilter) return "";
  const normalized = new URLSearchParams();
  for (const key of FILTER_PARAM_KEYS) {
    const value = searchParams.get(key);
    if (value) normalized.set(key, value);
  }
  return normalized.toString();
}
