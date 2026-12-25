"use client";

import dynamic from "next/dynamic";
import { AlertCircle } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { buildVendorHubs } from "@/lib/vendors";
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
import { Button, LiveStatusRegion, TONE_CLASS, cn } from "./ui";
import {
  formatFeedResultsAnnouncement,
  formatLoadMoreAnnouncement,
  resolvePollStatusAnnouncement,
} from "@/lib/liveStatus";

const SourcesModal = dynamic(
  () => import("./SourcesModal").then((m) => m.SourcesModal),
  { ssr: false }
);
import type { Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { localizeItem } from "@/lib/localize";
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
  SourceConfig,
  SyncSourceReport,
  Track,
} from "@/lib/types";

interface UpdateFeedClientProps {
  domain?: Domain;
  locale?: Locale;
  initialVendor?: string;
  initialUpdates: ClientUpdateItem[];
  initialTotal: number;
  initialHasMore: boolean;
  initialCounts: FeedCounts;
  initialRumorVendors: string[];
  initialFilters?: FeedFilterState;
  initialLastSyncedAt: string | null;
  initialSyncLogs: SyncSourceReport[];
  sources: SourceConfig[];
  evaluator: EvaluatorInfo;
  initialBuildId: string;
}

interface CachedFeedPage {
  updates: ClientUpdateItem[];
  total: number;
  hasMore: boolean;
}

const SUBSCRIPTIONS_KEY_AI = "intelligence-update:pinned-vendors";
const SUBSCRIPTIONS_KEY_HARDWARE = "intelligence-update:pinned-vendors:hardware";
const PAGE_SIZE = DEFAULT_PAGE_SIZE;
const SEARCH_DEBOUNCE_MS = 200;

function mergeUniqueUpdates(
  existing: readonly ClientUpdateItem[],
  incoming: readonly ClientUpdateItem[]
): { merged: ClientUpdateItem[]; appended: ClientUpdateItem[] } {
  const seen = new Set(existing.map((item) => item.id));
  const appended = incoming.filter((item) => !seen.has(item.id));
  return {
    merged: appended.length > 0 ? [...existing, ...appended] : [...existing],
    appended,
  };
}

type PendingFocusTarget =
  | { type: "item"; id: string }
  | { type: "end" }
  | null;

