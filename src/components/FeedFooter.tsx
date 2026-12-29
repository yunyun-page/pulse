import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { getVendorHomepage, slugifyVendor } from "@/lib/vendors";
import { SectionLabel, chipClasses, cn } from "./ui";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Locale } from "@/lib/i18n/config";
import type { Domain } from "@/lib/types";

export function FeedFooter({
  domain,
  officialVendors,
  locale,
  dict,
}: {
  domain: Domain;
  officialVendors: string[];
  locale: Locale;
  dict: Dictionary;
}) {
  const prefix = locale === "ko" ? "/ko" : "";
  const linkClass =
    "inline-flex min-h-11 cursor-pointer items-center text-xs transition-colors hover:text-accent sm:min-h-9";
  return (
    <footer className="mt-14 border-t-2 border-t-ink bg-surface">
      <div className="mx-auto max-w-feed px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="max-w-xs">
            <p className="font-display text-xl font-bold tracking-tight text-ink">
              Pulse
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              {domain === "hardware"
                ? dict.footer.vendorSitesHw
                : dict.footer.vendorSitesAi}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono font-medium text-ink-subtle">
            <Link href={`${prefix}/ai`} className={linkClass}>
              {dict.footer.aiFeed}
            </Link>
            <Link href={`${prefix}/compute`} className={linkClass}>
              {dict.footer.computeFeed}
            </Link>
            <Link
              href={`${prefix}/${domain === "hardware" ? "compute" : "ai"}/digest`}
              className={linkClass}
            >
              {dict.digest.navLabel}
            </Link>
            <a href="/ai/rss.xml" className={linkClass}>
              {dict.footer.aiRss}
            </a>
            <a href="/compute/rss.xml" className={linkClass}>
              {dict.footer.computeRss}
            </a>
            <a href="/sitemap.xml" className={linkClass}>
              {dict.footer.sitemap}
            </a>
          </div>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <SectionLabel className="mb-3">
            {domain === "hardware"
              ? dict.footer.vendorSitesHw
              : dict.footer.vendorSitesAi}
          </SectionLabel>
          <div className="flex flex-wrap gap-2">
            {officialVendors.map((vendor) => {
              const homepage = getVendorHomepage(vendor);
              if (!homepage) return null;
              return (
                <a
                  key={slugifyVendor(vendor)}
                  href={homepage}
                  target="_blank"
                  rel="noopener noreferrer"
                  translate="no"
                  title={dict.footer.homepageTitle(vendor)}
                  className={cn(
                    chipClasses(false),
                    "inline-flex items-center gap-1 whitespace-nowrap px-2.5 text-xs"
                  )}
                >
                  {vendor}
                  <ExternalLink aria-hidden="true" className="h-3 w-3" />
                </a>
              );
            })}
          </div>
        </div>
      </div>
    </footer>
  );
}
