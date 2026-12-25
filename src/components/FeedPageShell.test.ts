import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import React, { type ReactElement } from "react";
import { FeedPageShell } from "./FeedPageShell";
import { DEFAULT_PAGE_SIZE } from "@/lib/feedQuery";
import { getSourcesByDomain } from "@/lib/sources";
import type { StoreData, UpdateItem } from "@/lib/types";

(globalThis as { React?: typeof React }).React = React;

function make250ItemStore(): StoreData {
  const updates: UpdateItem[] = [];
  for (let i = 0; i < 150; i++) {
    const isPre = i % 5 === 0; // 30 prereleases, 120 stable
    updates.push({
      id: `official-${i}`,
      domain: "ai",
      track: "official",
      sourceId: "openai-blog",
      sourceName: "OpenAI",
      vendor: i % 2 === 0 ? "OpenAI" : "Anthropic",
      title: isPre ? `SDK v1.${i}-beta.1` : `SDK v1.${i}`,
      headline: isPre ? `Beta release ${i}` : `Stable release ${i}`,
      summary: [`Release summary ${i}`],
      importance: "minor",
      audiences: ["developer"],
      category: "new_feature",
      isPrerelease: isPre,
      url: `https://example.com/official-${i}`,
      publishedAt: new Date(Date.UTC(2026, 5, 1, 0, i)).toISOString(),
      collectedAt: new Date(Date.UTC(2026, 5, 1, 1, i)).toISOString(),
      evaluatedBy: "rule",
    });
  }
  for (let i = 0; i < 100; i++) {
    updates.push({
      id: `rumor-${i}`,
      domain: "ai",
      track: "rumor",
      sourceId: "hn-ai",
      sourceName: "Hacker News",
      vendor: i % 2 === 0 ? "OpenAI" : "DeepSeek",
      title: `Rumor ${i}`,
      headline: `Rumor headline ${i}`,
      summary: [`Rumor summary ${i}`],
      importance: "minor",
      audiences: ["developer"],
      category: "research",
      rumor: {
        credibility: i % 2 === 0 ? "high" : "low",
        credibilityScore: i % 2 === 0 ? 85 : 35,
        evidenceBasis: "multiple_reports",
        rumorType: "insider_report",
        claim: `Claim ${i}`,
        evidenceSummary: `Evidence ${i}`,
        caveat: "Unconfirmed",
        evaluatedBy: "gemini",
        model: "gemini-2.5-flash",
      },
      url: `https://example.com/rumor-${i}`,
      publishedAt: new Date(Date.UTC(2026, 5, 1, 0, i)).toISOString(),
      collectedAt: new Date(Date.UTC(2026, 5, 1, 1, i)).toISOString(),
      evaluatedBy: "gemini",
    });
  }
  return {
    lastSyncedAt: "2026-06-01T12:00:00.000Z",
    updates,
    snapshots: {},
    syncLogs: [
      {
        sourceId: "openai-news",
        sourceName: "OpenAI News",
        vendor: "OpenAI",
        type: "rss",
        domain: "ai",
        track: "official",
        status: "ok",
        fetchedCount: 10,
        newCount: 2,
      },
    ],
    evaluator: { mode: "gemini", model: "gemini-2.5-flash" },
  };
}

async function with250ItemStore(fn: () => Promise<void>) {
  const prevCwd = process.cwd();
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "pulse-ssr-test-"));
  await mkdir(path.join(tempDir, "data"), { recursive: true });
  await writeFile(
    path.join(tempDir, "data", "store.json"),
    JSON.stringify(make250ItemStore()),
    "utf-8"
  );
  process.chdir(tempDir);
  try {
    await fn();
  } finally {
    process.chdir(prevCwd);
    await rm(tempDir, { recursive: true, force: true });
  }
}

