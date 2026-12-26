import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React, { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { installDomEnvironment } from "../../tests/domHarness";
import { useFeedShortcuts, type FeedShortcutHandlers } from "./useFeedShortcuts";

(globalThis as { React?: typeof React }).React = React;

function ShortcutHarness({
  handlers,
  paletteOpen,
}: {
  handlers: FeedShortcutHandlers;
  paletteOpen: boolean;
}) {
  useFeedShortcuts(handlers, { paletteOpen });
  return null;
}

describe("useFeedShortcuts", () => {
  test("opens palette on Ctrl/Cmd+K and dispatches track/refresh/search keys", async () => {
    const env = installDomEnvironment();
    const container = env.createContainer();
    const root = createRoot(container);
    const calls: string[] = [];
    const handlers: FeedShortcutHandlers = {
      onOpenPalette: () => calls.push("palette"),
      onFocusSearch: () => calls.push("search"),
      onTrack: (track) => calls.push(`track:${track}`),
      onRefresh: () => calls.push("refresh"),
      onToggleAutoRefresh: () => calls.push("pause"),
    };

    try {
      await act(async () => {
        root.render(createElement(ShortcutHarness, { handlers, paletteOpen: false }));
      });

      const noop = () => {};
      env.dispatchWindowEvent("keydown", { key: "k", ctrlKey: true, preventDefault: noop });
      env.dispatchWindowEvent("keydown", { key: "/", preventDefault: noop });
      env.dispatchWindowEvent("keydown", { key: "1", preventDefault: noop });
      env.dispatchWindowEvent("keydown", { key: "2", preventDefault: noop });
      env.dispatchWindowEvent("keydown", { key: "r", preventDefault: noop });
      env.dispatchWindowEvent("keydown", { key: "p", preventDefault: noop });

      assert.deepEqual(calls, [
        "palette",
        "search",
        "track:official",
        "track:rumor",
        "refresh",
        "pause",
      ]);
    } finally {
      await act(async () => root.unmount());
      env.cleanup();
    }
  });

  test("ignores shortcuts while typing in inputs or when palette is open (except Ctrl+K)", async () => {
    const env = installDomEnvironment();
    const container = env.createContainer();
    const root = createRoot(container);
    const calls: string[] = [];
    const handlers: FeedShortcutHandlers = {
      onOpenPalette: () => calls.push("palette"),
      onFocusSearch: () => calls.push("search"),
      onTrack: (track) => calls.push(`track:${track}`),
      onRefresh: () => calls.push("refresh"),
      onToggleAutoRefresh: () => calls.push("pause"),
    };

    try {
      await act(async () => {
        root.render(createElement(ShortcutHarness, { handlers, paletteOpen: false }));
      });
      const input = env.document.createElement("input");
      const noop = () => {};
      env.dispatchWindowEvent("keydown", {
        key: "r",
        target: input,
        preventDefault: noop,
      });
      assert.deepEqual(calls, []);

      await act(async () => {
        root.render(createElement(ShortcutHarness, { handlers, paletteOpen: true }));
      });
      env.dispatchWindowEvent("keydown", { key: "1", preventDefault: noop });
      env.dispatchWindowEvent("keydown", {
        key: "k",
        metaKey: true,
        preventDefault: noop,
      });
      assert.deepEqual(calls, ["palette"]);
    } finally {
      await act(async () => root.unmount());
      env.cleanup();
    }
  });
});
