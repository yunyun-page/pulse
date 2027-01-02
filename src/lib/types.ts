import type { Locale } from "./i18n/config";

export type Domain = "ai" | "hardware";

export type Track = "official" | "rumor";

export type Importance = "major" | "minor" | "patch";

export type Audience = "developer" | "general";

export type Category =
  | "new_model"
  | "new_feature"
  | "pricing"
  | "deprecation"
  | "coding_tool"
  | "bugfix"
  | "research"
  | "gpu_accelerator"
  | "cpu_silicon"
  | "memory_foundry"
  | "local_ai_hw"
  | "driver_runtime"
  | "benchmark";

export type SourceType =
  | "rss"
  | "atom"
  | "openrouter_models"
  | "html_changelog"
  | "hn_algolia"
  | "hf_daily_papers";

export type RumorType =
  | "unreleased_leak"
  | "insider_report"
  | "community_buzz"
  | "early_research";

export type CredibilityLevel = "high" | "medium" | "low" | "unverified";

export type EvidenceBasis =
  | "code_or_ui_artifact"
  | "multiple_reports"
  | "named_insider"
  | "single_source"
  | "speculation";

export type EvaluatorMode = "openrouter" | "gemini" | "rule";

export interface CorroboratingSource {
  sourceId: string;
  sourceName: string;
  title: string;
  url: string;
  publishedAt: string;
}

export interface RumorEvaluation {
  credibility: CredibilityLevel;
  credibilityScore: number;
  evidenceBasis: EvidenceBasis;
  rumorType: RumorType;
  claim: string;
  impact?: string;
  evidenceSummary: string;
  caveat: string;
  evaluatedBy: EvaluatorMode;
  model?: string;
}

export interface SourceConfig {
  id: string;
  name: string;
  vendor: string;
  url: string;
  type: SourceType;
  domain?: Domain;
  track: Track;
  defaultAudiences: Audience[];
  defaultCategory: Category;
  enabled: boolean;
  aiFilter?: boolean;
  topicFilter?: "ai" | "hardware";
  /** Optional per-source fetch overrides (headers/timeout/size limit) for flaky or large upstreams. */
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  /** Optional minimum collection interval in minutes (defaults to the scheduler tick). */
  pollIntervalMinutes?: number;
  /** Optional article link path prefix for html_changelog sources (defaults to /changelog). */
  articleHrefPrefix?: string;
}

export interface RawCandidate {
  externalId: string;
  title: string;
  url: string;
  publishedAt: string;
  rawText: string;
  contentHash: string;
}

export interface LocalizedFields {
  title?: string;
  headline?: string;
  summary?: string[];
  devImpact?: string;
  claim?: string;
  impact?: string;
  evidenceSummary?: string;
  caveat?: string;
}

export interface UpdateItem {
  id: string;
  domain?: Domain;
  track: Track;
  sourceId: string;
  sourceName: string;
  vendor: string;
  title: string;
  headline: string;
  summary: string[];
  importance: Importance;
  audiences: Audience[];
  category: Category;
  devImpact?: string;
  isPrerelease?: boolean;
  rumor?: RumorEvaluation;
  corroboratingSources?: CorroboratingSource[];
  url: string;
  publishedAt: string;
  collectedAt: string;
  evaluatedBy: EvaluatorMode;
  translations?: Partial<Record<Exclude<Locale, "en">, LocalizedFields>>;
}

export interface LocalizedFieldLangs {
  title?: "en";
  headline?: "en";
  summary?: "en";
  devImpact?: "en";
  claim?: "en";
  impact?: "en";
  evidenceSummary?: "en";
  caveat?: "en";
}

export type ClientUpdateItem = Omit<
  UpdateItem,
  "collectedAt" | "sourceId" | "domain" | "evaluatedBy" | "translations"
> & {
  fieldLangs?: LocalizedFieldLangs;
};

export interface SourceSnapshot {
  sourceId: string;
  lastCheckedAt: string;
  lastSuccessAt?: string;
  lastHash?: string;
  seenIds: string[];
  lastError?: string;
  etag?: string;
  lastModified?: string;
}

export interface SyncSourceReport {
  sourceId: string;
  sourceName: string;
  vendor: string;
  type: SourceType;
  domain?: Domain;
  track: Track;
  status: "ok" | "error";
  fetchedCount: number;
  newCount: number;
  /** Wall-clock collection duration in milliseconds. */
  durationMs?: number;
  /** Most recent successful collection timestamp for this source. */
  lastSuccessAt?: string;
  error?: string;
}

export interface SyncResult {
  syncedAt: string;
  totalFetched: number;
  totalNew: number;
  rumorsEvaluatedCount: number;
  mergedDuplicatesCount?: number;
  rumorModel: string | null;
  reports: SyncSourceReport[];
}

/**
 * Display-only evaluator summary persisted into the KV store by each sync
 * run (CI runner), so the Worker runtime never needs LLM provider keys.
 */
export interface EvaluatorInfo {
  mode: EvaluatorMode;
  model: string;
  fallbackModels?: string[];
}

export interface StoreMeta {
  lastSyncedAt: string | null;
}

export interface StoreData {
  lastSyncedAt: string | null;
  updates: UpdateItem[];
  snapshots: Record<string, SourceSnapshot>;
  syncLogs: SyncSourceReport[];
  evaluator?: EvaluatorInfo;
}
