"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  buildFeedQueryKey,
  DEFAULT_PAGE_SIZE,
  getDefaultPinnedVendors,
  reconcilePolledUpdates,
  type FeedCounts,
} from "@/lib/feedQuery";
import type { FeedFilterState } from "@/lib/feedFilterParams";
import { OfficialCard, RumorCard } from "./FeedCards";
import { RelativeTimeProvider } from "./FeedTime";
import { UpdateBanner } from "./UpdateBanner";
import { FeedHeader, type ThemePreference } from "./FeedHeader";
import { FeedCommandBar, FilterDock } from "./FilterDock";
import { VendorBreadcrumb } from "./VendorBreadcrumb";
import { RumorExplainer } from "./RumorExplainer";
import { FeedEmptyState } from "./FeedEmptyState";
import { FeedFooter } from "./FeedFooter";
import { Button, LiveStatusRegion, cn } from "./ui";
import {
  formatAutoRefreshStatusAnnouncement,
  formatFeedResultsAnnouncement,
  resolvePollStatusAnnouncement,
  resolveUpdateBannerAnnouncement,
} from "@/lib/liveStatus";

const SourcesModal = dynamic(
  () => import("./SourcesModal").then((m) => m.SourcesModal),
  { ssr: false }
);
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { parseStringArray } from "@/lib/persistentState";
import {
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  THEME_STORAGE_KEY,
} from "@/lib/theme";
import { useFeedFilters } from "@/hooks/useFeedFilters";
import {
  parseUpdatesResponse,
  useFeedPolling,
  type EvaluatorInfo,
  type UpdatesResponse,
} from "@/hooks/useFeedPolling";
import { useScrollDirectionReveal } from "@/hooks/useScrollDirectionReveal";
import type {
  ClientUpdateItem,
  Domain,
  Track,
} from "@/lib/types";

export interface UpdateFeedClientProps {
  domain?: Domain;
  locale?: Locale;
  dict: Dictionary;
  initialVendor?: string;
  initialUpdates: ClientUpdateItem[];
  initialTotal: number;
  initialHasMore: boolean;
  initialCounts: FeedCounts;
  initialRumorVendors: string[];
  initialFilters?: FeedFilterState;
  initialLastSyncedAt: string | null;
  sourcesCount: number;
  rumorSourceCount: number;
  officialVendors: string[];
  evaluator: EvaluatorInfo;
  initialBuildId: string;
  initialEtag?: string;
}

interface CachedFeedPage {
  updates: ClientUpdateItem[];
  total: number;
  hasMore: boolean;
}

const SUBSCRIPTIONS_KEY_AI = "intelligence-update:pinned-vendors";
const SUBSCRIPTIONS_KEY_HARDWARE = "intelligence-update:pinned-vendors:hardware";
const AUTO_REFRESH_PAUSED_KEY = "intelligence-update:auto-refresh-paused";
const PAGE_SIZE = DEFAULT_PAGE_SIZE;
const SEARCH_DEBOUNCE_MS = 200;
const COMPACT_CHROME_MEDIA_QUERY = "(max-width: 639px), (max-height: 480px)";
const STROKE_TOP_BUFFER_PX = 16;
const RESET_FILTERS_FOCUS_TARGETS = ["#feed-search", "#main-content"] as const;
const UPDATE_BANNER_DISMISS_FOCUS_TARGETS = ["#main-content"] as const;

function mergeUniqueUpdates(
  existing: readonly ClientUpdateItem[],
  incoming: readonly ClientUpdateItem[]
): ClientUpdateItem[] {
  const seen = new Set(existing.map((item) => item.id));
  const appended = incoming.filter((item) => !seen.has(item.id));
  return appended.length > 0 ? [...existing, ...appended] : [...existing];
}

