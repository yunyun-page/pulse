import { APP_BUILD_ID } from "@/lib/build-info";
import {
  computeQueryEtag,
  prepareInitialFeedData,
  type RawSearchParams,
} from "@/lib/feedQuery";
import {
  buildCollectionJsonLd,
  buildWebsiteJsonLd,
  getDomainRoutePrefix,
  serializeJsonLd,
  type VendorHubInfo,
} from "@/lib/seo";
import { projectClientUpdate } from "@/lib/projection";
import { getSourcesByDomain } from "@/lib/sources";
import { readStore, resolveEvaluatorInfo } from "@/lib/storage";
import type { Domain } from "@/lib/types";
import type { Locale } from "@/lib/i18n/config";

interface FeedPageShellProps {
  domain: Domain;
  locale?: Locale;
  clientKey: string;
  /** Vendor hub pages only ship this vendor's official + rumor items. */
  hub?: VendorHubInfo;
  title?: string;
  description?: string;
  path?: string;
  searchParams?: Promise<RawSearchParams> | RawSearchParams;
}

/**
 * Shared server shell for the domain and vendor-hub feed pages: store read,
 * JSON-LD, and the client feed mount. Pages stay thin wrappers that only
 * supply metadata and routing params.
 */
export async function FeedPageShell({
  domain,
  locale = "en",
  clientKey,
  hub,
  title,
  description,
  path,
  searchParams,
}: FeedPageShellProps) {
  const [store, resolvedSearchParams] = await Promise.all([
    readStore(domain),
    searchParams ? Promise.resolve(searchParams) : Promise.resolve(undefined),
  ]);
  const domainSources = getSourcesByDomain(domain);
  const sourcesCount = domainSources.length;
  const rumorSourceCount = domainSources.filter((s) => s.track === "rumor").length;
  const officialVendors = Array.from(
    new Set(
      domainSources
        .filter((s) => s.enabled && s.track === "official")
        .map((s) => s.vendor)
    )
  );
  const evaluator = resolveEvaluatorInfo(store);
  const {
    initialFilters,
    initialQuery,
    initialUpdates,
    initialTotal,
    initialHasMore,
    initialCounts,
    initialRumorVendors,
    jsonLdItems,
  } = prepareInitialFeedData({
    store,
    domain,
    hub,
    searchParams: resolvedSearchParams,
  });
  const initialEtag = await computeQueryEtag({
    domain,
    lastSyncedAt: store.lastSyncedAt,
    query: initialQuery,
    locale,
    buildId: APP_BUILD_ID,
  });
  const clientUpdates = initialUpdates.map((item) =>
    projectClientUpdate(item, locale)
  );
  const resolvedPath = hub?.path ?? path ?? "";
  const collection = buildCollectionJsonLd({
    name: hub ? `${hub.vendor} Updates · Pulse` : (title ?? ""),
    description: hub ? hub.description : (description ?? ""),
    path: resolvedPath,
    items: jsonLdItems,
    breadcrumbs: hub
      ? [
          {
            name: domain === "hardware" ? "Compute" : "AI",
            path: getDomainRoutePrefix(domain),
          },
          { name: hub.vendor, path: hub.path },
        ]
      : undefined,
  });
  const jsonLd = serializeJsonLd(
    hub ? collection : [buildWebsiteJsonLd(), collection]
  );

  const FeedClient =
    locale === "ko"
      ? (await import("./UpdateFeedClientKo")).UpdateFeedClientKo
      : (await import("./UpdateFeedClientEn")).UpdateFeedClientEn;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <FeedClient
        key={clientKey}
        domain={domain}
        initialVendor={hub?.vendor}
        initialUpdates={clientUpdates}
        initialTotal={initialTotal}
        initialHasMore={initialHasMore}
        initialCounts={initialCounts}
        initialRumorVendors={initialRumorVendors}
        initialFilters={initialFilters}
        initialLastSyncedAt={store.lastSyncedAt}
        sourcesCount={sourcesCount}
        rumorSourceCount={rumorSourceCount}
        officialVendors={officialVendors}
        evaluator={evaluator}
        initialBuildId={APP_BUILD_ID}
        initialEtag={initialEtag}
      />
    </>
  );
}