export function UpdateFeedClient({
  domain = "ai",
  locale = "en",
  initialVendor,
  initialUpdates,
  initialTotal,
  initialHasMore,
  initialCounts,
  initialRumorVendors,
  initialFilters,
  initialLastSyncedAt,
  initialSyncLogs,
  sources,
  evaluator: initialEvaluator,
  initialBuildId,
}: UpdateFeedClientProps) {
  const vendorHubs = useMemo(
    () => buildVendorHubs(sources, domain),
    [sources, domain]
  );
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
  const [pageError, setPageError] = useState(false);
  const [pageRetryCount, setPageRetryCount] = useState(0);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [pendingFocus, setPendingFocus] = useState<PendingFocusTarget>(null);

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
  const assertiveMessageRef = useRef("");
  const assertiveRafRef = useRef<number | null>(null);
  const hadPollErrorRef = useRef(false);
  const initialQueryKeyRef = useRef(initialQueryKey);
  const hasUserChangedQueryRef = useRef(false);
  const prevPageQueryKeyRef = useRef(initialQueryKey);
  const announceStateRef = useRef<{
    activeTrack: Track;
    activeTrackTotal: number;
    searchQuery: string;
    dict: ReturnType<typeof getDictionary>;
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

  const announceAssertive = useCallback((nextMessage: string) => {
    if (assertiveRafRef.current !== null) {
      window.cancelAnimationFrame(assertiveRafRef.current);
      assertiveRafRef.current = null;
    }
    if (!nextMessage) {
      assertiveMessageRef.current = "";
      setAssertiveStatusMessage("");
      return;
    }
    if (assertiveMessageRef.current === nextMessage) {
      // Briefly clear and re-apply on the next frame so assistive technologies
      // re-announce repeated error states after a retry fails.
      setAssertiveStatusMessage("");
      assertiveRafRef.current = window.requestAnimationFrame(() => {
        assertiveRafRef.current = null;
        assertiveMessageRef.current = nextMessage;
        setAssertiveStatusMessage(nextMessage);
      });
      return;
    }
    assertiveMessageRef.current = nextMessage;
    setAssertiveStatusMessage(nextMessage);
  }, []);

  useEffect(() => {
    return () => {
      if (politeRafRef.current !== null) {
        window.cancelAnimationFrame(politeRafRef.current);
      }
      if (assertiveRafRef.current !== null) {
        window.cancelAnimationFrame(assertiveRafRef.current);
      }
    };
  }, []);

  /**
   * Announce server-confirmed result counts after a user-initiated filter or
   * search change loads (never for the SSR initial hydration).
   */
  const queueResultsAnnouncement = useCallback(
    (queryKey: string, nextTotal: number) => {
      if (
        !hasUserChangedQueryRef.current &&
        queryKey === initialQueryKeyRef.current
      ) {
        return;
      }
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
    },
    [announcePolite]
  );

  const {
    lastSyncedAt,
    syncLogs,
    evaluator,
    availableBuildId,
    pollStatus,
    recordResponseMetadata,
  } = useFeedPolling({
    activeQueryKey,
    loadedCount: items.length,
    initialLastSyncedAt,
    initialSyncLogs,
    initialEvaluator,
    initialBuildId,
    onPollData: handlePollData,
  });

  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [chromeFocused, setChromeFocused] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>("system");
  const { visible: chromeVisible, elevated: chromeElevated } =
    useScrollDirectionReveal({ pinned: sourcesOpen || chromeFocused });

  const feedListRef = useRef<HTMLDivElement | null>(null);
  const endOfFeedRef = useRef<HTMLParagraphElement | null>(null);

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
    const isQueryChange = prevPageQueryKeyRef.current !== activeQueryKey;
    prevPageQueryKeyRef.current = activeQueryKey;
    if (activeQueryKey !== initialQueryKeyRef.current) {
      hasUserChangedQueryRef.current = true;
    }

    fetchControllerRef.current?.abort();
    fetchControllerRef.current = null;
    setIsLoadingMore(false);
    setLoadMoreError(false);
    setPendingFocus(null);

    const cached = cacheRef.current.get(activeQueryKey);
    if (cached) {
      setPageError(false);
      if (!hadPollErrorRef.current) {
        announceAssertive("");
      }
      setItems(cached.updates);
      setTotal(cached.total);
      setHasMore(cached.hasMore);
      setIsLoadingPage(false);
      queueResultsAnnouncement(activeQueryKey, cached.total);
      return undefined;
    }

    if (isQueryChange) {
      setPageError(false);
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
          setPageError(false);
          if (!hadPollErrorRef.current) {
            announceAssertive("");
          }
          setItems(nextUpdates);
          setTotal(nextTotal);
          setHasMore(nextHasMore);
          setIsLoadingPage(false);
          queueResultsAnnouncement(requestQueryKey, nextTotal);
        }
      } catch {
        if (!controller.signal.aborted && activeQueryKeyRef.current === requestQueryKey) {
          setIsLoadingPage(false);
          setPageError(true);
          const errorMessage = announceStateRef.current?.dict.status.feedLoadError;
          if (errorMessage) {
            announceAssertive(errorMessage);
          }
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
  }, [
    activeQueryKey,
    pageRetryCount,
    recordResponseMetadata,
    announceAssertive,
    queueResultsAnnouncement,
  ]);

  const loadNextPage = useCallback(async () => {
    if (!hasMore || isLoadingMore || isLoadingPage) return;
    const requestQueryKey = activeQueryKeyRef.current;
    const offset = items.length;
    const controller = new AbortController();
    fetchControllerRef.current = controller;
    setIsLoadingMore(true);
    setLoadMoreError(false);
    if (!hadPollErrorRef.current) {
      announceAssertive("");
    }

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

      const { merged, appended } = mergeUniqueUpdates(items, data.updates);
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

      if (appended.length > 0) {
        setPendingFocus({ type: "item", id: appended[0].id });
      } else if (!nextHasMore) {
        setPendingFocus({ type: "end" });
      }

      const state = announceStateRef.current;
      if (state) {
        const message = formatLoadMoreAnnouncement({
          addedCount: appended.length,
          visibleCount: merged.length,
          totalCount: nextTotal,
          hasMore: nextHasMore,
          dict: state.dict,
        });
        if (message) {
          announcePolite(message);
        }
      }
    } catch {
      if (!controller.signal.aborted && activeQueryKeyRef.current === requestQueryKey) {
        setLoadMoreError(true);
        setIsLoadingMore(false);
        const errorMessage = announceStateRef.current?.dict.status.loadMoreError;
        if (errorMessage) {
          announceAssertive(errorMessage);
        }
      }
    } finally {
      if (fetchControllerRef.current === controller) {
        fetchControllerRef.current = null;
      }
    }
  }, [
    hasMore,
    isLoadingMore,
    isLoadingPage,
    items,
    recordResponseMetadata,
    announcePolite,
    announceAssertive,
  ]);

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

  const officialVendors = useMemo(() => {
    // Vendor hub pages only carry that vendor's items, so only offer it as a chip.
    if (initialVendor) return [initialVendor];
    return Array.from(
      new Set(sources.filter((s) => s.track === "official").map((s) => s.vendor))
    );
  }, [sources, initialVendor]);

  const activeVendors =
    activeTrack === "official" ? officialVendors : rumorVendors;

  const dict = getDictionary(locale);
  const localizedVisibleUpdates = useMemo(
    () => items.map((item) => localizeItem(item, locale)),
    [items, locale]
  );

  useEffect(() => {
    if (!pendingFocus) return;
    if (pendingFocus.type === "item") {
      const container = feedListRef.current;
      if (!container) return;
      const cards = container.querySelectorAll<HTMLElement>(
        "article[data-update-id]"
      );
      for (const card of cards) {
        if (card.getAttribute("data-update-id") === pendingFocus.id) {
          card.focus();
          setPendingFocus(null);
          return;
        }
      }
      return;
    }
    if (pendingFocus.type === "end" && endOfFeedRef.current) {
      endOfFeedRef.current.focus();
      setPendingFocus(null);
    }
  }, [pendingFocus, items, hasMore]);

  const logBySourceId = useMemo(
    () => new Map(syncLogs.map((l) => [l.sourceId, l])),
    [syncLogs]
  );

  const okSourceCount = useMemo(
    () => syncLogs.filter((l) => l.status === "ok").length,
    [syncLogs]
  );

  const officialSources = useMemo(
    () => sources.filter((s) => s.track === "official"),
    [sources]
  );
  const rumorSources = useMemo(
    () => sources.filter((s) => s.track === "rumor"),
    [sources]
  );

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
      announceAssertive("");
    }
    if (!announcement) return;

    if (announcement.politeness === "assertive") {
      announceAssertive(announcement.message);
    } else {
      announcePolite(announcement.message);
    }
  }, [pollStatus, dict, announcePolite, announceAssertive]);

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
    <RelativeTimeProvider locale={locale}>
      <div className="min-h-screen pb-16">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:inline-flex focus:min-h-10 focus:items-center focus:rounded-md focus:bg-accent focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-on-accent focus:shadow-raised"
        >
          {dict.aria.skipToMain}
        </a>
        <div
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
            sourcesCount={sources.length}
            sourcesOpen={sourcesOpen}
            theme={theme}
            onOpenSources={() => setSourcesOpen(true)}
            onSelectTheme={handleSelectTheme}
            lastSyncedAt={lastSyncedAt}
            pollStatus={pollStatus}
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
                rumorSourceCount={rumorSources.length}
                evaluator={evaluator}
                dict={dict}
              />
            )}

            {pageError && (
              <div
                data-testid="feed-page-error"
                className={cn(
                  "mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-medium",
                  TONE_CLASS.negative
                )}
              >
                <div className="flex items-center gap-2">
                  <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
                  <span>{dict.status.feedLoadError}</span>
                </div>
                <Button
                  variant="secondary"
                  density="compact"
                  aria-disabled={isLoadingPage || undefined}
                  aria-busy={isLoadingPage || undefined}
                  onClick={() => {
                    if (isLoadingPage) return;
                    setPageRetryCount((count) => count + 1);
                  }}
                >
                  {dict.errorPage.tryAgain}
                </Button>
              </div>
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
                dict={dict}
              />
            ) : (
              <div
                ref={feedListRef}
                aria-busy={isLoadingPage || isLoadingMore ? "true" : undefined}
                className={cn(
                  "flex flex-col gap-3.5 transition-opacity duration-150",
                  isLoadingPage && "opacity-60"
                )}
              >
                {localizedVisibleUpdates.map((item) =>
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

                {loadMoreError && (
                  <div
                    data-testid="feed-load-more-error"
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs font-medium",
                      TONE_CLASS.negative
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <AlertCircle
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0"
                      />
                      <span>{dict.status.loadMoreError}</span>
                    </div>
                    <Button
                      variant="secondary"
                      density="compact"
                      aria-disabled={isLoadingMore || undefined}
                      aria-busy={isLoadingMore || undefined}
                      onClick={() => {
                        if (isLoadingMore) return;
                        feedListRef.current
                          ?.querySelector<HTMLButtonElement>(
                            '[data-testid="feed-load-more-button"]'
                          )
                          ?.focus();
                        void loadNextPage();
                      }}
                    >
                      {dict.errorPage.tryAgain}
                    </Button>
                  </div>
                )}

                {hasMore && (
                  <div className="flex justify-center pt-2">
                    <Button
                      variant="primary"
                      data-testid="feed-load-more-button"
                      aria-disabled={isLoadingMore || undefined}
                      aria-busy={isLoadingMore || undefined}
                      onClick={() => {
                        if (isLoadingMore) return;
                        void loadNextPage();
                      }}
                    >
                      <span>
                        {isLoadingMore ? dict.status.loadingMore : dict.loadMore}
                      </span>
                      <span
                        translate="no"
                        className="font-mono tabular-nums"
                      >
                        ({items.length} / {total})
                      </span>
                    </Button>
                  </div>
                )}

                {!hasMore && items.length > 0 && !isLoadingPage && (
                  <p
                    ref={endOfFeedRef}
                    tabIndex={-1}
                    data-testid="feed-end-summary"
                    className="pt-2 text-center text-xs text-ink-subtle"
                  >
                    {dict.status.allLoaded(total)}
                  </p>
                )}
              </div>
            )}
          </div>
        </main>

        <FeedFooter
          domain={domain}
          vendorHubs={vendorHubs}
          locale={locale}
          dict={dict}
        />

        {sourcesOpen && (
          <SourcesModal
            dict={dict}
            sources={sources}
            officialSources={officialSources}
            rumorSources={rumorSources}
            syncLogs={syncLogs}
            okSourceCount={okSourceCount}
            logBySourceId={logBySourceId}
            onClose={handleCloseSources}
          />
        )}

        {showUpdateBanner && (
          <UpdateBanner
            onDismiss={() => setDismissedBuildId(availableBuildId)}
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
