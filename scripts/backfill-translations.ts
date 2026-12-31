import { backfillMissingTranslations } from "../src/lib/translationBackfill";
import type { Domain } from "../src/lib/types";

function parseDomainArg(): Domain | "all" {
  const arg = process.argv.find((a) => a.startsWith("--domain="));
  const value = arg?.split("=")[1];
  if (value === "hardware" || value === "all" || value === "ai") return value;
  return "all";
}

function parseLimitArg(): number | undefined {
  const arg = process.argv.find((a) => a.startsWith("--limit="));
  const value = arg?.split("=")[1];
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

async function main() {
  try {
    process.loadEnvFile?.(".env.local");
  } catch {
    // Ignore when .env.local does not exist.
  }

  const target = parseDomainArg();
  const limit = parseLimitArg();
  const domains: Domain[] = target === "all" ? ["ai", "hardware"] : [target];

  for (const domain of domains) {
    const result = await backfillMissingTranslations({ domain, limit });
    console.log(
      `[Pulse:${domain}] Translation backfill — total=${result.totalItems}, missing=${result.missingBefore}, attempted=${result.attempted}, translated=${result.translated}, remaining=${result.remaining}`
    );
  }
}

main().catch((err) => {
  console.error("Translation backfill failed:", err);
  process.exit(1);
});
