# Pulse

> **Official AI & Compute releases and Gemini-evaluated industry signals — zero fluff.**

Last updated: 2026-12-26

- **Live URL**: [https://pulse.yunyun.page](https://pulse.yunyun.page)
- **GitHub Repository**: [https://github.com/yunyun-page/pulse](https://github.com/yunyun-page/pulse)

## Features

- **Dual-Track Intelligence Feed (28 Sources)**:
  - **Official Updates (16 sources)**: Official Blogs RSS (`OpenAI News`, `Google AI Blog`, `Google DeepMind`, `Hugging Face Blog`), GitHub Releases Atom (`Claude Code`, `Gemini CLI`, `OpenAI Codex CLI`, `Cline`, `OpenAI Node SDK`, `Anthropic TS SDK`, `Ollama`, `Vercel AI SDK`, `vLLM`, `llama.cpp`), Model Catalog JSON API (`OpenRouter Models` pricing & context tracking), Official Changelog Diff (`Cursor Changelog`)
  - **Rumor Radar (12 sources)**: Leaks, insider reporting, deep technical analysis, and community signals (`TestingCatalog`, `The Decoder`, `TechCrunch AI`, `The Verge AI`, `MIT Tech Review AI`, `Ars Technica`, `SemiAnalysis`, `Interconnects`, `Simon Willison`, `Hacker News AI`, `Lobste.rs AI`, `HF Daily Papers`)
- **Cross-Source Deduplication & Corroboration**: Stage 1 canonical URL matching merges shared links into `corroboratingSources`; Stage 2 evaluates rumors in unified batches via Gemini's quota-aware chain and synthesizes neutral headlines, summary bullets, `Core Claim`, `Why It Matters`, `Evidence / Basis`, `Caveat / Unconfirmed`.
- **Live Auto-Sync & Auto-Polling**: GitHub Actions scheduled sync (`*/15 * * * *`: `:00` AI Official, `:15` Hardware Official, `:30` AI Rumor Radar, `:45` Hardware Rumor Radar) writes the store to Cloudflare KV via the REST API; client polls every 5 minutes + on tab visibility return, with live relative timestamps.

## Tech Stack

- **Runtime**: Next.js App Router on Cloudflare Workers (`vinext` + `@cloudflare/vite-plugin`), Node.js 22
- **Storage**: Cloudflare KV (`INTELLIGENCE_KV`, key `store:v2`/`store:hw:v2`, snapshots split into `snapshots:v2`/`snapshots:hw:v2`; local `data/store.json` + `data/snapshots.json` fallback for CLI runs)
- **Worker**: `worker/index.ts` delegates HTTP requests to `vinext/server/fetch-handler` with per-request CSP nonces (no cron triggers; scheduling lives in GitHub Actions)
- **CI/CD**: GitHub Actions — `ci.yml` (verify on push/PR), `deploy.yml` (build + deploy on push to `main`), `scheduled-sync.yml` (15-minute feed sync to KV)

## Prerequisites & Setup

- Node.js 22 (`actions/setup-node` v22 in CI), npm
- `npm install` from `package-lock.json`
- Optional: `cp .env.example .env.local` for local Gemini rumor evaluation
- Local dev CSP: set `ALLOW_DEV_CSP=true` in `.dev.vars` when `npm run dev` needs `unsafe-eval`; production always enforces the strict nonce policy

## Commands

| 명령 | 내용 |
| --- | --- |
| `npm run dev` | 로컬 개발 서버(vinext + workerd) |
| `npm run dev:next` | Next.js dev |
| `npm run dev:vinext` | vinext dev 별도 포트(3001) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | `tsx --test "src/**/*.test.ts"` |
| `npm run test:coverage` | 커버리지 테스트 |
| `npm run build` | 프로덕션 빌드(vite) |
| `npm run build:next` / `npm run build:vinext` | Next.js / vinext 빌드 |
| `npm run start` / `npm run start:vinext` | 로컬 워커 실행 |
| `npm run deploy` / `npm run deploy:vinext` | Cloudflare Workers 배포 |
| `npm run sync` | 수동 CLI 동기화(`data/store.json`) |
| `npm run generate-assets` | 에셋 생성 |
| `npm run cf-typegen` | Wrangler 타입 생성 |

## Project Structure

```
pulse/
├── src/app/          Next.js App Router 페이지/API 라우트(ai, compute, ko, api/*)
├── src/components/   피드 카드, 헤더/필터/모달 UI
├── src/hooks/        클라이언트 훅(폴링, 필터, 스크롤)
├── src/lib/          수집기, 스토리지, 필터, i18n, SEO 로직
├── worker/           Cloudflare Worker 진입점
├── scripts/          CLI 동기화(sync.ts), 에셋 생성
├── tests/            DOM 테스트 하네스
└── .github/workflows CI(verify), 배포, 스케줄 동기화
```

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
