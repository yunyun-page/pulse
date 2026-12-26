import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { act, createElement, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { installDomEnvironment } from "../../tests/domHarness";
import { UpdateFeedClient } from "./UpdateFeedClient";
import { en } from "@/lib/i18n/dictionaries/en";
import type { ClientUpdateItem, SourceConfig } from "@/lib/types";

function TestNavigationProvider({
  initialPath = "/ai",
  children,
}: {
  initialPath?: string;
  children: ReactNode;
}) {
  const [search, setSearch] = useState(() => window.location.search);
  useEffect(() => {
    const onHistoryChange = () => setSearch(window.location.search);
    window.addEventListener("historychange", onHistoryChange);
    return () => window.removeEventListener("historychange", onHistoryChange);
  }, []);
  const params = new URLSearchParams(search);
  return createElement(
    PathnameContext.Provider,
    { value: initialPath },
    createElement(SearchParamsContext.Provider, { value: params }, children)
  );
}

function renderFeed(props: ReturnType<typeof makeBaseProps>) {
  return createElement(
    TestNavigationProvider,
    null,
    createElement(UpdateFeedClient, props)
  );
}

function makeItem(id: string, overrides: Partial<ClientUpdateItem> = {}): ClientUpdateItem {
  return {
    id,
    track: "official",
    sourceName: "OpenAI News",
    vendor: "OpenAI",
    title: `Release ${id}`,
    headline: `OpenAI ships ${id}`,
    summary: [`Summary for ${id}`],
    importance: "major",
    audiences: ["developer"],
    category: "new_model",
    url: `https://openai.com/${id}`,
    publishedAt: "2026-04-01T12:00:00Z",
    ...overrides,
  };
}

const TEST_SOURCES: SourceConfig[] = [
  {
    id: "openai-news",
    name: "OpenAI News",
    vendor: "OpenAI",
    domain: "ai",
    track: "official",
    type: "rss",
    url: "https://openai.com/news/rss.xml",
    defaultAudiences: ["developer"],
    defaultCategory: "new_model",
    enabled: true,
  },
];

function makeBaseProps(overrides: Record<string, unknown> = {}) {
  return {
    domain: "ai" as const,
    locale: "en" as const,
    dict: en,
    initialUpdates: [makeItem("u-1"), makeItem("u-2")],
    initialTotal: 5,
    initialHasMore: true,
    initialCounts: {
      officialStableCount: 5,
      officialTotalCount: 5,
      hiddenPrereleaseCount: 0,
      rumorCount: 0,
    },
    initialRumorVendors: [],
    initialLastSyncedAt: "2026-04-01T12:10:00Z",
    sourcesCount: TEST_SOURCES.length,
    rumorSourceCount: TEST_SOURCES.filter((s) => s.track === "rumor").length,
    officialVendors: Array.from(
      new Set(
        TEST_SOURCES.filter((s) => s.enabled && s.track === "official").map(
          (s) => s.vendor
        )
      )
    ),
    evaluator: { mode: "gemini" as const, model: "gemini-3.8-flash" },
    initialBuildId: "build-1",
    ...overrides,
  };
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("UpdateFeedClient pagination, focus, and live status", () => {
  test("never registers IntersectionObserver on the Load more button or wrapper for auto-pagination", async () => {
    const env = installDomEnvironment();
    const g = globalThis as Record<string, unknown>;
    const prevIO = g.IntersectionObserver;
    const observedElements: unknown[] = [];
    const observedMargins: Array<string | undefined> = [];
    g.IntersectionObserver = class {
      constructor(_cb: unknown, opts?: { rootMargin?: string }) {
        observedMargins.push(opts?.rootMargin);
      }
      observe(el: unknown) {
        observedElements.push(el);
      }
      unobserve() {}
      disconnect() {}
    };

    try {
      const container = env.createContainer();
      const root = createRoot(container);
      await act(async () => {
        root.render(renderFeed(makeBaseProps()));
      });

      const loadMoreBtn = env.document.querySelector('[data-testid="feed-load-more-button"]');
      assert.ok(loadMoreBtn);
      assert.equal(observedMargins.includes("320px 0px"), false);
      assert.equal(observedElements.includes(loadMoreBtn), false);
      assert.equal(observedElements.includes(loadMoreBtn.parentNode), false);

      await act(async () => {
        root.unmount();
      });
    } finally {
      if (prevIO === undefined) delete g.IntersectionObserver;
      else g.IntersectionObserver = prevIO;
      env.cleanup();
    }
  });

  test("keeps Load more button stably mounted with aria-disabled/aria-busy, blocks duplicate requests, moves focus to first appended card, and announces politely", async () => {
    const env = installDomEnvironment();
    const prevFetch = globalThis.fetch;
    let fetchCalls = 0;
    let resolveFetch!: (res: Response) => void;

    globalThis.fetch = (() => {
      fetchCalls += 1;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    }) as typeof fetch;

    try {
      const container = env.createContainer();
      const root = createRoot(container);
      await act(async () => {
        root.render(renderFeed(makeBaseProps()));
      });

      const politeRegion = env.document.querySelector('[data-testid="feed-live-status"]');
      const alertRegion = env.document.querySelector('[data-testid="feed-live-alert"]');
      assert.equal(politeRegion?.textContent, "");
      assert.equal(alertRegion?.textContent, "");

      const loadMoreBtn = env.document.querySelector('[data-testid="feed-load-more-button"]');
      assert.ok(loadMoreBtn);
      loadMoreBtn.focus();
      assert.equal(env.document.activeElement, loadMoreBtn);

      // Start loading next page
      await act(async () => {
        loadMoreBtn.click();
      });

      assert.equal(fetchCalls, 1);
      const loadMoreDuring = env.document.querySelector('[data-testid="feed-load-more-button"]');
      assert.equal(loadMoreDuring, loadMoreBtn, "Load more button must not remount while loading");
      assert.equal(loadMoreBtn.getAttribute("aria-disabled"), "true");
      assert.equal(loadMoreBtn.getAttribute("aria-busy"), "true");
      assert.equal(loadMoreBtn.getAttribute("disabled"), null);
      assert.equal(
        env.document.activeElement,
        loadMoreBtn,
        "Focus must remain on Load more button while loading"
      );

      const feedList = env.document.querySelector('[aria-busy="true"]');
      assert.ok(feedList, "Feed list container should expose aria-busy='true' while loading");

      // Second click while loading must not fire duplicate request
      await act(async () => {
        loadMoreBtn.click();
      });
      assert.equal(fetchCalls, 1);

      // Complete page 2 load
      await act(async () => {
        resolveFetch(
          makeJsonResponse({
            updates: [makeItem("u-3"), makeItem("u-4")],
            total: 5,
            hasMore: true,
          })
        );
      });

      const loadMoreAfter = env.document.querySelector('[data-testid="feed-load-more-button"]');
      assert.equal(
        loadMoreAfter,
        loadMoreBtn,
        "Load more button DOM identity must stay stable after appending items"
      );
      assert.equal(loadMoreBtn.getAttribute("aria-disabled"), null);
      assert.equal(loadMoreBtn.getAttribute("aria-busy"), null);

      const firstAppendedCard = env.document.querySelector('article[data-update-id="u-3"]');
      assert.ok(firstAppendedCard);
      assert.equal(firstAppendedCard.getAttribute("tabindex"), "-1");
      assert.equal(
        env.document.activeElement,
        firstAppendedCard,
        "Focus must move to the first newly appended card"
      );
      assert.equal(
        politeRegion?.textContent,
        "Loaded 2 more updates. Showing 4 of 5."
      );

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = prevFetch;
      env.cleanup();
    }
  });

  test("moves focus to tabIndex=-1 end-of-feed summary when hasMore becomes false with no newly appended card", async () => {
    const env = installDomEnvironment();
    const prevFetch = globalThis.fetch;

    globalThis.fetch = (async () =>
      makeJsonResponse({
        updates: [],
        total: 2,
        hasMore: false,
      })) as typeof fetch;

    try {
      const container = env.createContainer();
      const root = createRoot(container);
      await act(async () => {
        root.render(
          renderFeed(
            makeBaseProps({
              initialTotal: 2,
              initialHasMore: true,
            })
          )
        );
      });

      const loadMoreBtn = env.document.querySelector('[data-testid="feed-load-more-button"]');
      assert.ok(loadMoreBtn);
      loadMoreBtn.focus();

      await act(async () => {
        loadMoreBtn.click();
      });

      assert.equal(
        env.document.querySelector('[data-testid="feed-load-more-button"]'),
        null
      );
      const endSummary = env.document.querySelector('[data-testid="feed-end-summary"]');
      assert.ok(endSummary);
      assert.equal(endSummary.getAttribute("tabindex"), "-1");
      assert.equal(
        env.document.activeElement,
        endSummary,
        "Focus must move to end-of-feed summary instead of document.body"
      );
      const politeRegion = env.document.querySelector('[data-testid="feed-live-status"]');
      assert.equal(politeRegion?.textContent, "All 2 updates loaded.");

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = prevFetch;
      env.cleanup();
    }
  });

  test("announces restored count politely when clearing search returns to initialQueryKey", async () => {
    const env = installDomEnvironment();
    const prevFetch = globalThis.fetch;

    globalThis.fetch = (async () =>
      makeJsonResponse({
        updates: [makeItem("u-search")],
        total: 1,
        hasMore: false,
      })) as typeof fetch;

    try {
      const container = env.createContainer();
      const root = createRoot(container);
      await act(async () => {
        root.render(
          renderFeed(
            makeBaseProps({
              initialTotal: 10,
              initialHasMore: true,
            })
          )
        );
      });

      const politeRegion = env.document.querySelector('[data-testid="feed-live-status"]');
      assert.equal(politeRegion?.textContent, "");

      // Trigger filter change (Major Only) then toggle back to initialQueryKey
      const majorBtn = env.document
        .querySelectorAll("button")
        .find((btn) => btn.textContent.includes(en.filter.majorOnly));
      assert.ok(majorBtn);

      await act(async () => {
        majorBtn.click();
      });
      assert.equal(politeRegion?.textContent, "1 update matches your filters.");

      // Toggle Major Only off -> returns to initialQueryKey (cache hit)
      await act(async () => {
        majorBtn.click();
      });
      assert.equal(
        politeRegion?.textContent,
        "10 updates match your filters.",
        "Returning to initialQueryKey after user query change must announce restored count"
      );

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = prevFetch;
      env.cleanup();
    }
  });

  test("announces HTTP 500 load-more and filter errors assertively with inline retry banners", async () => {
    const env = installDomEnvironment();
    const prevFetch = globalThis.fetch;
    let mode: "fail" | "succeed-more" | "succeed-page" = "fail";

    globalThis.fetch = (async () => {
      if (mode === "fail") {
        return makeJsonResponse({ error: "Server error" }, 500);
      }
      if (mode === "succeed-more") {
        return makeJsonResponse({
          updates: [makeItem("u-3")],
          total: 3,
          hasMore: false,
        });
      }
      return makeJsonResponse({
        updates: [makeItem("u-major")],
        total: 1,
        hasMore: false,
      });
    }) as typeof fetch;

    try {
      const container = env.createContainer();
      const root = createRoot(container);
      await act(async () => {
        root.render(renderFeed(makeBaseProps()));
      });

      const alertRegion = env.document.querySelector('[data-testid="feed-live-alert"]');
      const politeRegion = env.document.querySelector('[data-testid="feed-live-status"]');
      const loadMoreBtn = env.document.querySelector('[data-testid="feed-load-more-button"]');
      assert.ok(loadMoreBtn);

      // 1. Load more fails with HTTP 500
      await act(async () => {
        loadMoreBtn.click();
      });

      const loadMoreErrorBanner = env.document.querySelector(
        '[data-testid="feed-load-more-error"]'
      );
      assert.ok(loadMoreErrorBanner);
      assert.match(loadMoreErrorBanner.textContent, /Failed to load more updates/);
      assert.equal(alertRegion?.textContent, en.status.loadMoreError);

      // Retry Load more succeeds
      mode = "succeed-more";
      const loadMoreRetryBtn = loadMoreErrorBanner.querySelector("button");
      assert.ok(loadMoreRetryBtn);
      assert.equal(loadMoreRetryBtn.textContent, en.errorPage.tryAgain);

      await act(async () => {
        loadMoreRetryBtn.click();
      });

      assert.equal(
        env.document.querySelector('[data-testid="feed-load-more-error"]'),
        null
      );
      assert.equal(alertRegion?.textContent, "");
      assert.equal(
        politeRegion?.textContent,
        "Loaded 1 more update. All 3 updates loaded."
      );
      const appendedCard = env.document.querySelector('article[data-update-id="u-3"]');
      assert.equal(env.document.activeElement, appendedCard);

      // 2. Filter fetch fails with HTTP 500
      mode = "fail";
      const majorBtn = env.document
        .querySelectorAll("button")
        .find((btn) => btn.textContent.includes(en.filter.majorOnly));
      assert.ok(majorBtn);

      await act(async () => {
        majorBtn.click();
      });

      const pageErrorBanner = env.document.querySelector(
        '[data-testid="feed-page-error"]'
      );
      assert.ok(pageErrorBanner);
      assert.match(pageErrorBanner.textContent, /Failed to load updates/);
      assert.equal(alertRegion?.textContent, en.status.feedLoadError);

      // Retry filter fetch succeeds
      mode = "succeed-page";
      const pageRetryBtn = pageErrorBanner.querySelector("button");
      assert.ok(pageRetryBtn);
      assert.equal(pageRetryBtn.textContent, en.errorPage.tryAgain);

      await act(async () => {
        pageRetryBtn.click();
      });

      assert.equal(
        env.document.querySelector('[data-testid="feed-page-error"]'),
        null
      );
      assert.equal(alertRegion?.textContent, "");
      assert.equal(politeRegion?.textContent, "1 update matches your filters.");

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = prevFetch;
      env.cleanup();
    }
  });

  test("cancels in-flight loadNextPage on filter change without moving focus or announcing stale counts", async () => {
    const env = installDomEnvironment();
    const prevFetch = globalThis.fetch;
    let loadMoreSignal: AbortSignal | undefined;
    let resolveLoadMore!: (res: Response) => void;

    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("offset=2")) {
        loadMoreSignal = init?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          resolveLoadMore = resolve;
        });
      }
      return Promise.resolve(
        makeJsonResponse({
          updates: [makeItem("u-major-1")],
          total: 1,
          hasMore: false,
        })
      );
    }) as typeof fetch;

    try {
      const container = env.createContainer();
      const root = createRoot(container);
      await act(async () => {
        root.render(renderFeed(makeBaseProps()));
      });

      const politeRegion = env.document.querySelector('[data-testid="feed-live-status"]');
      const loadMoreBtn = env.document.querySelector('[data-testid="feed-load-more-button"]');
      assert.ok(loadMoreBtn);
      loadMoreBtn.focus();

      // Start Load more (stays in flight)
      await act(async () => {
        loadMoreBtn.click();
      });
      assert.ok(loadMoreSignal);
      assert.equal(loadMoreSignal.aborted, false);

      // User changes filter while Load more is in flight
      const majorBtn = env.document
        .querySelectorAll("button")
        .find((btn) => btn.textContent.includes(en.filter.majorOnly));
      assert.ok(majorBtn);
      majorBtn.focus();

      await act(async () => {
        majorBtn.click();
      });

      assert.equal(loadMoreSignal.aborted, true, "Stale loadNextPage request must be aborted");
      assert.equal(politeRegion?.textContent, "1 update matches your filters.");

      // Resolve stale promise after abort; must not clobber focus or live region
      await act(async () => {
        resolveLoadMore(
          makeJsonResponse({
            updates: [makeItem("u-stale-3")],
            total: 5,
            hasMore: true,
          })
        );
      });

      assert.equal(env.document.activeElement, majorBtn);
      assert.equal(politeRegion?.textContent, "1 update matches your filters.");
      assert.equal(env.document.querySelector('article[data-update-id="u-stale-3"]'), null);

      await act(async () => {
        root.unmount();
      });
    } finally {
      globalThis.fetch = prevFetch;
      env.cleanup();
    }
  });
});
