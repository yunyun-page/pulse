# 01. As-Is Baseline — 현재 프로젝트 정밀 진단

- 작성 기준일: 2026-12-26
- 기준 커밋: `9fb07ea` (`main`, `origin/main` 동기화 상태)
- 분석 범위: 저장소 소스/설정/워크플로우/테스트 전수 정적 분석(실행 코드 변경 없음)
- 참고: 작업 트리에 `AGENTS.md`, `README.md`의 미커밋 수정분이 존재하나 사용자 작업으로 간주하고 분석만 수행함.

---

## 1. 제품 정의 및 실제 기능 인벤토리

### 1.1 제품 정의
**Pulse**는 "AI·컴퓨팅 릴리즈 + 루머 신호 피드"를 통합 집계하는 신호 우선(signal-first) 피드 서비스다.

- 공식 릴리즈 트랙(`official`): 벤더 공식 블로그 RSS/Atom, GitHub Releases Atom, OpenRouter 모델 카탈로그 JSON, Cursor Changelog HTML.
- 루머 트랙(`rumor`): 테크 미디어/뉴스레터/커뮤니티 RSS, Hacker News Algolia API, Hugging Face Daily Papers.
- 루머 항목은 LLM(Gemini 우선, OpenRouter 무료 모델 폴백, 규칙 기반 폴백)으로 `claim / impact / evidenceSummary / caveat / credibility / credibilityScore / evidenceBasis / rumorType`을 생성·평가한다.
- 교차 출처 중복 제거: Stage 1 canonical URL 매칭(`corroboratingSources` 병합), Stage 2 LLM 의미 기반 클러스터링(`evaluateRumorBatch`의 `merges`).
- 한국어(`/ko/*`)·영어 이중 로케일, AI(`/ai`)·Compute(`/compute`) 2개 도메인, 벤더 허브(`/ai/[vendor]`, `/compute/[vendor]`), RSS 피드(`/ai/rss.xml`, `/compute/rss.xml`), JSON-LD/사이트맵/robots 제공.

### 1.2 소스 카탈로그 실측 (`src/lib/sources.ts`)
`SOURCES` 배열 실측 44개(전부 `enabled: true`):

| 도메인 | 트랙 | 개수 | 대표 소스 |
| --- | --- | ---: | --- |
| ai | official | 16 | OpenAI News, Google AI Blog, Google DeepMind, Hugging Face Blog, Claude Code, Gemini CLI, OpenAI Node SDK, Anthropic TS SDK, Ollama, Vercel AI SDK, OpenRouter Models, Cursor Changelog, OpenAI Codex CLI, Cline, vLLM, llama.cpp |
| ai | rumor | 12 | TestingCatalog, The Decoder, TechCrunch AI, The Verge AI, HN AI, HF Daily Papers, SemiAnalysis, Simon Willison, Interconnects, MIT Tech Review AI, Ars Technica, Lobste.rs AI |
| hardware | official | 9 | NVIDIA Blog, NVIDIA Dev Blog, TensorRT-LLM, AMD ROCm, Apple Newsroom, Apple MLX, MLX LM, Intel OpenVINO, SGLang |
| hardware | rumor | 7 | SemiAnalysis, ServeTheHome, The Next Platform, SemiEngineering, Phoronix, HN Silicon, Lobste.rs Hardware |

> 주의: `README.md`의 "Dual-Track Intelligence Feed (28 Sources)" 문구는 AI 도메인 소스 수(16+12=28)와 일치하지만, 전체 카탈로그는 44개다. README(작업 트리 수정본)의 공식(16)/루머(12) 표기도 하드웨어 16개(9+7)를 반영하지 않는다.

소스 수집 유형(`SourceType`, `src/lib/types.ts:26-32`):
1. `rss` / `atom` — `fast-xml-parser` 기반 파싱, HTML 스트립, 2,500자 본문 절단, `source.aiFilter`/`topicFilter` 정규식 필터.
2. `openrouter_models` — OpenRouter `/api/v1/models` JSON, 가격/컨텍스트/모델 ID 변경 감지(`seenIds` 최대 1,500개 보존).
3. `html_changelog` — Cursor Changelog HTML을 정규식/인덱스 스캔으로 파싱(3단계 전략: `<article>` → `/changelog/*` 앵커 → 페이지 해시 diff), 최대 500,000자.
4. `hn_algolia` — HN Algolia `search_by_date` API(points > 80 AI / > 60 HW, hitsPerPage=50), AI/HW 토픽 정규식 필터.
5. `hf_daily_papers` — HF Daily Papers API(limit=15), upvotes 정렬.

