import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeedPageShell } from "@/components/FeedPageShell";
import { buildVendorMetadata, findVendorHubBySlug } from "@/lib/seo";

export const dynamic = "force-dynamic";

import type { RawSearchParams } from "@/lib/feedQuery";

interface VendorPageProps {
  params: Promise<{ vendor: string }>;
  searchParams: Promise<RawSearchParams>;
}

export async function generateMetadata({ params }: VendorPageProps): Promise<Metadata> {
  const { vendor: slug } = await params;
  const hub = findVendorHubBySlug("hardware", slug);
  if (!hub) {
    notFound();
  }
  return buildVendorMetadata(hub);
}

export default async function ComputeVendorPage({
  params,
  searchParams,
}: VendorPageProps) {
  const { vendor: slug } = await params;
  const hub = findVendorHubBySlug("hardware", slug);
  if (!hub) {
    notFound();
  }
  return (
    <FeedPageShell
      domain="hardware"
      clientKey={`compute-${hub.slug}`}
      hub={hub}
      searchParams={searchParams}
    />
  );
}
