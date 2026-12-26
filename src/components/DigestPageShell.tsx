import { buildDigest, type DigestOptions } from "@/lib/digest";
import { projectClientUpdate } from "@/lib/projection";
import { resolveEvaluatorInfo, readStore } from "@/lib/storage";
import type { Locale } from "@/lib/i18n/config";
import type { Domain } from "@/lib/types";
import type { DigestClientEntry } from "./DigestClient";

export interface DigestPageShellProps {
  domain: Domain;
  locale: Locale;
  options?: Omit<DigestOptions, "domain">;
}

/**
 * Shared server shell for the daily digest pages. Reads the store, computes the
 * deterministic digest and projects client-safe localized items. The locale
 * client wrapper is selected server-side so the dictionary stays split.
 */
export async function DigestPageShell({
  domain,
  locale,
  options,
}: DigestPageShellProps) {
  const store = await readStore(domain);
  const evaluator = resolveEvaluatorInfo(store);
  const digest = buildDigest(store.updates, { ...options, domain });
  const entries: DigestClientEntry[] = digest.entries.map((entry) => ({
    score: entry.score,
    group: entry.group,
    item: projectClientUpdate(entry.item, locale),
  }));

  const Client =
    locale === "ko"
      ? (await import("./DigestClientKo")).DigestClientKo
      : (await import("./DigestClientEn")).DigestClientEn;

  return (
    <Client
      domain={domain}
      entries={entries}
      evaluatorModel={evaluator.model}
    />
  );
}
