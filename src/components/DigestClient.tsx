"use client";

import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";
import { OfficialCard, RumorCard } from "./FeedCards";
import { RelativeTimeProvider } from "./FeedTime";
import { SectionLabel } from "./ui";
import type { DigestGroup } from "@/lib/digest";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { LocalizedUpdateItem } from "@/lib/localize";
import type { Domain } from "@/lib/types";

export interface DigestClientEntry {
  score: number;
  group: DigestGroup;
  item: LocalizedUpdateItem;
}

export interface DigestClientProps {
  domain: Domain;
  locale: Locale;
  dict: Dictionary;
  entries: DigestClientEntry[];
  evaluatorModel: string;
}

const GROUP_ORDER: DigestGroup[] = ["models", "tooling", "research", "hardware"];

export function DigestClient({
  domain,
  locale,
  dict,
  entries,
  evaluatorModel,
}: DigestClientProps) {
  const prefix = locale === "ko" ? "/ko" : "";
  const feedHref = `${prefix}/${domain === "hardware" ? "compute" : "ai"}`;

  return (
    <RelativeTimeProvider locale={locale} timeLabels={dict.time}>
      <div className="min-h-screen pb-16">
        <header className="border-b border-line bg-surface">
          <div className="mx-auto flex max-w-feed flex-col gap-2 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-6">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold text-ink">
                <Sparkles aria-hidden="true" className="h-4 w-4 text-accent" />
                {dict.digest.title}
              </h1>
              <p className="mt-0.5 text-sm text-ink-muted">
                {dict.digest.subtitle(entries.length)} · {dict.digest.basisNote}
              </p>
            </div>
            <Link
              href={feedHref}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent transition-colors hover:text-accent-strong sm:min-h-10"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              {dict.digest.viewFeed}
            </Link>
          </div>
        </header>

        <main className="mx-auto mt-5 max-w-feed px-4 sm:px-6">
          {entries.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface px-4 py-8 text-center text-sm text-ink-subtle">
              {dict.digest.empty}
            </p>
          ) : (
            <div className="flex flex-col gap-8">
              {GROUP_ORDER.map((group) => {
                const groupEntries = entries.filter((entry) => entry.group === group);
                if (groupEntries.length === 0) return null;
                return (
                  <section key={group} aria-label={dict.digest.groups[group]}>
                    <SectionLabel>{dict.digest.groups[group]}</SectionLabel>
                    <div className="mt-4 flex flex-col gap-4 sm:gap-5">
                      {groupEntries.map((entry) =>
                        entry.item.track === "rumor" && entry.item.rumor ? (
                          <RumorCard
                            key={entry.item.id}
                            item={entry.item}
                            evaluatorModel={evaluatorModel}
                            dict={dict}
                          />
                        ) : (
                          <OfficialCard key={entry.item.id} item={entry.item} dict={dict} />
                        )
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </RelativeTimeProvider>
  );
}
