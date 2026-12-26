import { NextRequest, NextResponse } from "next/server";
import { APP_BUILD_ID } from "@/lib/build-info";
import { getSourcesByDomain } from "@/lib/sources";
import { readStore } from "@/lib/storage";
import type { Domain } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildOpml(domain: Domain): string {
  const sources = getSourcesByDomain(domain)
    .filter((source) => source.enabled)
    .sort((a, b) => a.track.localeCompare(b.track) || a.name.localeCompare(b.name));
  const outlines = sources
    .map(
      (source) =>
        `    <outline type="rss" text="${escapeXml(source.name)}" title="${escapeXml(source.name)}" xmlUrl="${escapeXml(source.url)}" category="${source.track}/${escapeXml(source.vendor)}" />`
    )
    .join("\n");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head>",
    `    <title>Pulse · ${domain === "hardware" ? "Compute" : "AI"} Sources</title>`,
    "  </head>",
    "  <body>",
    outlines,
    "  </body>",
    "</opml>",
    "",
  ].join("\n");
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawDomain = searchParams.get("domain");
  const domain: Domain =
    rawDomain === "hardware" || rawDomain === "compute" ? "hardware" : "ai";
  const format = (searchParams.get("format") ?? "json").toLowerCase();
  const store = await readStore(domain);
  const etag = `W/"export-${domain}-${format}-${store.lastSyncedAt ?? "none"}-${store.updates.length}-${APP_BUILD_ID}"`;

  if (format === "opml") {
    return new NextResponse(buildOpml(domain), {
      status: 200,
      headers: {
        "Content-Type": "text/x-opml; charset=utf-8",
        "Content-Disposition": `attachment; filename="pulse-${domain}-sources.opml"`,
        "Cache-Control": CACHE_CONTROL,
        ETag: etag,
      },
    });
  }

  return NextResponse.json(
    {
      domain,
      exportedAt: new Date().toISOString(),
      lastSyncedAt: store.lastSyncedAt,
      evaluator: store.evaluator ?? null,
      updates: store.updates,
    },
    {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="pulse-${domain}-export.json"`,
        "Cache-Control": CACHE_CONTROL,
        ETag: etag,
      },
    }
  );
}
