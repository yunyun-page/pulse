import Link from "next/link";
import { getDomainRoutePrefix } from "@/lib/vendors";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import type { Domain } from "@/lib/types";

export function VendorBreadcrumb({
  domain,
  vendor,
  locale,
  dict,
}: {
  domain: Domain;
  vendor: string;
  locale: Locale;
  dict: Dictionary;
}) {
  const parentPath = `${locale === "ko" ? "/ko" : ""}${getDomainRoutePrefix(domain)}`;
  const parentLabel =
    domain === "hardware" ? dict.breadcrumb.compute : dict.breadcrumb.ai;
  return (
    <div className="surface-card rail-accent mb-5 flex flex-wrap items-center justify-between gap-3 rounded-sm px-5 py-4">
      <div>
        <nav
          aria-label={dict.aria.breadcrumb}
          className="flex items-center gap-1.5 font-mono text-xs font-medium uppercase tracking-[0.04em] text-ink-subtle"
        >
          <Link
            href={parentPath}
            className="inline-flex min-h-11 items-center transition-colors hover:text-accent sm:min-h-8"
          >
            {parentLabel}
          </Link>
          <span aria-hidden="true">/</span>
          <span translate="no" className="text-ink-muted">
            {vendor}
          </span>
        </nav>
        <h1
          translate="no"
          className="mt-1 font-display text-2xl font-bold tracking-tight text-ink"
        >
          {vendor} {dict.breadcrumb.updatesSuffix}
        </h1>
      </div>
      <Link
        href={parentPath}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-sm bg-surface-inset px-3.5 text-xs font-semibold uppercase tracking-[0.04em] text-ink ring-1 ring-line-control transition-colors hover:bg-surface-subtle sm:min-h-9"
      >
        {dict.breadcrumb.viewAll(parentLabel)}
      </Link>
    </div>
  );
}
