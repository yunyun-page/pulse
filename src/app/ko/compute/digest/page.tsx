import type { Metadata } from "next";
import { DigestPageShell } from "@/components/DigestPageShell";
import { buildFeedMetadata } from "@/lib/seo";

const PAGE_TITLE = "Pulse · 오늘의 컴퓨트 시그널";
const PAGE_DESCRIPTION =
  "Pulse에서 선별한 오늘의 컴퓨트, 실리콘, 런타임 시그널입니다.";

export const metadata: Metadata = buildFeedMetadata({
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  path: "/ko/compute/digest",
  locale: "ko",
});

export const dynamic = "force-dynamic";

export default function ComputeDigestPageKo() {
  return <DigestPageShell domain="hardware" locale="ko" />;
}
