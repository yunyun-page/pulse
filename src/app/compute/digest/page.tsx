import type { Metadata } from "next";
import { DigestPageShell } from "@/components/DigestPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · Today's Compute Signals";
const PAGE_DESCRIPTION =
  "Daily digest of the most important compute, silicon, and runtime signals on Pulse.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/compute/digest",
});

export const dynamic = "force-dynamic";

export default function ComputeDigestPage() {
  return <DigestPageShell domain="hardware" locale="en" />;
}
