"use client";

import Link from "next/link";
import { YunyunHubLink } from "./YunyunHubLink";
import { Button } from "./ui";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";

export function ErrorFallback({
  locale,
  dict,
  reset,
}: {
  locale: Locale;
  dict: Dictionary;
  reset: () => void;
}) {
  return (
    <main className="relative mx-auto flex max-w-feed flex-col items-start px-4 pb-16 pt-12 sm:px-6">
      <YunyunHubLink
        label={dict.aria.yunyunHub}
        size={28}
        className="fixed left-3 top-3 z-40"
      />
      <div role="alert" className="surface-card masthead-stripe w-full max-w-2xl rounded-sm p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
          {dict.errorPage.title}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">{dict.errorPage.body}</p>
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button variant="primary" onClick={reset}>
            {dict.errorPage.tryAgain}
          </Button>
          <Link
            href={locale === "ko" ? "/ko/ai" : "/ai"}
            className="inline-flex min-h-12 cursor-pointer items-center rounded-sm bg-surface-inset px-4 text-sm font-semibold text-ink ring-1 ring-line-control transition-colors hover:bg-surface-subtle sm:min-h-11"
          >
            {dict.errorPage.goAiFeed}
          </Link>
        </div>
      </div>
    </main>
  );
}
