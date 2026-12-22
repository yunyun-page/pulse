import type { Locale } from "./i18n/config";
import type { ClientUpdateItem, LocalizedFields, UpdateItem } from "./types";

const LOCALIZED_STRING_KEYS = [
  "title",
  "headline",
  "devImpact",
  "claim",
  "impact",
  "evidenceSummary",
  "caveat",
] as const;

function sanitizeKoTranslations(
  ko: LocalizedFields | undefined
): ClientUpdateItem["translations"] | undefined {
  if (!ko) return undefined;

  const cleaned: LocalizedFields = {};
  for (const key of LOCALIZED_STRING_KEYS) {
    const value = ko[key];
    if (typeof value === "string" && value.trim()) {
      cleaned[key] = value;
    }
  }

  if (Array.isArray(ko.summary)) {
    const summary = ko.summary.filter(
      (line): line is string => typeof line === "string" && line.trim().length > 0
    );
    if (summary.length > 0) {
      cleaned.summary = summary;
    }
  }

  return Object.keys(cleaned).length > 0 ? { ko: cleaned } : undefined;
}

/**
 * Project a stored UpdateItem onto the minimal payload consumed by client
 * components and hooks, stripping server-only fields, single-source
 * corroboration duplicates, and unused locale translations.
 */
export function projectClientUpdate(
  item: UpdateItem,
  locale: Locale = "en"
): ClientUpdateItem {
  const {
    collectedAt: _collectedAt,
    sourceId: _sourceId,
    domain: _domain,
    evaluatedBy: _evaluatedBy,
    corroboratingSources,
    translations,
    ...rest
  } = item;

  const projected: ClientUpdateItem = { ...rest };

  if (corroboratingSources && corroboratingSources.length > 1) {
    projected.corroboratingSources = corroboratingSources;
  }

  if (locale === "ko") {
    const sanitized = sanitizeKoTranslations(translations?.ko);
    if (sanitized) {
      projected.translations = sanitized;
    }
  }

  return projected;
}
