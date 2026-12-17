import { NextRequest, NextResponse } from "next/server";
import { APP_BUILD_ID } from "@/lib/build-info";
import { filterUpdates, isCredibilityFilter, isImportanceFilter } from "@/lib/filter";
import { getSourcesByDomain } from "@/lib/sources";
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

  const track = searchParams.get("track");
  const audience = searchParams.get("audience");
  const importance = searchParams.get("importance");
  const credibility = searchParams.get("credibility");
  const vendor = searchParams.get("vendor");
  const sourceId = searchParams.get("sourceId");
  const q = searchParams.get("q")?.trim() ?? "";

  const rawImportance = importance ?? "";
  const rawCredibility = credibility ?? "";
  const importanceFilter = isImportanceFilter(rawImportance) ? rawImportance : "all";
  const credibilityFilter = isCredibilityFilter(rawCredibility) ? rawCredibility : "all";

  const store = await readStore(domain);
  const evaluator = resolveEvaluatorInfo(store);
  const domainSources = getSourcesByDomain(domain);

  const filtered = filterUpdates(store.updates, {
    track: track === "official" || track === "rumor" ? track : "all",
    audience: audience === "developer" || audience === "general" ? audience : "all",
    importance: importanceFilter,
    credibility: credibilityFilter,
    vendor: vendor ?? "all",
    sourceId: sourceId ?? "",
    query: q,
  });

  const vendors = Array.from(new Set(domainSources.map((s) => s.vendor)));
  const etag = `W/"${store.lastSyncedAt ?? "none"}-${filtered.length}-${APP_BUILD_ID}"`;

  if (ifNoneMatchMatches(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": CACHE_CONTROL },
    });
  }

  return NextResponse.json(
    {
      domain,
      updates: filtered,
      lastSyncedAt: store.lastSyncedAt,
      syncLogs: store.syncLogs,
      total: filtered.length,
      vendors,
      sources: domainSources,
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
