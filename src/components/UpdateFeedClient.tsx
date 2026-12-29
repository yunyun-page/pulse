"use client";

import dynamic from "next/dynamic";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AlertCircle, Loader2 } from "lucide-react";
import {
  useCallback,
  useContext,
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
import { Button, LiveStatusRegion, TONE_CLASS, cn } from "./ui";
import {
  formatAutoRefreshStatusAnnouncement,
  formatFeedResultsAnnouncement,
  formatLoadMoreAnnouncement,
  resolvePollStatusAnnouncement,
  resolveUpdateBannerAnnouncement,
} from "@/lib/liveStatus";

function ModalLoadingFallback() {
  const isKorean =
    typeof document !== "undefined" &&
    document.documentElement.lang.toLowerCase() === "ko";
  return (
    <div
      role="status"
      aria-busy="true"
      className="fixed inset-0 z-50 flex items-start justify-center bg-overlay p-4 pt-[10vh] backdrop-blur-sm sm:pt-[12vh]"
    >
      <div className="surface-modal masthead-stripe flex w-full max-w-xl items-center justify-center gap-2 rounded-sm px-6 py-6 text-sm text-ink-muted">
        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
        <span className="sr-only">{isKorean ? "불러오는 중…" : "Loading…"}</span>
      </div>
    </div>
  );
}

const SourcesModal = dynamic(
  () => import("./SourcesModal").then((m) => m.SourcesModal),
  { ssr: false, loading: () => <ModalLoadingFallback /> }
);
const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false, loading: () => <ModalLoadingFallback /> }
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
import { useFeedShortcuts } from "@/hooks/useFeedShortcuts";
import type { CommandAction } from "./CommandPalette";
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
const COPY_LINK_ERROR_TEXT = {
  en: "Could not copy link to clipboard. Please try again.",
  ko: "링크를 복사하지 못했습니다. 다시 시도해 주세요.",
} as const;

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
  const announcedBuildIdRef = useRef<string | null>(null);
  const initialQueryKeyRef = useRef(initialQueryKey);
  const hasUserChangedQueryRef = useRef(false);
  const prevPageQueryKeyRef = useRef(initialQueryKey);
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
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<"success" | "error" | null>(
    null
  );
  const appRouter = useContext(AppRouterContext);
  const [chromeFocused, setChromeFocused] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>("system");
  const topChromeRef = useRef<HTMLDivElement | null>(null);
  const { visible: chromeVisible, elevated: chromeElevated } =
    useScrollDirectionReveal({
      pinned: sourcesOpen || chromeFocused,
      chromeRef: topChromeRef,
    });

  const feedListRef = useRef<HTMLDivElement | null>(null);
  const endOfFeedRef = useRef<HTMLParagraphElement | null>(null);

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

  const handleFocusSearch = useCallback(() => {
    const input = document.getElementById("feed-search");
    if (input instanceof HTMLElement) input.focus();
  }, []);

  const handleOpenPalette = useCallback(() => {
    if (!sourcesOpen) setPaletteOpen(true);
  }, [sourcesOpen]);
  const handleClosePalette = useCallback(() => setPaletteOpen(false), []);

  useFeedShortcuts(
    {
      onOpenPalette: handleOpenPalette,
      onFocusSearch: handleFocusSearch,
      onTrack: (track) => setActiveTrack(track),
      onRefresh: handleManualRefresh,
      onToggleAutoRefresh: handleToggleAutoRefresh,
    },
    { paletteOpen: sourcesOpen || paletteOpen }
  );

  useEffect(() => {
    if (!copyFeedback) return undefined;
    const timer = window.setTimeout(() => setCopyFeedback(null), 3200);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  const commandActions = useMemo<CommandAction[]>(() => {
    const prefix = locale === "ko" ? "/ko" : "";
    const domainSegment = domain === "hardware" ? "compute" : "ai";
    const go = (path: string) => {
      if (appRouter) {
        appRouter.push(path);
      } else if (typeof window !== "undefined") {
        window.location.href = path;
      }
    };
    return [
      {
        id: "search",
        label: dict.commands.actions.search,
        hint: "/",
        run: handleFocusSearch,
      },
      {
        id: "track-official",
        label: dict.commands.actions.trackOfficial,
        hint: "1",
        run: () => setActiveTrack("official"),
      },
      {
        id: "track-rumor",
        label: dict.commands.actions.trackRumor,
        hint: "2",
        run: () => setActiveTrack("rumor"),
      },
      {
        id: "refresh",
        label: dict.commands.actions.refresh,
        hint: "R",
        run: handleManualRefresh,
      },
      {
        id: "toggle-auto-refresh",
        label: dict.commands.actions.toggleAutoRefresh,
        hint: "P",
        run: handleToggleAutoRefresh,
      },
      {
        id: "sources",
        label: dict.commands.actions.openSources,
        run: () => setSourcesOpen(true),
      },
      {
        id: "reset-filters",
        label: dict.commands.actions.resetFilters,
        run: resetFilters,
      },
      {
        id: "theme-light",
        label: dict.commands.actions.themeLight,
        run: () => handleSelectTheme("light"),
      },
      {
        id: "theme-dark",
        label: dict.commands.actions.themeDark,
        run: () => handleSelectTheme("dark"),
      },
      {
        id: "theme-system",
        label: dict.commands.actions.themeSystem,
        run: () => handleSelectTheme("system"),
      },
      {
        id: "go-digest",
        label: dict.commands.actions.goDigest,
        run: () => go(`${prefix}/${domainSegment}/digest`),
      },
      {
        id: "go-ai",
        label: dict.commands.actions.goAi,
        run: () => go(`${prefix}/ai`),
      },
      {
        id: "go-compute",
        label: dict.commands.actions.goCompute,
        run: () => go(`${prefix}/compute`),
      },
      {
        id: "copy-link",
        label: dict.commands.actions.copyLink,
        run: () => {
          if (
            typeof navigator === "undefined" ||
            typeof window === "undefined" ||
            !navigator.clipboard?.writeText
          ) {
            setCopyFeedback("error");
            return;
          }
          void navigator.clipboard
            .writeText(window.location.href)
            .then(() => setCopyFeedback("success"))
            .catch(() => setCopyFeedback("error"));
        },
      },
    ];
  }, [
    dict,
    domain,
    locale,
    appRouter,
    handleFocusSearch,
    handleManualRefresh,
    handleToggleAutoRefresh,
    resetFilters,
    handleSelectTheme,
  ]);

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

        <div className="mx-auto mt-5 grid max-w-feed grid-cols-1 gap-5 px-4 sm:px-6 lg:grid-cols-[17.5rem_minmax(0,1fr)] lg:items-start lg:gap-7">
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
          <main id="main-content" tabIndex={-1} className="min-w-0">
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

            {pageError && (
              <div
                data-testid="feed-page-error"
                className={cn(
                  "mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-sm px-4 py-4 text-sm font-medium",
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
                resetFocusTargets={RESET_FILTERS_FOCUS_TARGETS}
                dict={dict}
              />
            ) : (
              <div
                ref={feedListRef}
                aria-busy={isLoadingPage || isLoadingMore ? "true" : undefined}
                className={cn(
                  "flex flex-col gap-4 transition-opacity duration-200 sm:gap-5",
                  isLoadingPage && "opacity-60"
                )}
              >
                {items.length === 0 && isLoadingPage && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted"
                  >
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin"
                    />
                    <span>{dict.loading.loadingUpdates}</span>
                  </div>
                )}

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

                {loadMoreError && (
                  <div
                    data-testid="feed-load-more-error"
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 rounded-sm px-4 py-4 text-sm font-medium",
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
                    className="pt-2 text-center text-sm text-ink-subtle"
                  >
                    {dict.status.allLoaded(total)}
                  </p>
                )}
              </div>
            )}
          </div>
        </main>
        </div>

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

        {paletteOpen && (
          <CommandPalette
            dict={dict}
            actions={commandActions}
            onClose={handleClosePalette}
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
        {copyFeedback && (
          <div
            role={copyFeedback === "error" ? "alert" : "status"}
            data-testid="copy-link-feedback"
            className={cn(
              "fixed bottom-4 left-1/2 z-40 -translate-x-1/2 rounded-sm px-4 py-2.5 text-sm font-medium shadow-raised",
              copyFeedback === "error"
                ? TONE_CLASS.negative
                : TONE_CLASS.positive
            )}
          >
            {copyFeedback === "error"
              ? COPY_LINK_ERROR_TEXT[locale]
              : dict.commands.actions.copied}
          </div>
        )}
      </div>
    </RelativeTimeProvider>
  );
}
