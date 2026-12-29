import { findVendorHubBySlug } from "./seo";

const VENDOR_PATH = /^(?:\/ko)?\/(ai|compute)\/([^/]+)\/?$/;
const RESERVED_SLUGS = new Set(["digest", "rss.xml"]);

export function getUnknownVendorResponse(pathname: string): Response | null {
  const match = VENDOR_PATH.exec(pathname);
  if (!match) return null;

  const slug = match[2];
  if (RESERVED_SLUGS.has(slug)) return null;

  const domain = match[1] === "compute" ? "hardware" : "ai";
  if (findVendorHubBySlug(domain, slug)) return null;
  return new Response(null, { status: 404 });
}
