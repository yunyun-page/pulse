import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { act, memo, Profiler, useContext } from "react";
import { createRoot } from "react-dom/client";
import type { Locale } from "@/lib/i18n/config";
import { installDomEnvironment } from "../../tests/domHarness";
import { dictionaries } from "@/lib/i18n/dictionaries";
import {
  RelativeTime,
  RelativeTimeContext,
  RelativeTimeProvider,
  formatLocalizedAbsolute,
  formatRelativeTime,
  formatUtcAbsolute,
} from "./FeedTime";

const NOW_MS = Date.parse("2026-12-22T10:00:00.000Z");

function isoAgo(ms: number): string {
  return new Date(NOW_MS - ms).toISOString();
}

describe("FeedTime Intl formatter caching", () => {
  test("constructs each Intl formatter lazily and at most once per locale and option variant", () => {
    const originalRtfDesc = Object.getOwnPropertyDescriptor(
      Intl,
      "RelativeTimeFormat"
    );
    const originalDtfDesc = Object.getOwnPropertyDescriptor(
      Intl,
      "DateTimeFormat"
    );
    const OriginalRTF = Intl.RelativeTimeFormat;
    const OriginalDTF = Intl.DateTimeFormat;

    const rtfCalls: Array<{
      locale: unknown;
      options: Intl.RelativeTimeFormatOptions | undefined;
    }> = [];
    const dtfCalls: Array<{
      locale: unknown;
      options: Intl.DateTimeFormatOptions | undefined;
    }> = [];

    Object.defineProperty(Intl, "RelativeTimeFormat", {
      configurable: true,
      writable: true,
      value: new Proxy(OriginalRTF, {
        construct(target, args, newTarget) {
          rtfCalls.push({
            locale: args[0],
            options: args[1] as Intl.RelativeTimeFormatOptions | undefined,
          });
          return Reflect.construct(target, args, newTarget);
        },
      }),
    });

    Object.defineProperty(Intl, "DateTimeFormat", {
      configurable: true,
      writable: true,
      value: new Proxy(OriginalDTF, {
        construct(target, args, newTarget) {
          dtfCalls.push({
            locale: args[0],
            options: args[1] as Intl.DateTimeFormatOptions | undefined,
          });
          return Reflect.construct(target, args, newTarget);
        },
      }),
    });

    try {
      // Guarded inputs (null, undefined, invalid) must not initialize any formatter.
      formatRelativeTime(null, NOW_MS, "en");
      formatRelativeTime("not-a-date", NOW_MS, "en");
      formatRelativeTime(null, NOW_MS, "ko");
      formatRelativeTime("not-a-date", NOW_MS, "ko");
      formatLocalizedAbsolute(null, "en");
      formatLocalizedAbsolute(undefined, "en");
      formatLocalizedAbsolute("not-a-date", "ko");
      assert.equal(rtfCalls.length, 0);
      assert.equal(dtfCalls.length, 0);

      // 30+ day branch in formatRelativeTime must only construct short-date DateTimeFormat,
      // not RelativeTimeFormat.
      const oldIsoA = isoAgo(35 * 86400_000);
      const oldIsoB = isoAgo(90 * 86400_000);
      formatRelativeTime(oldIsoA, NOW_MS, "en");
      formatRelativeTime(oldIsoB, NOW_MS, "en");
      assert.equal(rtfCalls.length, 0);
      assert.equal(dtfCalls.length, 1);
      assert.equal(dtfCalls[0].locale, "en-US");

      // Repeated relative formatting in en constructs RelativeTimeFormat once.
      formatRelativeTime(isoAgo(10_000), NOW_MS, "en");
      formatRelativeTime(isoAgo(5 * 60_000), NOW_MS, "en");
      formatRelativeTime(isoAgo(3 * 3600_000), NOW_MS, "en");
      formatRelativeTime(isoAgo(7 * 86400_000), NOW_MS, "en");
      assert.equal(rtfCalls.length, 1);
      assert.equal(rtfCalls[0].locale, "en-US");
      assert.equal(dtfCalls.length, 1);

      // absolute-datetime variant uses a separate cache entry from short-date and is cached.
      const absA = formatLocalizedAbsolute(oldIsoA, "en");
      const absB = formatLocalizedAbsolute(oldIsoB, "en");
      assert.ok(absA && absB);
      assert.equal(dtfCalls.length, 2);
      assert.equal(dtfCalls[1].locale, "en-US");
      assert.notEqual(absA, formatRelativeTime(oldIsoA, NOW_MS, "en"));

      // Switching to ko lazily constructs ko-KR formatters once per variant.
      formatRelativeTime(oldIsoA, NOW_MS, "ko");
      formatRelativeTime(oldIsoB, NOW_MS, "ko");
      assert.equal(rtfCalls.length, 1);
      assert.equal(dtfCalls.length, 3);
      assert.equal(dtfCalls[2].locale, "ko-KR");

      formatRelativeTime(isoAgo(15_000), NOW_MS, "ko");
      formatRelativeTime(isoAgo(12 * 60_000), NOW_MS, "ko");
      formatRelativeTime(isoAgo(6 * 3600_000), NOW_MS, "ko");
      formatRelativeTime(isoAgo(10 * 86400_000), NOW_MS, "ko");
      assert.equal(rtfCalls.length, 2);
      assert.equal(rtfCalls[1].locale, "ko-KR");

      formatLocalizedAbsolute(oldIsoA, "ko");
      formatLocalizedAbsolute(oldIsoB, "ko");
      assert.equal(dtfCalls.length, 4);
      assert.equal(dtfCalls[3].locale, "ko-KR");
    } finally {
      if (originalRtfDesc) {
        Object.defineProperty(Intl, "RelativeTimeFormat", originalRtfDesc);
      }
      if (originalDtfDesc) {
        Object.defineProperty(Intl, "DateTimeFormat", originalDtfDesc);
      }
    }
  });
});

