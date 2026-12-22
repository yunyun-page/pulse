import type { Metadata } from "next";
import { FeedPageShell } from "@/components/FeedPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · AI 릴리스와 시그널";
const PAGE_DESCRIPTION =
  "OpenAI, Anthropic, Google, Cursor, Ollama 등 주요 기업의 공식 AI 릴리스와 SDK 업데이트, AI 평가 시그널을 실시간으로 추적합니다.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/ko/ai",
  locale: "ko",
});

export const dynamic = "force-dynamic";

import type { RawSearchParams } from "@/lib/feedQuery";

interface FeedPageProps {
  searchParams: Promise<RawSearchParams>;
}

export default function AiPageKo({ searchParams }: FeedPageProps) {
  return (
    <FeedPageShell
      domain="ai"
      locale="ko"
      clientKey="ko-ai"
      title={PAGE_TITLE}
      description={PAGE_DESCRIPTION}
      path="/ko/ai"
      searchParams={searchParams}
    />
  );
}
