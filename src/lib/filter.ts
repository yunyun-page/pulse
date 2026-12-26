import type {
  Audience,
  ClientUpdateItem,
  CredibilityLevel,
  Importance,
  RumorType,
  Track,
  UpdateItem,
} from "./types";

type FilterableUpdateItem = ClientUpdateItem & {
  sourceId?: string;
  translations?: UpdateItem["translations"];
};

/**
 * Single source of truth for feed filtering.
 *
 * Both `GET /api/updates` and the client-side feed use these helpers so the
 * query-string contract and the in-browser filter state can never drift apart.
 */

export type CredibilityFilter =
  | "all"
  | CredibilityLevel
  | "medium_plus"
  | "unverified_low";

export type ImportanceFilter = "all" | Importance;

export interface FeedFilters {
  track?: Track | "all";
  audience?: "all" | Audience;
  importance?: ImportanceFilter;
  credibility?: CredibilityFilter;
  /** "all", empty string, or an exact vendor name. */
  vendor?: string;
  /** Empty string or an exact source id. */
  sourceId?: string;
  query?: string;
  /**
   * Prebuilt lowercase haystacks by item id (see buildSearchHaystack). When
   * provided, search reuses them instead of rebuilding the haystack per item
   * per keystroke. Ids missing from the map fall back to a fresh build.
   */
  searchIndex?: ReadonlyMap<string, string>;
  subscribedOnly?: boolean;
  pinnedVendors?: readonly string[];
  rumorType?: "all" | RumorType;
}

export const CREDIBILITY_FILTERS: readonly CredibilityFilter[] = [
  "all",
  "high",
  "medium",
  "low",
  "unverified",
  "medium_plus",
  "unverified_low",
];

export const IMPORTANCE_FILTERS: readonly ImportanceFilter[] = [
  "all",
  "major",
  "minor",
  "patch",
];

export function isCredibilityFilter(value: string): value is CredibilityFilter {
  return (CREDIBILITY_FILTERS as readonly string[]).includes(value);
}

export function isImportanceFilter(value: string): value is ImportanceFilter {
  return (IMPORTANCE_FILTERS as readonly string[]).includes(value);
}

/**
 * Build the lowercase haystack used by the search box. Kept in one place so the
 * API and the client return identical results for the same query.
 */
export function buildSearchHaystack(item: FilterableUpdateItem): string {
  const ko = item.translations?.ko;
  return [
    item.title,
    item.headline,
    item.vendor,
    item.sourceName,
    ...item.summary,
    item.devImpact ?? "",
    item.rumor?.claim ?? "",
    item.rumor?.impact ?? "",
    item.rumor?.evidenceSummary ?? "",
    item.rumor?.caveat ?? "",
    ko?.title ?? "",
    ko?.headline ?? "",
    ...(ko?.summary ?? []),
    ko?.devImpact ?? "",
    ko?.claim ?? "",
    ko?.impact ?? "",
    ko?.evidenceSummary ?? "",
    ko?.caveat ?? "",
    ...(item.corroboratingSources?.map((s) => `${s.sourceName} ${s.title}`) ?? []),
  ]
    .join(" ")
    .toLowerCase();
}

export function matchesSearchQuery(item: FilterableUpdateItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return buildSearchHaystack(item).includes(q);
}

function matchesCredibility(item: ClientUpdateItem, filter: CredibilityFilter): boolean {
  const cred = item.rumor?.credibility ?? "unverified";
  switch (filter) {
    case "all":
      return true;
    case "medium_plus":
      return cred === "high" || cred === "medium";
    case "unverified_low":
      return cred === "unverified" || cred === "low";
    default:
      return cred === filter;
  }
}

/**
 * Apply every supported filter in a single pass.
 */
export function filterUpdates<T extends FilterableUpdateItem>(
  items: readonly T[],
  filters: FeedFilters = {}
): T[] {
  const {
    track = "all",
    audience = "all",
    importance = "all",
    credibility = "all",
    vendor = "all",
    sourceId = "",
    query = "",
    searchIndex,
    subscribedOnly = false,
    pinnedVendors = [],
    rumorType = "all",
  } = filters;

  const q = query.trim().toLowerCase();
  const pinned = subscribedOnly ? new Set(pinnedVendors) : null;

  return items.filter((item) => {
    if (track !== "all" && item.track !== track) return false;
    if (audience !== "all" && !item.audiences.includes(audience)) return false;
    if (importance !== "all" && item.importance !== importance) return false;
    if (item.track === "rumor" && !matchesCredibility(item, credibility)) return false;
    if (item.track === "rumor" && rumorType !== "all" && item.rumor?.rumorType !== rumorType) {
      return false;
    }
    if (vendor && vendor !== "all" && item.vendor !== vendor) return false;
    if (sourceId && item.sourceId !== sourceId) return false;
    if (pinned && !pinned.has(item.vendor)) return false;
    if (q) {
      const haystack = searchIndex?.get(item.id) ?? buildSearchHaystack(item);
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/** Type-only re-export so callers can narrow rumor filters without extra imports. */
export type { RumorType };