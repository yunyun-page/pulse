import { getRumorEvaluatorInfo } from "../src/lib/summarizer";
import { runSync } from "../src/lib/sync";
import type { Domain } from "../src/lib/types";

function parseDomainArg(): Domain | "all" {
  const arg = process.argv.find((a) => a.startsWith("--domain="));
  const value = arg?.split("=")[1];
  if (value === "hardware" || value === "all" || value === "ai") return value;
  return "ai";
}

function parseTrackArg(): "official" | "rumor" | "all" {
  const arg = process.argv.find((a) => a.startsWith("--track="));
  const value = arg?.split("=")[1];
  if (value === "official" || value === "rumor" || value === "all") return value;
  return "all";
}

async function main() {
  try {
    process.loadEnvFile?.(".env.local");
  } catch {
    // Ignore when .env.local does not exist.
  }

  const target = parseDomainArg();
  const track = parseTrackArg();
  const domains: Domain[] = target === "all" ? ["ai", "hardware"] : [target];
  const evaluator = await getRumorEvaluatorInfo();

  for (const domain of domains) {
    const modelLabel = evaluator.fallbackModels?.length
      ? evaluator.fallbackModels.join(" -> ")
      : evaluator.model;
    console.log(
      `[Pulse:${domain}] Starting sync track=${track} (Rumor eval mode: ${evaluator.mode}, models: ${modelLabel})`
    );

    const result = await runSync({
      domain,
      track,
      useLlm: evaluator.mode !== "rule",
    });

    console.log(`\nSource Sync Report (${domain}):`);
    console.table(
      result.reports.map((r) => ({
        Track: r.track,
        Source: r.sourceName,
        Vendor: r.vendor,
        Type: r.type,
        Status: r.status === "ok" ? "OK" : `ERR (${r.error ?? "unknown"})`,
        Fetched: r.fetchedCount,
        New: r.newCount,
      }))
    );

    console.log(
      `Completed ${domain} (${result.syncedAt}) — ${result.totalFetched} items checked, ${result.totalNew} new items saved (LLM rumors evaluated: ${result.rumorsEvaluatedCount}${result.rumorModel ? ` via ${result.rumorModel}` : ""})`
    );
  }
}

main().catch((err) => {
  console.error("Sync failed:", err);
  process.exit(1);
});
