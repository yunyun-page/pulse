import type { Locale } from "./i18n/config";
import { localizeItem } from "./localize";
import type { ClientUpdateItem, UpdateItem } from "./types";

/**
 * Project a stored UpdateItem onto the minimal payload consumed by client
 * components and hooks, localizing text fields for the requested locale and
 * stripping server-only fields, single-source corroboration duplicates, and
 * raw translations bundles.
 */
export function projectClientUpdate(
  item: UpdateItem,
  locale: Locale = "en"
): ClientUpdateItem {
  const localized = localizeItem(item, locale);
  const {
    collectedAt: _collectedAt,
    sourceId: _sourceId,
    domain: _domain,
    evaluatedBy: _evaluatedBy,
    corroboratingSources,
    translations: _translations,
    ...rest
  } = localized;

  const projected: ClientUpdateItem = {
    ...rest,
    ...(localized.fieldLangs ? { fieldLangs: localized.fieldLangs } : {}),
  };

  if (corroboratingSources && corroboratingSources.length > 1) {
    projected.corroboratingSources = corroboratingSources;
  }

  return projected;
}