describe("formatRelativeTime", () => {
  const locales: Locale[] = ["en", "ko"];

  for (const locale of locales) {
    const tag = locale === "ko" ? "ko-KR" : "en-US";
    const freshRtf = new Intl.RelativeTimeFormat(tag, {
      numeric: "auto",
      style: "narrow",
    });
    const freshShortDate = new Intl.DateTimeFormat(tag, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    test(`matches fresh Intl output for all ranges in ${locale}`, () => {
      // Seconds (< 60s)
      assert.equal(
        formatRelativeTime(isoAgo(0), NOW_MS, locale),
        freshRtf.format(0, "second")
      );
      assert.equal(
        formatRelativeTime(isoAgo(59_000), NOW_MS, locale),
        freshRtf.format(0, "second")
      );

      // Minutes (1m..59m)
      assert.equal(
        formatRelativeTime(isoAgo(60_000), NOW_MS, locale),
        freshRtf.format(-1, "minute")
      );
      assert.equal(
        formatRelativeTime(isoAgo(45 * 60_000), NOW_MS, locale),
        freshRtf.format(-45, "minute")
      );

      // Hours (1h..23h)
      assert.equal(
        formatRelativeTime(isoAgo(3600_000), NOW_MS, locale),
        freshRtf.format(-1, "hour")
      );
      assert.equal(
        formatRelativeTime(isoAgo(23 * 3600_000), NOW_MS, locale),
        freshRtf.format(-23, "hour")
      );

      // Days (1d..29d)
      assert.equal(
        formatRelativeTime(isoAgo(86400_000), NOW_MS, locale),
        freshRtf.format(-1, "day")
      );
      assert.equal(
        formatRelativeTime(isoAgo(29 * 86400_000), NOW_MS, locale),
        freshRtf.format(-29, "day")
      );

      // 30+ days -> short-date Intl.DateTimeFormat
      const thirtyDaysIso = isoAgo(30 * 86400_000);
      assert.equal(
        formatRelativeTime(thirtyDaysIso, NOW_MS, locale),
        freshShortDate.format(new Date(thirtyDaysIso))
      );

      const sixtyDaysIso = isoAgo(60 * 86400_000);
      assert.equal(
        formatRelativeTime(sixtyDaysIso, NOW_MS, locale),
        freshShortDate.format(new Date(sixtyDaysIso))
      );
    });

    test(`handles null and invalid timestamps in ${locale}`, () => {
      assert.equal(
        formatRelativeTime(null, NOW_MS, locale),
        dictionaries[locale].time.neverSynced
      );
      assert.equal(
        formatRelativeTime("invalid-timestamp", NOW_MS, locale),
        dictionaries[locale].time.unknown
      );
    });
  }
});

describe("formatLocalizedAbsolute and formatUtcAbsolute", () => {
  const sampleIso = "2026-11-07T09:55:00.000Z";
  const locales: Locale[] = ["en", "ko"];

  for (const locale of locales) {
    const tag = locale === "ko" ? "ko-KR" : "en-US";
    const freshAbsolute = new Intl.DateTimeFormat(tag, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });

    test(`formatLocalizedAbsolute matches fresh Intl.DateTimeFormat in ${locale}`, () => {
      assert.equal(
        formatLocalizedAbsolute(sampleIso, locale),
        freshAbsolute.format(new Date(sampleIso))
      );
    });

    test(`formatLocalizedAbsolute handles null, undefined, and invalid input in ${locale}`, () => {
      assert.equal(formatLocalizedAbsolute(null, locale), null);
      assert.equal(formatLocalizedAbsolute(undefined, locale), null);
      assert.equal(
        formatLocalizedAbsolute("invalid-timestamp", locale),
        dictionaries[locale].time.unknownTime
      );
    });
  }

  test("formatUtcAbsolute keeps deterministic UTC formatting", () => {
    assert.equal(formatUtcAbsolute(sampleIso), "2026-11-07 09:55 UTC");
    assert.equal(formatUtcAbsolute("invalid-timestamp"), "Unknown time");
  });
});


