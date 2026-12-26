import type { Metadata } from "next";
import { DigestPageShell } from "@/components/DigestPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · Today's AI Signals";
const PAGE_DESCRIPTION =
  "Daily digest of the most important official AI releases and verified industry signals on Pulse.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/ai/digest",
});

export const dynamic = "force-dynamic";

export default function AiDigestPage() {
  return <DigestPageShell domain="ai" locale="en" />;
}