### 1.3 동작 중인 기능 목록
- **SSR 초기 피드**: `src/components/FeedPageShell.tsx`가 `readStore(domain)` → `prepareInitialFeedData` → `projectClientUpdate` → `computeQueryEtag` 후 클라이언트(`UpdateFeedClientEn`/`UpdateFeedClientKo`) 마운트. `src/app/ai/page.tsx`, `compute/page.tsx`, `ko/ai/page.tsx`, `ko/compute/page.tsx`, 벤더 허브 `[vendor]/page.tsx`.
- **필터/검색**: URL 쿼리스트링 단일 진실원(`src/hooks/useFeedFilters.ts`). 트랙(official/rumor), 검색어(200ms 디바운스), 벤더, audience(general/developer), majorOnly, subscribedOnly, includePrereleases, credibility, rumorType, pinnedVendors.
- **페이지네이션**: `DEFAULT_PAGE_SIZE=20`, `MAX_PAGE_SIZE=100` (`src/lib/feedQuery.ts`). 서버 API `/api/updates`는 offset/limit 기반. "Load more" 명시적 버튼(`UpdateFeedClient.tsx:1091-1114`), 중복 ID 병합(`mergeUniqueUpdates`), 다음 페이지 첫 카드로 포커스 핸드오프.
- **폴링/라이브 상태**: `src/hooks/useFeedPolling.ts` — 5분 주기 폴링, 탭 가시성 복귀 시 30초 스로틀, 15초 타임아웃, ETag/304, 100개 초과 로드 유지(`reconcilePolledUpdates`), `pollStatus: fresh|refreshing|error`, 자동 새로고침 일시정지(localStorage), 수동 새로고침.
- **무빌드 배너**: `UpdateBanner.tsx` — 응답 `buildId`가 초기 빌드와 다르면 새 버전 안내 배너.
- **루머 설명 UI**: `RumorExplainer.tsx` — 평가자 모델/소스 수 안내.
- **출처 모달**: `SourcesModal.tsx`(dynamic import, ssr:false) — 소스 목록/상태, `document.body` portal + `isolateModalSiblings` inert(`src/lib/modalFocus.ts`).
- **i18n**: `src/lib/i18n/dictionaries/en.ts`(소스), `ko.ts`(타입 검증), `localize.ts`(필드별 폴백), 크리덴셜/라벨 사전. `/ko/*` 라우트.
- **테마**: 시스템/라이트/다크, FOUC 방지 인라인 스크립트(`layout.tsx:78`, nonce 적용), localStorage `pulse-theme`.
- **SEO/배포물**: `sitemap.xml/route.ts`, `robots.txt/route.ts`, `ai/rss.xml/route.ts`, `compute/rss.xml/route.ts`, JSON-LD(`buildWebsiteJsonLd`, `buildCollectionJsonLd`), OG 이미지/파비콘.
- **접근성**: skip link, aria-live polite/assertive 분리(`LiveStatusRegion`), 트랙 탭 ArrowLeft/Right/Home/End 키보드 내비게이션, `:focus-visible` 기반 sticky chrome 고정(`useScrollDirectionReveal`), 모달 포커스 트랩/복원.
- **수집 파이프라인**: `scripts/sync.ts` → `runSync`(`src/lib/sync.ts`) — 도메인/트랙별 실행, KV 분산 락(`sync:lock:{domain}`, TTL 15분), 소스별 `Promise.allSettled` 병렬 수집, ETag/Last-Modified 조건부 요청, 5MB 응답 상한, 10초 타임아웃, 최대 5회 리다이렉트, HTTPS 강제 + DNS 핀닝 + 사설/예약 IP 차단(SSRF 방어, `src/lib/collectors.ts:217-414`).
- **LLM 평가/번역**: `src/lib/summarizer.ts` — Gemini 모델 폴백 체인(일일 쿼터/분당 RPM/7일 비활성 쿨다운, Pacific 자정 리셋, KV 영속 쿼터 `geminiQuota.ts`), OpenRouter 무료 모델 폴백(최소 3.2초 간격, 최대 18 RPM, 런당 12요청 상한, TTFT 45초/유휴 60초 타임아웃), 배치 10건, 배치 동시성 3, 입력 24,000자 상한, 규칙 기반 폴백(`evaluatedBy: "rule"`).
- **한국어 번역**: `src/lib/translator.ts` — 신규 항목 대상 동기화당 상한(`MAX_TRANSLATIONS_PER_SYNC`) 배치 번역, 실패 시 영문 유지.
- **저장소**: Cloudflare KV(`store:v2`, `store:meta:v1`, `snapshots:v2`, 하드웨어 별도 키) + 로컬 CLI 폴백 `data/store*.json`(원자적 temp+rename).
- **CI/CD**: `.github/workflows/ci.yml`(verify), `deploy.yml`(main push 배포), `scheduled-sync.yml`(15분 크론, UTC 분 기준 `:00 ai/official`, `:15 hardware/official`, `:30 ai/rumor`, `:45 hardware/rumor` 로테이션, GitHub Actions 러너에서 KV REST API로 기록).
- **보안 헤더/CSP**: `worker/index.ts` 요청별 nonce 생성, `src/lib/csp.ts` 정책 조립, HTML `Cache-Control: private, no-store`.
- **테스트**: `src/**/*.test.ts` 40개 파일(`tsx --test`), DOM 하네스 `tests/domHarness.ts`, 픽스처 `tests/fixtures/*`.

