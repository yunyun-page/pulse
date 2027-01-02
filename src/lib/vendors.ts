import type { Domain, SourceConfig } from "./types";

/**
 * Client-safe vendor hub helpers.
 *
 * Unlike `./seo`, this module never imports the source catalogue, so client
 * components can derive vendor hubs from the `sources` prop instead of
 * bundling the full `SOURCES` config.
 */

export interface VendorHubInfo {
  vendor: string;
  slug: string;
  domain: Domain;
  routePrefix: "/ai" | "/compute";
  path: string;
  sourceNames: string[];
  description: string;
}

export function slugifyVendor(vendor: string): string {
  return vendor
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function getDomainRoutePrefix(domain: Domain): "/ai" | "/compute" {
  return domain === "hardware" ? "/compute" : "/ai";
}

export function buildVendorHubs(sources: SourceConfig[], domain: Domain): VendorHubInfo[] {
  const routePrefix = getDomainRoutePrefix(domain);
  const grouped = new Map<string, string[]>();

  for (const src of sources) {
    if (!src.enabled || src.track !== "official") continue;
    const existing = grouped.get(src.vendor);
    if (existing) {
      existing.push(src.name);
    } else {
      grouped.set(src.vendor, [src.name]);
    }
  }

  const domainLabel = domain === "hardware" ? "Compute & AI silicon" : "AI";

  return Array.from(grouped.entries()).map(([vendor, sourceNames]) => {
    const slug = slugifyVendor(vendor);
    const sourceList = sourceNames.join(", ");
    return {
      vendor,
      slug,
      domain,
      routePrefix,
      path: `${routePrefix}/${slug}`,
      sourceNames,
      description: `Official ${vendor} ${domainLabel} releases, SDK updates, and changelogs (${sourceList}) tracked in real time on Pulse.`,
    };
  });
}

export function findVendorHub(
  sources: SourceConfig[],
  domain: Domain,
  slug: string
): VendorHubInfo | null {
  const normalized = slug.trim().toLowerCase();
  return buildVendorHubs(sources, domain).find((hub) => hub.slug === normalized) ?? null;
}

const VENDOR_HOMEPAGES: Record<string, string> = {
  openai: "https://openai.com",
  google: "https://www.google.com",
  "hugging face": "https://huggingface.co",
  anthropic: "https://www.anthropic.com",
  ollama: "https://ollama.com",
  vercel: "https://vercel.com",
  openrouter: "https://openrouter.ai",
  cursor: "https://cursor.com",
  cline: "https://cline.bot",
  vllm: "https://vllm.ai",
  "llama.cpp": "https://github.com/ggml-org/llama.cpp",
  nvidia: "https://www.nvidia.com",
  amd: "https://www.amd.com",
  apple: "https://www.apple.com",
  intel: "https://www.intel.com",
  sglang: "https://sglang.ai",
  mistral: "https://mistral.ai",
  meta: "https://ai.meta.com",
  github: "https://github.com",
  mcp: "https://modelcontextprotocol.io",
  opencode: "https://opencode.ai",
  pytorch: "https://pytorch.org",
  aws: "https://aws.amazon.com/ai/",
};

/** Official homepage for a monitored vendor, used by the footer's external links. */
export function getVendorHomepage(vendor: string): string | null {
  return VENDOR_HOMEPAGES[vendor.trim().toLowerCase()] ?? null;
}