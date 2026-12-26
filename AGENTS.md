Last updated: 2026-12-26 | Base commit: 9fb07ea

# Pulse 작업 규칙

## 작업 방식
- Plan 모드에서는 파일을 수정하지 않고 대화로 계획만 제시한다.
- 로컬 확인은 인앱 브라우저(`browser.*`)만 사용하고 외부 브라우저는 실행하지 않는다.

## 응답 언어
- 전역 규칙(`~/.config/opencode/AGENTS.md`)을 따른다. 모든 설명은 한국어로 작성한다.

---

# Pulse Agent Map

## Project Overview
AI·컴퓨팅 릴리즈 + 루머 신호 피드를 실시간 집계해 보여주는 Next.js(RSC) 웹 앱이다. Cloudflare Workers + vinext로 배포하고, GitHub Actions가 15분마다 KV 동기화를 실행한다.

## Directory Map
- `src/app/` - Next.js App Router 페이지/API 라우트(ai, compute, ko, api/*)
- `src/components/` - 피드 카드, 헤더/필터/모달 등 UI 컴포넌트
- `src/hooks/` - 클라이언트 훅(useFeedPolling, useFeedFilters, useScrollDirectionReveal 등)
- `src/lib/` - 수집기, 스토리지, 필터, i18n 사전, SEO 등 비즈니스 로직
- `worker/index.ts` - Cloudflare Worker 진입점(CSP/보안 헤더, vinext 핸들러 위임)
- `scripts/` - CLI 동기화(`sync.ts`), 에셋 생성(`generate-assets.mjs`)
- `tests/` - DOM 테스트용 가짜 DOM 하네스(`domHarness.ts`)
- `.github/workflows/` - CI(verify), 배포, 15분 스케줄 동기화

## Core Entry Points
- `worker/index.ts` - Worker fetch 핸들러(보안 헤더, CSP nonce, vinext 위임)
- `src/app/layout.tsx` - 루트 레이아웃(테마 초기화 스크립트 nonce)
- `src/components/FeedPageShell.tsx` - 피드 페이지 서버 셸(초기 데이터 준비, JSON-LD)
- `src/components/UpdateFeedClient.tsx` - 피드 클라이언트(필터/검색/페이지네이션/라이브 상태)
- `src/hooks/useFeedPolling.ts` - 폴링 훅(ETag/304, 상태 머신)
- `src/lib/feedQuery.ts` - 피드 쿼리/페이지네이션/ETag 서명 공유 로직
- `scripts/sync.ts` - 수집 CLI 진입점

## Commands
- 설치: `npm install`(package.json lockfile 확인)
- 로컬 개발: `npm run dev`(vinext), `npm run dev:next`, `npm run dev:vinext`
- 타입체크: `npm run typecheck`(`tsc --noEmit`)
- 테스트: `npm test`(`tsx --test "src/**/*.test.ts"`), 커버리지: `npm run test:coverage`
- 빌드: `npm run build`(vite), `npm run build:next`, `npm run build:vinext`
- 로컬 워커 실행: `npm run start`, `npm run start:vinext`
- 배포: `npm run deploy`, `npm run deploy:vinext`
- 수동 동기화: `npm run sync`
- 에셋 생성: `npm run generate-assets`
- 타입 생성: `npm run cf-typegen`

## Do Not Scan / Do Not Edit
- `node_modules/`, `.git/`, `dist/`, `.next/`, `.wrangler/`, `.vinext/`, `coverage/`
- `package-lock.json`(자동 생성), `worker-configuration.d.ts`(자동 생성)
- `.dev.vars`, `.env.local`, `.env.*`(비밀값/로컬 전용) - 커밋 금지
- `data/`(런타임 로컬 KV 데이터)

## Key Conventions & Gotchas
- 테스트 glob은 `src/**/*.test.ts`만 실행(`tests/domHarness.ts`는 테스트가 아님)
- `ALLOW_DEV_CSP=true`가 없으면 로컬 dev에서 strict CSP(unsafe-eval 없음)가 적용됨(production은 항상 strict)
- `/api/updates`는 페이지네이션(기본 limit=20, 최대 100)이며 응답에서 `sources`/`vendors` 제거, `/api/sources`에서 `snapshot` 제거(계약 변경)
- 폴링은 offset=0 & limit=loadedCount(최대 100)이며 `reconcilePolledUpdates`로 100개 초과 로드 유지
- `SourcesModal`은 `document.body` portal + `isolateModalSiblings` inert 처리
- CSP: 요청별 nonce(script-src 'self' 'nonce-…'), HTML은 `Cache-Control: private, no-store`
- 언어 사전은 `src/lib/i18n/dictionaries/en.ts`가 소스이고 `ko.ts`는 `Dictionary` 타입 검증
