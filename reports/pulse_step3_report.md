# [pulse] Step 3 검수 리포트: 핵심 사용자 여정 및 기능

- **최종 판정:** Conditional Go
- **실행 환경:** `main` / `fb266e4` / 로컬 `vite dev 127.0.0.1:3000` + 운영 `https://pulse.yunyun.page`
- **저장 파일:** `reports/pulse_step3_report.md`
- **요약:** (Blocker 0건, Major 3건, Minor 2건, 확인 불가 3건) 단위 테스트 79건·타입체크·프로덕션 빌드가 모두 통과했고 검색/필터/트랙 전환/모달/테마/페이지네비게이션이 실제 브라우저에서 정상 동작했습니다. 다만 루트 `/`가 `pulse-lang=ko` 쿠키를 무시하고 항상 `/ai`로 308 리다이렉트하는 기능 결함, E2E 자동화 스위트 부재, 알 수 없는 벤더 URL의 200(소프트 404) 응답이 확인되었습니다. 인증·결제·웹훅은 이 서비스 범위 밖이라 RBAC/정합성 검증은 N/A입니다.

## 1. 실행 명령 및 결과 로그

| 명령어 | 종료 코드 | 요약 (Pass / Fail / Skip) | 비고 |
| :--- | :--- | :--- | :--- |
| `npm test` | 0 | Pass 79 / Fail 0 / Skip 0 | suites 6, duration 1037ms |
| `npm run typecheck` | 0 | Pass | `tsc --noEmit` 무경고 |
| `npm run build` | 0 | Pass | vinext 5/5 스테이지 완료. 경고: `middleware` deprecated, `SOURCEMAP_BROKEN`(vite-rsc assets-manifest), `lucide-react` optimize-imports skip |
| `npm audit` | 1 | Fail (11건: high 5 / moderate 6) | Step 4로 이관 |
| `curl -I https://pulse.yunyun.page/ai` | 0 | Pass 200 | Step 6으로 이관 |
| `npx playwright test` | — | Skip | `playwright.config.*` 부재, E2E 스위트 없음 |

### 브라우저 런타임 검증 (실제 클릭/키보드)

| 시나리오 | 결과 | 근거 |
| :--- | :--- | :--- |
| 검색어 입력 → 0건 빈 상태 → Reset Filters | Pass | `?q=zzzz-no-match-zzzz` 반영, `main`에 "No items match your active filters." + Reset Filters 표시, 클릭 후 20건 복귀·URL 쿼리 제거 |
| 트랙 탭 키보드 전환(ArrowRight/Home) | Pass | `document.activeElement=track-tab-rumor`, `?track=rumor`, `.rail-signal` 20건 / ArrowLeft·Home으로 복귀 |
| 뒤로/앞으로(히스토리) | Pass | pushState 기반: back → `?track=rumor`, forward → `/ai` |
| Sources 모달 열기/ESC 닫기 | Pass | `role=dialog`, `aria-modal=true`, `aria-labelledby=sources-title`, `body.style.overflow=hidden`, ESC 후 opener `BUTTON:Sources (28)` 복귀 |
| 테마 전환(Dark) | Pass | `html.dark=true`, `localStorage['intelligence-update:theme']='dark'`, `meta[theme-color]=#131322` |
| 벤더 허브 `/ai/openai` | Pass | 18건, `h1="OpenAI Updates"`, canonical `/ai/openai` |
| KO 전환 | Pass | `/ko/ai/openai`, `lang=ko`, `pulse-lang=ko` 쿠키, 카드 한글 표기 |
| 5분 폴링 + 304 | Fail | `If-None-Match` 재요청 시 304 미반환(200, 374,840 bytes) — Step 4 S4-02 |

## 2. 발견된 기능 결함

| ID | 심각도 | 여정/모듈 | 위치 (`파일:라인` 또는 API 엔드포인트) | 재현 절차 및 근거 인용 | 권고 조치 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S3-01 | Major | 라우팅/로케일 | `worker/index.ts:51-53` vs `src/middleware.ts:12-16`, `src/app/page.tsx:4-8` | `curl -H 'Cookie: pulse-lang=ko' https://pulse.yunyun.page/` → `308 -> /ai` (쿠키 무시). Worker가 `/`를 handler보다 먼저 308 `/ai`로 고정 처리해 미들웨어의 로케일 인지 리다이렉트가 실행되지 않음 | Worker의 `/` 분기에서 `pulse-lang` 쿠키를 읽어 `/ko/ai` 또는 `/ai`로 308. 또는 `/`를 vinext handler에 위임 |
| S3-02 | Major | 테스트/QA | `tests/` (fixtures 6개만 존재), `package.json:14` (`test`는 `src/**/*.test.ts`만) | E2E/브라우저 테스트 부재로 핵심 여정(검색·필터·모달·폴링) 회귀 자동 탐지 불가. `npx playwright test` 실행 불가 | Playwright E2E 3~5개(검색/트랙전환/모달 ESC/폴링 304) 추가 및 CI 연동 |
| S3-03 | Major | 라우팅/SEO | `src/app/ai/[vendor]/page.tsx:20-22` (`notFound()`), 운영 응답 `200` | `curl -o /dev/null -w '%{http_code}' https://pulse.yunyun.page/ai/vendor-does-not-exist` → `200`. 본문은 `noindex`+`Not Found · Pulse`로 정상 렌더되나 상태코드가 404가 아님(소프트 404) | vinext/Next 404 상태코드 전달 확인, 필요 시 Worker에서 `notFound` 경로에 404 부여 |
| S3-04 | Minor | 폴링/UX | `src/hooks/useFeedPolling.ts:189-256` | 실패 시 `pollStatus='error'`로 헤더에 "refresh failed" 표시·기존 데이터 유지(코드 확인). 실제 네트워크 차단 상황 재현은 미실시 | 실패 상태 E2E 1건 추가(라우트 abort) |
| S3-05 | Minor | 빌드/정적검증 | `package.json:5-22` | `lint` 스크립트 부재로 CI가 `typecheck`+`test`+`build`만 수행(`.github/workflows/ci.yml:25-32`) | ESLint 9 flat config + `npm run lint` 추가(선택) |

## 3. 테스트 커버리지 공백 및 확인 불가 항목

- 인증/인가(RBAC)·결제·주문·웹훅: 해당 도메인 없음 → 401/403·정합성 검증 N/A (읽기 전용 공개 API `/api/updates`, `/api/sources`).
- 5분 폴링 실패 상태·타임아웃(15s abort)·ETag 304 경로의 실제 네트워크 재현 — 라우트 인터셉션 도구 부재로 Unverified.
- KV 장애 시 로컬 JSON 폴백(`storage.ts:185-200`) 및 sync lock 경합(`storage.ts:222-244`)의 런타임 동작 — Unverified.
- 실기기(iOS/Android) E2E — Unverified(Step 2와 동일 사유).