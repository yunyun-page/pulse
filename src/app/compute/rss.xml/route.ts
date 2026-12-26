import { APP_BUILD_ID } from "@/lib/build-info";
import { ifModifiedSinceMatches, ifNoneMatchMatches } from "@/lib/http";
import { rssQuerySignature, selectRssItems } from "@/lib/rssFeed";
import { buildRssXml } from "@/lib/seo";
import { readStore } from "@/lib/storage";

export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=300";

function parseValidDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export async function GET(request: Request) {
  const store = await readStore("hardware");
  const searchParams = new URL(request.url).searchParams;
  const querySignature = rssQuerySignature(searchParams);
  const items = selectRssItems(store.updates, searchParams);
  const latestItem = items[0] ?? store.updates[0];
  const latestId = latestItem?.id ? encodeURIComponent(latestItem.id) : "none";
  const querySuffix = querySignature ? `-${encodeURIComponent(querySignature)}` : "";
  const etag = `W/"rss-hardware-${store.lastSyncedAt ?? "none"}-${store.updates.length}-${latestId}${querySuffix}-${APP_BUILD_ID}"`;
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
    title: "Pulse · Compute & AI Silicon",
    description:
      "Real-time official GPU, AI silicon, Apple Silicon, local LLM compute runtimes and signals on Pulse.",
    sitePath: "/compute",
    feedPath: "/compute/rss.xml",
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
}
