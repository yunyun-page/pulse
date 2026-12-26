import { isPrereleaseItem } from "./prerelease";
import type { Category, Domain, UpdateItem } from "./types";

export type DigestGroup = "models" | "tooling" | "research" | "hardware";

export const DEFAULT_DIGEST_MAX_ITEMS = 10;

export const DEFAULT_DIGEST_GROUP_LIMITS: Readonly<Record<DigestGroup, number>> = {
  models: 4,
  tooling: 3,
  research: 2,
  hardware: 3,
};

const CATEGORY_GROUP: Readonly<Record<Category, DigestGroup>> = {
  new_model: "models",
  pricing: "models",
  deprecation: "models",
  coding_tool: "tooling",
  new_feature: "tooling",
  bugfix: "tooling",
  research: "research",
  benchmark: "research",
  gpu_accelerator: "hardware",
  cpu_silicon: "hardware",
  memory_foundry: "hardware",
  local_ai_hw: "hardware",
  driver_runtime: "hardware",
};

const IMPORTANCE_POINTS = {
  major: 40,
  minor: 15,
  patch: 3,
} as const;

const RECENCY_POINTS = [
  { maxAgeMs: 24 * 60 * 60 * 1000, points: 20 },
  { maxAgeMs: 72 * 60 * 60 * 1000, points: 10 },
  { maxAgeMs: 7 * 24 * 60 * 60 * 1000, points: 4 },
] as const;

export interface DigestOptions {
  domain?: Domain;
  vendor?: string;
  maxItems?: number;
  groupLimits?: Partial<Record<DigestGroup, number>>;
  includePrereleases?: boolean;
  nowMs?: number;
}

export interface DigestEntry {
  item: UpdateItem;
  score: number;
  group: DigestGroup;
}

export interface DigestResult {
  entries: DigestEntry[];
  totalCandidates: number;
}

export function categoryGroup(category: Category): DigestGroup {
  return CATEGORY_GROUP[category] ?? "tooling";
}

function parseTime(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Deterministic, rule-based importance score used for the daily digest.
 *
 * The score favours major official releases, higher-credibility rumors,
 * corroborated multi-source signals and recent items. No LLM call is made so
 * the digest is cheap, testable and never consumes provider quota.
 */
export function digestScore(item: UpdateItem, nowMs: number): number {
  let score = IMPORTANCE_POINTS[item.importance] ?? 0;

  if (item.track === "rumor" && item.rumor) {
    score += Math.round(Math.max(0, Math.min(100, item.rumor.credibilityScore)) * 0.25);
  }

  const corroborationCount =
    item.corroboratingSources && item.corroboratingSources.length > 1
      ? item.corroboratingSources.length
      : 0;
  if (corroborationCount > 0) {
    score += Math.min(15, 5 + corroborationCount * 2);
  }

  const publishedMs = parseTime(item.publishedAt);
  if (publishedMs > 0 && nowMs > publishedMs) {
    const ageMs = nowMs - publishedMs;
    for (const bucket of RECENCY_POINTS) {
      if (ageMs <= bucket.maxAgeMs) {
        score += bucket.points;
        break;
      }
    }
  }

  return score;
}

/**
 * Select a balanced daily digest from the store using category group quotas.
 * Items are ranked by deterministic score, then newest first, and the total
 * is capped by `maxItems`.
 */
export function buildDigest(
  updates: readonly UpdateItem[],
  options: DigestOptions = {}
): DigestResult {
  const {
    domain,
    vendor,
    maxItems = DEFAULT_DIGEST_MAX_ITEMS,
    groupLimits = {},
    includePrereleases = false,
    nowMs = Date.now(),
  } = options;

  const candidates = updates.filter((item) => {
    if (domain && (item.domain ?? "ai") !== domain) return false;
    if (vendor && item.vendor !== vendor) return false;
    if (!includePrereleases && item.track === "official" && isPrereleaseItem(item)) {
      return false;
    }
    return true;
  });

  const ranked: DigestEntry[] = candidates
    .map((item) => ({
      item,
      score: digestScore(item, nowMs),
      group: categoryGroup(item.category),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const timeDiff = parseTime(b.item.publishedAt) - parseTime(a.item.publishedAt);
      if (timeDiff !== 0) return timeDiff;
      return a.item.id.localeCompare(b.item.id);
    });

  const limits: Record<DigestGroup, number> = {
    ...DEFAULT_DIGEST_GROUP_LIMITS,
    ...groupLimits,
  };
  const groupCounts: Record<DigestGroup, number> = {
    models: 0,
    tooling: 0,
    research: 0,
    hardware: 0,
  };
  const entries: DigestEntry[] = [];

  for (const entry of ranked) {
    if (entries.length >= maxItems) break;
    if (groupCounts[entry.group] >= limits[entry.group]) continue;
    groupCounts[entry.group] += 1;
    entries.push(entry);
  }

  return { entries, totalCandidates: candidates.length };
}

export function serializeDigestEntry(entry: DigestEntry): DigestEntry & {
  item: UpdateItem;
} {
  return entry;
}
