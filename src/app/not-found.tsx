import { headers } from "next/headers";
import { NotFoundFallback } from "@/components/NotFoundFallback";
import { en } from "@/lib/i18n/dictionaries/en";
import { ko } from "@/lib/i18n/dictionaries/ko";

export default async function NotFound() {
  const requestHeaders = await headers();
  const locale = requestHeaders.get("x-locale") === "ko" ? "ko" : "en";
  return <NotFoundFallback locale={locale} dict={locale === "ko" ? ko : en} />;
}
