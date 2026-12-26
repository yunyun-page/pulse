# 03f. Miniflux v2 — 현재 프로젝트 vs Miniflux 6축 심층 대조

- 저장소: https://github.com/miniflux/v2
- 라이선스: Apache-2.0
- 실측 메타데이터(GitHub MCP, 2026-12-26): stars 10,078 / forks 1,015 / open issues 294 / pushed 2026-12-26 / Go / homepage https://miniflux.app
- 1차 출처: `README.md`(main), 저장소 트리(`internal/*`), `internal/worker/pool.go`, `internal/worker/worker.go`, `internal/reader/processor/processor.go`, GitHub Issues `#1925, #4338, #770, #3289, #329, #1282, #3614, #140`.

---

## 1. 기능 완성도 및 엣지 케이스

### Miniflux 기능 (README 원문)
- **피드 형식**: RSS, Atom, JSON Feed. OPML import/export.
- **프라이버시/보안 처리**: "Removes pixel trackers and tracking parameters. Blocks external JavaScript." (README)
- **전문 수집/재작성**: "Fetches the full content of articles, with custom scraper and rewrite rules."
- **필터**: "Filters articles with regex rules."
- **UI/조작**: 키보드 단축키, 터치 제스처, 반응형 인터페이스, 모바일 앱 불필요.
- **통합/API**: "25+ integrations with third-party services, webhooks, and a REST API." Fever/Google Reader API 호환 모바일 앱 지원.
- **인증**: 비밀번호, 패스키, OAuth2, OpenID Connect, 리버스 프록시.
- **배포/규모**: 단일 Go 바이너리, PostgreSQL만 필요. 24개 언어.
- **내부 구조 파일 실측**: `internal/reader/` 아래 `atom, date, dublincore, encoding, fetcher, filter, googleplay, handler, icon, itunes, json, language, media, opml, parser, processor, rdf, readability, readingtime, rewrite, rss, sanitizer, scraper, subscription, urlcleaner, xml`; `internal/integration/` 아래 `apprise, archiveorg, betula, cubox, discord, espial, gotify, instapaper, karakeep, linkace, linkding, linktaco, linkwarden, matrixbot, notion, ntfy, nunuxkeeper, omnivore, pinboard, pushover, raindrop, readeck, readwise, rssbridge, shaarli, shiori, slack, telegrambot, wallabag, webhook` 등 29개 디렉토리(README "25+"보다 실측 다수).
- **기타 디렉토리**: `internal/api, cli, config, crypto, database, fever, googlereader, http, locale, mediaproxy, metric, model, oauth2, proxyrotator, storage, systemd, template, timezone, ui, urllib, validator, version, worker`.

### Pulse 대조
| 항목 | Miniflux | Pulse (현재) | 판정 |
| --- | --- | --- | --- |
| 소스 형식 | RSS/Atom/JSON Feed(사용자 구독) | RSS/Atom/OpenRouter JSON/HTML changelog/HN Algolia/HF papers(고정 카탈로그) | Pulse는 수집기 유형 다양, Miniflux는 사용자 구독 무제한 |
| 트래커 제거/추적 파라미터 | 명시적 기능(README) | 링크는 외부 원문 그대로, URL 정규화는 중복 제거용(`canonicalizeUrl`) | 차용 후보 |
| 전문 수집/재작성 | custom scraper + rewrite rules | RSS 본문 2,500자 절단(`collectors.ts:644`), Cursor HTML 2,200자 절단 | **격차**: 원문 보존 깊이 |
| regex 필터/재작성 | 사용자/피드별 block/keep 규칙(`processor.go` 실측: `BlockFilterEntryRules`, `KeepFilterEntryRules`, `filter.ParseRules`) | 고정 필터 9종(트랙/벤더/audience/importance/credibility/rumorType/prerelease/구독/검색어) | 사용자 규칙 필터 없음 |
| 통합 | 29개 통합+웹훅+REST API+Fever/GReader API | RSS 2종+JSON API(`/api/updates`, `/api/sources`) | **격차** |
| 인증 | 비밀번호/패스키/OAuth2/OIDC/리버스 프록시 | 인증 없음(공개 서비스) | 공개 서비스 특성상 불필요하나 운영 API 보호 없음 |
| 키보드/터치 | 단축키+터치 제스처 | 탭 Arrow 키+포커스 핸드오프 | 격차 |
| 다국어 | 24개 언어 | 영/한 2개 | 도메인상 2개 유지 타당 |

