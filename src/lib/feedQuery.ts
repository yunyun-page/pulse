import {
  filterUpdates,
  isCredibilityFilter,
  isImportanceFilter,
  type CredibilityFilter,
  type ImportanceFilter,
} from "./filter";
import {
  isRumorType,
  parseFeedFilters,
  type FeedFilterState,
} from "./feedFilterParams";
import { isPrereleaseItem } from "./prerelease";
import { selectJsonLdItems, type VendorHubInfo } from "./seo";
import type { Locale } from "./i18n/config";
import type {
  Audience,
  Domain,
  RumorType,
  StoreData,
  Track,
  UpdateItem,
} from "./types";

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const DEFAULT_PINNED_AI = ["OpenAI", "Anthropic", "Google", "Cursor"];
export const DEFAULT_PINNED_HARDWARE = ["NVIDIA", "AMD", "Apple", "Intel"];

export function getDefaultPinnedVendors(domain: Domain): string[] {
  return domain === "hardware" ? DEFAULT_PINNED_HARDWARE : DEFAULT_PINNED_AI;
}

export interface FeedCounts {
  officialStableCount: number;
  officialTotalCount: number;
  hiddenPrereleaseCount: number;
  rumorCount: number;
}

export interface FeedSummary {
  counts: FeedCounts;
  rumorVendors: string[];
}

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function toUrlSearchParams(raw?: RawSearchParams | null): URLSearchParams {
  const params = new URLSearchParams();
  if (!raw) return params;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") {
      params.set(key, value);
    } else if (Array.isArray(value) && typeof value[0] === "string") {
      params.set(key, value[0]);
    }
  }
  return params;
}

export function parseLimit(raw: string | null): number {
  if (raw === null || raw.trim() === "") return DEFAULT_PAGE_SIZE;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(MAX_PAGE_SIZE, parsed);
}

export function parseOffset(raw: string | null): number {
  if (raw === null || raw.trim() === "") return 0;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function parseBooleanParam(raw: string | null): boolean {
  return raw === "1" || raw === "true";
}

/**
 * Parse a comma-separated `vendors` query parameter.
 * Returns `undefined` when the parameter is absent so callers can distinguish
 * "no pinned-vendor filter" from "pinned-vendor filter with zero pinned vendors".
 */
export function parseVendorsParam(raw: string | null): string[] | undefined {
  if (raw === null) return undefined;
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
    )
  ).sort();
}

export function computeFeedSummary(updates: readonly UpdateItem[]): FeedSummary {
  let officialTotalCount = 0;
  let hiddenPrereleaseCount = 0;
  let rumorCount = 0;
  const rumorVendorSet = new Set<string>();

  for (const item of updates) {
    if (item.track === "official") {
      officialTotalCount += 1;
      if (isPrereleaseItem(item)) {
        hiddenPrereleaseCount += 1;
      }
    } else if (item.track === "rumor") {
      rumorCount += 1;
      if (item.vendor) {
        rumorVendorSet.add(item.vendor);
      }
    }
  }

  return {
    counts: {
      officialStableCount: officialTotalCount - hiddenPrereleaseCount,
      officialTotalCount,
      hiddenPrereleaseCount,
      rumorCount,
    },
    rumorVendors: Array.from(rumorVendorSet),
  };
}

export interface NormalizedFeedQuery {
  track: Track | "all";
  audience: "all" | Audience;
  importance: ImportanceFilter;
  credibility: CredibilityFilter;
  rumorType: "all" | RumorType;
  vendor: string;
  scopeVendor: string;
  sourceId: string;
  query: string;
  includePrereleases: boolean;
  /** Defined when pinned-vendor filtering is active. */
  vendors?: string[];
  limit: number;
  offset: number;
}

