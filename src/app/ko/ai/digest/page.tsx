import type { Metadata } from "next";
import { DigestPageShell } from "@/components/DigestPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · 오늘의 AI 시그널";
const PAGE_DESCRIPTION =
  "Pulse에서 중요도와 신뢰도 기준으로 선별한 오늘의 공식 AI 릴리스와 시그널입니다.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/ko/ai/digest",
  locale: "ko",
});

export const dynamic = "force-dynamic";

export default function AiDigestPageKo() {
  return <DigestPageShell domain="ai" locale="ko" />;
}