### 경쟁작의 미해결 공백(Gap)
- Miniflux는 **AI 요약/루머 신뢰도 평가/교차 출처 클러스터링/점수 기반 다이제스트**가 없다. 순수 리더이므로 Pulse의 "신호 평가" 레이어는 비교 우위.
- Miniflux 이슈 `#770`(2020-08-17, open, reactions 18): "Per feed retention policy" — 전역 `CLEANUP_ARCHIVE_READ_DAYS`만 있어 피드별 보존 기간 설정 불가. Pulse는 스토어 상한(official 150/rumor 100)으로 아카이브 자체가 없어 더 심각한 보존 공백.
- 이슈 `#329`(open, reactions 20): "Ad hoc starring articles" — 구독 외 URL 스타 기능 없음.
- 이슈 `#3289`: OpenRSS 피드 403 차단 — 외부 사이트 봇 차단 문제.
- 이슈 `#1925`(open, reactions 96): Pure-go SQLite 지원 요청 — 단일 바이너리 배포 철학과 CGo 의존성 갈등.

---

## 2. UX/UI 및 인터랙션 디자인

### Miniflux (README 실측)
- "minimalist and opinionated feed reader. It's simple, fast, lightweight" — 미니멀 단일 컬럼 리더.
- 키보드 단축키, 터치 제스처, 반응형, 모바일 앱 불필요.
- 스크린샷: `https://miniflux.app/screenshots.html` (README 링크). 상세 레이아웃/토큰은 사이트 접근 없이 `미확인`.
- 24개 언어 UI.

### Pulse 대조 및 차용 포인트
- Pulse는 카드형 피드 + 필터 도크 + 모달 + 배너 + 라이브 상태로 Miniflux보다 UI 표면이 넓다. 반면 Miniflux의 키보드 단축키/터치 제스처는 Pulse에 부족한 파워유저 UX다(Folo 분석과 동일 방향).
- **차용 포인트**:
  1. **키보드 단축키 세트**: `j/k` 이동, `o` 열기, `m` 읽음, `s` 스타, `/` 검색, `g` 트랙 전환 등. Pulse는 현재 트랙 탭 Arrow 키와 skip link만 존재.
  2. **추적 파라미터 제거 표시**: Miniflux처럼 원문 링크에서 추적 파라미터를 제거하고, 카드에 "정리된 링크" 정책을 명시.
  3. **사용자 규칙 필터**: Miniflux `filter.ParseRules`(block/keep 규칙)처럼 Pulse도 "이 키워드 포함/제외" 사용자 로컬 규칙(예: localStorage 규칙 → `/api/updates` 쿼리 `exclude=`/`include=`)을 제공하면 필터 9종 고정의 한계를 보완.
  4. **다크모드/테마**: Pulse 우위(시스템/라이트/다크 + FOUC 방지 스크립트).

---

## 3. 아키텍처 및 코드베이스 설계

