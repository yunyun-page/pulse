# 03d. Folo (RSSNext/Folo) — 현재 프로젝트 vs Folo 6축 심층 대조

- 저장소: https://github.com/RSSNext/Folo
- 라이선스: AGPL-3.0 (README: "GNU Affero General Public License version 3 with the addition of the following special exception: All content in the `icons/mgc` directory is copyrighted by https://mgc.mingcute.com and cannot be redistributed.")
- 실측 메타데이터(GitHub MCP, 2026-12-26): stars 39,572 / forks 2,172 / open issues 118 / created 2024-04-08 / pushed 2026-12-25 / TypeScript / homepage https://app.folo.is
- 1차 출처: `README.md`(dev 브랜치), 저장소 트리(`apps/{cli,desktop,landing,mobile,ota,ssr}`, `packages/{configs,internal,readability}`, `api/`, `plugins/`, `locales/`), `package.json`, `apps/ssr/package.json`, GitHub Issues `#2473, #1096, #4651, #4646, #3731, #1512, #1772, #4126`.

---

## 1. 기능 완성도 및 엣지 케이스

### Folo 기능 (1차 확인)
- **AI RSS 리더**: README — "Follow blogs, news sites, newsletters, podcasts, video channels and social feeds in one place, ask AI about what you read, get a digest of your day, and let summaries and translations do the heavy lifting."
- **Folo AI**: 기사/피드/폴더/전체 구독 대상 질의, 모델 선택 또는 자체 API 키(BYOK), MCP 서비스 연결로 외부 도구 통합.
- **Timeline Summary**: "Turn hundreds of new entries into one quick digest of what matters."
- **AI 번역/요약**: 영어·중국어·일본어·프랑스어 병렬 번역, 기사 요약 온디맨드/자동.
- **AI Tasks**: 일간/주간 브리핑을 예약 생성해 chat/email로 배달.
- **Every Format**: 기사/소셜 포스트/이미지/비디오/팟캐스트별 레이아웃 + TTS(자연 음성 낭독).
- **Integrations**: Obsidian, Readwise, Instapaper, Zotero, Cubox, Outline, Readeck, Eagle로 전송. **Actions**: 사용자 규칙으로 새 엔트리 필터/스타/재작성/알림/요약.
- **구독/동기화**: RSS/Atom/JSON 피드 + RSSHub 라우트, OPML import/export, 뉴스레터 전용 이메일 인박스, 커스터마이징 키보드 단축키/커맨드 메뉴, 테마/읽기 폰트/커스텀 CSS/코드 하이라이트, Spotlight 키워드 강조. 브라우저+iOS+Android+macOS+Windows+Linux에서 구독/읽음/스타 동기화.
- **플랫폼**: `apps/` 실측 `cli, desktop, landing, mobile, ota, ssr`. 데스크톱은 Electron(`apps/desktop/electron.vite.config.ts`, `forge.config.cts`), SSR/웹은 Fastify+SSR(`apps/ssr/package.json` deps: `fastify 5.12.5`, `@fastify/middie`, `@tanstack/react-query`, `jotai`, `i18next`, `motion`, `@sentry/react`), Cloudflare Worker 빌드 스크립트(`build:worker`, `wrangler.config.ts`/`wrangler.jsonc`), OTA 앱(`apps/ota`).
- **모노레포**: pnpm workspace + turbo(`package.json`: `@follow/monorepo`, `pnpm@12.5.1`, `turbo.json`), `packages/internal`에 `atoms, database, hooks, models, store, tracker, types, utils` 등 실측.

