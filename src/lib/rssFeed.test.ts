import assert from "node:assert/strict";
import test from "node:test";
import { rssQuerySignature, selectRssItems } from "./rssFeed";
import type { UpdateItem } from "./types";

function makeItem(overrides: Partial<UpdateItem> = {}): UpdateItem {
  return {
    id: "item-1",
    domain: "ai",
    track: "official",
    sourceId: "source-1",
    sourceName: "OpenAI News",
    vendor: "OpenAI",
    title: "GPT-6",
    headline: "OpenAI releases GPT-6",
    summary: ["Model release"],
    importance: "major",
    audiences: ["developer"],
    category: "new_model",
    url: "https://openai.com/gpt-6",
    publishedAt: "2026-12-01T00:00:00.000Z",
    collectedAt: "2026-12-01T00:05:00.000Z",
    evaluatedBy: "rule",
    ...overrides,
  };
}

const items: UpdateItem[] = [
  makeItem({ id: "openai-official", vendor: "OpenAI", track: "official" }),
  makeItem({
    id: "anthropic-official",
    vendor: "Anthropic",
    sourceId: "claude-code",
    sourceName: "Claude Code",
    track: "official",
    publishedAt: "2026-12-02T00:00:00.000Z",
  }),
  makeItem({
    id: "openai-rumor",
    vendor: "OpenAI",
    track: "rumor",
    sourceId: "testingcatalog",
    sourceName: "TestingCatalog",
    rumor: {
      credibility: "medium",
      credibilityScore: 60,
      evidenceBasis: "single_source",
      rumorType: "insider_report",
      claim: "Claim",
      evidenceSummary: "Evidence",
      caveat: "Caveat",
      evaluatedBy: "rule",
    },
    publishedAt: "2026-12-03T00:00:00.000Z",
  }),
];

test("selectRssItems returns all items without filter params", () => {
  const selected = selectRssItems(items, new URLSearchParams());
  assert.equal(selected.length, 3);
  assert.equal(rssQuerySignature(new URLSearchParams()), "");
});

test("selectRssItems filters by track, vendor and credibility", () => {
  const trackOfficial = selectRssItems(items, new URLSearchParams("track=official"));
  assert.deepEqual(
    trackOfficial.map((item) => item.id),
    ["openai-official", "anthropic-official"]
  );

  const openai = selectRssItems(items, new URLSearchParams("vendor=OpenAI"));
  assert.deepEqual(
    openai.map((item) => item.id),
    ["openai-official", "openai-rumor"]
  );

  const rumorHigh = selectRssItems(
    items,
    new URLSearchParams("track=rumor&credibility=high")
  );
  assert.equal(rumorHigh.length, 0);
});

test("selectRssItems honors limit and produces a stable query signature", () => {
  const limited = selectRssItems(items, new URLSearchParams("limit=1"));
  assert.equal(limited.length, 1);

  const signature = rssQuerySignature(new URLSearchParams("track=official&vendor=OpenAI"));
  assert.equal(signature, "track=official&vendor=OpenAI");
});
