import { createRssRoute } from "@/lib/rssRoute";

export const dynamic = "force-dynamic";

export const GET = createRssRoute({
  domain: "hardware",
  etagLabel: "hardware",
  title: "Pulse · Compute & AI Silicon",
  description:
    "Real-time official GPU, AI silicon, Apple Silicon, local LLM compute runtimes and signals on Pulse.",
  sitePath: "/compute",
  feedPath: "/compute/rss.xml",
});
