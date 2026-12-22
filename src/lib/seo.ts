import type { Metadata } from "next";
import type { Locale } from "./i18n/config";
import { getSourcesByDomain } from "./sources";
import { isPrereleaseItem } from "./prerelease";
import { sanitizeHttpUrl } from "./url";
import {
  buildVendorHubs,
  findVendorHub,
  getDomainRoutePrefix,
  slugifyVendor,
  type VendorHubInfo,
} from "./vendors";
import type { ClientUpdateItem, Domain } from "./types";

export { buildVendorHubs, findVendorHub, getDomainRoutePrefix, slugifyVendor };
export type { VendorHubInfo };

export const SITE_URL = "https://pulse.yunyun.page";
export const SITE_NAME = "Pulse";
export const OG_IMAGE_PATH = "/og-image.png?v=4";
export const OG_IMAGE_ALT = "Pulse — Real-time AI & Compute Release Tracker";

export const JSON_LD_ITEM_LIMIT = 20;

/**
 * The items the default (Official, pre-releases hidden) feed actually shows.
 * JSON-LD is built from this list so structured data matches the visible DOM.
 */
export function selectJsonLdItems<T extends ClientUpdateItem>(
  updates: readonly T[]
): T[] {
  return updates
    .filter((item) => item.track === "official" && !isPrereleaseItem(item))
    .slice(0, JSON_LD_ITEM_LIMIT);
}

export function getOfficialVendorHubs(domain: Domain): VendorHubInfo[] {
  return buildVendorHubs(getSourcesByDomain(domain), domain);
}

export function findVendorHubBySlug(domain: Domain, slug: string): VendorHubInfo | null {
  return findVendorHub(getSourcesByDomain(domain), domain, slug);
}

export function buildWebsiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: SITE_URL,
    description:
      "Signal-first tracker for official AI & Compute releases, SDK updates, and Gemini-evaluated industry signals.",
  };
}

export interface BreadcrumbEntry {
  name: string;
  path: string;
}

export function buildCollectionJsonLd(params: {
  name: string;
  description: string;
  path: string;
  items: readonly ClientUpdateItem[];
  breadcrumbs?: BreadcrumbEntry[];
}) {
  const fullUrl = `${SITE_URL}${params.path}`;
  const listItems = params.items.slice(0, JSON_LD_ITEM_LIMIT).map((item, idx) => ({
    "@type": "ListItem",
    position: idx + 1,
    url: sanitizeHttpUrl(item.url, SITE_URL),
    name: item.headline || item.title,
  }));

  const collection: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: params.name,
    description: params.description,
    url: fullUrl,
    isPartOf: {
      "@type": "WebSite",
      name: SITE_NAME,
      url: SITE_URL,
    },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: listItems.length,
      itemListElement: listItems,
    },
  };

  if (params.breadcrumbs && params.breadcrumbs.length > 0) {
    collection.breadcrumb = {
      "@type": "BreadcrumbList",
      itemListElement: params.breadcrumbs.map((crumb, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: crumb.name,
        item: `${SITE_URL}${crumb.path}`,
      })),
    };
  }

  return collection;
}

export function buildFeedMetadata(params: {
  title: string;
  description: string;
  path: string;
  locale?: Locale;
}): Metadata {
  const locale = params.locale ?? "en";
  const enPath = locale === "ko" ? params.path.replace(/^\/ko/, "") || "/" : params.path;
  const koPath = locale === "ko" ? params.path : `/ko${params.path}`;
  return {
    title: params.title,
    description: params.description,
    alternates: {
      canonical: params.path,
      languages: { en: enPath, ko: koPath, "x-default": enPath },
    },
    openGraph: {
      type: "website",
      url: params.path,
      locale: locale === "ko" ? "ko_KR" : "en_US",
      alternateLocale: [locale === "ko" ? "en_US" : "ko_KR"],
      title: params.title,
      description: params.description,
      images: [{ url: OG_IMAGE_PATH, width: 1200, height: 630, alt: OG_IMAGE_ALT }],
    },
    twitter: {
      card: "summary_large_image",
      title: params.title,
      description: params.description,
      images: [OG_IMAGE_PATH],
    },
  };
}

export function buildVendorMetadata(
  hub: VendorHubInfo | null,
  locale: Locale = "en"
): Metadata {
  if (!hub) {
    return {
      title: "Not Found · Pulse",
      robots: { index: false, follow: false },
    };
  }
  if (locale === "ko") {
    const domainLabel =
      hub.domain === "hardware" ? "컴퓨트 및 AI 실리콘" : "AI";
    return buildFeedMetadata({
      title: `${hub.vendor} 업데이트 · Pulse`,
      description: `공식 ${hub.vendor} ${domainLabel} 릴리스, SDK 업데이트, 체인지로그(${hub.sourceNames.join(", ")})를 실시간으로 추적합니다.`,
      path: `/ko${hub.path}`,
      locale,
    });
  }
  return buildFeedMetadata({
    title: `${hub.vendor} Updates · Pulse`,
    description: hub.description,
    path: hub.path,
    locale,
  });
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

const XML_10_ILLEGAL_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function escapeXml(value: string): string {
  return value
    .replace(XML_10_ILLEGAL_CHARS, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toRfc2822(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return new Date().toUTCString();
  const parsed = new Date(isoOrDate);
  return Number.isNaN(parsed.getTime()) ? new Date().toUTCString() : parsed.toUTCString();
}

export function buildRssXml(params: {
  title: string;
  description: string;
  sitePath: string;
  feedPath: string;
  items: readonly ClientUpdateItem[];
  lastBuildDate?: string | null;
}): string {
  const channelLink = `${SITE_URL}${params.sitePath}`;
  const feedUrl = `${SITE_URL}${params.feedPath}`;
  const recent = params.items.slice(0, 50);

  const itemsXml = recent
    .map((item) => {
      const title = escapeXml(`[${item.vendor}] ${item.headline || item.title}`);
      const safeUrl = sanitizeHttpUrl(item.url, SITE_URL);
      const link = escapeXml(safeUrl);
      const guid = escapeXml(item.id || safeUrl);
      const pubDate = toRfc2822(item.publishedAt);
      const summaryText =
        item.summary && item.summary.length > 0
          ? item.summary.join(" ")
          : item.title;
      const description = escapeXml(summaryText);
      const category = escapeXml(item.track === "official" ? "Official" : "Signals");
      return [
        "    <item>",
        `      <title>${title}</title>`,
        `      <link>${link}</link>`,
        `      <guid isPermaLink="false">${guid}</guid>`,
        `      <pubDate>${pubDate}</pubDate>`,
        `      <category>${category}</category>`,
        `      <description>${description}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(params.title)}</title>`,
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <description>${escapeXml(params.description)}</description>`,
    "    <language>en-us</language>",
    `    <lastBuildDate>${toRfc2822(params.lastBuildDate ?? recent[0]?.publishedAt)}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />`,
    itemsXml,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