### Miniflux 구조 (실측)
```
main.go
internal/
  api/            REST API
  cli/            CLI
  config/         설정
  crypto/
  database/       PostgreSQL
  fever/          Fever API
  googlereader/   Google Reader API
  http/           HTTP 클라이언트/서버
  integration/    29개 외부 통합(각 디렉토리 독립)
  locale/         24개 언어
  mediaproxy/     미디어 프록시
  metric/         메트릭
  model/          도메인 모델
  oauth2/         OAuth2/OIDC
  proxyrotator/   프록시 로테이터
  reader/         atom/rss/json/rdf 파서, fetcher, filter, processor, rewrite, sanitizer, scraper, urlcleaner, readability, readingtime ...
  storage/        저장소 계층
  template/       HTML 템플릿
  ui/             UI
  urllib/         HTTP 요청 빌더
  validator/      검증
  worker/         백그라운드 워커 풀
```
- **워커 풀**: `internal/worker/pool.go` 원문 — `Pool{queue chan model.Job, shutdown chan struct{}, shutdownOnce sync.Once, wg sync.WaitGroup}`, `NewPool(store, nbWorkers)`가 `nbWorkers`개 고루틴 생성, `Push`는 shutdown 시 job 폐기, `Shutdown`은 `close(p.shutdown)` 후 `wg.Wait()`. `worker.go`가 큐에서 job 처리.
- **수집 처리 파이프라인**: `internal/reader/processor/processor.go` — `ProcessFeedEntries(store, feed, userID, forceRefresh)`가 user/feed별 block/keep 필터 규칙 파싱(`filter.ParseRules`), `fetcher.NewRequestBuilder()`로 User-Agent/Cookie/타임아웃/프록시 로테이터/커스텀 프록시/TLS 오류 무시/HTTP2 비활성화 설정, URL 클리너·새니타이저·리라이트·리더빌리티·읽기 시간·프록시 로테이션 적용.
- **통합 플러그인 모델**: `internal/integration/<name>` 단위 패키지 + 공통 `integration.go` 인터페이스. 새 통합은 디렉토리 추가로 확장.
- **API 호환**: Google Reader API(최우선, README 표에서 "best") + Fever API(제한적)로 모바일/데스크톱 앱 생태계 확보.
- **로깅**: `log/slog` 구조화 로그(`processor.go` 실측).
- **단일 의존성**: "Single Go binary. Only PostgreSQL is required."(README)

### Pulse 대조 및 도입 가능 패턴
- Pulse `src/lib/sync.ts`는 노드 기반 CLI/Actions에서 실행되고, Worker는 읽기 전용이다. Miniflux식 **워커 풀 + job 큐**를 Cloudflare로 옮기면 Workers `Queues` + `Durable Objects`/Cron Trigger 구조가 된다. 현재는 GitHub Actions 크론 15분 로테이션(최대 60분 신선도)이므로:
  - **단기**: Actions `concurrency`(이미 적용) + 소스별 실행 시간/실패 로그를 KV에 기록.
  - **중기**: Cloudflare Workers Cron Trigger(또는 Queues consumer)로 소스 수집을 이전하되, LLM 키는 Secret으로 Worker에만 두고 수집은 Worker, LLM은 별도 경로 유지 — 단, Phase 1 README는 "Worker itself holds no LLM provider secrets"를 명시한 의도된 설계이므로, **수집만 Worker(Queues)로, LLM 평가는 Actions 유지**하는 하이브리드가 안전.
  - Workers 무료/유료 플랜 Cron 최소 간격·Queue 제약은 1차 문서 확인 필요(현재 `미확인`으로 표기).
- **통합 모듈 패턴**: Pulse는 알림/출력 통합이 없다. Miniflux `internal/integration/<name>`처럼 `src/lib/integrations/<name>.ts`(웹훅/이메일/Notion 등)로 확장 지점을 만드는 구조가 적합.
- **수집 파이프라인 분리**: Miniflux `reader/processor.go`처럼 Pulse `collectors.ts`를 `fetcher`(SSRF 안전 fetch)/`parser`(rss/atom/json/html/hn/hf)/`processor`(필터·정규화·해시)/`rewriter`로 파일 분리하면 테스트 커버리지와 가독성이 개선된다.
- **API 호환성**: Miniflux/FreshRSS처럼 Google Reader API를 지원하면 기존 RSS 리더 앱(Reeder, NetNewsWire 등)으로 Pulse 피드를 구독할 수 있다. 다만 Pulse는 이미 표준 RSS 2.0(`/ai/rss.xml`, `/compute/rss.xml`)을 제공하므로 우선순위는 낮다.

---

## 4. 성능 및 최적화

### Miniflux
- 단일 Go 바이너리 + PostgreSQL, 고루틴 워커 풀(`pool.go`), 구조화 로그(slog).
- 프록시 로테이터(`proxyrotator`)로 소스별 프록시 회전, 요청 빌더에서 타임아웃/User-Agent/Cookie 커스터마이즈(`processor.go`).
- `processor.go`에서 리더빌리티/읽기시간/새니타이저를 파이프라인 단계로 분리.
- 벤치마크 수치는 저장소 문서에 없음 → `미확인`.

