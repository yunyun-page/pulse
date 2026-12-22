import { NextRequest, NextResponse } from "next/server";
import { APP_BUILD_ID } from "@/lib/build-info";
import { filterUpdates, isCredibilityFilter, isImportanceFilter } from "@/lib/filter";
import { getSourcesByDomain } from "@/lib/sources";
import { readStore, resolveEvaluatorInfo } from "@/lib/storage";
import type { Domain } from "@/lib/types";
import { buildUpdatesEtag, ifNoneMatchMatches } from "@/lib/http";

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

  const trackFilter = track === "official" || track === "rumor" ? track : "all";
  const audienceFilter =
    audience === "developer" || audience === "general" ? audience : "all";
  const rawImportance = importance ?? "";
  const rawCredibility = credibility ?? "";
  const importanceFilter = isImportanceFilter(rawImportance) ? rawImportance : "all";
  const credibilityFilter = isCredibilityFilter(rawCredibility) ? rawCredibility : "all";
  const vendorFilter = vendor ?? "all";
  const sourceIdFilter = sourceId ?? "";

  const hasActiveFilters =
    trackFilter !== "all" ||
    audienceFilter !== "all" ||
    importanceFilter !== "all" ||
    credibilityFilter !== "all" ||
    (vendorFilter !== "" && vendorFilter !== "all") ||
    sourceIdFilter !== "" ||
    q !== "";

  const store = await readStore(domain);
  const filtered = hasActiveFilters
    ? filterUpdates(store.updates, {
        track: trackFilter,
        audience: audienceFilter,
        importance: importanceFilter,
        credibility: credibilityFilter,
        vendor: vendorFilter,
        sourceId: sourceIdFilter,
        query: q,
      })
    : store.updates;

  const etag = buildUpdatesEtag(store.lastSyncedAt, filtered.length, APP_BUILD_ID);

  if (ifNoneMatchMatches(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": CACHE_CONTROL },
    });
  }

  const evaluator = resolveEvaluatorInfo(store);
  const domainSources = getSourcesByDomain(domain);
  const vendors = Array.from(new Set(domainSources.map((s) => s.vendor)));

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
