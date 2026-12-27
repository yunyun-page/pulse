import { registerRssRouteTests } from "../../../../tests/rssRouteSuite";
import type { StoreData } from "@/lib/types";
import { GET } from "./route";

function makeStore(overrides: Partial<StoreData> = {}): StoreData {
  return {
    lastSyncedAt: "2026-12-22T02:00:00.500Z",
    updates: [
      {
        id: "nvidia-blackwell-ultra",
        sourceId: "nvidia-blog",
        sourceName: "NVIDIA Blog",
        vendor: "NVIDIA",
        domain: "hardware",
        track: "official",
        category: "gpu_accelerator",
        title: "Blackwell Ultra Launch",
        headline: "Blackwell Ultra Launch",
        url: "https://blogs.nvidia.com/blackwell-ultra",
        publishedAt: "2026-12-22T01:45:00.000Z",
        collectedAt: "2026-12-22T01:50:00.000Z",
        summary: ["Next-generation AI compute architecture."],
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
  storeKey: "store:hw:v2",
  feedUrl: "https://pulse.yunyun.page/compute/rss.xml",
  feedPath: "/compute/rss.xml",
  makeStore,
  expectedTitle: "Blackwell Ultra Launch",
  expectedLastModified: "Tue, 22 Dec 2026 02:00:00 GMT",
  updatedStore: (initial) =>
    makeStore({
      updates: [
        {
          ...initial.updates[0],
          id: "amd-mi400",
          title: "MI400 Launch",
          headline: "MI400 Launch",
        },
      ],
    }),
  expectedFallbackLastModified: "Tue, 22 Dec 2026 01:45:00 GMT",
});