### Pulse 대조
- Pulse `collectors.ts`는 `fetchText`에서 DNS lookup → 검증 → `undici` Agent 생성 → 응답 스트림 5MB 상한 → 리다이렉트 최대 5회, 소스별 10초 타임아웃(`collectors.ts:120-521`). Miniflux의 요청 빌더처럼 소스별 User-Agent/Cookie/프록시/TLS 옵션을 세분화하면 까다로운 소스(Cloudflare 봇 차단 등) 대응력이 올라간다.
- **차용 포인트**:
  1. **소스별 fetch 옵션 모델**: `SourceConfig`(`src/lib/types.ts:72-85`)에 `headers?`, `timeoutMs?`, `proxyUrl?` 선택 필드 추가 — 특정 소스 403/429 대응.
  2. **프록시 로테이션**: 여러 소스가 동일 IP(Actions 러너)에서 차단될 경우 대비. 무료/저비용 유지 관점에서 우선순위 낮음.
  3. **메트릭**: Miniflux `internal/metric`처럼 소스별 수집 성공/실패/소요시간을 `syncLogs`에 추가(현재 `SyncSourceReport`는 `fetchedCount/newCount/status/error`만 있고 duration 없음, `types.ts:160-171`). Analytics Engine/Logpush로 대시보드 구성 가능.
  4. **전문 보존 상한 상향**: Pulse는 RSS 본문을 2,500자 절단한다(`collectors.ts:630, 644`). Miniflux처럼 원문 HTML을 R2에 저장하고 요약/표시는 파생하는 구조면 아카이브+검색 품질이 올라간다(비용 트레이드오프 → R2는 저렴).

---

## 5. 안정성, 보안 및 운영성

