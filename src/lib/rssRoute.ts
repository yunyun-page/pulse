import { APP_BUILD_ID } from "@/lib/build-info";
import { ifModifiedSinceMatches, ifNoneMatchMatches, parseValidDate } from "@/lib/http";
import { rssQuerySignature, selectRssItems } from "@/lib/rssFeed";
import { buildRssXml } from "@/lib/seo";
import { readStore } from "@/lib/storage";
import type { Domain } from "@/lib/types";

const CACHE_CONTROL = "public, max-age=300";

export interface RssRouteConfig {
  domain: Domain;
  /** Short label used inside the ETag; kept stable per route. */
  etagLabel: string;
  title: string;
  description: string;
  sitePath: string;
  feedPath: string;
}

export function createRssRoute(
  config: RssRouteConfig
): (request: Request) => Promise<Response> {
  return async function GET(request: Request): Promise<Response> {
    const store = await readStore(config.domain);
    const searchParams = new URL(request.url).searchParams;
    const querySignature = rssQuerySignature(searchParams);
    const items = selectRssItems(store.updates, searchParams);
    const latestItem = items[0] ?? store.updates[0];
    const latestId = latestItem?.id ? encodeURIComponent(latestItem.id) : "none";
    const querySuffix = querySignature ? `-${encodeURIComponent(querySignature)}` : "";
    const etag = `W/"rss-${config.etagLabel}-${store.lastSyncedAt ?? "none"}-${store.updates.length}-${latestId}${querySuffix}-${APP_BUILD_ID}"`;
    const lastModifiedDate =
      parseValidDate(store.lastSyncedAt) ?? parseValidDate(latestItem?.publishedAt);

    const cacheHeaders: Record<string, string> = {
      "Cache-Control": CACHE_CONTROL,
      ETag: etag,
    };
    if (lastModifiedDate) {
      cacheHeaders["Last-Modified"] = lastModifiedDate.toUTCString();
    }

    const ifNoneMatch = request.headers.get("if-none-match");
    const notModified =
      ifNoneMatch !== null
        ? ifNoneMatchMatches(ifNoneMatch, etag)
        : ifModifiedSinceMatches(request.headers.get("if-modified-since"), lastModifiedDate);

    if (notModified) {
      return new Response(null, {
        status: 304,
        headers: cacheHeaders,
      });
    }

    const xml = buildRssXml({
      title: config.title,
      description: config.description,
      sitePath: config.sitePath,
      feedPath: config.feedPath,
      items,
      lastBuildDate: store.lastSyncedAt,
    });

    return new Response(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        ...cacheHeaders,
      },
    });
  };
}