describe("FeedPageShell SSR slicing regression", () => {
  test("passes at most PAGE_SIZE (20) items to UpdateFeedClient when store has 250 items", async () => {
    await with250ItemStore(async () => {
      const element = (await FeedPageShell({
        domain: "ai",
        clientKey: "ai",
        title: "Pulse · AI",
        description: "AI releases",
        path: "/ai",
      })) as ReactElement<{ children: ReactElement[] }>;

      const children = element.props.children;
      const scriptEl = children[0] as ReactElement<{
        dangerouslySetInnerHTML: { __html: string };
      }>;
      const feedClientEl = children[1] as ReactElement<{
        initialUpdates: UpdateItem[];
        initialTotal: number;
        initialHasMore: boolean;
        initialCounts: {
          officialStableCount: number;
          officialTotalCount: number;
          hiddenPrereleaseCount: number;
          rumorCount: number;
        };
        initialRumorVendors: string[];
      }>;

      assert.equal(feedClientEl.props.initialUpdates.length, DEFAULT_PAGE_SIZE);
      assert.equal(feedClientEl.props.initialTotal, 120);
      assert.equal(feedClientEl.props.initialHasMore, true);
      assert.deepEqual(feedClientEl.props.initialCounts, {
        officialStableCount: 120,
        officialTotalCount: 150,
        hiddenPrereleaseCount: 30,
        rumorCount: 100,
      });
      assert.deepEqual(feedClientEl.props.initialRumorVendors, [
        "OpenAI",
        "DeepSeek",
      ]);

      // Verify JSON-LD still contains 20 official stable items.
      const jsonLd = JSON.parse(scriptEl.props.dangerouslySetInnerHTML.__html);
      const collection = Array.isArray(jsonLd) ? jsonLd[1] : jsonLd;
      assert.equal(collection.mainEntity.numberOfItems, 20);
    });
  });

  test("slices matching first page for deep-linked searchParams", async () => {
    await with250ItemStore(async () => {
      const element = (await FeedPageShell({
        domain: "ai",
        clientKey: "ai",
        title: "Pulse · AI",
        description: "AI releases",
        path: "/ai",
        searchParams: Promise.resolve({ track: "rumor", credibility: "high" }),
      })) as ReactElement<{ children: ReactElement[] }>;

      const feedClientEl = element.props.children[1] as ReactElement<{
        initialUpdates: UpdateItem[];
        initialTotal: number;
        initialHasMore: boolean;
      }>;

      assert.equal(feedClientEl.props.initialUpdates.length, DEFAULT_PAGE_SIZE);
      assert.equal(feedClientEl.props.initialTotal, 50);
      assert.equal(feedClientEl.props.initialHasMore, true);
      assert.ok(
        feedClientEl.props.initialUpdates.every(
          (item) => item.track === "rumor" && item.rumor?.credibility === "high"
        )
      );
    });
  });

  test("omits full sources and initialSyncLogs props and passes lightweight summary props", async () => {
    await with250ItemStore(async () => {
      const element = (await FeedPageShell({
        domain: "ai",
        clientKey: "ai",
        title: "Pulse · AI",
        description: "AI releases",
        path: "/ai",
      })) as ReactElement<{ children: ReactElement[] }>;

      const feedClientEl = element.props.children[1] as ReactElement<
        Record<string, unknown>
      >;
      const props = feedClientEl.props;

      assert.equal("sources" in props, false, "UpdateFeedClient must not receive full sources array");
      assert.equal("initialSyncLogs" in props, false, "UpdateFeedClient must not receive initialSyncLogs array");

      const expectedSources = getSourcesByDomain("ai");
      const expectedRumorCount = expectedSources.filter((s) => s.track === "rumor").length;
      const expectedOfficialVendors = Array.from(
        new Set(
          expectedSources
            .filter((s) => s.enabled && s.track === "official")
            .map((s) => s.vendor)
        )
      );

      assert.equal(props.sourcesCount, expectedSources.length);
      assert.equal(props.rumorSourceCount, expectedRumorCount);
      assert.deepEqual(props.officialVendors, expectedOfficialVendors);
    });
  });
});