### Miniflux
- Apache-2.0 라이선스.
- 보안/프라이버시 기능: 픽셀 트래커/추적 파라미터 제거, 외부 JS 차단, 미디어 프록시(`mediaproxy/`), sanitizer, OAuth2/OIDC/패스키/리버스 프록시 인증, `validator/`.
- 운영: PostgreSQL 전용, Docker/바이너리 배포, `Makefile`, `.github` CI, `.golangci.yml`, `SECURITY.md`, `CONTRIBUTING.md`.
- 테스트: `*_test.go` 다수(예: `pool_test.go`, `integration_test.go`), `internal/reader/*` 패키지별 테스트 구조.
- 이슈: open 294개(실측) — 다수 장기 기능 요청(Pure-go SQLite #1925 반응 96, per-feed retention #770 반응 18, ad hoc starring #329 반응 20).
- 최근 회귀: 이슈 `#4338`(2026-05-16, 2.3.0 업그레이드 후 CORS/Sec-Fetch-Site 로그인 오류, reactions 39), `#3614`(PWA Android 로그아웃 반복).
- `#1282`: 일부 피드 타임아웃, `#140`: Tumblr 피드 구독 실패, `#3289`: OpenRSS 403.

### Pulse 대조
| 항목 | Miniflux | Pulse |
| --- | --- | --- |
| 라이선스 | Apache-2.0 | LICENSE 없음 |
| 인증 | 패스키/OAuth2/OIDC/리버스 프록시 | 없음(공개) |
| 보안 미들웨어 | sanitizer, mediaproxy, validator, tracker 제거 | CSP nonce, HSTS, COOP, Permissions-Policy, SSRF 방어 |
| 테스트 | Go 패키지별 테스트 다수 | tsx 40파일, E2E 없음 |
| 관측성 | slog, metric 패키지 | syncLogs + `/api/sources`, 클라이언트 분석만 |

- **차용 포인트**:
  1. **URL 새니타이징/트래커 제거**를 수집 단계에 적용(원문 링크는 유지하되 표시 링크에서 추적 파라미터 제거 정책 문서화).
  2. **입력 검증 강화**: Miniflux `internal/validator`처럼 API 쿼리/소스 설정 검증을 한 모듈로 모으고 테스트. Pulse는 `parseUpdatesApiQuery`/`parseFeedFilters`가 이미 검증 역할.
  3. **릴리즈 회귀 방지**: Miniflux #4338(업그레이드 후 로그인 불가)처럼 배포 후 치명 회귀가 발생할 수 있으므로, CANARY/버전별 `/api/health`와 E2E 스모크(로그인 없이 SSR 200 + `/api/updates` 200 + CSP nonce 존재)를 배포 워크플로에 추가.
  4. **장기 기능 요청 큐레이션**: Miniflux 이슈 반응 수가 기능 우선순위의 좋은 지표. Pulse도 공개 로드맵/투표 이슈 템플릿을 두면 커뮤니티 수요를 정량화 가능.

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### GitHub Issues 실측 (2026-12-26)
| 이슈 | 제목/요약 | 상태 | 코멘트 | 반응 | 생성일 |
| --- | --- | --- | ---: | ---: | --- |
| #1925 | Pure-go Sqlite (CGo 의존 제거 요청) | open | 46 | 96 | 2023-06-16 |
| #4338 | 2.3.0 로그인 시 cross-origin 오류(Sec-Fetch-Site) | closed | 33 | 39 | 2026-05-16 |
| #770 | Per feed retention policy | open | 21 | 18 | 2020-08-17 |
| #3289 | openrss.org 피드 403 차단 | closed | 19 | 5 | 2025-04-11 |
| #329 | Ad hoc starring articles | open | 18 | 20 | 2019-01-29 |
| #1282 | "This website is temporarily unreachable" 일부 피드 타임아웃 | closed | 17 | 1 | 2021-11-23 |
| #3614 | Android PWA에서 로그아웃 반복 | closed | 17 | 4 | 2025-08-03 |
| #140 | Tumblr RSS "Unable to find any subscription" | closed | 16 | 0 | 2018-05-28 |

### 핵심 칭찬 포인트 (README/이슈 기반)
1. **미니멀·경량**: 단일 Go 바이너리 + PostgreSQL, "simple, fast, lightweight and easy to install".
2. **프라이버시 중심**: 픽셀 트래커/추적 파라미터 제거, 외부 JS 차단, 미디어 프록시.
3. **강력한 필터/재작성**: regex 규칙, custom scraper/rewrite rules.
4. **통합 생태계**: 29개 통합 디렉토리 + 웹훅 + REST API + Google Reader/Fever API.
5. **인증 유연성**: 패스키/OAuth2/OIDC/리버스 프록시.
6. **커뮤니티 요청 반응**: #1925에 96 reactions 등 활발한 기능 논의.

### 최악의 불만 Top 5 (실측 이슈 기반)
1. **로그인/CORS 회귀**: #4338(reactions 39) 2.3.0 업그레이드 후 로그인 불가, #3614 PWA 로그아웃 반복.
2. **장기 미해결 기능 요청**: #1925 Pure-go SQLite(3년+ open, reactions 96), #770 피드별 보존 정책(6년+ open), #329 ad hoc starring(7년+ open).
3. **외부 사이트 차단/피드 호환 실패**: #3289 OpenRSS 403, #140 Tumblr 구독 실패, #1282 타임아웃.
4. **문서/번역 불일치**: README는 25+ 통합이라 하나 실제 디렉토리는 29개 — 사소하지만 문서 신선도 이슈.
5. **CGo 의존성으로 배포 단순성 제약**: #1925 논의 — 단일 바이너리 철학과 SQLite 드라이버 제약 충돌.

### 대안 이동 계기
- 업그레이드 후 로그인 불가 같은 회귀는 셀프호스팅 사용자를 즉시 다른 리더로 이동시킨다. Pulse는 배포 자동화(`deploy.yml`)가 있으므로 **배포 후 스모크 테스트 실패 시 롤백** 규칙이 필요하다.

---

## 7. Pulse 적용 시사점 요약
1. **키보드 단축키/제스처**와 **사용자 로컬 필터 규칙(include/exclude)** 도입.
2. **수집 파이프라인(fetch/parse/process/rewrite) 모듈화** 및 소스별 fetch 옵션(헤더/타임아웃).
3. **수집 소요시간 메트릭**을 `SyncSourceReport`에 추가, 관측성 강화.
4. **원문 HTML R2 보관 + 요약 파생** 하이브리드로 보존 깊이 확보.
5. **통합 모듈 패턴**(`integrations/<name>`) 도입.
6. **배포 후 스모크 테스트/롤백** 및 E2E 도입.
7. **라이선스(Apache-2.0 패턴 참고, 코드 복사 아님)** 및 자체 라이선스 명시.