### 1.4 미완성·임시 처리 영역 (코드 근거)
- `src/lib/storage.ts:91` `FALLBACK_EVALUATOR_MODEL = "gemini-4-hydrogen"` — 레거시 스토어 폴백 값 하드코딩.
- `src/lib/sync.ts:43-45` `maxGeminiRumors`/`useGemini` deprecated 옵션 유지.
- `src/lib/sync.ts:462-464` 번역 실패를 음소거(`catch {}`), 백필 없음(주석 명시: "Existing items are never backfilled").
- `src/lib/storage.ts:265-287` KV 락은 "Best-effort cross-instance sync guard" — `get`/`put` 비원자성 명시.
- `src/lib/collectors.ts:935-949` Cursor Changelog Strategy 3(페이지 해시 diff)은 `publishedAt = nowIso`로만 기록, 정확한 릴리즈 시각 없음.
- 소스별 장애/지연 상태를 사용자 UI에 노출하는 화면 없음(`syncLogs`는 저장되지만 `SourcesModal`은 소스 목록/카운트 중심 — 아래 UX 참조).
- `src/app/api/updates/route.ts` 계약 변경으로 `sources`/`vendors` 제거, 별도 `/api/sources`로 분리. 클라이언트는 경량 `sourcesClient.ts` 사용.
- `README.md`와 실제 소스 수 불일치(전체 44 vs 표기 28), 미커밋 변경분 존재.

### 1.5 빠져 있는 핵심 사용자 흐름 (Gap 후보)
1. **개인화 알림/구독 전달**: vendor "pin"은 로컬 필터(`intelligence-update:pinned-vendors`)로만 동작. 이메일/웹푸시/RSS 개인화 피드/Slack·Discord 웹훅 등 외부 전달 경로 없음.
2. **전문 검색**: 부분 문자열/필터 기반 검색(`src/lib/filter.ts`)만 존재. 루머 claim/요약/벤더 별칭/퍼지 매칭/검색 랭킹/하이라이트 부재(확인 필요 시 `filter.ts` 참조).
3. **타임라인 탐색/아카이브**: store 상한(official 150, rumor 100)으로 과거 데이터가 잘림. 날짜 선택/주간 다이제스트/타임라인 뷰 없음.
4. **항목 상세/딥링크**: 카드 단위 permalink 라우트 없음(외부 원문 링크만 존재). 공유 시 특정 항목으로 이동 불가.
5. **비교/추적 뷰**: OpenRouter 모델 가격/컨텍스트 변경 이력의 시계열 비교 UI 없음(신규 모델 알림만 존재).
6. **사용자 계정/동기화**: 로그인·서버 저장 설정·읽음 상태 없음(모두 localStorage).
7. **수집 운영 가시성**: 소스별 마지막 성공/에러/지연 시간/신규 건수 대시보드는 `/api/sources` 수준이며, 사용자용 상태 페이지/인시던트 표시 없음.
8. **오프라인/PWA**: 서비스 워커/매니페스트 없음.

