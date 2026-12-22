import { NextRequest, NextResponse } from "next/server";
import { APP_BUILD_ID } from "@/lib/build-info";
import {
  computeQueryEtag,
  parseUpdatesApiQuery,
  queryFeedUpdates,
} from "@/lib/feedQuery";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/config";
import { projectClientUpdate } from "@/lib/projection";
import { readStore, resolveEvaluatorInfo } from "@/lib/storage";
import type { Domain } from "@/lib/types";
import { ifNoneMatchMatches } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=30, stale-while-revalidate=120";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawDomain = searchParams.get("domain");
  const domain: Domain =
    rawDomain === "hardware" || rawDomain === "compute" ? "hardware" : "ai";
  const rawLocale = searchParams.get("locale");
  const locale: Locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;

  const query = parseUpdatesApiQuery(searchParams);

  const store = await readStore(domain);
  const evaluator = resolveEvaluatorInfo(store);

  const result = queryFeedUpdates(store.updates, query);

  const etag = await computeQueryEtag({
    domain,
    lastSyncedAt: store.lastSyncedAt,
    query,
    locale,
    total: result.total,
    buildId: APP_BUILD_ID,
  });

  if (ifNoneMatchMatches(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": CACHE_CONTROL },
    });
  }

  const updates = result.updates.map((item) => projectClientUpdate(item, locale));

  return NextResponse.json(
    {
      domain,
      updates,
      lastSyncedAt: store.lastSyncedAt,
      syncLogs: store.syncLogs,
      total: result.total,
      hasMore: result.hasMore,
      offset: result.offset,
      limit: result.limit,
      counts: result.counts,
      rumorVendors: result.rumorVendors,
      evaluator,
      buildId: APP_BUILD_ID,
    },
    {
      headers: {
        "Cache-Control": CACHE_CONTROL,
        ETag: etag,
      },
    }
  );
}
