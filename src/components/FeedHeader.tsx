"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Cpu, Monitor, Moon, Radio, Sparkles, Sun } from "lucide-react";
import { RelativeTime } from "./FeedTime";
import { YunyunHubLink } from "./YunyunHubLink";
import { Button, cn, segmentClass } from "./ui";
import { getDomainRoutePrefix } from "@/lib/vendors";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Domain } from "@/lib/types";
import type { PollStatus } from "@/hooks/useFeedPolling";

export type ThemePreference = "system" | "light" | "dark";

interface FeedHeaderProps {
  domain: Domain;
  locale: Locale;
  dict: Dictionary;
  initialVendor?: string;
  sourcesCount: number;
  sourcesOpen: boolean;
  theme: ThemePreference;
  onOpenSources: () => void;
  onSelectTheme: (next: ThemePreference) => void;
  lastSyncedAt: string | null;
  pollStatus?: PollStatus;
  visibleCount: number;
  filteredCount: number;
  activeTotal: number;
}

export function FeedHeader({
  domain,
  locale,
  dict,
  initialVendor,
  sourcesCount,
  sourcesOpen,
  theme,
  onOpenSources,
  onSelectTheme,
  lastSyncedAt,
  pollStatus = "fresh",
  visibleCount,
  filteredCount,
  activeTotal,
}: FeedHeaderProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Soft locale navigation does not re-render the root layout, so keep
  // <html lang> in sync with the route-derived locale on the client.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const prefix = locale === "ko" ? "/ko" : "";

  const themeOptions = [
    { id: "system" as const, label: dict.header.themeAuto, icon: Monitor },
    { id: "light" as const, label: dict.header.themeLight, icon: Sun },
    { id: "dark" as const, label: dict.header.themeDark, icon: Moon },
  ];

  const localizedHref = (target: Locale) => {
    const current = pathname ?? `${prefix}${getDomainRoutePrefix(domain)}`;
    const stripped =
      current === "/ko" ? "/" : current.startsWith("/ko/") ? current.slice(3) : current;
    const base = target === "ko" ? `/ko${stripped}` : stripped;
    const query = searchParams?.toString();
    return query ? `${base}?${query}` : base;
  };

  const rememberLocale = (target: Locale) => {
    document.cookie = `pulse-lang=${target}; path=/; max-age=31536000; samesite=lax`;
  };

  // Service logo + name as one home link. Non-vendor pages have no other
  // <h1>, so this link is wrapped in one there (vendor pages use the
  // VendorBreadcrumb heading instead).
  const serviceBrandLink = (
    <Link
      href="/"
      translate="no"
      draggable={false}
      className="flex shrink-0 items-center gap-2"
    >
      <img
        src="/pulse.svg?v=8"
        alt=""
        width={32}
        height={32}
        draggable={false}
        className="h-7 w-7 shrink-0 sm:h-8 sm:w-8"
      />
      <span className="text-base font-bold tracking-tight text-ink sm:text-lg">
        Pulse
      </span>
    </Link>
  );

  return (
    <header className="relative overflow-hidden border-b border-line bg-surface">
      {/* Subtle Paper Ridges layered horizon */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1280 96"
        preserveAspectRatio="none"
        className="paper-ridges-horizon pointer-events-none absolute inset-x-0 bottom-0 h-14 w-full opacity-75 dark:opacity-85"
      >
        <path
          d="M0,48 C220,18 420,72 680,40 C920,12 1100,56 1280,28 L1280,96 L0,96 Z"
          fill="var(--ridge-1)"
        />
        <path
          d="M0,62 C280,38 510,82 780,52 C1020,26 1160,68 1280,46 L1280,96 L0,96 Z"
          fill="var(--ridge-2)"
        />
        <path
          d="M0,76 C240,62 490,88 820,68 C1050,54 1180,82 1280,66 L1280,96 L0,96 Z"
          fill="var(--ridge-3)"
        />
        <path
          d="M0,87 C320,79 610,94 940,82 C1120,75 1210,89 1280,83 L1280,96 L0,96 Z"
          fill="var(--ridge-4)"
        />
      </svg>

      <div className="relative z-10 mx-auto max-w-feed px-4 py-3.5 sm:py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <div className="brand-lockup flex shrink-0 items-center gap-2 sm:gap-3">
              <YunyunHubLink responsive />
              <span
                aria-hidden="true"
                className="h-4 w-px shrink-0 bg-line-strong sm:h-[18px]"
              />
              {initialVendor ? serviceBrandLink : <h1>{serviceBrandLink}</h1>}
            </div>

            <nav
              aria-label={dict.aria.feedDomain}
              className="inset-panel inline-flex items-center rounded-full p-0.5"
            >
              <Link
                href={`${prefix}/ai`}
                translate="no"
                aria-current={domain === "ai" ? "page" : undefined}
                className={cn(segmentClass(domain === "ai"), "rounded-full")}
              >
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                <span>AI</span>
              </Link>
              <Link
                href={`${prefix}/compute`}
                translate="no"
                aria-current={domain === "hardware" ? "page" : undefined}
                className={cn(segmentClass(domain === "hardware"), "rounded-full")}
              >
                <Cpu aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{dict.breadcrumb.compute}</span>
              </Link>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              onClick={onOpenSources}
              aria-haspopup="dialog"
              aria-expanded={sourcesOpen}
              className="tabular-nums"
            >
              <Radio aria-hidden="true" className="h-3.5 w-3.5 text-success" />
              <span>
                {dict.header.sources} (<span translate="no">{sourcesCount}</span>)
              </span>
            </Button>

            <div
              role="group"
              aria-label={dict.header.language}
              className="inset-panel inline-flex items-center rounded-md p-0.5"
            >
              <Link
                href={localizedHref("en")}
                onClick={() => rememberLocale("en")}
                aria-current={locale === "en" ? "page" : undefined}
                className={segmentClass(locale === "en")}
              >
                <span>{dict.header.langEn}</span>
              </Link>
              <Link
                href={localizedHref("ko")}
                onClick={() => rememberLocale("ko")}
                aria-current={locale === "ko" ? "page" : undefined}
                className={segmentClass(locale === "ko")}
              >
                <span>{dict.header.langKo}</span>
              </Link>
            </div>

            <div
              role="group"
              aria-label={dict.aria.themeMode}
              className="inset-panel inline-flex items-center rounded-md p-0.5"
            >
              {themeOptions.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTheme(id)}
                  aria-pressed={theme === id}
                  title={dict.header.themeTitle(label)}
                  className={segmentClass(theme === id)}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-ink-subtle">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {dict.header.lastChecked}{" "}
              <RelativeTime
                iso={lastSyncedAt}
                locale={locale}
                className="font-medium text-ink-muted"
              />
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  pollStatus === "error"
                    ? "bg-danger"
                    : pollStatus === "refreshing"
                      ? "bg-signal"
                      : "bg-success"
                )}
              />
              <span>
                {pollStatus === "error"
                  ? dict.header.refreshFailed
                  : pollStatus === "refreshing"
                    ? dict.header.refreshing
                    : dict.header.autoSync}
              </span>
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums">
            {dict.header.showing}{" "}
            <strong translate="no" className="font-semibold text-ink">
              {visibleCount}
            </strong>{" "}
            {dict.header.of}{" "}
            <span translate="no" className="font-medium text-ink-muted">
              {filteredCount}
            </span>
            {filteredCount !== activeTotal ? (
              <span translate="no" className="text-ink-subtle">
                {" "}
                {dict.header.inFeed(activeTotal)}
              </span>
            ) : null}
          </span>
        </div>
      </div>
    </header>
  );
}