---

## 2. 아키텍처 및 기술 스택

### 2.1 스택 (`package.json`)
- Next.js `^15.2.3` App Router(RSC) + React `^19.0.0`, `react-server-dom-webpack ^19.3.1`
- 배포 어댑터: `vinext ^1.4.7`, `@vinext/cloudflare ^1.5.0`, `@cloudflare/vite-plugin ^1.70.2`, `wrangler ^4.168.0`
- 빌드: Vite `^8.4.0`, `@vitejs/plugin-react ^6.3.0`, `@vitejs/plugin-rsc ^0.5.39`
- 스타일: Tailwind CSS `^4.0.14` + `@tailwindcss/postcss`
- 아이콘: `lucide-react ^0.475.0`
- 파싱/HTTP: `fast-xml-parser ^5.0.8`, 내장 `undici` `Agent`
- LLM: `@google/genai ^3.6.1` (+ OpenRouter는 `fetch` 직접 호출)
- 테스트/타입: `tsx ^4.19.3`, `typescript ^5.8.2`, `@types/node ^22`
- 이미지: `sharp ^0.35.6`(에셋 생성 스크립트)

### 2.2 디렉토리/레이어 구조
```
src/
  app/            App Router 라우트 (page/loading/error/not-found, api/updates, api/sources, rss, sitemap, robots)
  components/     UI (FeedPageShell 서버 셸, UpdateFeedClient 클라이언트, 카드/필터/모달/배너/ui 프리미티브)
  hooks/          useFeedPolling, useFeedFilters, useScrollDirectionReveal
  lib/            도메인/수집/저장/필터/쿼리/i18n/SEO/CSP/테마/유틸
  middleware.ts   로케일 쿠키/헤더 처리(추정 — 별도 확인 필요)
worker/index.ts   Cloudflare Worker fetch 핸들러 (보안 헤더 + vinext 위임)
scripts/          sync.ts CLI, generate-assets.mjs
tests/            domHarness.ts, fixtures/
.github/workflows ci.yml, deploy.yml, scheduled-sync.yml
data/             로컬 KV 폴백 JSON (store.json 실측 89건, store-hardware.json)
```
- 레이어 분리는 `lib`(순수 로직 다수 + Node 전용 수집기)와 `components`(클라이언트)로 나뉘며, 서버 셸(`FeedPageShell`)이 `projectClientUpdate`로 서버 전용 필드를 제거해 클라이언트 번들로 전달하지 않는다(`src/lib/projection.ts`).
- 클라이언트 번들 보호를 위해 `vendors.ts`를 `seo.ts`와 분리해 `SOURCES` 전체 번들링을 회피(주석 `src/lib/vendors.ts:3-9`).
- `UpdateFeedClientEn.tsx`/`UpdateFeedClientKo.tsx`가 사전을 주입하는 얇은 래퍼로 분리되어 로케일별 사전 분할 로딩(`clientDictionarySplit.test.ts`).

### 2.3 데이터 모델 (`src/lib/types.ts`)
- `Domain = "ai" | "hardware"`, `Track = "official" | "rumor"`, `Importance = major|minor|patch`, `Audience = developer|general`, `Category` 13종.
- `UpdateItem`: id, domain, track, sourceId/Name, vendor, title/headline, summary[], importance, audiences[], category, devImpact?, isPrerelease?, rumor?, corroboratingSources?, url, publishedAt, collectedAt, evaluatedBy, translations?.
- `RumorEvaluation`: credibility(high/medium/low/unverified), credibilityScore, evidenceBasis(5종), rumorType(4종), claim, impact?, evidenceSummary, caveat, evaluatedBy, model?.
- `SourceSnapshot`: lastCheckedAt, lastSuccessAt, lastHash, seenIds[], lastError?, etag?, lastModified?.
- `StoreData`: lastSyncedAt, updates[], snapshots(별도 KV 키로 분리 저장), syncLogs[], evaluator?.
- `ClientUpdateItem`: `collectedAt/sourceId/domain/evaluatedBy/translations` 제거 + `fieldLangs?`; 교차 출처가 2개 이상일 때만 `corroboratingSources` 포함.

