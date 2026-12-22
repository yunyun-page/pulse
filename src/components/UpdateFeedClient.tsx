"use client";

import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { buildVendorHubs } from "@/lib/vendors";
import { buildSearchHaystack, filterUpdates } from "@/lib/filter";
import { isPrereleaseItem } from "@/lib/prerelease";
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
  formatFeedResultsAnnouncement,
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
import { useFeedPolling, type EvaluatorInfo } from "@/hooks/useFeedPolling";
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
  initialLastSyncedAt: string | null;
  initialSyncLogs: SyncSourceReport[];
  sources: SourceConfig[];
  evaluator: EvaluatorInfo;
  initialBuildId: string;
}

const SUBSCRIPTIONS_KEY_AI = "intelligence-update:pinned-vendors";
const SUBSCRIPTIONS_KEY_HARDWARE = "intelligence-update:pinned-vendors:hardware";
const DEFAULT_PINNED_AI = ["OpenAI", "Anthropic", "Google", "Cursor"];
const DEFAULT_PINNED_HARDWARE = ["NVIDIA", "AMD", "Apple", "Intel"];
const PAGE_SIZE = 20;
const SEARCH_ANNOUNCE_DEBOUNCE_MS = 350;

export function UpdateFeedClient({
  domain = "ai",
  locale = "en",
  initialVendor,
  initialUpdates,
  initialLastSyncedAt,
  initialSyncLogs,
  sources,
  evaluator: initialEvaluator,
  initialBuildId,
}: UpdateFeedClientProps) {
  const vendorHubs = useMemo(() => buildVendorHubs(sources, domain), [sources, domain]);
  const subscriptionsKey =
    domain === "hardware" ? SUBSCRIPTIONS_KEY_HARDWARE : SUBSCRIPTIONS_KEY_AI;
  const defaultPinned =
    domain === "hardware" ? DEFAULT_PINNED_HARDWARE : DEFAULT_PINNED_AI;
  const {
    updates,
    lastSyncedAt,
    syncLogs,
    evaluator,
    availableBuildId,
    pollStatus,
  } = useFeedPolling({
    domain,
    locale,
    vendorScope: initialVendor,
    initialUpdates,
    initialLastSyncedAt,
    initialSyncLogs,
    initialEvaluator,
    initialBuildId,
  });
  const [dismissedBuildId, setDismissedBuildId] = useState<string | null>(null);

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
    vendor: selectedVendor,
    audience: audienceFilter,
    majorOnly,
    subscribedOnly,
    includePrereleases,
    credibility: credibilityFilter,
    rumorType: rumorTypeFilter,
  } = filters;

  const [pinnedVendors, setPinnedVendors] = useState<string[]>(defaultPinned);
  const [pinnedMutationSeq, setPinnedMutationSeq] = useState(0);

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [chromeFocused, setChromeFocused] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>("system");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [politeStatusMessage, setPoliteStatusMessage] = useState("");
  const [assertiveStatusMessage, setAssertiveStatusMessage] = useState("");
  const { visible: chromeVisible, elevated: chromeElevated } =
    useScrollDirectionReveal({ pinned: sourcesOpen || chromeFocused });

  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const politeMessageRef = useRef("");
  const politeRafRef = useRef<number | null>(null);
  const hadPollErrorRef = useRef(false);

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === "system" || savedTheme === "light" || savedTheme === "dark") {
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
      const isDark = theme === "dark" || (theme === "system" && mediaQuery.matches);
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
    setPinnedMutationSeq((seq) => seq + 1);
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

  const officialItems = useMemo(
    () => updates.filter((u) => u.track === "official"),
    [updates]
  );
  const rumorItems = useMemo(() => updates.filter((u) => u.track === "rumor"), [updates]);

  const prereleaseCount = useMemo(
    () => officialItems.filter(isPrereleaseItem).length,
    [officialItems]
  );
  const visibleOfficialItems = useMemo(
    () =>
      includePrereleases
        ? officialItems
        : officialItems.filter((item) => !isPrereleaseItem(item)),
    [officialItems, includePrereleases]
  );
  const hiddenPrereleaseCount = includePrereleases ? 0 : prereleaseCount;

  const officialVendors = useMemo(() => {
    // Vendor hub pages only carry that vendor's items, so only offer it as a chip.
    if (initialVendor) return [initialVendor];
    return Array.from(
      new Set(sources.filter((s) => s.track === "official").map((s) => s.vendor))
    );
  }, [sources, initialVendor]);

  const rumorVendors = useMemo(() => {
    const set = new Set<string>();
    for (const item of rumorItems) {
      if (item.vendor) set.add(item.vendor);
    }
    return Array.from(set);
  }, [rumorItems]);

  const activeVendors = activeTrack === "official" ? officialVendors : rumorVendors;

  // Keep the search input responsive: filter with the deferred query, and
  // reuse a haystack index built once per data change instead of per keystroke.
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const searchIndex = useMemo(() => {
    if (!deferredSearchQuery.trim()) return undefined;
    const index = new Map<string, string>();
    for (const item of updates) index.set(item.id, buildSearchHaystack(item));
    return index;
  }, [updates, deferredSearchQuery]);

  const filteredUpdates = useMemo(() => {
    const base = activeTrack === "official" ? visibleOfficialItems : rumorItems;

    return filterUpdates(base, {
      track: activeTrack,
      audience: activeTrack === "official" ? audienceFilter : "all",
      importance: activeTrack === "official" && majorOnly ? "major" : "all",
      credibility: activeTrack === "rumor" ? credibilityFilter : "all",
      vendor: selectedVendor,
      query: deferredSearchQuery,
      searchIndex,
      subscribedOnly: activeTrack === "official" && subscribedOnly,
      pinnedVendors,
      rumorType: activeTrack === "rumor" ? rumorTypeFilter : "all",
    });
  }, [
    activeTrack,
    visibleOfficialItems,
    rumorItems,
    audienceFilter,
    majorOnly,
    subscribedOnly,
    pinnedVendors,
    selectedVendor,
    credibilityFilter,
    rumorTypeFilter,
    deferredSearchQuery,
    searchIndex,
  ]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [
    activeTrack,
    audienceFilter,
    majorOnly,
    subscribedOnly,
    selectedVendor,
    includePrereleases,
    credibilityFilter,
    rumorTypeFilter,
    searchQuery,
    pinnedVendors,
  ]);

  const visibleUpdates = useMemo(
    () => filteredUpdates.slice(0, visibleCount),
    [filteredUpdates, visibleCount]
  );
  const dict = getDictionary(locale);
  const localizedVisibleUpdates = useMemo(
    () => visibleUpdates.map((item) => localizeItem(item, locale)),
    [visibleUpdates, locale]
  );
  const hasMore = visibleUpdates.length < filteredUpdates.length;

  useEffect(() => {
    if (!hasMore) return undefined;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredUpdates.length));
        }
      },
      { rootMargin: "320px 0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, visibleCount, filteredUpdates.length]);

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
    activeTrack === "official" ? visibleOfficialItems.length : rumorItems.length;
  const activeTrackCount =
    activeTrack === "official" ? officialItems.length : rumorItems.length;
  const showUpdateBanner = Boolean(
    availableBuildId && availableBuildId !== dismissedBuildId
  );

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
      // re-announce when a different filter action yields the same count.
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

  const trimmedDeferredQuery = deferredSearchQuery.trim();
  const nonSearchFilterKey = useMemo(
    () =>
      JSON.stringify([
        activeTrack,
        selectedVendor,
        audienceFilter,
        majorOnly,
        subscribedOnly,
        includePrereleases,
        credibilityFilter,
        rumorTypeFilter,
        subscribedOnly ? pinnedMutationSeq : 0,
      ]),
    [
      activeTrack,
      selectedVendor,
      audienceFilter,
      majorOnly,
      subscribedOnly,
      includePrereleases,
      credibilityFilter,
      rumorTypeFilter,
      pinnedMutationSeq,
    ]
  );

  const latestResultsAnnouncementRef = useRef("");
  latestResultsAnnouncementRef.current = formatFeedResultsAnnouncement({
    filteredCount: filteredUpdates.length,
    activeTrack,
    activeTrackTotal: activeTrackCount,
    searchQuery: trimmedDeferredQuery,
    dict,
  });

  const prevFilterStateRef = useRef<{
    nonSearchFilterKey: string;
    trimmedQuery: string;
  } | null>(null);

  useEffect(() => {
    const prev = prevFilterStateRef.current;
    if (!prev) {
      prevFilterStateRef.current = {
        nonSearchFilterKey,
        trimmedQuery: trimmedDeferredQuery,
      };
      return undefined;
    }

    const filterChanged = prev.nonSearchFilterKey !== nonSearchFilterKey;
    const queryChanged = prev.trimmedQuery !== trimmedDeferredQuery;
    prevFilterStateRef.current = {
      nonSearchFilterKey,
      trimmedQuery: trimmedDeferredQuery,
    };

    if (!filterChanged && !queryChanged) {
      return undefined;
    }

    if (filterChanged) {
      announcePolite(latestResultsAnnouncementRef.current);
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      announcePolite(latestResultsAnnouncementRef.current);
    }, SEARCH_ANNOUNCE_DEBOUNCE_MS);

    return () => window.clearTimeout(timeoutId);
  }, [nonSearchFilterKey, trimmedDeferredQuery, announcePolite]);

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

  const handleTrackTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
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
          visibleCount={visibleUpdates.length}
          filteredCount={filteredUpdates.length}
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
          officialCount={visibleOfficialItems.length}
          rumorCount={rumorItems.length}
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
          <VendorBreadcrumb domain={domain} vendor={initialVendor} locale={locale} dict={dict} />
        )}
        {activeTrack === "rumor" && (
          <RumorExplainer
            domain={domain}
            rumorSourceCount={rumorSources.length}
            evaluator={evaluator}
            dict={dict}
          />
        )}

        {filteredUpdates.length === 0 ? (
          <FeedEmptyState
            activeTrack={activeTrack}
            activeCount={activeTrackCount}
            searchQuery={searchQuery}
            onReset={resetActiveFilters}
            dict={dict}
          />
        ) : (
          <div className="flex flex-col gap-3.5">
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
              ),
            )}

            {hasMore && (
              <div
                ref={loadMoreRef}
                key={`${activeTrack}-${visibleUpdates.length}-${filteredUpdates.length}`}
                className="flex justify-center pt-2"
              >
                <Button
                  variant="primary"
                  onClick={() =>
                    setVisibleCount((prev) =>
                      Math.min(prev + PAGE_SIZE, filteredUpdates.length)
                    )
                  }
                >
                  <span>{dict.loadMore}</span>
                  <span translate="no" className="font-mono tabular-nums">
                    ({visibleUpdates.length} / {filteredUpdates.length})
                  </span>
                </Button>
              </div>
            )}
          </div>
        )}
        </div>
      </main>

      <FeedFooter domain={domain} vendorHubs={vendorHubs} locale={locale} dict={dict} />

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
