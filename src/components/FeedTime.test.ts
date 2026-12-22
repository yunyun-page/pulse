import assert from "node:assert/strict";
import test from "node:test";
import React, { act, memo, Profiler, useContext } from "react";
import { createRoot } from "react-dom/client";
import type { Locale } from "@/lib/i18n/config";
import { installDomEnvironment } from "../../tests/domHarness";
import {
  RelativeTime,
  RelativeTimeContext,
  RelativeTimeProvider,
} from "./FeedTime";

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
