import type { ClientUpdateItem, LocalizedFields } from "./types";
import type { Locale } from "./i18n/config";

function usable(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function usableSummary(value: string[] | undefined): string[] | undefined {
  if (!value) return undefined;
  const lines = value.map((line) => (typeof line === "string" ? line.trim() : "")).filter(Boolean);
  return lines.length > 0 ? lines : undefined;
}

/**
 * Return the display version of an item for a locale. English returns the
 * item unchanged; Korean substitutes each field from `translations.ko` when
 * usable and falls back to the English original per field otherwise
 * (whitespace-only strings and empty summaries count as missing).
 */
export function localizeItem<T extends ClientUpdateItem>(item: T, locale: Locale): T {
  if (locale === "en") return item;
  const ko: LocalizedFields | undefined = item.translations?.ko;
  if (!ko) return item;

  const localized: T = {
    ...item,
    title: usable(ko.title) ?? item.title,
    headline: usable(ko.headline) ?? item.headline,
    summary: usableSummary(ko.summary) ?? item.summary,
    devImpact: usable(ko.devImpact) ?? item.devImpact,
  };
  if (item.rumor) {
    localized.rumor = {
      ...item.rumor,
      claim: usable(ko.claim) ?? item.rumor.claim,
      impact: usable(ko.impact) ?? item.rumor.impact,
      evidenceSummary: usable(ko.evidenceSummary) ?? item.rumor.evidenceSummary,
      caveat: usable(ko.caveat) ?? item.rumor.caveat,
    };
  }
  return localized;
}