export function parseUpdatesApiQuery(
  searchParams: Pick<URLSearchParams, "get">
): NormalizedFeedQuery {
  const rawTrack = searchParams.get("track");
  const rawAudience = searchParams.get("audience");
  const rawImportance = searchParams.get("importance") ?? "";
  const rawCredibility = searchParams.get("credibility") ?? "";
  const rawRumorType = searchParams.get("rumorType") ?? "";
  const rawVendor = searchParams.get("vendor")?.trim() || "all";
  const rawScopeVendor = searchParams.get("scopeVendor")?.trim() || "";
  const rawSourceId = searchParams.get("sourceId")?.trim() || "";
  const rawQuery = searchParams.get("q")?.trim() ?? "";
  const rawIncludePrereleases =
    searchParams.get("includePrereleases") ?? searchParams.get("prerelease");
  const vendors = parseVendorsParam(searchParams.get("vendors"));

  return {
    track: rawTrack === "official" || rawTrack === "rumor" ? rawTrack : "all",
    audience:
      rawAudience === "developer" || rawAudience === "general"
        ? rawAudience
        : "all",
    importance: isImportanceFilter(rawImportance) ? rawImportance : "all",
    credibility: isCredibilityFilter(rawCredibility) ? rawCredibility : "all",
    rumorType: isRumorType(rawRumorType) ? rawRumorType : "all",
    vendor: rawVendor,
    scopeVendor: rawScopeVendor,
    sourceId: rawSourceId,
    query: rawQuery,
    includePrereleases: parseBooleanParam(rawIncludePrereleases),
    vendors,
    limit: parseLimit(searchParams.get("limit")),
    offset: parseOffset(searchParams.get("offset")),
  };
}

export interface FeedQueryResult {
  updates: UpdateItem[];
  total: number;
  hasMore: boolean;
  offset: number;
  limit: number;
  counts: FeedCounts;
  rumorVendors: string[];
}

export function queryFeedUpdates(
  allUpdates: readonly UpdateItem[],
  query: NormalizedFeedQuery
): FeedQueryResult {
  const scopedUpdates = query.scopeVendor
    ? allUpdates.filter((item) => item.vendor === query.scopeVendor)
    : allUpdates;

  const { counts, rumorVendors } = computeFeedSummary(scopedUpdates);

  const preFiltered = query.includePrereleases
    ? scopedUpdates
    : scopedUpdates.filter(
        (item) => item.track !== "official" || !isPrereleaseItem(item)
      );

  const filtered = filterUpdates(preFiltered, {
    track: query.track,
    audience: query.audience,
    importance: query.importance,
    credibility: query.credibility,
    rumorType: query.rumorType,
    vendor: query.vendor,
    sourceId: query.sourceId,
    query: query.query,
    subscribedOnly: query.vendors !== undefined,
    pinnedVendors: query.vendors,
  });

  const total = filtered.length;
  const updates = filtered.slice(query.offset, query.offset + query.limit);
  const hasMore = query.offset + updates.length < total;

  return {
    updates,
    total,
    hasMore,
    offset: query.offset,
    limit: query.limit,
    counts,
    rumorVendors,
  };
}

export interface ClientQueryArgs {
  domain: Domain;
  locale?: Locale;
  filters: FeedFilterState;
  vendorScope?: string;
  pinnedVendors?: readonly string[];
  searchQuery?: string;
}

/**
 * Build canonical `/api/updates` query params for a client filter state
 * (without pagination offset/limit).
 */
export function buildUpdatesApiParams({
  domain,
  locale,
  filters,
  vendorScope,
  pinnedVendors = [],
  searchQuery,
}: ClientQueryArgs): URLSearchParams {
  const params = new URLSearchParams();
  params.set("domain", domain === "hardware" ? "compute" : "ai");
  params.set("track", filters.track);
  if (locale) {
    params.set("locale", locale);
  }

  if (vendorScope) {
    params.set("scopeVendor", vendorScope);
  }
  if (filters.vendor && filters.vendor !== "all") {
    params.set("vendor", filters.vendor);
  }

  const trimmedQuery = (searchQuery ?? filters.query).trim();
  if (trimmedQuery) {
    params.set("q", trimmedQuery);
  }

  if (filters.track === "official") {
    if (filters.audience !== "all") {
      params.set("audience", filters.audience);
    }
    if (filters.majorOnly) {
      params.set("importance", "major");
    }
    if (filters.includePrereleases) {
      params.set("includePrereleases", "1");
    }
    if (filters.subscribedOnly) {
      const normalizedVendors = Array.from(
        new Set(pinnedVendors.map((v) => v.trim()).filter(Boolean))
      ).sort();
      params.set("vendors", normalizedVendors.join(","));
    }
  } else {
    if (filters.credibility !== "all") {
      params.set("credibility", filters.credibility);
    }
    if (filters.rumorType !== "all") {
      params.set("rumorType", filters.rumorType);
    }
  }

  return params;
}