test("RelativeTimeProvider preserves context identity and avoids re-rendering RelativeTime inside memoized cards on parent re-renders", async () => {
  const env = installDomEnvironment();
  try {
    const capturedContextRefs: Array<unknown> = [];
    let providerParentRenders = 0;
    let relativeTimeRenders = 0;

    function ContextSpy() {
      const value = useContext(RelativeTimeContext);
      capturedContextRefs.push(value);
      return null;
    }

    const MemoCard = memo(function MemoCard({ iso }: { iso: string }) {
      return React.createElement(
        "article",
        null,
        React.createElement(
          Profiler,
          {
            id: "relative-time",
            onRender: () => {
              relativeTimeRenders += 1;
            },
          },
          React.createElement(RelativeTime, { iso })
        )
      );
    });

    const cardItems = Array.from({ length: 20 }, (_, index) => ({
      id: `card-${index}`,
      iso: "2026-12-22T01:00:00Z",
    }));

    function FeedParent({ tick, locale }: { tick: number; locale: Locale }) {
      providerParentRenders += 1;
      return React.createElement(RelativeTimeProvider, {
        locale,
        children: React.createElement(
          "div",
          { "data-tick": String(tick) },
          React.createElement(ContextSpy),
          cardItems.map((item) =>
            React.createElement(MemoCard, { key: item.id, iso: item.iso })
          )
        ),
      });
    }

    const container = env.createContainer();
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(FeedParent, { tick: 0, locale: "en" }));
    });

    assert.equal(providerParentRenders, 1);
    assert.equal(capturedContextRefs.length, 1);
    const initialContextRef = capturedContextRefs[0];
    assert.ok(initialContextRef !== null);

    // Reset RelativeTime render count after initial mount + hydration effect
    relativeTimeRenders = 0;

    // Re-render the parent 10 times with unchanged locale and no interval tick
    for (let tick = 1; tick <= 10; tick++) {
      await act(async () => {
        root.render(React.createElement(FeedParent, { tick, locale: "en" }));
      });
    }

    assert.equal(providerParentRenders, 11);
    assert.equal(capturedContextRefs.length, 11);
    for (const ref of capturedContextRefs) {
      assert.strictEqual(ref, initialContextRef);
    }
    assert.equal(relativeTimeRenders, 0);

    await act(async () => {
      root.unmount();
    });
  } finally {
    env.cleanup();
  }
});

