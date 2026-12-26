import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LiveStatusRegion } from "@/components/ui";
import { en } from "@/lib/i18n/dictionaries/en";
import { ko } from "@/lib/i18n/dictionaries/ko";
import {
  formatAutoRefreshStatusAnnouncement,
  formatFeedResultsAnnouncement,
  formatUpdateAvailableAnnouncement,
  resolvePollStatusAnnouncement,
  resolveUpdateBannerAnnouncement,
} from "./liveStatus";

// tsx compiles .tsx files with classic JSX transform because tsconfig uses jsx:"preserve".
(globalThis as { React?: typeof React }).React = React;

describe("LiveStatusRegion", () => {
  test("renders a polite status live region by default with sr-only", () => {
    const html = renderToStaticMarkup(
      createElement(LiveStatusRegion, { message: "3 updates match your filters." })
    );
    assert.match(html, /role="status"/);
    assert.match(html, /aria-live="polite"/);
    assert.match(html, /aria-atomic="true"/);
    assert.match(html, /class="sr-only"/);
    assert.match(html, />3 updates match your filters\.<\/div>/);
  });

  test("renders an assertive alert live region for errors", () => {
    const html = renderToStaticMarkup(
      createElement(LiveStatusRegion, {
        message: en.header.refreshFailed,
        politeness: "assertive",
      })
    );
    assert.match(html, /role="alert"/);
    assert.match(html, /aria-live="assertive"/);
    assert.match(html, /aria-atomic="true"/);
    assert.match(html, /class="sr-only"/);
    assert.match(html, /Refresh failed/);
  });

  test("renders empty container when message is empty so the node stays mounted", () => {
    const html = renderToStaticMarkup(
      createElement(LiveStatusRegion, { message: "" })
    );
    assert.equal(
      html,
      '<div role="status" aria-live="polite" aria-atomic="true" class="sr-only"></div>'
    );
  });
});

describe("formatFeedResultsAnnouncement", () => {
  test("formats English filter and search counts with singular/plural handling", () => {
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 1,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "",
        dict: en,
      }),
      "1 update matches your filters."
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 4,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "",
        dict: en,
      }),
      "4 updates match your filters."
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 1,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "  Claude  ",
        dict: en,
      }),
      "1 update found for “Claude”."
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 3,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "OpenAI",
        dict: en,
      }),
      "3 updates found for “OpenAI”."
    );
  });

  test("formats English zero-result states for search, empty track, and active filters", () => {
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 0,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "nonexistent",
        dict: en,
      }),
      "No results for “nonexistent”"
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 0,
        activeTrack: "official",
        activeTrackTotal: 0,
        searchQuery: "",
        dict: en,
      }),
      en.empty.noOfficialYet
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 0,
        activeTrack: "rumor",
        activeTrackTotal: 0,
        searchQuery: "",
        dict: en,
      }),
      en.empty.noSignalsYet
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 0,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "",
        dict: en,
      }),
      en.empty.noMatch
    );
  });

  test("formats Korean announcements naturally", () => {
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 5,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "",
        dict: ko,
      }),
      "5개의 업데이트가 필터와 일치합니다."
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 2,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "OpenAI",
        dict: ko,
      }),
      "“OpenAI”에 대한 업데이트 2개를 찾았습니다."
    );
    assert.equal(
      formatFeedResultsAnnouncement({
        filteredCount: 0,
        activeTrack: "official",
        activeTrackTotal: 10,
        searchQuery: "없는검색어",
        dict: ko,
      }),
      "“없는검색어”에 대한 결과가 없습니다"
    );
  });
});