### 2.4 API/통신 계층
- `GET /api/updates`: `parseUpdatesApiQuery`로 정규화(track, audience, importance, credibility, rumorType, vendor, sourceId, query, includePrereleases, vendors, limit≤100, offset), 도메인 스토어 읽기 → `filterUpdates` → `prepareFeedUpdates` 슬라이스. 응답에 `updates, total, hasMore, counts, rumorVendors, lastSyncedAt, evaluator, buildId` 포함(ETag 헤더 지원). `sources`/`vendors`는 제거됨.
- `GET /api/sources`: 소스 목록/스냅샷 요약(`snapshot` 제거 계약).
- SSR 페이지는 `searchParams`를 서버에서 파싱해 초기 데이터/ETag를 만들고, 이후 클라이언트 필터 변경 시 `/api/updates`를 호출한다. URL 쿼리스트링이 상태의 단일 진실원.
- 폴링: `offset=0&limit=loadedCount(≤100)`, `If-None-Match` 기반 304 처리, 가시성 복귀 시 갱신.

### 2.5 모듈 결합도 및 구조적 한계
- `sync.ts`가 수집·중복제거·LLM 평가·업그레이드·번역·저장을 한 함수(`runSyncInternal`, 약 350줄)에 오케스트레이션 — 테스트는 가능하나 변경 영향 범위가 큼.
- 스토어가 단일 KV JSON 블롭(`store:v2`) — 전체 항목(최대 250건)을 매 요청 읽고 서버에서 필터링/페이지네이션. 항목 증가 시 KV 읽기/JSON 파싱 비용과 응답 크기가 선형 증가.
- `readStore`가 페이지 렌더마다 KV `get(json)` 1회 + `computeQueryEtag`/`prepareInitialFeedData` 전체 스캔. `dynamic = "force-dynamic"`으로 라우트 캐시 없음.
- 루머 평가/번역이 GitHub Actions 러너의 외부 API 쿼터에 종속(무료 Gemini 티어 RPD 20~500, OpenRouter 무료 모델 RPM 18/런당 12요청). 워커는 LLM 키를 갖지 않음(의도된 설계).
- 15분 크론은 GitHub Actions 최소 간격/지연에 종속(실제 시작 지연 가능). 도메인/트랙 로테이션으로 특정 소스는 최대 60분 주기 갱신.
- 테스트는 단위/픽스처 중심(가짜 DOM 하네스)이며 실제 브라우저 E2E/시각 회귀/접근성 자동 감사(axe 등)는 부재.

---

## 3. UX/UI 현황

### 3.1 정보 구조(IA)
- `/` → 쿠키 `pulse-lang` 기준 `/ko/ai` 또는 `/ai` 리다이렉트(`src/app/page.tsx`).
- 도메인: `/ai`(AI), `/compute`(Compute & Silicon), `/ko/ai`, `/ko/compute`.
- 벤더 허브: `/ai/[vendor]`, `/compute/[vendor]`, `/ko/ai/[vendor]`, `/ko/compute/[vendor]` — `buildVendorHubs`/`findVendorHub`로 official 소스 보유 벤더만 정적 slug 생성.
- 피드 상단 sticky chrome: `FeedHeader`(테마, 소스 모달, 라이브 상태, 자동 새로고침 토글, 수동 새로고침, 카운트) + `FeedCommandBar`(트랙 탭 official/rumor, 검색).
- `FilterDock`: audience/major/subscribed/ prerelease/ credibility/ rumorType/ vendor 칩/ pinned vendor 관리.
- 카드: `OfficialCard`(중요도 배지, headline, summary 불릿, devImpact, prerelease 표시, 소스 링크) / `RumorCard`(신뢰도 배지, claim, impact, evidence, caveat, 평가 모델, 교차 출처 링크).
- `FeedFooter`(벤더 링크), `SourcesModal`, `UpdateBanner`, `FeedEmptyState`.

