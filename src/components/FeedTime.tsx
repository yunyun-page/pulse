"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Locale } from "@/lib/i18n/config";
import { dictionaries } from "@/lib/i18n/dictionaries";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function intlLocale(locale: Locale): string {
  return locale === "ko" ? "ko-KR" : "en-US";
}

/**
 * Format an ISO timestamp in UTC without relying on the host timezone.
 */
export function formatUtcAbsolute(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate()
  )} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

/**
 * Start with a deterministic UTC label for SSR, then switch to the visitor's locale after hydration.
 */
export function useLocalizedAbsoluteTime(
  iso: string | null | undefined,
  locale: Locale = "en"
): string | null {
  const [localized, setLocalized] = useState(false);
  useEffect(() => {
    setLocalized(true);
  }, []);

  return useMemo(() => {
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return dictionaries[locale].time.unknownTime;
    if (!localized) return formatUtcAbsolute(iso);
    return new Intl.DateTimeFormat(intlLocale(locale), {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(date);
  }, [iso, localized, locale]);
}

export function formatRelativeTime(
  iso: string | null,
  nowMs: number,
  locale: Locale = "en"
): string {
  const dict = dictionaries[locale];
  if (!iso) return dict.time.neverSynced;
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return dict.time.unknown;
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), {
    numeric: "auto",
    style: "narrow",
  });
  const diffSec = Math.floor((nowMs - time) / 1000);
  if (diffSec < 60) return rtf.format(0, "second");
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return rtf.format(-diffMin, "minute");
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return rtf.format(-diffHour, "hour");
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return rtf.format(-diffDay, "day");
  return new Intl.DateTimeFormat(intlLocale(locale), {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

const RELATIVE_TICK_MS = 30 * 1000;

interface RelativeTimeContextValue {
  nowMs: number;
  locale: Locale;
}

export const RelativeTimeContext = createContext<RelativeTimeContextValue | null>(null);

/**
 * Single shared 30s ticker for every RelativeTime on the page. Wrap the feed
 * once instead of giving each card its own interval; tick updates bypass
 * memoized cards and re-render only the time labels that consume the context.
 */
export function RelativeTimeProvider({
  locale = "en",
  children,
}: {
  locale?: Locale;
  children: ReactNode;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), RELATIVE_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  const value = useMemo(() => ({ nowMs, locale }), [nowMs, locale]);
  return (
    <RelativeTimeContext.Provider value={value}>
      {children}
    </RelativeTimeContext.Provider>
  );
}

export function RelativeTime({
  iso,
  className,
  locale,
}: {
  iso: string | null;
  className?: string;
  locale?: Locale;
}) {
  const shared = useContext(RelativeTimeContext);
  const [ownNowMs, setOwnNowMs] = useState<number>(() => Date.now());
  const hasProvider = shared !== null;
  useEffect(() => {
    if (hasProvider) return undefined;
    const timer = window.setInterval(() => setOwnNowMs(Date.now()), RELATIVE_TICK_MS);
    return () => window.clearInterval(timer);
  }, [hasProvider]);
  const resolvedLocale = locale ?? shared?.locale ?? "en";
  const nowMs = shared?.nowMs ?? ownNowMs;
  const absolute = useLocalizedAbsoluteTime(iso, resolvedLocale);
  if (!iso) {
    return <span className={className}>{dictionaries[resolvedLocale].time.neverSynced}</span>;
  }
  return (
    <time
      dateTime={iso}
      title={absolute ?? undefined}
      suppressHydrationWarning
      className={className}
    >
      {formatRelativeTime(iso, nowMs, resolvedLocale)}
    </time>
  );
}
