import { NextRequest, NextResponse } from "next/server";
import { APP_BUILD_ID } from "@/lib/build-info";
import {
  buildDigest,
  DEFAULT_DIGEST_MAX_ITEMS,
  type DigestGroup,
  type DigestOptions,
} from "@/lib/digest";
import { ifNoneMatchMatches } from "@/lib/http";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/i18n/config";
import { projectClientUpdate } from "@/lib/projection";
import { readStore } from "@/lib/storage";
import type { Domain } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300";
const MAX_DIGEST_LIMIT = 30;

function parseDomain(raw: string | null): Domain {
  return raw === "hardware" || raw === "compute" ? "hardware" : "ai";
}

function parseMaxItems(raw: string | null): number {
  if (raw === null || raw.trim() === "") return DEFAULT_DIGEST_MAX_ITEMS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_DIGEST_MAX_ITEMS;
  return Math.min(MAX_DIGEST_LIMIT, parsed);
}

function parseGroupLimit(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === "") return undefined;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.min(MAX_DIGEST_LIMIT, parsed);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const domain = parseDomain(searchParams.get("domain"));
  const rawLocale = searchParams.get("locale");
  const locale: Locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const vendor = searchParams.get("vendor")?.trim() || undefined;
  const maxItems = parseMaxItems(searchParams.get("max"));
  const includePrereleases =
    searchParams.get("includePrereleases") === "1" ||
    searchParams.get("includePrereleases") === "true";

  const groupLimits: Partial<Record<DigestGroup, number>> = {};
  for (const group of ["models", "tooling", "research", "hardware"] as const) {
    const limit = parseGroupLimit(searchParams.get(`limit_${group}`));
    if (limit !== undefined) groupLimits[group] = limit;
  }

  const store = await readStore(domain);
  const options: DigestOptions = {
    domain,
    vendor,
    maxItems,
    includePrereleases,
    groupLimits,
  };
  const digest = buildDigest(store.updates, options);

  const signature = JSON.stringify([
    domain,
    locale,
    vendor ?? null,
    maxItems,
    includePrereleases ? 1 : 0,
    groupLimits,
    store.lastSyncedAt,
    APP_BUILD_ID,
  ]);
  const bytes = new TextEncoder().encode(signature);
  const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
  const queryHash = Array.from(new Uint8Array(hashBuffer).slice(0, 6))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const etag = `W/"digest-${domain}-${store.lastSyncedAt ?? "none"}-${queryHash}-${APP_BUILD_ID}"`;

  if (ifNoneMatchMatches(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": CACHE_CONTROL },
    });
  }

  return NextResponse.json(
    {
      domain,
      generatedAt: new Date().toISOString(),
      lastSyncedAt: store.lastSyncedAt,
      totalCandidates: digest.totalCandidates,
      entries: digest.entries.map((entry) => ({
        score: entry.score,
        group: entry.group,
        item: projectClientUpdate(entry.item, locale),
      })),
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
