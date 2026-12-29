"use client";

import Link from "next/link";
import { ArrowLeft, Newspaper } from "lucide-react";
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
        <header className="masthead-stripe border-b border-line bg-surface">
          <div className="mx-auto flex max-w-feed flex-col gap-3 px-4 py-6 sm:flex-row sm:items-end sm:justify-between sm:px-6 sm:py-8">
            <div>
              <p className="mb-1.5 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-signal">
                <Newspaper aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Pulse Edition</span>
              </p>
              <h1 className="font-display text-3xl font-bold tracking-[-0.02em] text-ink sm:text-4xl">
                {dict.digest.title}
              </h1>
              <p className="mt-1.5 text-sm text-ink-muted">
                {dict.digest.subtitle(entries.length)} · {dict.digest.basisNote}
              </p>
            </div>
            <Link
              href={feedHref}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm border border-line-control bg-surface px-3.5 text-xs font-semibold uppercase tracking-[0.04em] text-accent transition-colors hover:bg-tone-info-bg sm:min-h-9"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              {dict.digest.viewFeed}
            </Link>
          </div>
        </header>

        <main className="mx-auto mt-8 max-w-feed px-4 sm:px-6">
          {entries.length === 0 ? (
            <p className="surface-card rounded-sm px-6 py-12 text-center text-sm text-ink-subtle">
              {dict.digest.empty}
            </p>
          ) : (
            <div className="flex flex-col gap-10">
              {GROUP_ORDER.map((group) => {
                const groupEntries = entries.filter((entry) => entry.group === group);
                if (groupEntries.length === 0) return null;
                return (
                  <section key={group} aria-label={dict.digest.groups[group]}>
                    <div className="border-b-2 border-ink pb-2">
                      <SectionLabel>{dict.digest.groups[group]}</SectionLabel>
                    </div>
                    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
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
