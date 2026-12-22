import { UpdateFeedClient } from "./UpdateFeedClient";
import { APP_BUILD_ID } from "@/lib/build-info";
import {
  buildCollectionJsonLd,
  buildWebsiteJsonLd,
  getDomainRoutePrefix,
  selectJsonLdItems,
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
}: FeedPageShellProps) {
  const store = await readStore(domain);
  const evaluator = resolveEvaluatorInfo(store);
  const scopedUpdates = hub
    ? store.updates.filter((item) => item.vendor === hub.vendor)
    : store.updates;
  const clientUpdates = scopedUpdates.map((item) =>
    projectClientUpdate(item, locale)
  );
  const resolvedPath = hub?.path ?? path ?? "";
  const collection = buildCollectionJsonLd({
    name: hub ? `${hub.vendor} Updates · Pulse` : (title ?? ""),
    description: hub ? hub.description : (description ?? ""),
    path: resolvedPath,
    items: selectJsonLdItems(clientUpdates),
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

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd }}
      />
      <UpdateFeedClient
        key={clientKey}
        domain={domain}
        locale={locale}
        initialVendor={hub?.vendor}
        initialUpdates={clientUpdates}
        initialLastSyncedAt={store.lastSyncedAt}
        initialSyncLogs={store.syncLogs}
        sources={getSourcesByDomain(domain)}
        evaluator={evaluator}
        initialBuildId={APP_BUILD_ID}
      />
    </>
  );
}
