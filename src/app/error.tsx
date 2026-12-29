"use client";

import { usePathname } from "next/navigation";
import { ErrorFallback } from "@/components/ErrorFallback";
import { en } from "@/lib/i18n/dictionaries/en";
import { ko } from "@/lib/i18n/dictionaries/ko";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  const locale = pathname === "/ko" || pathname?.startsWith("/ko/") ? "ko" : "en";
  return <ErrorFallback locale={locale} dict={locale === "ko" ? ko : en} reset={reset} />;
}
