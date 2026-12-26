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
    "inline-flex min-h-10 items-center transition-colors hover:text-ink sm:min-h-8";
  return (
    <footer className="mx-auto mt-8 max-w-feed px-4 pb-6">
      <div className="rounded-xl border border-line bg-surface-subtle/75 px-4 py-4 shadow-card dark:bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionLabel>
            {domain === "hardware"
              ? dict.footer.vendorSitesHw
              : dict.footer.vendorSitesAi}
          </SectionLabel>
          <div className="flex flex-wrap items-center gap-x-3 text-[11px] font-medium text-ink-subtle">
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

        <div className="mt-2.5 flex flex-wrap gap-1.5">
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
                  "inline-flex items-center gap-1 whitespace-nowrap px-3 text-[11px]"
                )}
              >
                {vendor}
                <ExternalLink aria-hidden="true" className="h-3 w-3" />
              </a>
            );
          })}
        </div>
      </div>
    </footer>
  );
}
