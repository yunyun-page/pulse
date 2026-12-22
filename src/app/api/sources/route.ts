import { NextRequest, NextResponse } from "next/server";
import { APP_BUILD_ID } from "@/lib/build-info";
import { ifNoneMatchMatches } from "@/lib/http";
import { getSourcesByDomain } from "@/lib/sources";
import { readStore } from "@/lib/storage";
import type { Domain } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=30, stale-while-revalidate=120";

export async function GET(request: NextRequest) {
  const rawDomain = request.nextUrl.searchParams.get("domain");
  const domain: Domain =
    rawDomain === "hardware" || rawDomain === "compute" ? "hardware" : "ai";
  const store = await readStore(domain);
  const logMap = new Map(store.syncLogs.map((log) => [log.sourceId, log]));
  const domainSources = getSourcesByDomain(domain);

  const sources = domainSources.map((source) => ({
    ...source,
    lastReport: logMap.get(source.id) ?? null,
  }));

  const etag = `W/"${domain}-${store.lastSyncedAt ?? "none"}-${sources.length}-${APP_BUILD_ID}"`;

  if (ifNoneMatchMatches(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": CACHE_CONTROL },
    });
  }

  return NextResponse.json(
    {
      domain,
      lastSyncedAt: store.lastSyncedAt,
      sources,
    },
    {
      headers: {
        "Cache-Control": CACHE_CONTROL,
        ETag: etag,
      },
    }
  );
}