### 3.2 주요 플로우
1. 진입 → SSR 초기 20건 렌더 → 5분 폴링/수동 갱신.
2. 트랙 탭 전환 → URL push → `/api/updates` fetch → 캐시 히트 시 즉시, 미스 시 로딩(목록 opacity 60%) 후 교체.
3. 검색 입력(200ms 디바운스) → URL replace → API 재조회. 결과 수를 aria-live로 안내.
4. Load more → offset 증가 → 중복 제거 병합 → 첫 신규 카드로 포커스 이동 → 완료 시 end summary 포커스.
5. 필터 초기화 → `resetFocusTargets`(#feed-search 또는 #main-content)로 포커스 복원.

### 3.3 상태 피드백
- 로딩: `app/loading.tsx`, `LoadingFallback.tsx`, 페이지 전환 시 목록 `opacity-60` + `aria-busy`, Load more 버튼 텍스트 변경(`loadingMore`).
- 에러: `app/error.tsx`/`ErrorFallback.tsx`(라우트 에러), `pageError` 배너 + 재시도, `loadMoreError` 배너 + 재시도 버튼(포커스 이동), `pollStatus: "error"` 라이브 상태 + assertive 안내.
- 빈 상태: `FeedEmptyState.tsx` — 활성 트랙/검색어 기반 메시지 + 필터 초기화.
- 낙관적 업데이트: 필터 토글은 URL 즉시 반영(서버 응답 전 로딩 표시), 데이터 자체의 낙관적 업데이트(예: 읽음/핀)는 없음. 폴링 데이터는 `reconcilePolledUpdates`로 병합.
- 스켈레톤: 카드 스켈레톤 없음(목록 opacity + `LoadingFallback` 수준). 스트리밍 RSC `<Suspense>` 경계는 라우트 `loading.tsx` 의존.

### 3.4 디자인 일관성/마찰 지점 (코드 관찰)
- 토큰: Tailwind v4 CSS 변수 기반 `bg-canvas`, `text-ink`, `border-line`, `bg-surface`, `tone-*` 토큰 체계(`globals.css`/`components/ui/index.tsx`). `on-accent`, `shadow-card/raised` 등 시맨틱 유틸 사용.
- 타이포: Inter + JetBrains Mono(`next/font/google`, display swap), `tabular-nums`로 카운트 정렬.
- 반응형: compact chrome 미디어쿼리 `(max-width: 639px), (max-height: 480px)`에서 `--stroke-top` 제거, 카드 패딩 `p-4 sm:p-5`, 링크 터치 타깃 `min-h-10 sm:min-h-8`.
- 마찰 후보:
  - 필터가 `FilterDock`과 `FeedCommandBar`로 분산되어 모바일에서 필터 상태 파악/초기화 동선이 길다.
  - 카드 상세 페이지 부재로 긴 루머 요약/근거/반증을 카드 내부에서만 소화해야 한다.
  - 벤더 허브가 official 벤더만 생성하므로 루머 전용 벤더(Industry/Press/Community/Research)로는 허브 진입 불가.
  - pinned vendor 기본값이 `DEFAULT_PINNED_AI = ["OpenAI","Anthropic","Google","Cursor"]`로 고정되어 있고, 초기 `pinnedVendors` state는 항상 기본값으로 시작해 마운트 후 localStorage로 교체(초기 하이드레이션 시 구독 필터가 기본값 기준으로 계산될 여지 — `UpdateFeedClient.tsx:163-190, 464-494`). 이는 잠재적 초기 플래시/불일치 후보.
  - `UpdateFeedClient.tsx`가 1,169줄 단일 컴포넌트로 알림/폴링/필터/포커스/테마/모달을 모두 보유 — 유지보수/테스트 부담.

---

## 4. 성능·안정성 병목 후보

### 4.1 렌더링/번들
- `UpdateFeedClient.tsx` 단일 대형 클라이언트 컴포넌트(1,169줄) — 모든 카드가 `items.map`으로 렌더링되고 가상화 없음(최대 100건 로드 + 20건 단위 증분). `FeedCards`는 `memo` 사용하나 부모 state 변경 시 배열 참조/핸들러 안정성에 의존.
- `SourcesModal`만 `dynamic(ssr:false)` 지연 로드. 나머지 UI(FilterDock, RumorExplainer, FeedFooter)는 초기 번들 포함.
- 폰트 2종(Inter 가변 + JetBrains Mono 3웨이트) `next/font/google` 로드.
- i18n 사전 분리는 클라이언트 래퍼(`UpdateFeedClientEn`/`Ko`)로 처리되지만 `en.ts`가 소스이고 `ko.ts`가 `Dictionary` 타입으로 전체 키 구조를 미러링 — 사전 크기 증가 시 클라이언트 번들 영향.
- `force-dynamic` SSR + KV 전체 읽기: 매 요청/필터 변경 시 서버 함수 실행. `/api/updates`는 `filterUpdates`로 전체 배열 선형 스캔 후 슬라이스.

### 4.2 네트워크/쿼리
- `/api/updates`는 KV 스토어 전체 JSON을 읽어 서버에서 필터링 — 페이지네이션은 메모리 내 슬라이스일 뿐 저장소 수준 쿼리 최적화 없음.
- 폴링 `limit=loadedCount` 최대 100 — 사용자가 100건 로드 시 5분마다 최대 100건 페이로드 재전송(ETag 304로 완화).
- 15분 크론 로테이션 + Actions 스케줄 지연으로 최신성 SLA가 느슨(공식/루머 각 도메인 최대 60분 간격). 클라이언트 폴링 5분은 서버 스토어 변경만 감지.
- 수집기 병렬 `Promise.allSettled`(도메인 28소스 전체를 track 필터로 실행) — 각 소스 10초 타임아웃, 5MB 상한, DNS lookup 후 커넥션 생성. 28개 병렬 요청은 Actions 러너에서는 허용 범위지만 소스 장애 시 전체 latency는 최장 소스에 종속.

### 4.3 LLM/번역 쿼터 병목
- Gemini 무료 티어 모델별 RPD 20(최종 폴백 flash-lite 500) — `maxLlmRumors` 기본 24, `MAX_UPGRADE_RUMORS_PER_SYNC` 12. 쿼터 소진 시 규칙 기반 폴백(`evaluatedBy: "rule"`)으로 떨어지고, 이후 동기화에서 최신 12건까지 업그레이드 시도.
- OpenRouter 무료 모델: 3.2초 최소 간격, 18 RPM, 런당 12요청, 배치 10건, 동시성 3.
- 번역은 동기화당 상한 존재, 기존 항목 백필 없음.

### 4.4 메모리/동시성
- KV 락 `get`→`put` 비원자적(코드 주석 명시). Actions `concurrency: pulse-scheduled-sync`로 크론 중복은 완화하나 수동 실행/다른 경로와 경합 가능.
- KV 쿼터 상태(`geminiQuota.ts`)는 `pendingWrites` 체인으로 같은 키 직렬화, KV 미가용 시 메모리 폴백.
- `reconcilePolledUpdates`가 100건 초과 로드를 유지하지만 store 자체 상한(official 150/rumor 100)으로 클라이언트가 볼 수 있는 총량이 제한.

### 4.5 에러 복구/테스트 공백
- 수집 실패 시 이전 스냅샷 유지 + `lastError` 기록, 스토어는 계속 서빙. 하지만 소스별 연속 실패 알림/회로 차단기는 없음.
- LLM 실패는 규칙 폴백으로 흡수(가용성 우선), 품질 저하 가시성은 `RumorExplainer`의 evaluator 표시 수준.
- 테스트 40개 파일로 유틸/API/컴포넌트 로직 커버리지는 넓지만, 실제 브라우저 E2E, 스크린리더/키보드 자동 검증, 시각 회귀, 부하/번들 크기 예산 테스트는 부재.
- `tests/domHarness.ts`는 자체 가짜 DOM 구현 — 실제 브라우저 동작과의 괴리 가능성(테스트 신뢰도 한계).

---

## 5. 자동 결정 내역 (Phase 1)
- 분석 기준 커밋: `main` HEAD `9fb07ea`. 작업 트리의 미커밋 `AGENTS.md`/`README.md` 수정은 사용자 소유로 보고 수정하지 않음.
- 소스 수치는 코드(`src/lib/sources.ts`) 실측 44개를 기준으로 삼고 README 표기 불일치는 이슈로 기록.
- 코드 변경 없이 정적 분석만 수행(런타임 서버 기동/외부 호출 없음). 외부 API 실측이 필요한 항목은 Phase 2/3에서 1차 출처로 검증.