describe("resolvePollStatusAnnouncement", () => {
  test("stays silent during routine fresh -> refreshing -> fresh cycles", () => {
    const r1 = resolvePollStatusAnnouncement({
      pollStatus: "refreshing",
      hadPollError: false,
      dict: en,
    });
    assert.equal(r1.announcement, null);
    assert.equal(r1.nextHadPollError, false);
    assert.equal(r1.clearAssertive, false);

    const r2 = resolvePollStatusAnnouncement({
      pollStatus: "fresh",
      hadPollError: r1.nextHadPollError,
      dict: en,
    });
    assert.equal(r2.announcement, null);
    assert.equal(r2.nextHadPollError, false);
  });

  test("announces error assertively once and recovery politely once across refreshing", () => {
    const onError = resolvePollStatusAnnouncement({
      pollStatus: "error",
      hadPollError: false,
      dict: en,
    });
    assert.deepEqual(onError, {
      nextHadPollError: true,
      announcement: {
        politeness: "assertive",
        message: en.header.refreshFailed,
      },
      clearAssertive: false,
    });

    // Next poll begins while still in error state
    const onRetryStart = resolvePollStatusAnnouncement({
      pollStatus: "refreshing",
      hadPollError: onError.nextHadPollError,
      dict: en,
    });
    assert.equal(onRetryStart.announcement, null);
    assert.equal(onRetryStart.nextHadPollError, true);

    // Repeated failure does not spam alert
    const onRepeatedError = resolvePollStatusAnnouncement({
      pollStatus: "error",
      hadPollError: onRetryStart.nextHadPollError,
      dict: en,
    });
    assert.equal(onRepeatedError.announcement, null);
    assert.equal(onRepeatedError.nextHadPollError, true);

    // Recovery after refreshing succeeds
    const onRecover = resolvePollStatusAnnouncement({
      pollStatus: "fresh",
      hadPollError: onRepeatedError.nextHadPollError,
      dict: ko,
    });
    assert.deepEqual(onRecover, {
      nextHadPollError: false,
      announcement: {
        politeness: "polite",
        message: ko.status.refreshRecovered,
      },
      clearAssertive: true,
    });

    // Subsequent routine poll stays silent
    const afterRecover = resolvePollStatusAnnouncement({
      pollStatus: "fresh",
      hadPollError: onRecover.nextHadPollError,
      dict: ko,
    });
    assert.equal(afterRecover.announcement, null);
  });

  test("emits no assertive alert when an in-flight poll resets to fresh on pause", () => {
    const whileRefreshing = resolvePollStatusAnnouncement({
      pollStatus: "refreshing",
      hadPollError: false,
      dict: en,
    });
    assert.equal(whileRefreshing.announcement, null);
    assert.equal(whileRefreshing.nextHadPollError, false);

    const afterPauseAbort = resolvePollStatusAnnouncement({
      pollStatus: "fresh",
      hadPollError: whileRefreshing.nextHadPollError,
      dict: en,
    });
    assert.equal(afterPauseAbort.announcement, null);
    assert.equal(afterPauseAbort.nextHadPollError, false);
    assert.equal(afterPauseAbort.clearAssertive, false);
  });
});

describe("formatAutoRefreshStatusAnnouncement", () => {
  test("returns localized polite announcements for paused and resumed states", () => {
    assert.equal(
      formatAutoRefreshStatusAnnouncement(true, en),
      en.status.autoRefreshPaused
    );
    assert.equal(
      formatAutoRefreshStatusAnnouncement(false, en),
      en.status.autoRefreshResumed
    );
    assert.equal(
      formatAutoRefreshStatusAnnouncement(true, ko),
      ko.status.autoRefreshPaused
    );
    assert.equal(
      formatAutoRefreshStatusAnnouncement(false, ko),
      ko.status.autoRefreshResumed
    );

    const html = renderToStaticMarkup(
      createElement(LiveStatusRegion, {
        message: formatAutoRefreshStatusAnnouncement(true, en),
        politeness: "polite",
      })
    );
    assert.match(html, /role="status"/);
    assert.match(html, /aria-live="polite"/);
    assert.match(html, /Automatic feed refresh paused\./);
  });
});

describe("resolveUpdateBannerAnnouncement", () => {
  test("formats localized update-available notices in English and Korean", () => {
    assert.equal(
      formatUpdateAvailableAnnouncement(en),
      "New version available. Refresh to load the latest interface."
    );
    assert.equal(
      formatUpdateAvailableAnnouncement(ko),
      "새 버전 사용 가능. 새로고침하면 최신 인터페이스를 불러옵니다."
    );
  });

  test("announces once per new build and re-announces only when a newer build arrives", () => {
    const initial = resolveUpdateBannerAnnouncement({
      availableBuildId: null,
      dismissedBuildId: null,
      announcedBuildId: null,
      dict: en,
    });
    assert.deepEqual(initial, {
      nextAnnouncedBuildId: null,
      announcement: null,
    });

    const firstBuild = resolveUpdateBannerAnnouncement({
      availableBuildId: "build-2",
      dismissedBuildId: null,
      announcedBuildId: initial.nextAnnouncedBuildId,
      dict: en,
    });
    assert.deepEqual(firstBuild, {
      nextAnnouncedBuildId: "build-2",
      announcement: formatUpdateAvailableAnnouncement(en),
    });

    // Re-rendering while the same build banner is visible does not re-announce
    const sameBuildRerender = resolveUpdateBannerAnnouncement({
      availableBuildId: "build-2",
      dismissedBuildId: null,
      announcedBuildId: firstBuild.nextAnnouncedBuildId,
      dict: en,
    });
    assert.deepEqual(sameBuildRerender, {
      nextAnnouncedBuildId: "build-2",
      announcement: null,
    });

    // Dismissing the build stays silent
    const dismissed = resolveUpdateBannerAnnouncement({
      availableBuildId: "build-2",
      dismissedBuildId: "build-2",
      announcedBuildId: sameBuildRerender.nextAnnouncedBuildId,
      dict: en,
    });
    assert.deepEqual(dismissed, {
      nextAnnouncedBuildId: "build-2",
      announcement: null,
    });

    // A subsequent newer build announces once in the active locale
    const newerBuild = resolveUpdateBannerAnnouncement({
      availableBuildId: "build-3",
      dismissedBuildId: "build-2",
      announcedBuildId: dismissed.nextAnnouncedBuildId,
      dict: ko,
    });
    assert.deepEqual(newerBuild, {
      nextAnnouncedBuildId: "build-3",
      announcement: formatUpdateAvailableAnnouncement(ko),
    });
  });
});