export function buildFeedQueryKey(args: ClientQueryArgs): string {
  return buildUpdatesApiParams(args).toString();
}

/**
 * Reconcile a poll response with the already loaded feed.
 *
 * Poll requests are capped at MAX_PAGE_SIZE, so a poll for a feed with more
 * loaded items must not truncate the visible list. Keep the loaded list when
 * the poll window is smaller, unless the server total shows the feed really
 * shrank to (or below) the poll window.
 */
export function reconcilePolledUpdates<T>(
  loaded: readonly T[],
  polled: readonly T[],
  total: number
): T[] {
  if (polled.length >= loaded.length) return [...polled];
  if (total <= polled.length) return [...polled];
  return [...loaded];
}

export async function computeQueryEtag(params: {
  domain: Domain;
  lastSyncedAt: string | null;
  query: NormalizedFeedQuery;
  locale: Locale;
  total: number;
  buildId: string;
}): Promise<string> {
  const { domain, lastSyncedAt, query, locale, total, buildId } = params;
  const signature = JSON.stringify([
    domain,
    locale,
    query.track,
    query.audience,
    query.importance,
    query.credibility,
    query.rumorType,
    query.vendor,
    query.scopeVendor,
    query.sourceId,
    query.query,
    query.includePrereleases ? 1 : 0,
    query.vendors ?? null,
  ]);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(signature)
  );
  const queryHash = Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `W/"${lastSyncedAt ?? "none"}-${queryHash}-${query.offset}-${query.limit}-${total}-${buildId}"`;
}

export interface InitialFeedData {
  initialFilters: FeedFilterState;
  initialQuery: NormalizedFeedQuery;
  initialUpdates: UpdateItem[];
  initialTotal: number;
  initialHasMore: boolean;
  initialCounts: FeedCounts;
  initialRumorVendors: string[];
  jsonLdItems: UpdateItem[];
}

export function prepareInitialFeedData(args: {
  store: Pick<StoreData, "updates">;
  domain: Domain;
  hub?: Pick<VendorHubInfo, "vendor">;
  searchParams?: RawSearchParams | null;
  pageSize?: number;
}): InitialFeedData {
  const {
    store,
    domain,
    hub,
    searchParams,
    pageSize = DEFAULT_PAGE_SIZE,
  } = args;
  const defaultVendor = hub?.vendor ?? "all";
  const initialFilters = parseFeedFilters(
    toUrlSearchParams(searchParams),
    defaultVendor
  );
  const scopedUpdates = hub
    ? store.updates.filter((item) => item.vendor === hub.vendor)
    : store.updates;

  const jsonLdItems = selectJsonLdItems(scopedUpdates);
  const pinnedVendors =
    initialFilters.track === "official" && initialFilters.subscribedOnly
      ? [...getDefaultPinnedVendors(domain)].sort()
      : undefined;

  const initialQuery: NormalizedFeedQuery = {
    track: initialFilters.track,
    audience:
      initialFilters.track === "official" ? initialFilters.audience : "all",
    importance:
      initialFilters.track === "official" && initialFilters.majorOnly
        ? "major"
        : "all",
    credibility:
      initialFilters.track === "rumor" ? initialFilters.credibility : "all",
    rumorType:
      initialFilters.track === "rumor" ? initialFilters.rumorType : "all",
    vendor: initialFilters.vendor,
    scopeVendor: hub?.vendor ?? "",
    sourceId: "",
    query: initialFilters.query.trim(),
    includePrereleases:
      initialFilters.track === "official"
        ? initialFilters.includePrereleases
        : false,
    vendors: pinnedVendors,
    limit: pageSize,
    offset: 0,
  };

  const result = queryFeedUpdates(store.updates, initialQuery);

  return {
    initialFilters,
    initialQuery,
    initialUpdates: result.updates,
    initialTotal: result.total,
    initialHasMore: result.hasMore,
    initialCounts: result.counts,
    initialRumorVendors: result.rumorVendors,
    jsonLdItems,
  };
}
