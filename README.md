# Pulse

> **Official AI & Compute releases and Gemini-evaluated industry signals — zero fluff.**

- **Live URL**: [https://pulse.yunyun.page](https://pulse.yunyun.page)
- **GitHub Repository**: [https://github.com/yunyun-page/pulse](https://github.com/yunyun-page/pulse)

## Features

- **Dual-Track Intelligence Feed (28 Sources)**:
  - **Official Updates (16 sources)**:
    - Official Blogs RSS (`OpenAI News`, `Google AI Blog`, `Google DeepMind`, `Hugging Face Blog`)
    - GitHub Releases Atom (`Claude Code`, `Gemini CLI`, `OpenAI Codex CLI`, `Cline`, `OpenAI Node SDK`, `Anthropic TS SDK`, `Ollama`, `Vercel AI SDK`, `vLLM`, `llama.cpp`)
    - Model Catalog JSON API (`OpenRouter Models` pricing & context tracking)
    - Official Changelog Diff (`Cursor Changelog`)
  - **Rumor Radar (12 sources)**:
    - Leaks, insider reporting, deep technical analysis, and community signals (`TestingCatalog`, `The Decoder`, `TechCrunch AI`, `The Verge AI`, `MIT Tech Review AI`, `Ars Technica`, `SemiAnalysis`, `Interconnects`, `Simon Willison`, `Hacker News AI`, `Lobste.rs AI`, `HF Daily Papers`)
- **Cross-Source Deduplication & Corroboration**:
  - **Stage 1 (Canonical URL Matching)**: Strips tracking parameters and normalizes URLs so links shared across multiple feeds merge into `corroboratingSources` rather than creating duplicate cards.
  - **Stage 2 (Gemini Quota-Aware Fallback Chain & Briefing Synthesis)**: Evaluates rumors in unified batches (up to 10 items/batch) via Gemini's quota-aware chain (`gemini-4-hydrogen` → `gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite`). Free-tier RPD is 20/day for each premium model and 500/day for Lite, so proactive per-model daily budgets (18/18/18/450), per-model RPM pacing (5 RPM premium, 15 RPM Lite), and KV-persisted daily-quota exhaustion (reset at Pacific midnight) skip spent models before they error. A daily-quota 429 (`quota_exceeded`) falls through to the next model immediately; burst 429s (`rate_limit_exceeded` / `too_many_requests`) back off exponentially and retry the same model. Korean translation is pinned to `gemini-3.5-flash-lite` to preserve premium quota. Clusters overlapping stories across outlets (`duplicateOfId`), upgrades corroborated signals to `Multiple Reports`, and synthesizes each item into a neutral headline, summary bullets, `Core Claim`, `Why It Matters`, `Evidence / Basis`, and `Caveat / Unconfirmed`. (OpenRouter free routing in `src/lib/summarizer.ts` is retained only as a dormant fallback when no Gemini key is configured.)
- **Live Auto-Sync & Auto-Polling**:
  - GitHub Actions scheduled sync (`*/15 * * * *`: `:00` AI Official, `:15` Hardware Official, `:30` AI Rumor Radar, `:45` Hardware Rumor Radar) writing the store to Cloudflare KV via the REST API
  - Client auto-polling every 5 minutes + on tab visibility return, with live relative timestamps

## Architecture (Cloudflare Workers + vinext)

- **Runtime**: Next.js App Router on Cloudflare Workers (`vinext` + `@cloudflare/vite-plugin`)
- **Storage**: Cloudflare KV (`INTELLIGENCE_KV`, key `store:v2`, with local `data/store.json` fallback for CLI runs)
- **Worker**: `worker/index.ts` delegates HTTP requests to `vinext/server/fetch-handler` (no cron triggers; scheduling lives in GitHub Actions)
- **CI/CD**: GitHub Actions — `ci.yml` (verify on push/PR), `deploy.yml` (build + deploy on push to `main`), `scheduled-sync.yml` (15-minute feed sync to KV)

## Local Development & Deployment

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Enable Gemini Rumor Radar synthesis locally
cp .env.example .env.local

# 3. Start local dev server (vinext + workerd)
npm run dev

# 4. Typecheck and build Worker bundle
npm run typecheck
npm run build

# 5. Deploy to Cloudflare Workers
npm run deploy
```

To enable Gemini evaluation in production, set `GEMINI_API_KEY` (and optionally `OPENROUTER_API_KEY`) as GitHub Actions secrets. The scheduled-sync runner reads them during sync and writes results directly to Cloudflare KV; the Worker itself holds no LLM provider secrets.

To test a manual CLI sync locally (`data/store.json`):

```bash
npm run sync
```
