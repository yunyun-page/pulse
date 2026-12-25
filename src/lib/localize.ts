import type { ClientUpdateItem, LocalizedFields } from "./types";
import type { Locale } from "./i18n/config";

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

export type LocalizedUpdateItem<T extends ClientUpdateItem = ClientUpdateItem> =
  T & {
    fieldLangs?: LocalizedFieldLangs;
  };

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
 * (whitespace-only strings and empty summaries count as missing), recording
 * `fieldLangs` with `"en"` for every present field that fell back to English.
 */
export function localizeItem<T extends ClientUpdateItem>(
  item: T,
  locale: Locale
): LocalizedUpdateItem<T> {
  if (locale === "en") return item;
  const ko: LocalizedFields | undefined = item.translations?.ko;
  const fieldLangs: LocalizedFieldLangs = {};

  const title = usable(ko?.title);
  if (!title && usable(item.title)) fieldLangs.title = "en";

  const headline = usable(ko?.headline);
  if (!headline && usable(item.headline)) fieldLangs.headline = "en";

  const summary = usableSummary(ko?.summary);
  if (!summary && usableSummary(item.summary)) fieldLangs.summary = "en";

  const devImpact = usable(ko?.devImpact);
  if (!devImpact && usable(item.devImpact)) fieldLangs.devImpact = "en";

  const localized: LocalizedUpdateItem<T> = {
    ...item,
    title: title ?? item.title,
    headline: headline ?? item.headline,
    summary: summary ?? item.summary,
    devImpact: devImpact ?? item.devImpact,
  };

  if (item.rumor) {
    const claim = usable(ko?.claim);
    if (!claim && usable(item.rumor.claim)) fieldLangs.claim = "en";

    const impact = usable(ko?.impact);
    if (!impact && usable(item.rumor.impact)) fieldLangs.impact = "en";

    const evidenceSummary = usable(ko?.evidenceSummary);
    if (!evidenceSummary && usable(item.rumor.evidenceSummary)) {
      fieldLangs.evidenceSummary = "en";
    }

    const caveat = usable(ko?.caveat);
    if (!caveat && usable(item.rumor.caveat)) fieldLangs.caveat = "en";

    localized.rumor = {
      ...item.rumor,
      claim: claim ?? item.rumor.claim,
      impact: impact ?? item.rumor.impact,
      evidenceSummary: evidenceSummary ?? item.rumor.evidenceSummary,
      caveat: caveat ?? item.rumor.caveat,
    };
  }

  if (Object.keys(fieldLangs).length > 0) {
    localized.fieldLangs = fieldLangs;
  } else {
    delete localized.fieldLangs;
  }

  return localized;
}
