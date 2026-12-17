import { findVendorHubBySlug } from "./seo";

const VENDOR_PATH = /^(?:\/ko)?\/(ai|compute)\/([^/]+)\/?$/;

export function getUnknownVendorResponse(pathname: string): Response | null {
  const match = VENDOR_PATH.exec(pathname);
  if (!match) return null;

  const domain = match[1] === "compute" ? "hardware" : "ai";
  if (findVendorHubBySlug(domain, match[2])) return null;
  return new Response(null, { status: 404 });
}
