import { createRssRoute } from "@/lib/rssRoute";

export const dynamic = "force-dynamic";

export const GET = createRssRoute({
  domain: "ai",
  etagLabel: "ai",
  title: "Pulse · AI Releases & Signals",
  description:
    "Real-time official AI releases, SDK updates, and Gemini-evaluated industry signals on Pulse.",
  sitePath: "/ai",
  feedPath: "/ai/rss.xml",
});
