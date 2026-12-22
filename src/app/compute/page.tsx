import type { Metadata } from "next";
import { FeedPageShell } from "@/components/FeedPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · Compute & AI Silicon";
const PAGE_DESCRIPTION =
  "Official GPU, AI silicon, Apple Silicon, local LLM compute runtimes (NVIDIA, AMD, Apple MLX, Intel OpenVINO, SGLang) and Gemini-evaluated compute signals.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/compute",
});

export const dynamic = "force-dynamic";

import type { RawSearchParams } from "@/lib/feedQuery";

interface FeedPageProps {
  searchParams: Promise<RawSearchParams>;
}

export default function ComputePage({ searchParams }: FeedPageProps) {
  return (
    <FeedPageShell
      domain="hardware"
      clientKey="compute"
      title={PAGE_TITLE}
      description={PAGE_DESCRIPTION}
      path="/compute"
      searchParams={searchParams}
    />
  );
}
