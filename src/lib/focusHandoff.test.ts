import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Search } from "lucide-react";
import { SearchField } from "@/components/ui";
import { FeedEmptyState } from "@/components/FeedEmptyState";
import { UpdateBanner } from "@/components/UpdateBanner";
import { en } from "@/lib/i18n/dictionaries/en";
import {
  focusFirstConnected,
  getExternalFocusTarget,
  scheduleFocusHandoff,
  type FocusContainerElement,
  type FocusLookupDocument,
  type FocusableElement,
} from "./focusHandoff";

(globalThis as { React?: typeof React }).React = React;

interface MockFocusElement extends FocusableElement {
  id: string;
  focusCalls: Array<FocusOptions | undefined>;
}

function createMockElement(
  id: string,
  overrides: Partial<FocusableElement> = {}
): MockFocusElement {
  const focusCalls: Array<FocusOptions | undefined> = [];
  return {
    id,
    isConnected: true,
    disabled: false,
    inert: false,
    focusCalls,
    focus(options?: FocusOptions) {
      focusCalls.push(options);
    },
    ...overrides,
  };
}

function createMockDoc(elements: Record<string, MockFocusElement>): FocusLookupDocument {
  const body = { tagName: "BODY" };
  const documentElement = { tagName: "HTML" };
  return {
    body,
    documentElement,
    getElementById(id: string) {
      return elements[id] ?? null;
    },
  };
}

describe("focusFirstConnected", () => {
  test("focuses the first connected target and skips null, disconnected, disabled, and inert targets", () => {
    const disconnected = createMockElement("disconnected", { isConnected: false });
    const disabled = createMockElement("disabled", { disabled: true });
    const inert = createMockElement("inert", { inert: true });
    const fallback = createMockElement("main-content");

    const focused = focusFirstConnected([
      null,
      undefined,
      disconnected,
      disabled,
      inert,
      fallback,
    ]);

    assert.equal(focused, fallback);
    assert.deepEqual(fallback.focusCalls, [{ preventScroll: true }]);
    assert.equal(disconnected.focusCalls.length, 0);
    assert.equal(disabled.focusCalls.length, 0);
    assert.equal(inert.focusCalls.length, 0);
  });

  test("resolves #id selectors, plain ids, and lazy resolver functions in priority order", () => {
    const searchInput = createMockElement("feed-search");
    const mainContent = createMockElement("main-content");
    const doc = createMockDoc({
      "feed-search": searchInput,
      "main-content": mainContent,
    });

    const first = focusFirstConnected(["#feed-search", "#main-content"], { doc });
    assert.equal(first, searchInput);
    assert.deepEqual(searchInput.focusCalls, [{ preventScroll: true }]);
    assert.equal(mainContent.focusCalls.length, 0);

    // When primary target disconnects, falls back to #main-content
    searchInput.isConnected = false;
    const second = focusFirstConnected(["#feed-search", "main-content"], {
      doc,
      preventScroll: false,
    });
    assert.equal(second, mainContent);
    assert.deepEqual(mainContent.focusCalls, [{ preventScroll: false }]);

    // Lazy resolver function
    const lazyTarget = createMockElement("lazy");
    const third = focusFirstConnected([() => lazyTarget]);
    assert.equal(third, lazyTarget);
    assert.equal(lazyTarget.focusCalls.length, 1);
  });

  test("returns null when no target is focusable", () => {
    const doc = createMockDoc({});
    assert.equal(focusFirstConnected(["#missing", null, undefined], { doc }), null);
  });
});

describe("scheduleFocusHandoff", () => {
  test("defers focus transfer until the scheduled frame runs and supports cancellation", () => {
    const target = createMockElement("feed-search");
    let scheduledCb: (() => void) | null = null;
    let cancelled = false;

    const cancel = scheduleFocusHandoff([() => target], {
      schedule(cb) {
        scheduledCb = cb;
        return () => {
          cancelled = true;
          scheduledCb = null;
        };
      },
    });

    assert.equal(target.focusCalls.length, 0);
    assert.ok(scheduledCb);

    // Execute the scheduled frame
    (scheduledCb as () => void)();
    assert.equal(target.focusCalls.length, 1);
    assert.deepEqual(target.focusCalls[0], { preventScroll: true });

    // Schedule another handoff and cancel it before it runs
    const secondTarget = createMockElement("main-content");
    const cancelSecond = scheduleFocusHandoff([secondTarget], {
      schedule(cb) {
        scheduledCb = cb;
        return () => {
          cancelled = true;
          scheduledCb = null;
        };
      },
    });
    cancel();
    cancelSecond();
    assert.equal(cancelled, true);
    assert.equal(scheduledCb, null);
    assert.equal(secondTarget.focusCalls.length, 0);
  });

  test("falls back synchronously when window.requestAnimationFrame is unavailable", () => {
    const target = createMockElement("main-content");
    const cancel = scheduleFocusHandoff([target]);
    assert.equal(target.focusCalls.length, 1);
    assert.doesNotThrow(() => cancel());
  });
});

describe("getExternalFocusTarget", () => {
  test("accepts connected elements outside the container and rejects body, documentElement, and inner elements", () => {
    const outside = createMockElement("outside-btn");
    const inside = createMockElement("inside-btn");
    const disconnected = createMockElement("gone-btn", { isConnected: false });
    const doc = createMockDoc({});
    const container: FocusContainerElement = {
      contains(node: unknown) {
        return node === inside;
      },
    };

    assert.equal(getExternalFocusTarget(outside, container, doc), outside);
    assert.equal(getExternalFocusTarget(inside, container, doc), null);
    assert.equal(getExternalFocusTarget(disconnected, container, doc), null);
    assert.equal(getExternalFocusTarget(doc.body, container, doc), null);
    assert.equal(getExternalFocusTarget(doc.documentElement, container, doc), null);
    assert.equal(getExternalFocusTarget(null, container, doc), null);
  });
});

describe("component accessibility markup", () => {
  test("SearchField renders clear button only when value and onClear are present", () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(SearchField, {
        icon: Search,
        id: "feed-search",
        value: "",
        onChange: () => {},
        onClear: () => {},
        clearLabel: en.aria.clearSearch,
      })
    );
    assert.doesNotMatch(emptyHtml, /aria-label="Clear search"/);

    const activeHtml = renderToStaticMarkup(
      createElement(SearchField, {
        icon: Search,
        id: "feed-search",
        value: "claude",
        onChange: () => {},
        onClear: () => {},
        clearLabel: en.aria.clearSearch,
      })
    );
    assert.match(activeHtml, /id="feed-search"/);
    assert.match(activeHtml, /aria-label="Clear search"/);
  });

  test("FeedEmptyState renders Reset Filters button when track has items", () => {
    const html = renderToStaticMarkup(
      createElement(FeedEmptyState, {
        activeTrack: "official",
        activeCount: 10,
        searchQuery: "nonexistent",
        onReset: () => {},
        dict: en,
      })
    );
    assert.match(html, /Reset Filters/);
  });

  test("UpdateBanner renders a labeled non-live region without role=status or aria-live", () => {
    const html = renderToStaticMarkup(
      createElement(UpdateBanner, {
        onDismiss: () => {},
        dict: en,
      })
    );
    assert.match(html, /role="region"/);
    assert.match(html, /aria-label="New version available"/);
    assert.doesNotMatch(html, /role="status"/);
    assert.doesNotMatch(html, /aria-live=/);
  });
});
