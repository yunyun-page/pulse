import type { PollStatus } from "@/hooks/useFeedPolling";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Track } from "@/lib/types";
import type { LiveStatusPoliteness } from "@/components/ui";

export interface FeedResultsAnnouncementInput {
  filteredCount: number;
  activeTrack: Track;
  /** Total items in the active track before filtering. */
  activeTrackTotal: number;
  searchQuery: string;
  dict: Dictionary;
}

/**
 * Formats a concise, localized screen-reader status announcement for feed
 * filter and search results.
 */
export function formatFeedResultsAnnouncement({
  filteredCount,
  activeTrack,
  activeTrackTotal,
  searchQuery,
  dict,
}: FeedResultsAnnouncementInput): string {
  const trimmedQuery = searchQuery.trim();

  if (filteredCount === 0) {
    if (trimmedQuery) {
      return dict.empty.noResultsFor(trimmedQuery);
    }
    if (activeTrackTotal === 0) {
      return activeTrack === "official"
        ? dict.empty.noOfficialYet
        : dict.empty.noSignalsYet;
    }
    return dict.empty.noMatch;
  }

  if (trimmedQuery) {
    return dict.status.searchResultsCount(filteredCount, trimmedQuery);
  }

  return dict.status.resultsCount(filteredCount);
}

export interface LoadMoreAnnouncementInput {
  addedCount: number;
  visibleCount: number;
  totalCount: number;
  hasMore: boolean;
  dict: Dictionary;
}

/**
 * Formats a localized screen-reader status announcement after Load more
 * pagination completes.
 */
export function formatLoadMoreAnnouncement({
  addedCount,
  visibleCount,
  totalCount,
  hasMore,
  dict,
}: LoadMoreAnnouncementInput): string {
  if (!hasMore) {
    if (addedCount > 0) {
      return dict.status.loadedMoreAll(addedCount, totalCount);
    }
    return dict.status.allLoaded(totalCount);
  }
  if (addedCount > 0) {
    return dict.status.loadedMore(addedCount, visibleCount, totalCount);
  }
  return "";
}

export interface PollStatusAnnouncementResult {
  nextHadPollError: boolean;
  announcement: {
    politeness: LiveStatusPoliteness;
    message: string;
  } | null;
  clearAssertive: boolean;
}

/**
 * Resolves screen-reader announcements for background polling status transitions.
 *
 * - Routine `fresh -> refreshing -> fresh` cycles stay silent.
 * - Entering `error` for the first time announces the localized failure assertively.
 * - Recovering from `error` (through `refreshing`) back to `fresh` clears the alert
 *   and announces recovery once politely.
 */
export function resolvePollStatusAnnouncement({
  pollStatus,
  hadPollError,
  dict,
}: {
  pollStatus: PollStatus;
  hadPollError: boolean;
  dict: Dictionary;
}): PollStatusAnnouncementResult {
  if (pollStatus === "error") {
    if (!hadPollError) {
      return {
        nextHadPollError: true,
        announcement: {
          politeness: "assertive",
          message: dict.header.refreshFailed,
        },
        clearAssertive: false,
      };
    }
    return {
      nextHadPollError: true,
      announcement: null,
      clearAssertive: false,
    };
  }

  if (pollStatus === "fresh" && hadPollError) {
    return {
      nextHadPollError: false,
      announcement: {
        politeness: "polite",
        message: dict.status.refreshRecovered,
      },
      clearAssertive: true,
    };
  }

  return {
    nextHadPollError: hadPollError,
    announcement: null,
    clearAssertive: false,
  };
}

/**
 * Formats a polite screen-reader status announcement when the user pauses or
 * resumes automatic background feed polling.
 */
export function formatAutoRefreshStatusAnnouncement(
  paused: boolean,
  dict: Dictionary
): string {
  return paused
    ? dict.status.autoRefreshPaused
    : dict.status.autoRefreshResumed;
}

/**
 * Formats the localized polite status message announced when a newer app build
 * becomes available.
 */
export function formatUpdateAvailableAnnouncement(dict: Dictionary): string {
  return `${dict.banner.newVersion}. ${dict.banner.refreshHint}`;
}

export interface UpdateBannerAnnouncementResult {
  nextAnnouncedBuildId: string | null;
  announcement: string | null;
}

/**
 * Announces a newly detected build once via the persistent polite live region
 * whenever `showUpdateBanner` becomes true for an unannounced build ID.
 */
export function resolveUpdateBannerAnnouncement({
  availableBuildId,
  dismissedBuildId,
  announcedBuildId,
  dict,
}: {
  availableBuildId: string | null;
  dismissedBuildId: string | null;
  announcedBuildId: string | null;
  dict: Dictionary;
}): UpdateBannerAnnouncementResult {
  const showUpdateBanner = Boolean(
    availableBuildId && availableBuildId !== dismissedBuildId
  );
  if (!showUpdateBanner || !availableBuildId) {
    return {
      nextAnnouncedBuildId: announcedBuildId,
      announcement: null,
    };
  }
  if (announcedBuildId === availableBuildId) {
    return {
      nextAnnouncedBuildId: announcedBuildId,
      announcement: null,
    };
  }
  return {
    nextAnnouncedBuildId: availableBuildId,
    announcement: formatUpdateAvailableAnnouncement(dict),
  };
}
