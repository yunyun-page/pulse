import { headers } from "next/headers";
import { LoadingFallback } from "@/components/LoadingFallback";
import { en } from "@/lib/i18n/dictionaries/en";
import { ko } from "@/lib/i18n/dictionaries/ko";

export default async function Loading() {
  const requestHeaders = await headers();
  const locale = requestHeaders.get("x-locale") === "ko" ? "ko" : "en";
  return <LoadingFallback dict={locale === "ko" ? ko : en} />;
}
