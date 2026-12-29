"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Cpu,
  Monitor,
  Moon,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Sparkles,
  Sun,
} from "lucide-react";
import { RelativeTime } from "./FeedTime";
import { YunyunHubLink } from "./YunyunHubLink";
import { Button, LiveStatusRegion, cn, segmentClass } from "./ui";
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
  autoRefreshPaused?: boolean;
  onToggleAutoRefresh?: () => void;
  onManualRefresh?: () => void;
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
  autoRefreshPaused = false,
  onToggleAutoRefresh,
  onManualRefresh,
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

  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const prevPollStatusRef = useRef<PollStatus>(pollStatus);
  const prevPausedRef = useRef(autoRefreshPaused);
  const prevCountsRef = useRef({ visibleCount, filteredCount, activeTotal });
  const hadPollErrorRef = useRef(pollStatus === "error");
  const manualRefreshPendingRef = useRef(false);
  const lastAnnouncementRef = useRef("");
  const announcementRafRef = useRef<number | null>(null);

  const announceStatus = useCallback((nextMessage: string) => {
    if (
      announcementRafRef.current !== null &&
      typeof window !== "undefined" &&
      typeof window.cancelAnimationFrame === "function"
    ) {
      window.cancelAnimationFrame(announcementRafRef.current);
      announcementRafRef.current = null;
    }
    if (!nextMessage) return;
    if (
      lastAnnouncementRef.current === nextMessage &&
      typeof window !== "undefined" &&
      typeof window.requestAnimationFrame === "function"
    ) {
      setStatusAnnouncement("");
      announcementRafRef.current = window.requestAnimationFrame(() => {
        announcementRafRef.current = null;
        lastAnnouncementRef.current = nextMessage;
        setStatusAnnouncement(nextMessage);
      });
      return;
    }
    lastAnnouncementRef.current = nextMessage;
    setStatusAnnouncement(nextMessage);
  }, []);

  useEffect(() => {
    return () => {
      if (
        announcementRafRef.current !== null &&
        typeof window !== "undefined" &&
        typeof window.cancelAnimationFrame === "function"
      ) {
        window.cancelAnimationFrame(announcementRafRef.current);
      }
    };
  }, []);

  const showingSummary =
    filteredCount !== activeTotal
      ? `${dict.header.showing} ${visibleCount} ${dict.header.of} ${filteredCount} ${dict.header.inFeed(activeTotal)}`
      : `${dict.header.showing} ${visibleCount} ${dict.header.of} ${filteredCount}`;

  // Arbitrate poll status, manual refresh results, and showing X of Y into a
  // single atomic role="status" live region so announcements never compete.
  useEffect(() => {
    const prevPollStatus = prevPollStatusRef.current;
    const prevPaused = prevPausedRef.current;
    const prevCounts = prevCountsRef.current;

    const pollChanged = prevPollStatus !== pollStatus;
    const pausedChanged = prevPaused !== autoRefreshPaused;
    const countsChanged =
      prevCounts.visibleCount !== visibleCount ||
      prevCounts.filteredCount !== filteredCount ||
      prevCounts.activeTotal !== activeTotal;

    prevPollStatusRef.current = pollStatus;
    prevPausedRef.current = autoRefreshPaused;
    prevCountsRef.current = { visibleCount, filteredCount, activeTotal };

    let nextMessage = "";

    if (pollChanged && pollStatus === "error") {
      hadPollErrorRef.current = true;
      manualRefreshPendingRef.current = false;
      nextMessage = dict.header.refreshFailed;
    } else if (
      pollChanged &&
      prevPollStatus === "refreshing" &&
      pollStatus === "fresh" &&
      manualRefreshPendingRef.current
    ) {
      manualRefreshPendingRef.current = false;
      const recoveredFromError = hadPollErrorRef.current;
      hadPollErrorRef.current = false;
      nextMessage = recoveredFromError
        ? `${dict.status.refreshRecovered} ${showingSummary}`
        : `${dict.header.refreshComplete} ${showingSummary}`;
    } else if (
      pollChanged &&
      pollStatus === "refreshing" &&
      manualRefreshPendingRef.current
    ) {
      nextMessage = dict.header.refreshing;
    } else if (
      pollChanged &&
      pollStatus === "fresh" &&
      hadPollErrorRef.current
    ) {
      hadPollErrorRef.current = false;
      nextMessage = dict.status.refreshRecovered;
    } else if (pausedChanged) {
      nextMessage = autoRefreshPaused
        ? dict.header.autoRefreshPaused
        : dict.header.autoSync;
    } else if (countsChanged) {
      nextMessage = showingSummary;
    }

    if (nextMessage) {
      announceStatus(nextMessage);
    }
  }, [
    pollStatus,
    autoRefreshPaused,
    visibleCount,
    filteredCount,
    activeTotal,
    showingSummary,
    dict,
    announceStatus,
  ]);

  const handleManualRefresh = () => {
    if (!onManualRefresh || pollStatus === "refreshing") return;
    manualRefreshPendingRef.current = true;
    onManualRefresh();
  };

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
        src="/pulse.svg?v=9"
        alt=""
        width={32}
        height={32}
        draggable={false}
        className="h-7 w-7 shrink-0 sm:h-8 sm:w-8"
      />
      <span className="text-lg font-bold tracking-tight text-ink sm:text-xl">
        Pulse
      </span>
    </Link>
  );

  return (
    <header className="relative overflow-hidden border-b border-line bg-surface">
      <div className="relative z-10 mx-auto max-w-feed px-4 py-3 sm:py-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <div className="brand-lockup flex shrink-0 items-center gap-2 sm:gap-3">
              <YunyunHubLink label={dict.aria.yunyunHub} responsive />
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
                className={cn(
                  segmentClass(domain === "ai", "accent", true),
                  "rounded-full"
                )}
              >
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                <span>AI</span>
              </Link>
              <Link
                href={`${prefix}/compute`}
                translate="no"
                aria-current={domain === "hardware" ? "page" : undefined}
                className={cn(
                  segmentClass(domain === "hardware", "accent", true),
                  "rounded-full"
                )}
              >
                <Cpu aria-hidden="true" className="h-3.5 w-3.5" />
                <span>{dict.breadcrumb.compute}</span>
              </Link>
            </nav>
            <Link
              href={`${prefix}/${domain === "hardware" ? "compute" : "ai"}/digest`}
              className="inline-flex min-h-11 items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-accent transition-colors hover:bg-tone-info-bg sm:min-h-10"
            >
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{dict.digest.navLabel}</span>
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              density="compact"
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
                lang="en"
                hrefLang="en"
                onClick={() => rememberLocale("en")}
                aria-current={locale === "en" ? "page" : undefined}
                className={segmentClass(locale === "en", "accent", true)}
              >
                <span>{dict.header.langEn}</span>
              </Link>
              <Link
                href={localizedHref("ko")}
                lang="ko"
                hrefLang="ko"
                onClick={() => rememberLocale("ko")}
                aria-current={locale === "ko" ? "page" : undefined}
                className={segmentClass(locale === "ko", "accent", true)}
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
                  className={segmentClass(theme === id, "accent", true)}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span>
              {dict.header.lastChecked}{" "}
              <RelativeTime
                iso={lastSyncedAt}
                locale={locale}
                className="font-medium text-ink"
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
                      : autoRefreshPaused
                        ? "bg-ink-subtle"
                        : "bg-success"
                )}
              />
              <span>
                {pollStatus === "error"
                  ? dict.header.refreshFailed
                  : pollStatus === "refreshing"
                    ? dict.header.refreshing
                    : autoRefreshPaused
                      ? dict.header.autoRefreshPaused
                      : dict.header.autoSync}
              </span>
            </span>
            {(onToggleAutoRefresh || onManualRefresh) && (
              <div className="inline-flex flex-wrap items-center gap-1.5">
                {onToggleAutoRefresh ? (
                  <Button
                    density="compact"
                    variant="secondary"
                    onClick={onToggleAutoRefresh}
                    aria-label={
                      autoRefreshPaused
                        ? dict.header.resumeAutoRefresh
                        : dict.header.pauseAutoRefresh
                    }
                    title={
                      autoRefreshPaused
                        ? dict.header.resumeAutoRefresh
                        : dict.header.pauseAutoRefresh
                    }
                  >
                    {autoRefreshPaused ? (
                      <Play aria-hidden="true" className="h-3.5 w-3.5" />
                    ) : (
                      <Pause aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {autoRefreshPaused
                        ? dict.header.resume
                        : dict.header.pause}
                    </span>
                  </Button>
                ) : null}
                {onManualRefresh ? (
                  <Button
                    density="compact"
                    variant="secondary"
                    onClick={handleManualRefresh}
                    aria-disabled={pollStatus === "refreshing" || undefined}
                    aria-busy={pollStatus === "refreshing" || undefined}
                  >
                    <RefreshCw
                      aria-hidden="true"
                      className={cn(
                        "h-3.5 w-3.5",
                        pollStatus === "refreshing" && "motion-safe:animate-spin"
                      )}
                    />
                    <span>{dict.header.refreshNow}</span>
                  </Button>
                ) : null}
              </div>
            )}
          </div>
          <span className="font-mono tabular-nums">
            {dict.header.showing}{" "}
            <strong translate="no" className="font-semibold text-ink">
              {visibleCount}
            </strong>{" "}
            {dict.header.of}{" "}
            <span translate="no" className="font-medium text-ink">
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
        <LiveStatusRegion
          message={statusAnnouncement}
          politeness="polite"
          data-testid="feed-header-status"
        />
      </div>
    </header>
  );
}