test("RelativeTimeProvider updates RelativeTime consumers on 30-second ticks and locale changes", async () => {
  const env = installDomEnvironment();
  const originalNow = Date.now;
  let fakeNow = Date.parse("2026-12-22T02:00:00Z");
  Date.now = () => fakeNow;

  try {
    let relativeTimeRenders = 0;
    const MemoCard = memo(function MemoCard({ iso }: { iso: string }) {
      return React.createElement(
        "article",
        null,
        React.createElement(
          Profiler,
          {
            id: "relative-time",
            onRender: () => {
              relativeTimeRenders += 1;
            },
          },
          React.createElement(RelativeTime, { iso })
        )
      );
    });

    function FeedParent({ locale }: { locale: Locale }) {
      return React.createElement(RelativeTimeProvider, {
        locale,
        children: React.createElement(MemoCard, { iso: "2026-12-22T01:55:00Z" }),
      });
    }

    const container = env.createContainer();
    const root = createRoot(container);

    await act(async () => {
      root.render(React.createElement(FeedParent, { locale: "en" }));
    });

    assert.deepEqual(env.getIntervalDelays(), [30_000]);
    const initialText = container.textContent;
    assert.ok(initialText?.includes("5m"), `expected 5m label, got ${initialText}`);

    relativeTimeRenders = 0;

    // Advance clock by 5 minutes and fire the shared 30-second ticker
    fakeNow += 5 * 60 * 1000;
    await act(async () => {
      env.runIntervals();
    });

    assert.equal(relativeTimeRenders, 1);
    const tickedText = container.textContent;
    assert.ok(tickedText?.includes("10m"), `expected 10m label, got ${tickedText}`);

    // Switch locale from en to ko
    await act(async () => {
      root.render(React.createElement(FeedParent, { locale: "ko" }));
    });

    assert.equal(relativeTimeRenders, 2);
    const koText = container.textContent;
    assert.notEqual(koText, tickedText);
    assert.ok(koText?.includes("10"), `expected Korean 10-minute label, got ${koText}`);

    await act(async () => {
      root.unmount();
    });
  } finally {
    Date.now = originalNow;
    env.cleanup();
  }
});

test("RelativeTimeProvider injects timeLabels into RelativeTime and preserves locale fallback overrides", async () => {
  const customLabels = {
    neverSynced: "Custom never synced",
    unknownTime: "Custom unknown time",
    unknown: "Custom unknown",
  };

  assert.equal(formatRelativeTime(null, NOW_MS, "en", customLabels), customLabels.neverSynced);
  assert.equal(formatRelativeTime("invalid", NOW_MS, "en", customLabels), customLabels.unknown);
  assert.equal(formatLocalizedAbsolute("invalid", "en", customLabels), customLabels.unknownTime);

  const env = installDomEnvironment();
  try {
    const container = env.createContainer();
    const root = createRoot(container);

    await act(async () => {
      root.render(
        React.createElement(RelativeTimeProvider, {
          locale: "en",
          timeLabels: customLabels,
          children: React.createElement(
            React.Fragment,
            null,
            React.createElement(RelativeTime, { iso: null }),
            "|",
            React.createElement(RelativeTime, { iso: "invalid" }),
            "|",
            React.createElement(RelativeTime, { iso: null, locale: "ko" })
          ),
        })
      );
    });

    assert.equal(
      container.textContent,
      `${customLabels.neverSynced}|${customLabels.unknown}|${dictionaries.ko.time.neverSynced}`
    );

    await act(async () => {
      root.unmount();
    });
  } finally {
    env.cleanup();
  }
});