export function UpdateFeedClient({
  domain = "ai",
  locale = "en",
  dict,
  initialVendor,
  initialUpdates,
  initialTotal,
  initialHasMore,
  initialCounts,
  initialRumorVendors,
  initialFilters,
  initialLastSyncedAt,
  sourcesCount,
  rumorSourceCount,
  officialVendors,
  evaluator: initialEvaluator,
  initialBuildId,
  initialEtag,
}: UpdateFeedClientProps) {
  const subscriptionsKey =
    domain === "hardware" ? SUBSCRIPTIONS_KEY_HARDWARE : SUBSCRIPTIONS_KEY_AI;
  const defaultPinned = useMemo(
    () => getDefaultPinnedVendors(domain),
    [domain]
  );

  const {
    filters,
    setActiveTrack,
    setSearchQuery,
    setSelectedVendor,
    setAudienceFilter,
    setMajorOnly,
    setSubscribedOnly,
    setIncludePrereleases,
    setCredibilityFilter,
    setRumorTypeFilter,
    resetFilters,
  } = useFeedFilters({ initialVendor });
  const {
    track: activeTrack,
    query: searchQuery,
    includePrereleases,
  } = filters;

  const [pinnedVendors, setPinnedVendors] = useState<string[]>(defaultPinned);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState(searchQuery);

  useEffect(() => {
    if (searchQuery === "") {
      setDebouncedSearchQuery("");
      return undefined;
    }
    if (searchQuery === debouncedSearchQuery) return undefined;
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchQuery, debouncedSearchQuery]);

  const initialQueryKey = useMemo(
    () =>
      buildFeedQueryKey({
        domain,
        locale,
        filters: initialFilters ?? filters,
        vendorScope: initialVendor,
        pinnedVendors: defaultPinned,
      }),
    // Only capture the SSR initial query key once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const activeQueryKey = useMemo(
    () =>
      buildFeedQueryKey({
        domain,
        locale,
        filters,
        vendorScope: initialVendor,
        pinnedVendors,
        searchQuery: debouncedSearchQuery,
      }),
    [domain, locale, filters, initialVendor, pinnedVendors, debouncedSearchQuery]
  );

  const [items, setItems] = useState<ClientUpdateItem[]>(initialUpdates);
  const [total, setTotal] = useState<number>(initialTotal);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [counts, setCounts] = useState<FeedCounts>(initialCounts);
  const [rumorVendors, setRumorVendors] = useState<string[]>(initialRumorVendors);
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);

  const cacheRef = useRef<Map<string, CachedFeedPage>>(new Map());
  const cacheSeededRef = useRef(false);
  if (!cacheSeededRef.current) {
    cacheSeededRef.current = true;
    cacheRef.current.set(initialQueryKey, {
      updates: initialUpdates,
      total: initialTotal,
      hasMore: initialHasMore,
    });
  }
  const cacheVersionRef = useRef<string | null>(initialLastSyncedAt);
  const activeQueryKeyRef = useRef<string>(activeQueryKey);
  activeQueryKeyRef.current = activeQueryKey;
  const fetchControllerRef = useRef<AbortController | null>(null);

  const handlePollData = useCallback(
    (data: UpdatesResponse, polledQueryKey: string) => {
      if (data.counts) setCounts(data.counts);
      if (data.rumorVendors) setRumorVendors(data.rumorVendors);
      if (data.lastSyncedAt !== undefined) {
        cacheRef.current.clear();
        cacheVersionRef.current = data.lastSyncedAt;
      }
      if (Array.isArray(data.updates)) {
        const nextTotal = data.total ?? data.updates.length;
        const nextHasMore =
          data.hasMore ?? data.updates.length < nextTotal;
        cacheRef.current.set(polledQueryKey, {
          updates: data.updates,
          total: nextTotal,
          hasMore: nextHasMore,
        });
        if (activeQueryKeyRef.current === polledQueryKey) {
          setItems((prev) => reconcilePolledUpdates(prev, data.updates ?? [], nextTotal));
          setTotal(nextTotal);
          setHasMore(nextHasMore);
        }
      }
    },
    []
  );

  const [politeStatusMessage, setPoliteStatusMessage] = useState("");
  const [assertiveStatusMessage, setAssertiveStatusMessage] = useState("");
  const politeMessageRef = useRef("");
  const politeRafRef = useRef<number | null>(null);
  const hadPollErrorRef = useRef(false);
  const announcedBuildIdRef = useRef<string | null>(null);
  const initialQueryKeyRef = useRef(initialQueryKey);
  const announceStateRef = useRef<{
    activeTrack: Track;
    activeTrackTotal: number;
    searchQuery: string;
    dict: Dictionary;
  } | null>(null);

  const announcePolite = useCallback((nextMessage: string) => {
    if (politeRafRef.current !== null) {
      window.cancelAnimationFrame(politeRafRef.current);
      politeRafRef.current = null;
    }
    if (!nextMessage) {
      politeMessageRef.current = "";
      setPoliteStatusMessage("");
      return;
    }
    if (politeMessageRef.current === nextMessage) {
      // Briefly clear and re-apply on the next frame so assistive technologies
      // re-announce when a different action yields the same count.
      setPoliteStatusMessage("");
      politeRafRef.current = window.requestAnimationFrame(() => {
        politeRafRef.current = null;
        politeMessageRef.current = nextMessage;
        setPoliteStatusMessage(nextMessage);
      });
      return;
    }
    politeMessageRef.current = nextMessage;
    setPoliteStatusMessage(nextMessage);
  }, []);

  useEffect(() => {
    return () => {
      if (politeRafRef.current !== null) {
        window.cancelAnimationFrame(politeRafRef.current);
      }
    };
  }, []);

  /**
   * Announce server-confirmed result counts after a user-initiated filter or
   * search change loads (never for the SSR initial payload).
   */
  function queueResultsAnnouncement(queryKey: string, nextTotal: number) {
    if (queryKey === initialQueryKeyRef.current) return;
    if (queryKey !== activeQueryKeyRef.current) return;
    const state = announceStateRef.current;
    if (!state) return;
    announcePolite(
      formatFeedResultsAnnouncement({
        filteredCount: nextTotal,
        activeTrack: state.activeTrack,
        activeTrackTotal: state.activeTrackTotal,
        searchQuery: state.searchQuery,
        dict: state.dict,
      })
    );
  }

  const [autoRefreshPaused, setAutoRefreshPaused] = useState(false);

  const {
    lastSyncedAt,
    evaluator,
    availableBuildId,
    pollStatus,
    refreshFromServer,
    recordResponseMetadata,
  } = useFeedPolling({
    activeQueryKey,
    initialQueryKey,
    initialEtag,
    loadedCount: items.length,
    initialLastSyncedAt,
    initialEvaluator,
    initialBuildId,
    paused: autoRefreshPaused,
    onPollData: handlePollData,
  });

  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [chromeFocused, setChromeFocused] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>("system");
  const topChromeRef = useRef<HTMLDivElement | null>(null);
  const { visible: chromeVisible, elevated: chromeElevated } =
    useScrollDirectionReveal({
      pinned: sourcesOpen || chromeFocused,
      chromeRef: topChromeRef,
    });

  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = topChromeRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;

    const rootStyle = document.documentElement.style;
    const compactMedia =
      typeof window.matchMedia === "function"
        ? window.matchMedia(COMPACT_CHROME_MEDIA_QUERY)
        : null;

    let lastApplied: string | null = null;

    const clearStrokeTop = () => {
      if (lastApplied !== null) {
        rootStyle.removeProperty("--stroke-top");
        lastApplied = null;
      } else {
        rootStyle.removeProperty("--stroke-top");
      }
    };

    const applyHeight = (height: number) => {
      if (compactMedia?.matches) {
        clearStrokeTop();
        return;
      }
      if (!Number.isFinite(height) || height <= 0) return;
      const nextValue = `${Math.ceil(height) + STROKE_TOP_BUFFER_PX}px`;
      if (nextValue === lastApplied) return;
      rootStyle.setProperty("--stroke-top", nextValue);
      lastApplied = nextValue;
    };

    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const borderBoxSize = Array.isArray(entry.borderBoxSize)
        ? entry.borderBoxSize[0]
        : undefined;
      const blockSize =
        borderBoxSize?.blockSize ?? el.getBoundingClientRect().height;
      applyHeight(blockSize);
    });

    observer.observe(el);

    const handleMediaChange = () => {
      if (compactMedia?.matches) {
        clearStrokeTop();
      } else {
        applyHeight(el.getBoundingClientRect().height);
      }
    };

    compactMedia?.addEventListener("change", handleMediaChange);

    return () => {
      observer.disconnect();
      compactMedia?.removeEventListener("change", handleMediaChange);
      rootStyle.removeProperty("--stroke-top");
    };
  }, []);

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (
        savedTheme === "system" ||
        savedTheme === "light" ||
        savedTheme === "dark"
      ) {
        setTheme(savedTheme);
      }
      const savedAutoRefreshPaused = window.localStorage.getItem(
        AUTO_REFRESH_PAUSED_KEY
      );
      if (
        savedAutoRefreshPaused === "true" ||
        savedAutoRefreshPaused === "false"
      ) {
        setAutoRefreshPaused(savedAutoRefreshPaused === "true");
      }
      const savedPinned = parseStringArray(
        window.localStorage.getItem(subscriptionsKey)
      );
      if (savedPinned) {
        setPinnedVendors(savedPinned);
        return;
      }
      setPinnedVendors(defaultPinned);
    } catch {
      // ignore localStorage errors
    }
  }, [subscriptionsKey, defaultPinned]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const isDark =
        theme === "dark" || (theme === "system" && mediaQuery.matches);
      document.documentElement.classList.toggle("dark", isDark);
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) {
        themeColorMeta.setAttribute(
          "content",
          isDark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT
        );
      }
    };

    applyTheme();
    if (theme === "system") {
      mediaQuery.addEventListener("change", applyTheme);
      return () => mediaQuery.removeEventListener("change", applyTheme);
    }
    return undefined;
  }, [theme]);

  useEffect(() => {
    fetchControllerRef.current?.abort();
    fetchControllerRef.current = null;
    setIsLoadingMore(false);
    setLoadMoreError(false);

    const cached = cacheRef.current.get(activeQueryKey);
    if (cached) {
      setItems(cached.updates);
      setTotal(cached.total);
      setHasMore(cached.hasMore);
      setIsLoadingPage(false);
      queueResultsAnnouncement(activeQueryKey, cached.total);
      return undefined;
    }

    const controller = new AbortController();
    fetchControllerRef.current = controller;
    const requestQueryKey = activeQueryKey;
    setIsLoadingPage(true);

    void (async () => {
      try {
        const res = await fetch(
          `/api/updates?${requestQueryKey}&offset=0&limit=${PAGE_SIZE}`,
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        if (!res.ok) {
          throw new Error(`Feed request failed: ${res.status}`);
        }
        const data = parseUpdatesResponse(await res.json());
        if (controller.signal.aborted) return;
        if (!data || !Array.isArray(data.updates)) {
          throw new Error("Feed request returned malformed response");
        }

        if (
          data.lastSyncedAt !== undefined &&
          data.lastSyncedAt !== cacheVersionRef.current
        ) {
          cacheRef.current.clear();
          cacheVersionRef.current = data.lastSyncedAt;
        }

        const nextUpdates = data.updates;
        const nextTotal = data.total ?? nextUpdates.length;
        const nextHasMore = data.hasMore ?? nextUpdates.length < nextTotal;
        cacheRef.current.set(requestQueryKey, {
          updates: nextUpdates,
          total: nextTotal,
          hasMore: nextHasMore,
        });

        if (data.counts) setCounts(data.counts);
        if (data.rumorVendors) setRumorVendors(data.rumorVendors);
        recordResponseMetadata({
          queryKey: requestQueryKey,
          offset: 0,
          limit: PAGE_SIZE,
          etag: res.headers.get("ETag"),
          data,
        });

        if (activeQueryKeyRef.current === requestQueryKey) {
          setItems(nextUpdates);
          setTotal(nextTotal);
          setHasMore(nextHasMore);
          setIsLoadingPage(false);
          queueResultsAnnouncement(requestQueryKey, nextTotal);
        }
      } catch {
        if (!controller.signal.aborted && activeQueryKeyRef.current === requestQueryKey) {
          setIsLoadingPage(false);
        }
      } finally {
        if (fetchControllerRef.current === controller) {
          fetchControllerRef.current = null;
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, [activeQueryKey, recordResponseMetadata]);

  const loadNextPage = useCallback(async () => {
    if (!hasMore || isLoadingMore || isLoadingPage) return;
    const requestQueryKey = activeQueryKeyRef.current;
    const offset = items.length;
    const controller = new AbortController();
    fetchControllerRef.current = controller;
    setIsLoadingMore(true);
    setLoadMoreError(false);

    try {
      const res = await fetch(
        `/api/updates?${requestQueryKey}&offset=${offset}&limit=${PAGE_SIZE}`,
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      if (!res.ok) {
        throw new Error(`Load more failed: ${res.status}`);
      }
      const data = parseUpdatesResponse(await res.json());
      if (controller.signal.aborted) return;
      if (!data || !Array.isArray(data.updates)) {
        throw new Error("Load more returned malformed response");
      }

      if (data.counts) setCounts(data.counts);
      if (data.rumorVendors) setRumorVendors(data.rumorVendors);
      recordResponseMetadata({
        queryKey: requestQueryKey,
        offset,
        limit: PAGE_SIZE,
        etag: res.headers.get("ETag"),
        data,
      });

      if (activeQueryKeyRef.current !== requestQueryKey) return;

      const merged = mergeUniqueUpdates(items, data.updates);
      const nextTotal = data.total ?? merged.length;
      const nextHasMore = data.hasMore ?? merged.length < nextTotal;
      cacheRef.current.set(requestQueryKey, {
        updates: merged,
        total: nextTotal,
        hasMore: nextHasMore,
      });
      setItems(merged);
      setTotal(nextTotal);
      setHasMore(nextHasMore);
      setIsLoadingMore(false);
    } catch {
      if (!controller.signal.aborted && activeQueryKeyRef.current === requestQueryKey) {
        setLoadMoreError(true);
        setIsLoadingMore(false);
      }
    } finally {
      if (fetchControllerRef.current === controller) {
        fetchControllerRef.current = null;
      }
    }
  }, [hasMore, isLoadingMore, isLoadingPage, items, recordResponseMetadata]);

  const handleSelectTheme = (next: ThemePreference) => {
    setTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore localStorage errors
    }
  };

  const handleCloseSources = useCallback(() => setSourcesOpen(false), []);

  const togglePinVendor = (vendor: string) => {
    setPinnedVendors((prev) => {
      const next = prev.includes(vendor)
        ? prev.filter((v) => v !== vendor)
        : [...prev, vendor];
      try {
        window.localStorage.setItem(subscriptionsKey, JSON.stringify(next));
      } catch {
        // ignore localStorage errors
      }
      return next;
    });
  };

  const toggleIncludePrereleases = () => {
    setIncludePrereleases((prev) => !prev);
  };

  const hiddenPrereleaseCount = includePrereleases
    ? 0
    : counts.hiddenPrereleaseCount;
  const officialVisibleCount = includePrereleases
    ? counts.officialTotalCount
    : counts.officialStableCount;

  const filterOfficialVendors = useMemo(() => {
    // Vendor hub pages only carry that vendor's items, so only offer it as a chip.
    if (initialVendor) return [initialVendor];
    return officialVendors;
  }, [officialVendors, initialVendor]);

  const activeVendors =
    activeTrack === "official" ? filterOfficialVendors : rumorVendors;

  const handleToggleAutoRefresh = useCallback(() => {
    const next = !autoRefreshPaused;
    setAutoRefreshPaused(next);
    try {
      window.localStorage.setItem(AUTO_REFRESH_PAUSED_KEY, String(next));
    } catch {
      // ignore localStorage errors
    }
    announcePolite(formatAutoRefreshStatusAnnouncement(next, dict));
  }, [autoRefreshPaused, announcePolite, dict]);

  const handleManualRefresh = useCallback(() => {
    void refreshFromServer();
  }, [refreshFromServer]);

  useEffect(() => {
    if (!hasMore || isLoadingMore || isLoadingPage || loadMoreError) {
      return undefined;
    }
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadNextPage();
        }
      },
      { rootMargin: "320px 0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, isLoadingPage, loadMoreError, loadNextPage]);

  const resetActiveFilters = resetFilters;

  const activeTotal =
    activeTrack === "official" ? officialVisibleCount : counts.rumorCount;
  const showUpdateBanner = Boolean(
    availableBuildId && availableBuildId !== dismissedBuildId
  );

  announceStateRef.current = {
    activeTrack,
    activeTrackTotal: activeTotal,
    searchQuery: debouncedSearchQuery.trim(),
    dict,
  };

  useEffect(() => {
    const { nextHadPollError, announcement, clearAssertive } =
      resolvePollStatusAnnouncement({
        pollStatus,
        hadPollError: hadPollErrorRef.current,
        dict,
      });
    hadPollErrorRef.current = nextHadPollError;

    if (clearAssertive) {
      setAssertiveStatusMessage("");
    }
    if (!announcement) return;

    if (announcement.politeness === "assertive") {
      setAssertiveStatusMessage(announcement.message);
    } else {
      announcePolite(announcement.message);
    }
  }, [pollStatus, dict, announcePolite]);

  useEffect(() => {
    const { nextAnnouncedBuildId, announcement } =
      resolveUpdateBannerAnnouncement({
        availableBuildId,
        dismissedBuildId,
        announcedBuildId: announcedBuildIdRef.current,
        dict,
      });
    announcedBuildIdRef.current = nextAnnouncedBuildId;
    if (announcement) {
      announcePolite(announcement);
    }
  }, [availableBuildId, dismissedBuildId, dict, announcePolite]);

  const handleTrackTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>
  ) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextTrack: Track =
      event.key === "Home"
        ? "official"
        : event.key === "End"
          ? "rumor"
          : activeTrack === "official"
            ? "rumor"
            : "official";
    setActiveTrack(nextTrack);
    window.requestAnimationFrame(() => {
      document.getElementById(`track-tab-${nextTrack}`)?.focus();
    });
  };

  return (
    <RelativeTimeProvider locale={locale} timeLabels={dict.time}>
      <div className="min-h-screen pb-16">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-10 focus:items-center focus:rounded-md focus:bg-accent focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-on-accent focus:shadow-raised"
        >
          {dict.aria.skipToMain}
        </a>
        <div
          ref={topChromeRef}
          data-chrome-visible={chromeVisible ? "true" : "false"}
          onFocusCapture={(event) => {
            // Mouse clicks also focus controls; only keyboard-visible focus
            // should pin the chrome and pause scroll-direction hiding.
            const target = event.target;
            setChromeFocused(
              target instanceof HTMLElement && target.matches(":focus-visible")
            );
          }}
          onBlurCapture={(event) => {
            const target = event.relatedTarget;
            setChromeFocused(
              target instanceof HTMLElement &&
                event.currentTarget.contains(target) &&
                target.matches(":focus-visible")
            );
          }}
          className={cn(
            "top-chrome sticky top-0 z-30 will-change-transform transition-[transform,box-shadow] duration-200 ease-out",
            chromeVisible
              ? "translate-y-0"
              : "-translate-y-full pointer-events-none",
            chromeVisible && chromeElevated && "shadow-raised"
          )}
        >
          <FeedHeader
            domain={domain}
            locale={locale}
            dict={dict}
            initialVendor={initialVendor}
            sourcesCount={sourcesCount}
            sourcesOpen={sourcesOpen}
            theme={theme}
            onOpenSources={() => setSourcesOpen(true)}
            onSelectTheme={handleSelectTheme}
            lastSyncedAt={lastSyncedAt}
            pollStatus={pollStatus}
            autoRefreshPaused={autoRefreshPaused}
            onToggleAutoRefresh={handleToggleAutoRefresh}
            onManualRefresh={handleManualRefresh}
            visibleCount={items.length}
            filteredCount={total}
            activeTotal={activeTotal}
          />

          <FeedCommandBar
            domain={domain}
            dict={dict}
            activeTrack={activeTrack}
            searchQuery={searchQuery}
            setActiveTrack={setActiveTrack}
            setSearchQuery={setSearchQuery}
            handleTrackTabKeyDown={handleTrackTabKeyDown}
            officialCount={officialVisibleCount}
            rumorCount={counts.rumorCount}
          />
        </div>

        <FilterDock
          dict={dict}
          filters={filters}
          actions={{
            setAudienceFilter,
            setMajorOnly,
            setSubscribedOnly,
            toggleIncludePrereleases,
            setCredibilityFilter,
            setRumorTypeFilter,
            setSelectedVendor,
            togglePinVendor,
          }}
          pinnedVendors={pinnedVendors}
          hiddenPrereleaseCount={hiddenPrereleaseCount}
          activeVendors={activeVendors}
        />

        {/* Main Feed */}
        <main id="main-content" tabIndex={-1} className="mx-auto mt-4 max-w-feed px-4">
          <div
            id="feed-panel"
            role="tabpanel"
            aria-labelledby={`track-tab-${activeTrack}`}
          >
            {initialVendor && (
              <VendorBreadcrumb
                domain={domain}
                vendor={initialVendor}
                locale={locale}
                dict={dict}
              />
            )}
            {activeTrack === "rumor" && (
              <RumorExplainer
                domain={domain}
                rumorSourceCount={rumorSourceCount}
                evaluator={evaluator}
                dict={dict}
              />
            )}

            {items.length === 0 && !isLoadingPage ? (
              <FeedEmptyState
                activeTrack={activeTrack}
                activeCount={
                  activeTrack === "official"
                    ? counts.officialTotalCount
                    : counts.rumorCount
                }
                searchQuery={searchQuery}
                onReset={resetActiveFilters}
                resetFocusTargets={RESET_FILTERS_FOCUS_TARGETS}
                dict={dict}
              />
            ) : (
              <div
                className={cn(
                  "flex flex-col gap-3.5 transition-opacity duration-150",
                  isLoadingPage && "opacity-60"
                )}
              >
                {items.map((item) =>
                  item.track === "rumor" && item.rumor ? (
                    <RumorCard
                      key={item.id}
                      item={item}
                      evaluatorModel={evaluator.model}
                      dict={dict}
                    />
                  ) : (
                    <OfficialCard key={item.id} item={item} dict={dict} />
                  )
                )}

                {hasMore && (
                  <div
                    ref={loadMoreRef}
                    key={`${activeTrack}-${items.length}-${total}`}
                    className="flex justify-center pt-2"
                  >
                    <Button
                      variant="primary"
                      disabled={isLoadingMore}
                      onClick={() => void loadNextPage()}
                    >
                      <span>{dict.loadMore}</span>
                      <span
                        translate="no"
                        className="font-mono tabular-nums"
                      >
                        ({items.length} / {total})
                      </span>
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </main>

        <FeedFooter
          domain={domain}
          officialVendors={officialVendors}
          locale={locale}
          dict={dict}
        />

        {sourcesOpen && (
          <SourcesModal
            domain={domain}
            lastSyncedAt={lastSyncedAt}
            sourcesCount={sourcesCount}
            dict={dict}
            onClose={handleCloseSources}
          />
        )}

        {showUpdateBanner && (
          <UpdateBanner
            onDismiss={() => setDismissedBuildId(availableBuildId)}
            dismissFocusTargets={UPDATE_BANNER_DISMISS_FOCUS_TARGETS}
            dict={dict}
          />
        )}

        <LiveStatusRegion
          message={politeStatusMessage}
          politeness="polite"
          data-testid="feed-live-status"
        />
        <LiveStatusRegion
          message={assertiveStatusMessage}
          politeness="assertive"
          data-testid="feed-live-alert"
        />
      </div>
    </RelativeTimeProvider>
  );
}
