import { registerRssRouteTests } from "../../../../tests/rssRouteSuite";
import type { StoreData } from "@/lib/types";
import { GET } from "./route";

function makeStore(overrides: Partial<StoreData> = {}): StoreData {
  return {
    lastSyncedAt: "2026-12-22T01:00:00.750Z",
    updates: [
      {
        id: "openai-gpt-5",
        sourceId: "openai-news",
        sourceName: "OpenAI News",
        vendor: "OpenAI",
        domain: "ai",
        track: "official",
        category: "new_model",
        title: "GPT-5 Release",
        headline: "GPT-5 Release",
        url: "https://openai.com/index/gpt-5",
        publishedAt: "2026-12-22T00:30:00.000Z",
        collectedAt: "2026-12-22T00:35:00.000Z",
        summary: ["New frontier model release."],
        importance: "major",
        audiences: ["developer", "general"],
        evaluatedBy: "rule",
      },
    ],
    snapshots: {},
    syncLogs: [],
    ...overrides,
  };
}

registerRssRouteTests({
  GET,
  storeKey: "store:v2",
  feedUrl: "https://pulse.yunyun.page/ai/rss.xml",
  feedPath: "/ai/rss.xml",
  makeStore,
  expectedTitle: "GPT-5 Release",
  expectedLastModified: "Tue, 22 Dec 2026 01:00:00 GMT",
  updatedStore: () =>
    makeStore({
      lastSyncedAt: "2026-12-22T01:30:00.000Z",
    }),
  expectedFallbackLastModified: null,
});
