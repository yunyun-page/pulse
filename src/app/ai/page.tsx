import type { Metadata } from "next";
import { FeedPageShell } from "@/components/FeedPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · AI Releases & Signals";
const PAGE_DESCRIPTION =
  "Signal-first tracker for official AI releases, SDK updates, and Gemini-evaluated industry signals from OpenAI, Anthropic, Google, Cursor, Ollama, and more.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/ai",
});

export const dynamic = "force-dynamic";

import type { RawSearchParams } from "@/lib/feedQuery";

interface FeedPageProps {
  searchParams: Promise<RawSearchParams>;
}

export default function AiPage({ searchParams }: FeedPageProps) {
  return (
    <FeedPageShell
      domain="ai"
      clientKey="ai"
      title={PAGE_TITLE}
      description={PAGE_DESCRIPTION}
      path="/ai"
      searchParams={searchParams}
    />
  );
}
