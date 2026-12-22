import type { Metadata } from "next";
import { FeedPageShell } from "@/components/FeedPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · 컴퓨트와 AI 실리콘";
const PAGE_DESCRIPTION =
  "NVIDIA, AMD, Apple MLX, Intel OpenVINO, SGLang 등 GPU, AI 실리콘, Apple Silicon, 로컬 LLM 컴퓨트 런타임의 공식 업데이트와 AI 평가 컴퓨트 시그널을 추적합니다.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/ko/compute",
  locale: "ko",
});

export const dynamic = "force-dynamic";

import type { RawSearchParams } from "@/lib/feedQuery";

interface FeedPageProps {
  searchParams: Promise<RawSearchParams>;
}

export default function ComputePageKo({ searchParams }: FeedPageProps) {
  return (
    <FeedPageShell
      domain="hardware"
      locale="ko"
      clientKey="ko-compute"
      title={PAGE_TITLE}
      description={PAGE_DESCRIPTION}
      path="/ko/compute"
      searchParams={searchParams}
    />
  );
}
