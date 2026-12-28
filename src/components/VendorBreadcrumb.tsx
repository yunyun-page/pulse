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
    <div className="surface-card mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-4 sm:px-5">
      <div>
        <nav
          aria-label={dict.aria.breadcrumb}
          className="flex items-center gap-1.5 text-xs font-medium text-ink-subtle"
        >
          <Link
            href={parentPath}
            className="inline-flex min-h-11 items-center transition-colors hover:text-ink sm:min-h-10"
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
          className="mt-0.5 text-xl font-semibold tracking-tight text-ink"
        >
          {vendor} {dict.breadcrumb.updatesSuffix}
        </h1>
      </div>
      <Link
        href={parentPath}
        className="inline-flex min-h-11 items-center rounded-md bg-surface-subtle px-3 text-sm font-semibold text-ink ring-1 ring-line-control transition-colors hover:bg-line/50 sm:min-h-10"
      >
        {dict.breadcrumb.viewAll(parentLabel)}
      </Link>
    </div>
  );
}