### Pulse 대조
| 항목 | Folo | Pulse (현재) | 판정 |
| --- | --- | --- | --- |
| 목적 | 범용 AI RSS 리더(사용자 구독 중심) | AI·컴퓨팅 릴리즈/루머 전문 큐레이티드 피드 | 도메인 특화도 Pulse 우위 |
| 구독/동기화 | OPML, 계정 기반 구독·읽음·스타 크로스 디바이스 동기화 | 소스 카탈로그 고정(44개), pinned vendor만 localStorage | **격차**: 사용자 정의 소스/읽음 상태 동기화 없음 |
| AI 요약/번역 | 기사 단위 온디맨드/자동 + Timeline Summary + AI Tasks | 루머 배치 평가 + 신규 항목 한국어 번역(동기화당 상한) | Pulse는 루머 신뢰도 구조화 우위, Folo는 사용자 제어/즉시성 우위 |
| 알림/브리핑 | AI Tasks → chat/email 예약 배달 | 없음(RSS 피드만) | **격차** |
| 통합 | 8개 노트/읽기 서비스 연동, Actions 규칙 | 없음 | 차별 기회 |
| 키보드/커맨드 | 커스터마이징 단축키 + 커맨드 메뉴 | 트랙 탭 Arrow 키, skip link, 모달 포커스 트랩 | Folo가 커맨드 팔레트 UX 선도 |
| 형식 지원 | 기사/소셜/이미지/비디오/팟캐스트/TTS | 텍스트 카드(공식/루머) | 도메인상 텍스트 집중은 타당 |
| 가격/수익 | 오픈소스, 광고 없음, 유료 플랜 존재(이슈 #4646에서 "free version subscription limit 150" 언급) | 없음 | 참고 |

### 경쟁작의 미해결 공백(Gap)
- Folo 이슈 `#4646`(2025-11-01, closed, comments 30): "免费版订阅源是150个，但是我目前的订阅源共63个，订阅新的频道会显示需要升级" — 무료 플랜 구독 제한과 실제 카운트 불일치 혼란.
- 이슈 `#4651`(2025-11-03, closed, comments 35, reactions 8): "新版交互阅读效率非常低，有个详情的全屏模式+切换动画... 希望可以有一键回到老版本交互... 三栏式布局" — **UI 개편 이후 읽기 효율 저하 불만**.
- Folo는 범용 리더이므로 **AI/컴퓨팅 릴리즈 버전 단위 추적, 루머 신뢰도/근거 구조화, 공식/루머 트랙 분리**는 제공하지 않는다. Pulse의 도메인 자산이 방어선.

---

## 2. UX/UI 및 인터랙션 디자인

### Folo (1차 확인)
- README Features: "Customizable keyboard shortcuts and a command menu", 테마/읽기 폰트/커스텀 CSS/코드 하이라이트, Spotlight 키워드 강조, 포맷별 레이아웃, TTS.
- 멀티플랫폼 동일 타임라인(웹/데스크톱/모바일), "picks up where you left off" 동기화.
- Timeline Summary로 대량 엔트리를 하루 다이제스트로 압축.
- 통합/액션을 설정 화면에서 구성(Obsidian 등 8종, Actions 규칙).
- 이슈 `#4651` 반대 근거: 신규 UI의 풀스크린 상세 + 전환 애니메이션이 읽기 효율을 떨어뜨려 "3-column 레이아웃"을 원하는 사용자 불만(comments 35). 즉 **UI 개편이 기존 파워유저 워크플로를 깨는 리스크**를 실증.

### Pulse 대조 및 차용 포인트
- Pulse는 `FeedCards` 카드형 단일 컬럼 + 상단 sticky chrome + 필터 도크. Folo의 3-column/커맨드 팔레트/키보드 단축키는 Pulse의 "파워유저 탐색 속도" 격차를 메울 수 있다.
- **차용 포인트**:
  1. **커맨드 팔레트(Cmd/Ctrl+K)**: 트랙 전환, 벤더 점프, 필터 토글, 새로고침, 출처 모달 열기, 테마 전환을 키보드로 실행. `UpdateFeedClient.tsx`의 여러 핸들러를 액션 레지스트리로 묶어 구현 가능.
  2. **키보드 단축키**: `j/k` 카드 이동, `o/Enter` 원문 열기, `/` 검색 포커스, `1/2` official/rumor 전환, `r` 새로고침.
  3. **읽음 상태/북마크(로컬)**: Folo처럼 읽음/스타 상태를 저장(우선 localStorage, 추후 계정 동기화). Pulse 카드에는 현재 읽음/스타 개념이 없다.
  4. **키워드 Spotlight**: 검색어뿐 아니라 고정 키워드(예: "Claude", "H200") 하이라이트.
  5. **읽기 밀도 프리셋**: 카드형 vs 컴팩트 리스트 뷰 전환(이슈 #4651의 교훈: 기존 뷰를 제거하지 말고 선택지로 제공).
- **주의(안티패턴 회피)**: Folo `#4651`처럼 기존 레이아웃을 전면 교체하고 애니메이션을 강제하면 파워유저가 이탈한다. Pulse는 현재 sticky chrome/카드 구조를 유지하고 선택형 뷰(컴팩트/River)를 추가하는 방식이 안전하다.

---

## 3. 아키텍처 및 코드베이스 설계

### Folo 구조 (실측)
```
apps/
  desktop/   Electron 앱(electron.vite.config.ts, forge.config.cts, layer/, plugins/, e2e/)
  mobile/    모바일 앱
  ssr/       Fastify 기반 SSR/웹 (fastify 5.12.5, @fastify/middie, request-context, tanstack react-query, jotai, i18next, motion, sentry)
  landing/   랜딩
  cli/       CLI
  ota/       OTA 업데이트 서버
api/         백엔드 API (별도 워크스페이스)
packages/
  internal/  atoms, components, constants, database, hooks, logger, models, shared, store, tracker, types, utils
  configs/   설정 공유
  readability/ 본문 추출
plugins/     플러그인
locales/     다국어
```
- 클라이언트 상태: `@tanstack/react-query`(서버 상태) + `jotai`(원자 상태) + `packages/internal/store`.
- 관측성: `@sentry/react`, `@follow/tracker`.
- 빌드: turbo + pnpm workspace, Electron Vite, Cloudflare Worker 빌드(`build:worker`)와 Vercel 빌드(`vercel.json`) 병행.
- 보안/서명: README "Windows uses SignPath.io code signing... macOS/iOS notarized... GitHub artifact attestations로 출시 파일 검증".
- 테스트: `vitest.workspace.ts`, `apps/desktop/e2e/` 존재(실측 트리), `pnpm --recursive run test`.

### Pulse 대조 및 도입 가능 패턴
- Pulse는 단일 Next.js 앱 + `src/lib`/`src/components`/`src/hooks` 모놀리식 구조. Folo의 모노레포는 과하지만 **`packages/internal`처럼 공유 도메인 패키지 분리**(types/models/utils/atoms)는 Pulse의 `src/lib` 비대화를 완화하는 참고가 된다.
- **상태 관리 분리**: Pulse는 `UpdateFeedClient.tsx`(1,169줄)에 필터·폴링·테마·모달·포커스·알림 상태가 모두 모여 있다. Folo의 react-query(서버 상태)/jotai(UI 상태) 분리처럼, Pulse도 (a) 서버 페치/캐시 훅(`useFeedPolling` 확장), (b) 필터 URL 상태(`useFeedFilters`), (c) UI 상태(테마/모달/배너)로 커스텀 훅 분리를 강화하면 테스트 가능성이 높아진다.
- **다국어**: Folo는 `locales/` + `i18next`. Pulse는 `en.ts` 소스 + `ko.ts` 타입 검증으로 컴파일 타임 안전성 우위. Folo식 번역 워크플로(별도 리소스 JSON, 기여자 번역)는 오픈소스 기여 확대 시 참고.
- **플러그인/통합**: Folo `plugins/`, `Actions` 규칙, 8개 통합. Pulse는 `src/lib/collectors.ts`의 `SourceType` switch가 확장 지점이므로, Folo처럼 **사용자 정의 액션/출력 규칙**(웹훅, 노션/옵시디언 저장)을 별도 모듈로 분리 가능.
- **캐시/백엔드**: Folo는 `api/` 별도 백엔드+DB 전제. Pulse는 KV 단일 스토어로 단순하지만 확장 한계(Phase 1) — Folo의 D1/Postgres 수준까지 갈 필요는 없고, KV + R2 아카이브/D1 인덱스 하이브리드가 현실적.

---

## 4. 성능 및 최적화

### Folo
- SSR 앱은 Fastify + TanStack Query + Jotai, Electron/모바일은 네이티브/웹 공통 패키지. 번들 크기/로딩 수치는 저장소에 공개되지 않음 → `미확인`.
- 다수 통합/플러그인/AI 기능을 포함해 기능 대비 초기 로드가 무거울 수 있으나 측정 근거 없음 → `미확인`.
- `readability` 패키지로 본문 추출, AI 요약/번역은 온디맨드/자동 선택.

### Pulse 대조
- Pulse 실측 빌드: `dist/client` 1,046,617 bytes, 최대 JS 청크 218,755 bytes. Folo 대비 앱 규모가 작아 번들은 상대적으로 가볍다.
- **차용 포인트**:
  1. **React Query류 캐시 계층**: 현재 `cacheRef` Map(`UpdateFeedClient.tsx:217`)과 수동 캐시 버전(`cacheVersionRef`) 관리를 TanStack Query 스타일 키 기반 캐시로 일반화하면 필터 전환/재검증/에러 재시도 로직이 단순해진다(단, 번들 크기 증가 ~10-15KB gzip 추정 → 도입 전 측정 필요, 수치는 `미확인`).
  2. **온디맨드 요약/번역**: Folo처럼 카드에서 "요약 보기/번역 보기" 요청 시 지연 로드(현재는 동기화 시 일괄 번역). 무료 쿼터 보호와 UX 즉시성 트레이드오프 → 서버 API `/api/translate`(온디맨드, KV 캐시)로 분리 가능.
  3. **코드 스플리팅**: `SourcesModal`만 dynamic import 중. Folo처럼 커맨드 팔레트/통합 설정/다이제스트 뷰는 지연 로드 청크로 분리.

---

## 5. 안정성, 보안 및 운영성

### Folo
- 라이선스 AGPL-3.0(+`icons/mgc` 예외). 코드 서명(SignPath), Apple notarization, GitHub artifact attestations.
- 테스트: vitest workspace + desktop e2e 존재(실측). 이슈 118개 open(실측).
- 보안 정책 `SECURITY.md`, 행동 강령 `CODE_OF_CONDUCT.md`.
- 사용자 데이터: 계정 기반 구독/읽음 동기화 → 서버 저장(백엔드 `api/`). 개인정보/계정 이슈 사례: 이슈 `#2473` "You have to log in again every time you log in"(Windows 0.3.0-beta.0, comments 56), `#3731` "重置密码、修改邮件均收不到验证码"(comments 28), `#4126` "Show someone else's username"(프라이버시/표시 버그, comments 24), `#1772` "The Chinese language pack cannot be loaded"(comments 25).

### Pulse 대조
| 항목 | Folo | Pulse |
| --- | --- | --- |
| 라이선스 | AGPL-3.0 | LICENSE 없음 |
| 인증/계정 | 계정 필수(동기화), OAuth/이메일 | 없음(무상태) |
| 개인정보 리스크 | 계정/동기화 관련 버그 다수 이슈 | localStorage만 사용, 서버 저장 없음 |
| 테스트 | vitest + e2e | 40개 단위/컴포넌트 테스트, E2E 없음 |
| 서명/공급망 | 코드 서명+attestation | 미적용 |

- **차용 포인트**:
  1. **E2E 테스트**: Folo `apps/desktop/e2e`처럼 Pulse도 Playwright 등 실제 브라우저 E2E(필터 URL 상태, 키보드 트랙 전환, 스크롤 chrome, 모달 포커스 트랩)를 추가해야 가짜 DOM 하네스(`tests/domHarness.ts`)의 한계를 보완.
  2. **관측성**: Folo `@sentry/react`+tracker. Pulse는 서버 `syncLogs`만 있고 클라이언트 에러/성능 계측이 없다 → Cloudflare Web Analytics(이미 beacon 스크립트가 `pulse.yunyun.page` HTML에 포함됨, 2026-12-26 실측) 외에 에러 리포팅 경량 도입 검토.
  3. **계정 도입 시 프라이버시**: Folo의 로그인/비밀번호/타인 계정 노출 이슈는 Pulse가 계정 기능을 추가할 때 반드시 OAuth 단일화·이메일 인증·세션 만료 정책을 먼저 설계해야 함을 시사.

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### GitHub Issues 실측 (댓글 수 기준 상위, 2026-12-26)
| 이슈 | 제목 | 상태 | 코멘트 | 반응 | 생성일 |
| --- | --- | --- | ---: | ---: | --- |
| #2473 | You have to log in again every time you log in | closed | 56 | 4 | 2025-01-06 |
| #1096 | Hope to add an option of "Save to SiYuan" in the integration module | closed | 42 | 1 | 2024-10-24 |
| #4651 | The new version of UI and interaction are very unfamiliar | closed | 35 | 8 | 2025-11-03 |
| #4646 | Subscription limit | closed | 30 | 2 | 2025-11-01 |
| #3731 | 重置密码、修改邮件均收不到验证码 | closed | 28 | 0 | 2025-05-15 |
| #1512 | v0.2.0-beta.0 Sidebar bug (drag vs multi-select) | closed | 26 | 0 | 2024-11-08 |
| #1772 | The Chinese language pack cannot be loaded | closed | 25 | 0 | 2024-11-24 |
| #4126 | Show someone else's username | closed | 24 | 0 | 2025-07-10 |

### 핵심 칭찬 포인트 (README/기능 기반)
1. **올인원 수집**: RSS/Atom/JSON/뉴스레터/팟캐스트/소셜 + RSSHub 라우트를 한 타임라인에.
2. **AI 번역/요약/Timeline Summary**: 읽기 부담을 줄이는 즉시 가치.
3. **크로스 플랫폼 동기화**: 웹/iOS/Android/데스크톱에서 읽음/스타 동기화.
4. **통합/Actions**: Obsidian/Readwise 등으로 연결, 사용자 규칙으로 자동화.
5. **커스터마이즈**: 단축키/커맨드 메뉴/테마/폰트/커스텀 CSS/TTS.
6. **오픈소스·광고 없음**, App Store "Top 1 News App"(README 배지).

### 최악의 불만 Top 5 (실측 이슈 기반)
1. **로그인/세션 불안정**: #2473 매번 재로그인(코멘트 56), #3731 비밀번호 재설정/이메일 인증 메일 미수신(28).
2. **UI 개편으로 읽기 효율 저하**: #4651 풀스크린 상세+전환 애니메이션 불만, 3-column 복원 요청(반응 8).
3. **무료 플랜 제한/과금 혼란**: #4646 63개 구독인데 150개 제한 업그레이드 안내 오류(30).
4. **통합 기능 확장 요구 미충족**: #1096 SiYuan 저장 요청(42) — 통합 종류 편중.
5. **i18n/사이드바 인터랙션 버그**: #1772 중국어 언어팩 미로드(25), #1512 드래그 vs 다중선택 트리거 불명확(26).
- 추가: #4126 타인 사용자명 노출(24) — 계정 UI 프라이버시 결함.

### 대안 이동 계기
- 로그인/동기화 불안정과 UI 개편으로 인한 학습곡선은 파워유저 이탈의 직접 원인. Pulse는 계정이 없어 해당 리스크가 없지만, 레이아웃 변경 시 기존 사용자 설정(필터/핀/테마) 보존이 필수임을 보여준다.

---

## 7. Pulse 적용 시사점 요약
1. **커맨드 팔레트 + 키보드 단축키**를 통한 파워유저 탐색 속도 개선(선택형, 기존 레이아웃 유지).
2. **읽음/북마크 + 키워드 Spotlight**(localStorage 우선).
3. **온디맨드 번역/요약 API**(KV 캐시)로 무료 쿼터 보호와 즉시성 확보.
4. **상태 훅 분리 + 캐시 계층 정리**(React Query 스타일 키 캐시, 번들 측정 후 도입).
5. **실브라우저 E2E + 클라이언트 에러 관측성** 도입.
6. **액션/출력 통합**(웹훅/저장소)은 소규모부터(예: 웹훅 1종) 시작.
7. **UI 개편 원칙**: 기존 뷰 제거 금지, 선택형 프리셋으로 추가(Folo #4651 교훈).
