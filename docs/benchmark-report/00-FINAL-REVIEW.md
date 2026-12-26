# 00. FINAL REVIEW — Pulse 벤치마킹 종합 검토물 및 고도화 청사진

- 작성일: 2026-12-26
- 기준 커밋: `9fb07ea` (`main`)
- 근거 문서: `01-as-is-baseline.md`, `02-discovery-and-selection.md`, `03-deep-dive-analysis.md` + `03a`~`03i`
- 조사 방법: 현재 코드베이스 정적 전수 분석 + GitHub MCP(저장소/이슈 메타데이터 2026-12-26 조회) + GitHub 원문 파일(README/소스) + HN Algolia API(1차 사용자 담론) + TechCrunch/The Verge/Google 공식 블로그/Techmeme 원문 + 라이브 `pulse.yunyun.page/ai` HTML 실측.
- 확인 불가 항목은 본문에 `미확인`으로 명시(추측으로 채우지 않음).

---

## 1. Executive Summary & 자동 결정 내역

### 1.1 현 위치 (객관적 평가)
Pulse는 AI·컴퓨팅 **릴리즈(버전/가격/모델)와 루머 신호를 분리해 자동 수집·평가·표시하는 도메인 특화 신호 피드**다. 벤치마크 대상 9개 그룹 중 어느 것도 "공식 릴리즈 Atom + OpenRouter 모델 가격/컨텍스트 + LLM 루머 신뢰도(credibility/evidenceBasis/caveat) + 교차 출처 병합"을 동시에 제공하지 않는다. 따라서 **도메인 모델과 데이터 수집·평가 파이프라인은 시장에서 드문 자산**이다.

반면 **소비·전달·확장 계층**은 경쟁자 대비 뚜렷하게 얇다:
- 소비자 접점: 최신순 웹 피드 + RSS 2종뿐(알림/브리핑/아카이브/딥링크 없음).
- 확장 접점: 고정 44소스, `collectors.ts` 단일 1,137줄 파일, `sync.ts` 약 350줄 단일 함수, OpenAPI/MCP/플러그인 없음.
- 운영 접점: 소스별 실패는 `syncLogs`에 저장되나 사용자/운영자에게 충분히 노출되지 않고, 실브라우저 E2E/배포 스모크/클라이언트 에러 리포팅이 없다.
- 법적/거버넌스: 저장소 루트에 LICENSE/CONTRIBUTING이 없다(Phase 1 glob 실측).

### 1.2 가장 치명적인 격차 5가지
1. **알림·구독 전달 부재**
   - 근거: Pulse는 `/ai/rss.xml`, `/compute/rss.xml` 전체 피드만 제공. 벤치마크: changedetection.io Apprise 100+ 알림(README), Horizon Email/Webhook(Feishu/DingTalk/Slack/Discord)/WeChat/GitHub Pages(`src/services/` 실측), Folo AI Tasks(chat/email 예약 배달), AI Release Tracker 신규 릴리즈 알림(HN `46119003`).
   - 영향: 사용자가 Pulse를 재방문해야만 새 신호를 인지 → 재방문/리텐션 루프 부재.
2. **다이제스트(완료형 브리핑) 부재**
   - 근거: Pulse는 최신순 카드 스트림만 제공. 벤치마크: Horizon 프로필별 0~10 루브릭+임계값+토픽 중복 제거+카테고리 쿼터(`docs/scoring.md`, `src/processing/selection.py`, `filtering.py`), Techmeme 편집 서술형 헤드라인, HN 사용자 "~10 stories a day and you can be done"(HN `39906695`), AI Release Tracker 타임라인(HN `46119202` 스레드).
3. **아카이브·검색·딥링크 부재**
   - 근거: `src/lib/sync.ts:48-49` `MAX_OFFICIAL_ITEMS=150`, `MAX_RUMOR_ITEMS=100`으로 초과 항목 삭제, `src/lib/filter.ts:81-112` `buildSearchHaystack().includes(q)` 부분 문자열 검색, 항목 permalink 라우트 없음. 벤치마크: Techmeme Archives 스냅샷+River+Leaderboards, FreshRSS/Miniflux DB 장기 보존, AI Release Tracker `/benchmark/{slug}` 엔티티 페이지(HN `50914175`).
4. **수집·파이프라인 모놀리식 + 소스 확장 구조 부재**
   - 근거: `src/lib/collectors.ts` 1,137줄 `switch (source.type)`, `src/lib/sync.ts` `runSyncInternal` 약 350줄(수집·중복병합·LLM평가·업그레이드·번역·저장), `src/lib/sources.ts` 고정 44소스, 소스별 수집 주기/킬스위치/JS 렌더 대응 없음. 벤치마크: RSSHub 라우트 레지스트리+미들웨어(`lib/middleware/`, `lib/routes/`), Horizon `scrapers/`+`extractors/`+`processing/` 분리, Miniflux `internal/reader/{fetcher,parser,processor,rewrite}` 파이프라인+워커 풀(`internal/worker/pool.go`).
5. **API/통합/에이전트 표면 + 관측성·E2E 공백**
   - 근거: `/api/updates`·`/api/sources` JSON과 RSS만 존재, OpenAPI/MCP/웹훅/플러그인 없음, E2E는 `tests/domHarness.ts` 가짜 DOM 하네스뿐, `SyncSourceReport`(`src/lib/types.ts:160-171`)에 수집 소요시간 없음. 벤치마크: changedetection.io OpenAPI(`docs/api-spec.yaml`)+MCP+pluggy 플러그인 API(`plugin_api.py`)+Sentry/테스트 스크립트, Horizon MCP 서버(`src/mcp/`)+Agent Skill, Folo `@sentry/react`+`apps/desktop/e2e/`+vitest workspace, RSSHub Sentry/Honeybadger/trace 미들웨어+`vitest.workers.config.ts`.

### 1.3 가장 강력한 벤치마크 톱3
1. **Horizon (Thysrael/Horizon, MIT, 18.6k stars)**
   - 이유: Pulse의 가장 약한 두 축(다이제스트/쿼터/알림 배달, LLM 점수화/토픽 중복 제거/MCP)을 모두 검증된 코드로 제공. 2026-02 생성 후 2026-12 18.6k stars, 2026-12-26 push, open issues 3.
   - 차용: 프로필 루브릭·임계값·카테고리 쿼터, URL 추적 파라미터 정규화(`src/processing/deduplication.py`), 다채널 배달(`src/services/`), MCP/Agent Skill.
2. **changedetection.io (Apache-2.0, 36.7k stars)**
   - 이유: LLM 변경 요약/의도 기반 노이즈 억제, `(intent, diff)` 평가 캐시, BM25 입력 트리밍, Apprise 다채널 알림, OpenAPI/MCP/플러그인, SSRF 방어·비밀 마스킹 가드(`is_safe_url.py`, `restricted_address_guard.py`, `notification/masking.py`)가 Pulse의 수집·평가·알림 확장에 직접 대응.
   - 차용: LLM 평가 캐시 키·입력 트리밍, 알림 템플릿/마스킹, OpenAPI+플러그인, 운영 큐/워커 패턴(Workers Queues로 이식).
3. **Techmeme (상용, 2005~)**
   - 이유: "다출처 클러스터 + 편집 서술형 헤드라인 + 커뮤니티 반응(M/ X/Bluesky/Forums) + 과거 스냅샷 + River"라는 정보 구조의 업계 표준. HN `16055611`에서 사용자가 "Techmeme summary is anecdotally superior to the original article's title"로 핵심 가치를 증언.
   - 차용: 공식 릴리즈 맥락 헤드라인, 교차 출처 "More:" 접기, River 뷰, Archives 스냅샷, Leaderboards(소스 활동 지표).

> 차순위 참고: Folo(커맨드 팔레트/키보드 단축키, 읽음/스타, AI Tasks, AGPL 주의), Miniflux(워커 풀, regex 사용자 규칙, 29개 통합, 키보드/제스처, Apache-2.0), RSSHub(라우트 생태계, 캐시 claim 조정, 다중 런타임, AGPL 주의), FreshRSS(WebSub, 사용자 쿼리 재공유, GReader API, AGPL 주의), AI Release Tracker(모델 시리즈 타임라인·예측·벤치마크 페이지, 세부 `미확인`).

### 1.4 자동 결정 내역 (에이전트가 추천 값으로 자율 결정한 항목 및 근거)
| 결정 항목 | 선택한 값(Best Default) | 근거 |
| --- | --- | --- |
| 조사 기준 커밋/브랜치 | `main` `9fb07ea` | `origin/main`과 동기화 상태. 미커밋 `AGENTS.md`/`README.md`는 사용자 작업으로 간주해 읽기만 함 |
| 소스 수 기준 | 코드 실측 44개(AI 28 / HW 16) | `src/lib/sources.ts` 실측. README의 "28 Sources" 표기는 AI 도메인 수와 일치하나 전체와 불일치 → 리포트에 이슈로 기록 |
| 후보 발굴 수단 | GitHub MCP + 원문 README/소스 + HN Algolia + 언론 원문 | `websearch` 429, `api.github.com` 403, DuckDuckGo 캡차로 차단되어 접근 가능한 1차 소스로 한정 |
| 심층 분석 대상 수/구성 | 9개 그룹(상용 2 + OSS 6 + 실패·정체 사례군 1) | 카테고리 커버리지+이식성+검증 가능성. 제외 후보는 사유 표로 보존(`02-discovery-and-selection.md`) |
| 상용 서비스 중 사이트 접근 실패 시 처리 | `미확인` 표기 + HN 1차 스레드 근거만 사용 | `aireleasetracker.com` 429, `modeldrop.fyi` 전송 오류, NewsNow 저장소 메타데이터 MCP 실패 |
| 실패·정체 사례 범위 | 폐쇄 4(Artifact/Nuzzel/Google Reader/SmartNews) + OSS 3(NewsNow/hackernews-react-graphql/hnrss) | 각각 제품 정체성, 플랫폼 종속, 사용량 감소, 콘텐츠 품질, 전환기 기여 중단, 장기 정체 패턴을 대표 |
| 라이선스 처리 원칙 | AGPL(RSSHub/Folo/FreshRSS) 코드는 복사하지 않고 패턴만 차용. Apache/MIT도 동일 원칙 | 라이선스 전염/저작권 리스크 회피 |
| Pulse 번들 측정 기준 | `dist/client` 파일 크기 합계 1,046,617 bytes, 최대 JS 청크 218,755 bytes(비압축) | 기존 빌드 산출물 실측. gzip/브로틀리 수치는 `미확인`으로 명시 |
| 우선순위 프레임 | Track A(즉시·고임팩트, Breaking Change 없음) / Track B(차별화 기능) / Track C(구조 리팩토링) | 사용자 요구 형식. 각 항목에 출처·파일·구현·효과·리스크 명시 |
| To-Be 일정/노력 추정 | 별도 공수 추정은 하지 않음(데이터 부재) | 근거 없는 추정 금지 원칙. 대신 선행 조건/검증 방법 명시 |
| LLM 키 보안 가정 | "Worker에 LLM 키 미보유" 기존 설계(`README.md` 원문)를 유지 | 온디맨드 LLM 기능은 BYO 키/별도 경로/사전 생성 중 선택하도록 제안 |
| 용어/표기 | 파일명은 요청된 `00`~`03` 체계 유지, 하위 파일 `03a`~`03i` | 요청된 산출물 경로 준수 |

---

## 2. 종합 비교 매트릭스

> 모든 행의 첫 열은 `현재 프로젝트(Pulse)`. 가격은 공개 1차 자료 기준이며 `미확인`은 명시.

| 서비스/저장소 | 핵심 기능 | UX/디자인 | 아키텍처 | 성능 전략 | 라이선스/가격 | 핵심 강점 | 핵심 약점 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **현재 프로젝트: Pulse** | AI/컴퓨팅 44소스(공식 25/루머 19) 수집, 교차출처 URL+LLM 병합, 루머 LLM 평가(신뢰도/근거/반증), 한/영, AI/Compute, 벤더 허브, RSS 2종, 필터 9종+검색+폴링 | 카드형 단일 컬럼, sticky chrome, 다크/라이트/시스템, aria-live/포커스 핸드오프, 키보드 탭 전환, 테마 FOUC 방지. 키보드 단축키/팔레트/다이제스트/River 없음 | Next.js RSC(vinext)+Cloudflare Workers, KV JSON 스토어(250건 상한)+파일 폴백, GitHub Actions 15분 로테이션+KV REST, 수집기 5종, Gemini/OpenRouter/규칙 평가, 40개 테스트 | `dist/client` 1,046,617B(최대 JS 청크 218,755B), SSR 20건+ETag 304+`max-age=30, swr=120`, 5분 폴링, 배치 10건/동시성 3/입력 24k자, Gemini 무료 쿼터 KV 영속화, SSRF 방어+5MB/10초 상한 | LICENSE 없음(실측), 무료 공개 | 도메인 특화 루머 신뢰도 스키마, 이중 트랙, 무료 쿼터 방어, 보안/접근성 기본기, API 계약 테스트 | 알림/브리핑/아카이브/딥링크/검색부재, `collectors.ts` 1,137줄·`sync.ts` ~350줄·클라이언트 1,169줄 모놀리식, 고정 44소스, E2E/관측성 부재 |
| **Techmeme** | 다출처 스토리 클러스터(대표+More+X/Mastodon/Bluesky/Forums), 편집 헤드라인, River, Archives, Leaderboards, 이벤트, 뉴스레터, RSS | 고밀도 테이블형 단일 컬럼, 스토리 접기 구조, 모바일 페이지 별도, 테마/단축키 `미확인` | 비공개. 편집자+필터링/디스커버리 SW+크롤링의 3층(About 원문), 무편집 자매 사이트 병행 | 정적 HTML 경량, 스냅샷 날짜 재구성, 성능 수치 `미확인` | 독점, 스폰서 $7k~$21k/월·이벤트 $2.9k/월·데이터 판매(About) | 클러스터 정보 구조, 서술형 헤드라인 품질, 편집 신뢰도, 아카이브 | AI/컴퓨팅 버전 릴리즈 추적 없음, 루머 신뢰도 메타 없음, 편집 인력 의존, 모바일 가독성/편향 논란 통계 `미확인` |
| **AI Release Tracker** | AI 모델 릴리즈 타임라인, 예상 다음 릴리즈 날짜(이전 간격 평균), 신규 릴리즈 알림, 벤치마크 페이지(HN 근거) | "simple overview", "looks quite nice"(HN 1차), 엔티티 페이지 URL. 상세 UI `미확인` | 공개 저장소 없음 → `미확인`. 정적/준정적 데이터 사이트 추정 | `미확인`(사이트 429) | `미확인` | 모델 시리즈 타임라인+예측+벤치마크 페이지라는 니치 UX, 알림 | 커버리지 부족(Qwen/Gemma 요청), 초기 모델 정보 빈약(작성자 자인), 교차출처/신뢰도/컴퓨팅 HW 없음 |
| **Horizon** | 9종 소스(HN/Reddit/Telegram/X/GitHub/OpenBB/GDELT/Google News/RSS), 프로필 5종, 0~10 루브릭+임계값, 토픽 중복 제거, 카테고리 쿼터 다이제스트, Email/Webhook/WeChat/GitHub Pages/Markdown 배달, MCP/Agent Skill, `history_search`, `web_search` | 랭킹 데일리 브리핑 사이트(정적), 프로필별 그룹/쿼터, 대화형 CLI 위자드, 다국어(영/중), 웹 인터랙션/단축키는 해당 없음 | Python `scrapers/`→`extractors/`→`ai/`→`processing/`→`services/`→`storage/` 분리, `profiles/*` Markdown 설정, `src/mcp/` | 동시성 설정(`analysis_concurrency`, `enrichment_concurrency`), 입력 `analysis_max_chars`/샘플링, 점수→토픽중복→쿼터 순서, JSON 1회 복구, 지수 백오프 | MIT, 무료 | 프로필 편집 규칙, 쿼터 다이제스트, 다채널 배달, MCP/Agent Skill, 빠른 성장 | 실시간 웹 피드 UX 없음, 루머 신뢰도 스키마 없음, 초기 설정/API 키·Reddit 차단 불만(이슈 #42/#89/#98 등), 5,000+ 라이선스/면책 `미확인` |
| **Folo** | RSS/Atom/JSON/RSSHub 구독, OPML, AI 질의/번역/요약/Timeline Summary/AI Tasks(chat/email), Actions 규칙, Obsidian/Readwise 등 8개 통합, TTS, 포맷별 레이아웃, 크로스플랫폼 동기화 | 커스터마이즈 단축키+커맨드 메뉴, 테마/폰트/커스텀 CSS, Spotlight, 읽음/스타 동기화. UI 개편 후 읽기 효율 불만(#4651) | pnpm/turbo 모노레포: `apps/{desktop,mobile,ssr,landing,cli,ota}`, `packages/{internal,configs,readability}`, `api/`, Fastify+react-query+jotai+i18next+motion+Sentry | Electron/SSR/Worker 빌드 병행, TanStack Query 캐시, 본문 readability, 성능 수치 `미확인` | AGPL-3.0(+icons/mgc 예외), 무료+유료 플랜(구독 제한 이슈 #4646) | 올인원 수집+AI 요약/번역+예약 브리핑+통합+파워유저 UX | 로그인/세션 불안정(#2473 56코멘트), 계정 필수, UI 개편 리스크, 과금/제한 혼란, AGPL 코드 복사 제약 |
| **RSSHub** | 수백 사이트 라우트(5,000+ 인스턴스), RSSHub Radar, 파라미터 템플릿, 다중 런타임(Docker/CF Workers/Vercel/Railway/Fly/Heroku) | 최종 사용자 웹 UI 아님. 문서 사이트+라우트 파라미터+`RequestInProgressError`/`RSSHub-Cache-Status` 상태 | Hono 앱, `lib/routes/<namespace>` 레지스트리, `lib/middleware/*`(access-control, anti-hotlink, cache, parameter, trace, sentry 등), Node cluster | 캐시 키+제어 키 원자적 claim+6초×10회 재시도, cluster fork(`os.availableParallelism()`), tsdown 다중 타깃, vitest workers | AGPL-3.0, 무료/셀프호스팅 | 압도적 소스 커버리지, 라우트 확장 생태계, 캐시 조정, 다중 런타임 | 라우트 빈번한 파손(#11882/#16260/#14990/#12461), 큐레이션/신뢰도/요약 없음, 배포 실패(#14622), 핫링크/접근제어 운영 부담 |
| **Miniflux** | RSS/Atom/JSON Feed, OPML, 트래커 제거/외부 JS 차단, 전문 수집+scraper/rewrite, regex block/keep 필터, 29개 통합+웹훅+REST, GReader/Fever API, 패스키/OIDC/리버스 프록시, 24개 언어 | 미니멀 단일 컬럼, 키보드 단축키/터치 제스처, 반응형, 모바일 앱 불필요 | 단일 Go 바이너리+PostgreSQL, `internal/reader/*` 파이프라인, `internal/integration/<name>`, `internal/worker/pool.go` 워커 풀+slog, proxyrotator | 워커 풀, 프록시 로테이터, 요청 빌더(UA/Cookie/타임아웃/TLS/HTTP2), readability/readingtime, Go 바이너리 경량 | Apache-2.0, 무료/셀프호스팅 | 미니멀·프라이버시·필터 강력·통합 생태계·인증 유연 | AI 요약/클러스터링 없음, 장기 미해결 요청(#1925 반응 96, #770, #329), 로그인 CORS 회귀(#4338 반응 39), 봇 차단(#3289) |
| **FreshRSS** | RSS/Atom/JSON+XPath 웹 스크래핑, WebSub 푸시, 다중 사용자+익명 모드, 태그, 사용자 쿼리 재공유(HTML/RSS/OPML), 확장, GReader/Fever API, CLI, 24개 언어 | 웹 UI+익명 읽기, 다국어 24개, 모바일 일부 제한, 앱 호환 매트릭스 README 제공 | PHP Minz MVC: `app/Controllers`, `app/Models`(DAO+DB 방언), `app/Services/Export|Import`, `extensions/`, `cli/` | README: Raspberry Pi 1에서 150피드/22k기사 1초 미만 테스트. DB 인덱스/아카이브, WebSub로 폴링 절감. 대규모 MariaDB 504 이슈(#5707) | AGPL-3.0, 무료/셀프호스팅 | 클라이언트 앱 생태계(GReader API), WebSub, XPath 스크래핑, 재공유, 다국어 | DB 운영 부하, 이슈 717 open, 세션 버그(#2125), 외부 앱 설정 혼란(#2091/#328), AI/큐레이션 없음 |
| **changedetection.io** | URL 변경 감지, LLM intent 노이즈 억제+변경 요약, XPath/CSS/JSONPath/jq/regex/PDF/JSON API, Playwright/WebDriver Browser Steps/Visual Selector, 조건부 액션, 스케줄, Apprise 100+ 알림, REST/OpenAPI, MCP, Chrome 확장, 플러그인 | Watch 대시보드+diff 뷰+가격 그래프, Visual Selector, Browser Steps, Jinja2 알림 템플릿, LLM 전역/태그/watch intent | Flask+`changedetectionio/`: `content_fetchers/`, `diff/`, `llm/`(evaluator/prompt_builder/response_parser/bm25_trim/summary_jobs), `notification/`(Apprise+masking), `worker_pool.py`/`custom_queue.py`, pluggy `plugin_api.py`, 보안 가드(`is_safe_url.py`, `restricted_address_guard.py`, `login_throttle.py`) | 워커 풀/큐/스레드 감독, `(intent, diff)` 평가 캐시, BM25 입력 트리밍, 비동기 요약 잡, GC 정리 | Apache-2.0, 무료 OSS+`$8.99/월` SaaS | LLM intent/요약, 다채널 알림, 강력한 추출/브라우저 자동화, OpenAPI/MCP/플러그인, 보안 가드 | 빈 diff 오탐(#962 135코멘트), 파싱/인코딩 예외(#2312/#2318/#2486), 304/프록시 버그(#2053), RSS 회귀(#3053), 봇 차단(#2198), 도메인 클러스터링/신뢰도 없음 |
| **실패·정체 사례군** (Artifact, Nuzzel, Google Reader, SmartNews, NewsNow, hackernews-react-graphql, hnrss) | Artifact: 뉴스+AI 요약+소셜/디스커버리 → 종료·Yahoo 기술 인수. Nuzzel: Twitter 타임라인 큐레이션 → 종료. Google Reader: RSS 리더 → 2013 종료. SmartNews: 개인화 뉴스 앱 → MAU -30%. NewsNow: 실시간 핫뉴스 OSS → 기여 중단. HN 클론/hnrss → 수년 정체 | Artifact: 워크플로 위치 불명확. HN `39906695`: "완료형 뉴스(~10 stories/day)" 요구. Google Reader 종료 후 뉴스레터/ttrss 이탈. SmartNews: doomscrolling 비판 | Artifact: 분류/추천 신호가 핵심 자산으로 인수됨. Nuzzel: 플랫폼 API 종속. NewsNow: `shared/sources`+`server/sources`+D1+적응형 스크래핑. 정체 OSS: 단일 메인테이너/방향 상실 | NewsNow 30분 캐시+적응형 스크래핑(최소 2분). SmartNews AMP 경량 포맷. 정체 OSS: 의존성/API 변경 미대응 | Artifact/Nuzzel/Google Reader/SmartNews 독점·종료, NewsNow MIT, hackernews-react-graphql MIT, hnrss 라이선스 미표기 | 반면교사: 제품 정체성 집중, 데이터 Export(Google Takeout), 완료형 뉴스 수요 확인 | 제품 정체성 표류(Artifact), 플랫폼 종속(Nuzzel), 사용량 감소(Google Reader), 자극적 피드(SmartNews), 전환기 기여 중단(NewsNow), 장기 정체(OSS 2종) |

---

## 3. 차용할 베스트 프랙티스 vs 절대 피해야 할 안티패턴

### 3.1 차용할 베스트 프랙티스 (영역별 설계 원칙)
1. **정보 구조/콘텐츠**
   - 스토리 1개는 "대표 출처 1건 + 교차 출처 접기 목록(More: N)"으로 묶는다(Techmeme). Pulse `corroboratingSources`를 카드 내 접기 목록으로 노출.
   - 공식 릴리즈 카드도 "버전 문자열"이 아니라 **맥락 서술형 헤드라인 + 변경 요약**을 1줄 제공한다(Techmeme 편집 헤드라인, HN `16055611`).
   - 완료형 소비 경험("오늘의 신호 5~10건")을 스트림과 별도로 제공한다(Horizon 다이제스트, HN `39906695`).
2. **신뢰도/노이즈 제어**
   - 교차 출처 수/신뢰도/증거 유형을 구조화하고(이미 Pulse `RumorEvaluation`), "왜 숨겨졌는지"를 UI에 표시한다(changedetection intent 억제+Horizon 임계값).
   - URL 정규화는 fragment·기본 포트·추적 파라미터(`utm_*`, `fbclid`, `gclid`, `msclkid`, `ttclid`, `twclid` 등) 제거까지 명시한다(Horizon `deduplication.py`).
   - LLM 입력은 전체를 넣지 말고 예산/샘플링/키워드 트리밍한다(Horizon `analysis_max_chars`/샘플링, changedetection `bm25_trim.py`).
3. **LLM 운영**
   - 평가 결과 캐시 키를 `(프롬프트 버전, 모델, contentHash)`로 명시해 불필요한 재평가를 막는다(changedetection `(intent, diff)` 캐시).
   - 쿼터/폴백/킬스위치를 영속화한다(Pulse 기존 강점 유지 + changedetection `LLM_FEATURES_DISABLED`).
4. **전달/알림**
   - 다채널 전달은 Apprise/Adapters처럼 플러그인화하고, 알림 URL/토큰은 로그에서 마스킹한다(changedetection `notification/masking.py`, Miniflux `internal/integration/<name>`).
   - 개인화 RSS는 필터 파라미터를 지원한다(RSSHub `parameter.ts`, FreshRSS 사용자 쿼리 재공유).
5. **수집/파이프라인/성능**
   - 수집기·파서·처리·재작성 단계를 분리한다(Miniflux `internal/reader/*`, Horizon `scrapers`/`extractors`/`processing`).
   - 동시 수집은 원자적 조정/워커 풀로 제한한다(RSSHub `middleware/cache.ts` claim+재시도, Miniflux `worker/pool.go`).
   - 소스 업데이트 빈도에 따라 수집 주기를 적응적으로 조정한다(NewsNow README "Adaptive scraping interval (minimum 2 minutes)").
   - 엣지/서버 캐시 계층을 두고 ETag/304 계약을 엄격히 테스트한다(RSSHub 캐시, changedetection #2053 교훈).
6. **접근성/파워유저 UX**
   - 커맨드 팔레트+키보드 단축키+읽음/북마크/키워드 Spotlight를 제공한다(Folo, Miniflux).
   - 기존 레이아웃은 제거하지 말고 선택형 프리셋으로 추가한다(Folo #4651 교훈).
   - 접근성(aria-live polite/assertive 분리, 포커스 핸드오프, skip link)은 Pulse 현 수준을 유지·확장한다.
7. **거버넌스/문서/법적**
   - 라이선스(LICENSE), CONTRIBUTING, SECURITY, 이슈/PR 템플릿, OpenAPI 스펙, 제3자 라이선스 고지, AI/출처 면책을 둔다(changedetection `docs/api-spec.yaml`/`NOTICE`/면책, Horizon/Folo/RSSHub/Miniflux/FreshRSS).
   - 서비스 종료 시에도 데이터 Export를 제공한다(Google Takeout 교훈, FreshRSS Export/Import).
8. **테스트/관측성**
   - 실브라우저 E2E+Workers 런타임 테스트+배포 후 스모크+에러 리포팅을 갖춘다(Folo `e2e/`+Sentry, RSSHub `vitest.workers.config.ts`+Sentry/Honeybadger/trace, changedetection pytest 스크립트).
   - 소스별 수집 소요시간/성공률/실패 원인을 메트릭으로 남긴다(Miniflux `metric/`, Horizon 이슈 대응 사례).

### 3.2 절대 피해야 할 안티패턴
1. **제품 정체성 표류**: 뉴스 앱에 소셜/디스커버리/커뮤니티를 동시에 얹어 "무엇을 위한 앱인지" 불명확해짐(Artifact, TechCrunch 원문 "hadn't quite defined what it wanted to be"). → Pulse는 공식/루머 신호 평가에 집중.
2. **단일 외부 플랫폼 API 종속**: Twitter 인수로 Nuzzel이 소멸. → 소스별 fallback 경로/킬스위치.
3. **데이터 아카이브/내보내기 부재**: Google Reader는 Takeout을 제공했지만 Pulse는 250건 상한으로 삭제되고 Export가 없다. → 아카이브+Export.
4. **무한 스크롤·자극적 콘텐츠로 체류 시간만 추구**: SmartNews "doomscrolling" 비판·MAU -30%. → 완료형 브리핑+credibility/caveat 표시.
5. **차기 버전/리라이트를 이유로 기존 사용자·기여자 continuity 중단**: NewsNow README. → `/api/updates`/RSS 계약 유지+deprecation 정책.
6. **모놀리식 파일/오케스트레이션 방치**: `collectors.ts` 1,137줄, `sync.ts` 약 350줄, `UpdateFeedClient.tsx` 1,169줄은 변경 영향 범위와 테스트 부담이 크다. → 단계적 모듈화(Track C).
7. **가짜 DOM 하네스에만 의존한 테스트**: `tests/domHarness.ts`는 실제 브라우저 동작(스크롤, 포커스, 레이아웃)과 괴리 가능. → 실브라우저 E2E.
8. **프록시/캐시/조건부 요청 엣지 케이스 무시**: changedetection #2053(304+리버스 프록시 실패), #962(빈 diff). → 304/Vary/캐시 계약 테스트.
9. **사용자 설정/인증의 높은 진입 장벽**: Horizon #42(API 키 위치), Folo #2473(매번 로그인)·#3731(인증 메일 미수신). → 계정 도입 시 OAuth/세션 정책 선행, 설정 마법사/에러 진단.
10. **라이선스/면책/제3자 고지 누락**: Pulse는 LICENSE 파일 자체가 없다. → 배포 전 정책 정리. (AGPL 코드 직접 복사 금지)

---

## 4. 현재 코드베이스 적용 고도화 청사진 (To-Be Upgrade Plan)

> 각 항목 표기: **[벤치마크 출처 / 현재 문제점 및 실제 파일·모듈 경로 / 구체적 구현·리팩토링 방안 / 기대 효과 / 도입 리스크 및 Breaking Change 여부]**

### Track A — 즉시 투입·고임팩트 (기존 구조 유지, 체감 품질·성능·UX 즉시 개선)

#### A-1. 공식 릴리즈 "맥락 헤드라인" 합성
- **벤치마크 출처**: Techmeme About/홈페이지(편집자 서술형 헤드라인), HN `16055611`("Techmeme summary is anecdotally superior to the original article's title").
- **현재 문제점/경로**: `src/lib/summarizer.ts`의 `buildOfficialItem`이 GitHub Releases Atom 제목(예: `b13716`, `v0.40.26-rc1`)을 그대로 `title/headline`으로 저장. `data/store.json` 실측에서 llama.cpp 릴리즈 12건이 `b13716`~`b13709` 연속으로 노출되어 맥락 부재. 관련: `src/lib/releases.ts`, `src/components/FeedCards.tsx` `OfficialCard`.
- **구현 방안**:
  1. `src/lib/releases.ts`에 `buildOfficialHeadline(source, candidate)` 순수 함수 추가: 기존 `summary[0]`(변경 요약 첫 줄)와 릴리즈 버전/중요도를 조합해 "llama.cpp b13716 — SYCL short-row CONCAT 최적화" 형태 생성. 규칙 기반(LLM 비용 0)으로 시작.
  2. `buildOfficialItem`(`src/lib/summarizer.ts`)에서 `headline`만 합성하고 원문 `title`은 보존(검색/정렬/버전 표시 하위 호환).
  3. 중요도(`major`) 릴리즈에 한해 선택적으로 LLM 1줄 요약을 생성하도록 동일 배치 파이프라인에 옵션 추가(무료 쿼터 보호를 위해 런당 상한, 예: `MAX_HEADLINE_GENERATIONS_PER_SYNC`).
  4. `src/lib/releases.test.ts`에 버전 문자열/버전+요약/장문 요약 케이스 추가.
- **기대 효과**: 공식 피드 카드에서 변경 내용이 즉시 인지되어 체감 품질·체류 시간·스캔 속도 향상. Techmeme 대비 가장 즉각적인 격차 해소.
- **리스크/BC**: **Breaking Change 없음**(저장 스키마 동일, `headline` 필드 의미만 개선). 기존 `title` 검색 호환 유지. 일본어/한국어 번역 대상 문장이 길어질 수 있으므로 번역 입력 길이 상한 확인 필요.

#### A-2. 교차 출처 "More:" 접기 목록 + 카드 정보 밀도 개선
- **벤치마크 출처**: Techmeme 홈페이지(대표 1건 + "More:" 18개 링크 + 소셜 반응), Horizon `merge_cross_source_duplicates`/`merged_sources`.
- **현재 문제점/경로**: `src/components/FeedCards.tsx`는 `corroboratingSources`를 소수 링크로만 표시하고 접기/개수/출처별 제목 구조가 없다. `src/lib/projection.ts`는 2개 이상일 때만 `corroboratingSources`를 클라이언트에 포함(이는 유지).
- **구현 방안**:
  1. `FeedCards.tsx`에 `<details>` 기반 "추가 출처 N개" 접기 섹션 추가(출처명+제목+상대시각). 서버 컴포넌트가 아닌 클라이언트 카드이므로 상태 없이 native `<details>` 사용으로 접근성 확보.
  2. `OfficialCard`에 변경 요약 불릿 표시 개수 제한(예: 2개 + "더 보기") 옵션 추가.
  3. `FeedCards.test.ts`(DOM 하네스)에서 `details/summary` 및 링크 `rel="noopener noreferrer"` 검증.
- **기대 효과**: 중복 스토리 분산 노출 감소, 한 화면 스토리 밀도 향상, 교차 출처 신뢰도 시각화.
- **리스크/BC**: **Breaking Change 없음**(UI 추가). `<details>` 스타일이 Tailwind 토큰과 일관되도록 `border-line` 등 기존 토큰 사용.

#### A-3. `/api/updates`·`/api/sources` 엣지 캐시 + 304/프록시 계약 테스트
- **벤치마크 출처**: RSSHub `lib/middleware/cache.ts`(캐시 상태 헤더/요청 조정), changedetection.io 이슈 `#2053`(304 캐시 처리로 리버스 프록시 요청 실패) 교훈.
- **현재 문제점/경로**: `src/app/api/updates/route.ts`는 매 요청 `readStore`로 KV JSON을 읽고 `queryFeedUpdates` 선형 스캔 후 `Cache-Control: public, max-age=30, stale-while-revalidate=120` + ETag 반환. Cloudflare Cache API 계층 없음. `src/app/api/sources/route.ts`도 동일하게 KV 읽기. `src/lib/http.ts` `ifNoneMatchMatches`.
- **구현 방안**:
  1. `worker/index.ts` 또는 라우트에서 `caches.default`를 사용해 `/api/updates`·`/api/sources` GET 응답을 캐시 키(정규화된 쿼리+도메인+로케일+`buildId`)로 저장. `lastSyncedAt` 변경 시 ETag가 바뀌므로 자동 무효화에 가깝게 동작.
  2. `Vary` 헤더 검토(`Accept-Encoding`은 Cloudflare 처리, 필요 시 `Accept`), 304 응답에도 `Cache-Control`/`ETag` 일관 포함(현재 포함됨).
  3. `src/app/api/updates/route.test.ts`에 304+캐시 헤더 계약 테스트, Workers 런타임 테스트(vitest workers 또는 miniflare) 추가.
  4. KV 읽기 실패/빈 값 시 캐시 폴백(마지막 정상 스토어) 로직 검토.
- **기대 효과**: 반복 폴링/필터 전환 시 KV 읽기 및 JSON 파싱/필터 연산 감소, 응답 지연 개선.
- **리스크/BC**: API 응답 계약(JSON 구조/상태 코드)은 동일 → **Breaking Change 없음**. 단, 캐시된 304가 `Vary` 미스매치로 오작동하지 않도록 테스트 필수(changedetection #2053 교훈).

#### A-4. 수집기 소스별 fetch 옵션·동시성 제한·소요시간 메트릭
- **벤치마크 출처**: Miniflux `internal/reader/processor/processor.go`(요청 빌더 UA/Cookie/Timeout/Proxy/TLS/HTTP2, block/keep 필터), RSSHub `cache.ts`(동시 수집 조정), Miniflux `internal/metric`, NewsNow 적응형 스크래핑.
- **현재 문제점/경로**: `src/lib/types.ts` `SourceConfig`(72-85)에 headers/timeout/proxy 옵션 없음. `src/lib/sync.ts:182-189`가 도메인 모든 소스를 `Promise.allSettled`로 동시 실행. `SyncSourceReport`(`types.ts:160-171`)에 소요시간(duration) 없음. `src/lib/collectors.ts` `fetchText` 고정 10초 타임아웃/5MB 상한/UA 고정.
- **구현 방안**:
  1. `SourceConfig`에 선택 필드 `headers?`, `timeoutMs?`, `pollIntervalMinutes?` 추가(기본값 유지).
  2. `collectFromSource`/`fetchText`가 소스별 옵션을 받도록 시그니처 확장(기본값 폴백). 수집 동시성 제한(예: 도메인당 6개) 세마포어 유틸 추가.
  3. `SyncSourceReport`에 `durationMs?: number` 추가(기존 스토어와 하위 호환). `/api/sources` 및 `SourcesModal`에 평균 소요시간/연속 실패 표시.
  4. `scheduled-sync.yml`/`sync.ts`에서 `pollIntervalMinutes` 기준 대상 필터(예: 60분 주기 소스는 매시 정각 회차에만 수집). `scripts/sync.ts` 옵션에 `--due-only` 추가.
- **기대 효과**: 소스별 타임아웃/차단 대응력 향상, Actions 실행 시간/외부 요청 감소, 운영자가 실패·지연 소스를 즉시 파악.
- **리스크/BC**: 저장 스키마 필드 추가는 하위 호환 → **Breaking Change 없음**. 수집 주기 차등은 신선도에 영향 → 기본값 15분 유지, 차등은 60분 이상 장기 소스에만 적용하고 UI `lastSyncedAt`은 그대로.

#### A-5. URL 정규화(추적 파라미터) 보강 + 중복 제거 회귀 테스트
- **벤치마크 출처**: Horizon `src/processing/deduplication.py`(`_TRACKING_QUERY_PARAMETERS` 16종 제거, fragment/기본 포트 정규화).
- **현재 문제점/경로**: `src/lib/text.ts` `canonicalizeUrl`이 사용 중(`sync.ts:18, 75, 172`), 추적 파라미터 처리 목록이 명시적으로 검증되어 있지 않음. `src/lib/text.test.ts` 존재.
- **구현 방안**:
  1. `canonicalizeUrl`에 `utm_*` + `_ga, dclid, fbclid, gclid, igshid, li_fat_id, mc_cid, mc_eid, msclkid, ttclid, twclid, vero_id` 제거, fragment 제거, 기본 포트(80/443) 정규화 적용(Horizon 목록 참고).
  2. `text.test.ts`에 추적 파라미터/fragment/케이스/포트 케이스 추가.
  3. 기존 스토어 항목 URL에는 소급 적용하지 않고 신규 수집부터 적용(스토어 일관성 리스크 회피).
- **기대 효과**: 같은 기사의 추적 파라미터 변형이 별도 루머로 중복 저장되는 것을 방지, `corroboratingSources` 병합률 향상.
- **리스크/BC**: **Breaking Change 없음**(내부 정규화 개선). URL 경로가 실제로 다른데 추적 파라미터만 다른 기사는 병합되어야 정상.

#### A-6. LLM 평가 캐시 키 + 입력 트리밍 고도화
- **벤치마크 출처**: changedetection.io `llm/evaluator.py`(`(intent, diff)` 캐시), `llm/bm25_trim.py`, Horizon `docs/scoring.md`(입력 샘플링/최대 글자 수).
- **현재 문제점/경로**: `src/lib/summarizer.ts`의 `RUMOR_BATCH_SIZE=10`, `MAX_BATCH_INPUT_CHARS=24_000`, 배치 동시성 3, Gemini 폴백 체인/쿼터. 평가 결과는 항목에 저장되나 프롬프트 버전/모델 변경 시 재평가 범위를 통제하는 캐시 키가 없음. `RawCandidate.contentHash`는 존재(`types.ts:88-94`).
- **구현 방안**:
  1. `RumorEvaluation`/`UpdateItem`에 선택 필드 `evaluationCacheKey?`(또는 `rumor.evaluatedWith?: { model, promptVersion, contentHash }`) 추가. `summarizer.ts`에 `PROMPT_VERSION` 상수.
  2. 동일 `(promptVersion, model, contentHash)` 항목은 LLM 호출 없이 기존 평가 재사용; 업그레이드 후보 선정 로직(`sync.ts:334-362`)에 캐시 키 비교 추가.
  3. 긴 `rawText`는 시작/끝 + 변경 관련 키워드(`release`, `added`, `fixed`, `breaking`, `price`) 주변 발췌로 압축(간단한 키워드 스코어링, 의존성 없음).
  4. `summarizer.test.ts`에 캐시 히트/트리밍 케이스 추가.
- **기대 효과**: 무료 Gemini/OpenRouter 쿼터 절감, 프롬프트 개선 시에만 재평가되어 비용 예측 가능.
- **리스크/BC**: 타입 선택 필드 추가 → **Breaking Change 없음**(기존 항목은 캐시 키 없음으로 간주해 기존 로직 유지). 프롬프트 버전 관리 규칙 문서화 필요.

#### A-7. 커맨드 팔레트 + 키보드 단축키 + 스켈레톤 로딩
- **벤치마크 출처**: Folo README("Customizable keyboard shortcuts and a command menu"), Miniflux README(키보드 단축키/터치 제스처), Folo `#4651`(UI 개편 시 기존 워크플로 보존 교훈).
- **현재 문제점/경로**: `src/components/UpdateFeedClient.tsx`는 트랙 탭 Arrow 키/skip link/모달 포커스만 제공. 검색 포커스·트랙 전환·새로고침·출처 모달·테마 변경을 키보드로 한 번에 하는 경로 없음. 페이지 전환/필터 로딩 시 목록 `opacity-60`만 있고 카드 스켈레톤 없음(`UpdateFeedClient.tsx:1035-1055`).
- **구현 방안**:
  1. `src/components/CommandPalette.tsx` 신규(지연 로드 `dynamic(ssr:false)`), `Cmd/Ctrl+K`로 열고 액션 레지스트리(트랙 전환, 벤더 선택, 필터 토글, 새로고침, 출처 모달, 테마, 검색 포커스) 검색/실행. 모달 포커스 트랩은 기존 `src/lib/modalFocus.ts` 재사용.
  2. 단축키 훅 `src/hooks/useFeedShortcuts.ts`: `/`(검색), `1/2`(트랙), `r`(새로고침), `g` 후 벤더 이동 등. 입력 필드 포커스 중에는 비활성화.
  3. 로딩 스켈레톤: `FeedCardsSkeleton`을 추가해 첫 로드/필터 변경 시 카드 형태 유지(현재 `app/loading.tsx`/`LoadingFallback.tsx`).
  4. 기존 sticky chrome/카드 레이아웃은 유지(선택형 추가만).
- **기대 효과**: 파워유저 탐색 속도·접근성 향상, 로딩 체감 개선. Folo가 확보한 커맨드 UX를 도메인 특화 액션으로 차별화.
- **리스크/BC**: **Breaking Change 없음**(추가형). 단축키가 브라우저/스크린리더 단축키와 충돌하지 않도록 수정자 키 조합 우선.

#### A-8. 소스 실패 진단 UX + 소스 킬스위치
- **벤치마크 출처**: Horizon Issues `#89/#98`(Reddit 접근 오류), `#42`(설정 혼란); Pulse `syncLogs`/`/api/sources`; changedetection.io `#2198`(봇 차단).
- **현재 문제점/경로**: `SourcesModal.tsx`는 소스 목록/카운트 중심. `/api/sources`는 `lastReport`(status/fetchedCount/newCount/error)를 제공하나 UI에서 `lastError`/`lastSuccessAt` 강조·해결 안내가 약하다. 소스 비활성화는 `src/lib/sources.ts` 코드 수정 필요.
- **구현 방안**:
  1. `SourcesModal`에 소스 상태 배지(정상/실패/미확인), 마지막 성공 시각, 실패 사유, "원본 피드 열기" 링크, 연속 실패 횟수 표시.
  2. `sources.ts` 소스에 런타임 비활성 목록(환경변수/KV `disabled-sources` JSON) 지원 — `sync.ts`가 필터링. `/api/sources`에 `disabled` 반영.
  3. `/api/sources` 응답에 `error`/`lastSuccessAt`이 이미 포함됨(`types.ts` `SourceSnapshot`/`SyncSourceReport`) → UI만 확장.
- **기대 효과**: 사용자/운영자가 소스 장애를 오인 없이 파악, 장애 소스 즉시 차단으로 Actions 시간/오류 로그 절감.
- **리스크/BC**: **Breaking Change 없음**(응답 필드 추가 선택). KV/env 키 하나 추가.

#### A-9. OpenAPI 스펙 + 라이선스/기여/법적 문서 + 번들 예산 CI
- **벤치마크 출처**: changedetection.io `docs/api-spec.yaml`/`NOTICE`/README 면책, Horizon/Folo/RSSHub/Miniflux/FreshRSS의 LICENSE/CONTRIBUTING/SECURITY.
- **현재 문제점/경로**: 저장소 루트 LICENSE/CONTRIBUTING 없음(Phase 1 glob 실측). `/api/updates`·`/api/sources` 문서는 코드/테스트만 존재. `package.json`에 OpenAPI/번들 예산 스크립트 없음. `dist/client` 1,046,617B(비압축) 실측.
- **구현 방안**:
  1. `docs/api/openapi.yaml`에 `/api/updates`, `/api/sources`(쿼리/응답/ETag/304) 정의, CI에서 라우트 응답 스냅샷과 스키마 정합성 검증.
  2. `LICENSE`(프로젝트 공개 정책에 맞게 선택), `CONTRIBUTING.md`(소스/수집기 추가 가이드, 테스트 명령), `SECURITY.md`, `.github/ISSUE_TEMPLATE/`(소스 요청, 버그), `docs/THIRD-PARTY-LICENSES.md`.
  3. README에 데이터 출처/외부 링크 정책/AI 생성 요약 면책/API deprecation 정책 추가.
  4. `scripts/check-bundle-size.mjs`를 `ci.yml`에 추가해 `dist/client` JS 총량/최대 청크 임계값(현 수준 기준) 초과 시 실패.
- **기대 효과**: 외부 통합/기여 진입장벽 완화, 법적·공급망 리스크 감소, 번들 회귀 방지.
- **리스크/BC**: 코드 동작 변경 없음 → **Breaking Change 없음**. 라이선스 선택은 사용자/조직 정책 결정 필요(에이전트 임의 확정 금지, 제안만).

#### A-10. 실브라우저 E2E + 배포 후 스모크 + 클라이언트 에러 리포팅
- **벤치마크 출처**: Folo `apps/desktop/e2e/`+`@sentry/react`, RSSHub `vitest.workers.config.ts`+Sentry 미들웨어, Miniflux 이슈 `#4338`(업그레이드 후 로그인 회귀) 교훈.
- **현재 문제점/경로**: `tests/domHarness.ts` 가짜 DOM 하네스만 존재, 실제 브라우저 E2E 없음. `.github/workflows/ci.yml`은 typecheck/test/build 수준. `deploy.yml` 후 스모크 없음.
- **구현 방안**:
  1. Playwright E2E(로컬/CI): `/ai` SSR 200, 필터 URL 상태 복원, 트랙 탭 키보드 전환, Load more 포커스 이동, SourcesModal 포커스 트랩, 다크모드 토글, CSP 위반 콘솔 에러 0건.
  2. `deploy.yml`에 배포 후 스모크 잡: `pulse.yunyun.page/ai` 200 + CSP nonce 존재 + `/api/updates?limit=1` 200 + `/ai/rss.xml` 200, 실패 시 이전 배포 롤백 절차 문서화.
  3. 클라이언트 에러 리포팅: 경량 `window.onerror`/`unhandledrejection` 수집 또는 Sentry 도입(비용/개인정보 정책 검토 후 선택). Cloudflare Web Analytics는 이미 beacon 포함(실측).
- **기대 효과**: UI 회귀/배포 장애 조기 감지, 가짜 DOM 하네스의 사각지대(레이아웃/스크롤/포커스) 보완.
- **리스크/BC**: **Breaking Change 없음**. E2E 도입으로 CI 시간 증가 → 스모크는 배포 워크플로에, 전체 E2E는 PR 라벨/스케줄로 분리.

---

### Track B — 핵심 기능·UX 고도화 및 차별화

#### B-1. "오늘의 신호" 다이제스트 + 카테고리/벤더 쿼터 + 완료형 UI
- **벤치마크 출처**: Horizon `docs/scoring.md`/`src/processing/selection.py`/`filtering.py`(점수 임계값→토픽 중복 제거→카테고리 그룹 quota→max_items), Techmeme 편집 헤드라인, HN `39906695`("~10 stories a day and you can be done").
- **현재 문제점/경로**: Pulse는 최신순 피드만 제공(`src/lib/feedQuery.ts`, `UpdateFeedClient.tsx`). 완료형 요약/쿼터 로직 없음.
- **구현 방안**:
  1. `src/lib/digest.ts` 신규: `buildDigest(store, { domain, locale, maxItems, groupLimits })` — 입력은 기존 `filterUpdates` 결과/스토어. 점수화는 (a) `Importance`(major>minor>patch), (b) 루머 `credibilityScore`, (c) 교차 출처 수(`corroboratingSources.length`), (d) 최신성(시간 감쇠) 가중 합산 규칙 기반. LLM 없이 결정적·테스트 가능.
  2. 카테고리 그룹 쿼터: `new_model`/`pricing`/`coding_tool`/`gpu_accelerator` 등 `Category`(`src/lib/types.ts:11-24`)를 그룹화해 그룹당 상한(예: 4)과 전체 상한(예: 12) 적용.
  3. UI: `/ai?view=digest` 또는 별도 `/ai/digest` RSC 페이지에서 상위 신호 카드 10건 + "나머지 N건 전체 피드 보기" 링크. 루머는 credibility/caveat 요약 포함.
  4. `digest.test.ts`(결정성, 쿼터, 빈 스토어, 프리릴리즈 제외).
- **기대 효과**: "매일 5분 안에 끝나는" 소비 경험 제공, 루머 트랙 품질 신호(고신뢰·교차 출처)를 전면화, SmartNews식 doomscrolling과 차별화.
- **리스크/BC**: **Breaking Change 없음**(새 뷰/함수 추가). 규칙 점수 가중치가 자의적일 수 있으므로 UI에 "규칙 기반 선별"임을 표기하고 추후 조정 가능하게 상수 분리.

#### B-2. 구독 전달: 필터 RSS + 이메일/웹훅 다이제스트 + 알림
- **벤치마크 출처**: changedetection.io Apprise 100+ 알림/템플릿/마스킹, Horizon `src/services/`(email/webhook/feishu/discord 등), Folo AI Tasks(예약 브리핑→chat/email), AI Release Tracker 신규 릴리즈 알림(HN `46119003`).
- **현재 문제점/경로**: `/ai/rss.xml`, `/compute/rss.xml`은 전체 피드만 생성(`src/app/ai/rss.xml/route.ts`, `src/app/compute/rss.xml/route.ts`). 알림/구독 저장소/발송 잡 없음.
- **구현 방안**:
  1. **1단계(저비용)**: RSS 라우트에 필터 쿼리 파라미터(`track`, `vendor`, `credibility`, `major`, `limit`, `exclude`) 지원 — `parseUpdatesApiQuery`/`queryFeedUpdates` 재사용. 소스 목록 OPML 내보내기(`/sources.opml` 또는 `/api/export?format=opml`).
  2. **2단계(웹훅/이메일 브리핑)**: GitHub Actions에 일일/주간 다이제스트 잡(`.github/workflows/digest.yml`) 추가 → KV 구독 목록(이메일/웹훅 URL, 필터 조건) 읽기 → B-1 다이제스트 Markdown/JSON 발송. 웹훅은 Slack/Discord/Feishu 호환 페이로드 어댑터(`src/lib/services/webhook.ts`)로 분리. 알림 URL/토큰은 KV에 암호화 저장 또는 GitHub Secrets 수준으로 제한하고 로그에서 마스킹(changedetection `masking.py` 패턴).
  3. **3단계(선택)**: 브라우저 Web Push는 서비스 워커/구독 저장 필요 → 트래픽 확인 후.
  4. 구독 관리 UI는 `SourcesModal` 옆 "구독" 패널 또는 `/subscribe` 정적 페이지로 최소화.
- **기대 효과**: 재방문 의존 탈피, "get notified" 가치 확보, 개인화 RSS로 파워유저 유입.
- **리스크/BC**: 기존 RSS URL은 그대로 유지(파라미터 없으면 전체 피드) → **Breaking Change 없음**. 이메일/웹훅 발송은 스팸/개인정보/비밀 관리 리스크 → 초기에는 GitHub Actions+Secrets 기반 셀프 구독(저장소 소유자/기여자)으로 한정하고 공개 구독은 악용 방지(검증/레이트리밋) 설계 후 오픈.

#### B-3. 항목 딥링크 + 모델 시리즈 타임라인 + 다음 릴리즈 예측 + 벤치마크 페이지
- **벤치마크 출처**: AI Release Tracker HN 스레드 `46119002`(타임라인/예측/알림) 및 `/benchmark/{slug}`(HN `50914175`), Techmeme 스토리 앵커/River, Folo `#4651`(읽기 상세 UX 교훈).
- **현재 문제점/경로**: `UpdateFeedClient.tsx` 카드에 `data-update-id`는 있으나 permalink 라우트/스크롤 앵커 없음. `src/lib/releases.ts`는 릴리즈 정규화만 수행. 모델 시리즈 통계/벤치마크 엔티티 페이지 없음.
- **구현 방안**:
  1. **딥링크**: 카드 `id={`update-${item.id}`}` + `/ai?item={id}` 진입 시 해당 항목으로 스크롤/하이라이트(필터와 무관하게 스토어에서 직접 조회하는 `/api/update/[id]` 또는 서버 셸에서 초기 항목 보장). URL 공유 시 유지.
  2. **시리즈 파생**: `src/lib/releases.ts`에 `deriveSeriesKey(item)`(예: `llama.cpp`, `vllm`, `claude-code`, OpenRouter 벤더/모델 패밀리)와 `computeReleaseCadence(items)`(중앙값 간격, 최근 5회 평균, 표본 수, 다음 예상 시각 범위) 추가.
  3. **페이지**: `/ai/series/[slug]`(RSC)에서 시리즈 타임라인+간격 통계+예상 다음 릴리즈(명확히 "예측" 배지, 표본 수 표시). 데이터는 기존 스토어에서 서버 계산.
  4. **벤치마크**: 초기에는 HF Daily Papers/뉴스 요약에서 벤치마크 키워드(예: "OSWorld", "SWE-bench")를 태그 추출해 `/ai/benchmark/[slug]`로 연결하는 경량 페이지만 제공(정확한 수치 DB는 후속).
- **기대 효과**: 엔티티 단위 유입(SEO/공유), 모델 시리즈 추적이라는 직접 경쟁 니치 확보, 항목 공유 가능.
- **리스크/BC**: **Breaking Change 없음**(새 라우트/함수). 예측 표시는 오해 소지 → "이전 릴리즈 간격 기반 추정" 문구/신뢰구간/표본 수 필수. 항목 permalink는 기존 필터 URL과 공존.

#### B-4. 저장된 검색 + 사용자 로컬 규칙(include/exclude) + 읽음/북마크/키워드 Spotlight
- **벤치마크 출처**: FreshRSS 사용자 쿼리/재공유, Miniflux regex block/keep 필터(`processor.go`), Folo Actions/Spotlight/읽음·스타, Google Reader 생태계(읽음 상태 동기화) 교훈.
- **현재 문제점/경로**: `src/hooks/useFeedFilters.ts`는 URL 쿼리 상태만 저장. `src/lib/feedFilterParams.ts` 필터 파싱/직렬화. `src/lib/filter.ts` `filterUpdates`/`buildSearchHaystack`. 읽음/북마크/강조 상태 없음.
- **구현 방안**:
  1. `src/lib/savedSearches.ts`: localStorage에 이름+쿼리스트링 저장(최대 N개), `FilterDock`/커맨드 팔레트에서 불러오기/저장/삭제.
  2. 로컬 규칙: localStorage `include`/`exclude` 키워드 배열 → `/api/updates`에 `include`, `exclude` 쿼리 파라미터 추가(서버 `queryFeedUpdates`에서 `matchesSearchQuery`/`buildSearchHaystack` 재사용, 기존 쿼리와 AND). 규칙은 클라이언트에서 URL로 직렬화하지 않고 헤더/쿼리로 전달하되 민감정보 없음(키워드만).
  3. 읽음/북마크: `useReadState` 훅(localStorage `Set<id>`), 카드 상단 도트/북마크 버튼, "안 읽음만" 필터(`unreadOnly`), `FeedHeader` 카운트.
  4. 키워드 Spotlight: 검색어/고정 키워드와 일치하는 카드 헤드라인/요약 구간 `<mark>` 강조(클라이언트에서 안전하게 텍스트 분할, HTML 주입 금지).
- **기대 효과**: 반복 방문자 개인화(로그인 없이), 사용자 규칙으로 필터 9종 고정 한계 보완, FreshRSS/Miniflux/Folo의 파워유저 기능 흡수.
- **리스크/BC**: API에 선택 쿼리 파라미터 추가 → **Breaking Change 없음**. localStorage 한계(기기별)는 명시하고 B-6 Export/계정 옵션으로 보완.

#### B-5. River/컴팩트 뷰 + Folo식 온디맨드 번역/요약(쿼터 보호)
- **벤치마크 출처**: Techmeme `/river`(역시간순 순수 스트림), Folo README(AI 요약/번역 온디맨드/자동), changedetection `llm/summary_jobs.py`(비동기 요약 잡), Pulse 무료 쿼터 구조(`summarizer.ts`, `geminiQuota.ts`).
- **현재 문제점/경로**: `OfficialCard`/`RumorCard`는 카드형만 제공. 번역은 `sync.ts:449-464`에서 신규 항목 배치 동기 실행(일부만, 백필 없음). 온디맨드 번역/요약 API 없음. Worker에 LLM 키 없음(README 원문).
- **구현 방안**:
  1. `?view=compact`(또는 `river`) 토글: `FeedCards`의 축약 렌더(제목+배지+상대시간+출처 1줄) 추가, 기존 카드 뷰 유지.
  2. **온디맨드 번역**: `/api/translate`(POST) 요청 시 KV 캐시(`translation:{locale}:{itemId}`) 확인 → 캐시 없으면 사전 생성된 번역만 반환(현재 동기화 번역 활용). LLM 즉시 호출이 필요하면 **별도 Worker/라우트에 BYO 키 또는 선택적 Secret 바인딩**으로 격리해 "Worker no LLM secrets" 원칙을 깨지 않도록 옵트인 설계(기본 비활성).
  3. 동기화 번역 상한(`MAX_TRANSLATIONS_PER_SYNC`)으로 누락된 항목은 다음 동기화 잡에서 백필하도록 `sync.ts` 번역 대상 조건에 "번역 없는 최근 N건" 포함.
- **기대 효과**: 번역 누락 감소, 사용자 요청 시 지연 번역, 번들/쿼터 균형.
- **리스크/BC**: 응답/보기 옵션 추가는 **Breaking Change 없음**. LLM 키를 Worker에 두는 옵션은 보안 설계 변경이므로 기본 비활성+문서화 필수.

#### B-6. Export/Import + OPML + 데이터 이식성
- **벤치마크 출처**: Google Reader Takeout(Google 공식 블로그), FreshRSS `ExportService.php`/`ImportService.php` + 사용자 쿼리 OPML/RSS 재공유, Folo OPML.
- **현재 문제점/경로**: 스토어 250건 상한(`sync.ts:48-49`), 내보내기 API 없음, 소스 OPML 없음.
- **구현 방안**:
  1. `/api/export?format=json|opml&domain=ai|compute`(공개 데이터, 레이트리밋/캐시): JSON은 현재 스토어 항목(클라이언트 프로젝션 아님, 원본 `UpdateItem`), OPML은 `getSourcesByDomain`의 공식 소스 피드 URL 목록.
  2. 사용자 설정(핀/저장 검색/읽음/북마크) JSON Export/Import UI(설정 패널 또는 커맨드 팔레트 액션).
- **기대 효과**: 데이터 종속 방지, RSS 리더 사용자 유입, 기기 간 설정 이동.
- **리스크/BC**: **Breaking Change 없음**(신규 엔드포인트). 원본 스토어 export는 번역/내부 필드 포함 여부 정책 결정 필요(클라이언트 투영본과 구분).

#### B-7. MCP 서버 + OpenAPI 기반 에이전트 연동
- **벤치마크 출처**: Horizon `src/mcp/`+Agent Skill, changedetection.io MCP(README), Folo AI MCP, NewsNow MCP 서버(README).
- **현재 문제점/경로**: Pulse는 JSON API만 제공, MCP/도구 스키마 없음.
- **구현 방안**:
  1. 읽기 전용 MCP 서버(별도 패키지 또는 Worker 라우트 `/mcp`): 도구 `list_updates({domain, track, vendor, query, limit})`, `get_item(id)`, `get_sources({domain, statusOnly})`, `get_digest({domain, date})` — 내부적으로 기존 `/api/updates`·`/api/sources`·`src/lib/feedQuery.ts` 재사용.
  2. `docs/mcp.md` 사용 예시 + Claude/Codex/OpenCode 클라이언트 설정 스니펫.
  3. 쓰기 도구는 제공하지 않음(공개 읽기 전용).
- **기대 효과**: AI 어시스턴트가 최신 릴리즈/루머를 조회하는 차별 채널 확보(Horizon/Folo가 입증한 수요).
- **리스크/BC**: **Breaking Change 없음**(부가 프로토콜). 남용 방지를 위해 레이트리밋/캐시 적용.

---

### Track C — 구조적 리팩토링·성능 스케일링

#### C-1. 스토리지 3계층화: KV(핫 스토어) + R2(일별 아카이브) + D1(검색 인덱스/FTS5)
- **벤치마크 출처**: FreshRSS/Miniflux DB 아카이브+통계(Raspberry Pi 1에서 150피드/22k기사 1초 미만), NewsNow Cloudflare D1 권장, Techmeme Archives 스냅샷, Google Reader 장기 보존 교훈, Horizon `history_search`.
- **현재 문제점/경로**: `src/lib/storage.ts` `readStore/writeStore`가 `store:v2` 단일 JSON 블롭을 읽고 씀. `sync.ts` 상한 150/100으로 과거 삭제. `/api/updates`가 KV 전체 읽기+`filterUpdates` 선형 스캔(`src/lib/feedQuery.ts`). 검색은 `includes`(`filter.ts:111`). KV 락 `get`→`put` 비원자적(`storage.ts:272-287`).
- **구현 방안**:
  1. `src/lib/storage.ts`에 `ArchiveStore` 인터페이스 추가(`writeDailySnapshot(domain, date, items)`, `readSnapshot(domain, date)`, `listSnapshotDates(domain)`), R2 버킷 바인딩(`ARCHIVE_R2`) 구현 + 로컬 CLI 폴백(파일). `writeStore` 시 일별 스냅샷도 비동기 기록.
  2. D1에 `updates_index` 테이블(id, domain, track, vendor, published_at, importance, credibility, category, headline, search_text) + FTS5 가상 테이블. `sync.ts` 저장 시 upsert(스토어와 동일 소스).
  3. `/api/updates`는 소스 오브 트루스를 유지하되, 오프셋 페이지네이션/검색을 D1 쿼리로 실행(스토어 상한과 무관하게 아카이브 검색). 피처 플래그/이중 읽기 기간 후 전환.
  4. KV 락은 Cloudflare Durable Object 또는 D1 `INSERT ... ON CONFLICT` 원자적 claim으로 대체 검토.
  5. 마이그레이션 스크립트 `scripts/migrate-archive.ts`(기존 KV 스토어→R2/D1) + 로컬 테스트.
- **기대 효과**: 아카이브/과거 시점 탐색/전문 검색/대용량 스케일링 확보, KV JSON 파싱/선형 스캔 병목 제거, 시계열 통계(일별 릴리즈 수, 벤더 활동) 가능.
- **리스크/BC**: `/api/updates` 응답 계약(필드/페이지네이션/ETag)은 유지 → 외부 **Breaking Change 없음**. 내부적으로 D1/R2 바인딩/마이그레이션/테스트 복잡도 증가, D1 쓰기/쿼리 비용 발생(무료 한도 확인 필요 — `미확인`). 단계적 이중 읽기로 롤백 경로 확보.

#### C-2. 수집/동기화 파이프라인 모듈화 + 작업 큐/크론 이전
- **벤치마크 출처**: Miniflux `internal/reader/*` 파이프라인+`internal/worker/pool.go` 워커 풀, RSSHub `lib/routes` 레지스트리+`middleware/cache.ts` 조정, Horizon `src/scrapers`+`src/processing`+`orchestrator.py`, changedetection `worker_pool.py`/`queue_handlers.py`, NewsNow 적응형 스크래핑.
- **현재 문제점/경로**: `src/lib/collectors.ts` 1,137줄 단일 `switch`, `src/lib/sync.ts` `runSyncInternal` 약 350줄이 수집→중복병합→LLM평가→업그레이드→번역→저장을 수행. `.github/workflows/scheduled-sync.yml` 15분 크론 로테이션은 GitHub Actions 지연/최소 간격에 종속되어 최대 60분 신선도. 소스 전체 `Promise.allSettled`.
- **구현 방안**:
  1. `src/lib/collectors/` 디렉토리로 분리: `fetch.ts`(SSRF 안전 fetch/리다이렉트/크기 제한), `rss.ts`/`atom.ts`(현재 parseRssOrAtomFeed), `openrouter.ts`, `htmlChangelog.ts`, `hnAlgolia.ts`, `hfPapers.ts`, `registry.ts`(SourceType→collector 맵). `collectors.ts`는 re-export shim으로 유지(기존 import 호환).
  2. `src/lib/sync/`로 오케스트레이션 분리: `pipeline.ts`(`collectAll`, `mergeDuplicates`, `evaluateRumors`, `translateNew`, `persist`), `sync.ts`는 얇은 진입점. 각 단계 단위 테스트 추가.
  3. 수집 실행 이전: Cloudflare Workers `scheduled` 핸들러 + Queues로 소스별 수집 잡 분산(또는 GitHub Actions 유지하되 `pollIntervalMinutes` 필터+동시성 제한). **LLM 평가/번역은 키 보안 원칙 유지**: Actions 잡 유지 또는 별도 Worker에 Secret 바인딩(옵트인) 중 선택.
  4. 소스별 회로 차단기(연속 N회 실패 시 쿨다운/스킵) 및 시도 로그 KV 저장.
  5. 국제화/빌드 영향 없는 내부 리팩토링으로 한정, 단계별 PR.
- **기대 효과**: 변경 영향 범위 축소, 수집기 추가/교체 속도 향상, 신선도 개선(크론 지연 탈피), 실패 격리.
- **리스크/BC**: CLI `npm run sync`/`/api/*` 계약은 유지 → **Breaking Change 없음**(외부). 내부 모듈 경로 변경으로 기존 테스트 import 일부 수정 필요. Actions→Workers 이전은 무료 플랜 Cron 제약/LLM 키 정책 확인 필요(`미확인` 항목으로 선행 검증).

#### C-3. `UpdateFeedClient.tsx` 분해 + 상태/캐시 계층 정리 + 선택형 뷰
- **벤치마크 출처**: Folo `packages/internal`(atoms/database/hooks/models/store) + react-query/jotai, Miniflux/Techmeme 관심사 분리, Folo `#4651`(기존 레이아웃 보존).
- **현재 문제점/경로**: `src/components/UpdateFeedClient.tsx` 1,169줄에 폴링/필터/검색 디바운스/캐시 Map/테마/모달/배너/포커스/aria-live 상태가 집중. `src/hooks/useFeedPolling.ts`/`useFeedFilters.ts`/`useScrollDirectionReveal.ts`로 일부 분리. 캐시는 `cacheRef` Map+`cacheVersionRef` 수동 관리(`UpdateFeedClient.tsx:217-230`).
- **구현 방안**:
  1. 컴포넌트 분리: `FeedChrome`(헤더+커맨드바), `FeedList`(카드/로딩/에러/빈 상태), `FeedStatusAnnouncer`(aria-live 폴리필 제거), `SourcesLayer`(모달/배너). `UpdateFeedClient.tsx`는 조합/오케스트레이션만.
  2. 훅 분리: `useFeedQueryCache`(캐시 Map+버전 키 명시, 추후 TanStack Query 래퍼로 교체 가능하게 인터페이스화 — 도입 시 번들 크기 실측 후 결정), `useReadState`, `useTheme`, `useLiveAnnouncements`.
  3. 뷰 프리셋: `card`(기본)/`compact`/`river` 전환을 URL `view` 파라미터로 처리(서버 필터 재사용).
  4. `UpdateFeedClient.tsx` 재분해 후 기존 테스트(`UpdateFeedClient.test.ts`) 유지 + E2E(A-10) 추가.
- **기대 효과**: 유지보수성/테스트 용이성 향상, 뷰 확장 기반, 리렌더 영향 범위 축소.
- **리스크/BC**: URL/UI 동작 계약 유지 → **Breaking Change 없음**. 대규모 이동이므로 기능 변경 없이 순수 리팩토링 PR로 분리, 시각 회귀 스크린샷 비교 권장.

#### C-4. 확장 구조: 플러그인/소스 정의 데이터화 + 사용자 정의 소스
- **벤치마크 출처**: changedetection.io `pluggy` 기반 `plugin_api.py`/`example_plugins/`, Miniflux `internal/integration/<name>`, RSSHub 라우트 레지스트리, Horizon `profiles/*` Markdown 설정, Folo Actions.
- **현재 문제점/경로**: `src/lib/sources.ts` 523줄 하드코딩 `SOURCES`, `src/lib/collectors.ts` 타입 switch, 출력 통합(알림/저장) 없음.
- **구현 방안**:
  1. 소스 정의를 `src/lib/sources/`의 도메인/트랙별 모듈로 분리하고 `index.ts`에서 결합(타입 안전 유지). 수집기 레지스트리(`registry.ts`)가 `SourceType`→collector 매핑.
  2. 플러그인 인터페이스(초기 내부용): `CollectorPlugin`(`type`, `collect`)과 `OutputPlugin`(`id`, `deliver(payload)`) 정의, `src/lib/plugins/` 등록. 외부 플러그인은 안정화 후 공개.
  3. 출력 통합 1호: 웹훅(`OutputPlugin`) — B-2와 연결.
  4. (선택) 사용자 정의 RSS 소스: KV/로컬 설정에 사용자 소스 목록을 두고 `sync.ts`가 카탈로그와 합쳐 수집. 공개 다중 사용자 서비스가 아니므로 우선순위 낮음, 로컬 CLI/셀프호스팅용.
- **기대 효과**: 소스 추가/출력 확장 비용 감소, 오픈소스 기여 경로 확보, 커뮤니티 생태계(RSSHub/Folo가 입증).
- **리스크/BC**: `SOURCES` export 형태/`SourceConfig` 타입 유지 → **Breaking Change 없음**. 플러그인은 신뢰 경계(임의 코드 실행 금지, 선언형 설정 우선) 설계 필요.

#### C-5. 관측성·복구·배포 안전성 강화
- **벤치마크 출처**: RSSHub `middleware/{trace,sentry,honeybadger}.ts`+`vitest.workers.config.ts`, Folo `@sentry/react`+`@follow/tracker`+e2e, Miniflux `metric/`+slog, Miniflux 이슈 `#4338`(업그레이드 회귀), changedetection 이슈 `#2053/#3053`(캐시/RSS 회귀).
- **현재 문제점/경로**: Worker 로그/구조화 trace id 없음, 클라이언트 에러 리포팅 없음, `SyncSourceReport`에 duration 없음, `deploy.yml` 배포 후 검증 없음, 소스 연속 실패 차단 없음, `syncLogs`는 최신 회차만 유지(`sync.ts:442-444`).
- **구현 방안**:
  1. 요청 trace id 생성(Worker) → 응답 헤더 `x-request-id`/로그에 포함. 소스별 수집 시도 이력(최근 N회) KV 키 보관(또는 `snapshot`에 `consecutiveFailures` 추가).
  2. 클라이언트 에러/Web Vitals 경량 수집(Cloudflare Analytics Engine 또는 Sentry Workers/브라우저 SDK, 개인정보 최소화).
  3. 배포 후 스모크(A-10) + 실패 시 `wrangler rollback` 절차를 `deploy.yml`에 추가. RSS/JSON 계약 회귀 테스트를 CI에 포함.
  4. 알림: 소스 연속 실패/쿼터 소진/빌드 실패를 GitHub Issue 자동 생성 또는 웹훅으로 운영자 통지.
  5. 소스 회로 차단기 C-2와 연동.
- **기대 효과**: 장애 감지/복구 시간 단축, 배포 회귀 방지, 운영자 부담 감소.
- **리스크/BC**: **Breaking Change 없음**(관측성 부가). 외부 SaaS 도입 시 비용/개인정보 검토 필요.

#### C-6. 검색/추천 메타데이터 자산화 (Artifact 교훈)
- **벤치마크 출처**: The Verge 2024-04-02(Yahoo가 Artifact의 "content taxonomy and recommendation systems", "how the content is categorized, what signals feed into that content"를 인수), Horizon 프로필/루브릭, Pulse 기존 `UpdateItem` 분류 필드.
- **현재 문제점/경로**: `src/lib/types.ts`에 `vendor/category/importance/audiences/track/rumor.credibility/evidenceBasis/rumorType`이 있으나 품질 지표/활용이 UI 필터 수준. 검색은 평면 문자열(`filter.ts:81-112`), 추천/랭킹 없음.
- **구현 방안**:
  1. 분류 메타데이터 품질 대시보드(운영용 `/api/stats`): 카테고리/중요도/신뢰도 분포, LLM 규칙 폴백 비율, 미분류/누락 비율, 교차 출처 병합률.
  2. 검색 인덱스 사전 계산: `buildSearchHaystack` 결과를 스토어 저장 시점 또는 D1 FTS5에 저장(C-1), 클라이언트 `searchIndex` 타입(`filter.ts:46`) 활용.
  3. 정렬 옵션: 최신순 외 "신뢰도순/중요도순/교차출처순" 랭킹(규칙 기반)을 `/api/updates` `sort` 파라미터로 추가.
  4. 분류 정확도 표본 검증 스크립트(`scripts/audit-classification.ts`)와 픽스처 테스트.
- **기대 효과**: 검색 품질/랭킹/다이제스트(B-1)의 기반 강화, 도메인 메타데이터를 경쟁 우위 자산으로 전환.
- **리스크/BC**: API 정렬 파라미터는 선택 추가 → **Breaking Change 없음**. 랭킹 가중치는 규칙 기반 초기값+측정으로 조정.

---

## 5. 검증된 1차 출처 목록

### 5.1 현재 프로젝트 (로컬 코드/라이브 실측)
- 로컬 저장소 소스/설정: `C:\Users\qqeew\Projects\pulse` (커밋 `9fb07ea`) — `README.md`, `package.json`, `src/lib/sources.ts`, `src/lib/collectors.ts`, `src/lib/sync.ts`, `src/lib/storage.ts`, `src/lib/summarizer.ts`, `src/lib/geminiQuota.ts`, `src/lib/feedQuery.ts`, `src/lib/filter.ts`, `src/lib/types.ts`, `src/lib/releases.ts`, `src/lib/vendors.ts`, `src/lib/csp.ts`, `src/components/UpdateFeedClient.tsx`, `src/components/FeedCards.tsx`, `src/components/SourcesModal.tsx`, `src/hooks/useFeedPolling.ts`, `src/hooks/useFeedFilters.ts`, `worker/index.ts`, `src/app/api/updates/route.ts`, `src/app/api/sources/route.ts`, `.github/workflows/scheduled-sync.yml`, `data/store.json` 실측 89건, `dist/client` 1,046,617 bytes 실측, 40개 `src/**/*.test.ts` 파일.
- 라이브 페이지: https://pulse.yunyun.page/ai (2026-12-26 HTML 실측: CSP nonce, `Cache-Control`/RSC 페이로드, `initialTotal:120`, `officialTotalCount:150`, `rumorCount:100`, `sourcesCount:28`, Cloudflare analytics beacon 포함)

### 5.2 후보 발굴/메타데이터
- GitHub MCP 저장소 검색(2026-12-26): repos `DIYgod/RSSHub`, `RSSNext/Folo`, `Thysrael/Horizon`, `miniflux/v2`, `FreshRSS/FreshRSS`, `dgtlmoon/changedetection.io`, `huginn/huginn`, `RSS-Bridge/rss-bridge`, `samuelclay/NewsBlur`, `Athou/commafeed`, `lobsters/lobsters`, `hnrss/hnrss`, `ourongxing/newsnow`(검색 실패), `clintonwoo/hackernews-react-graphql`, `newsboat/newsboat`, `okandship/MODELDROP`(검색 실패) 등.
- GitHub MCP 이슈 검색(2026-12-26): Folo `#2473 #1096 #4651 #4646 #3731 #1512 #1772 #4126`; RSSHub `#11882 #16260 #14622 #14990 #2172 #4863 #18879 #12461`; changedetection.io `#962 #2053 #3053 #2312 #2318 #2486 #156 #2198`; Horizon `#89 #42 #8 #133 #51 #98 #70 #69`; Miniflux `#1925 #4338 #770 #3289 #329 #1282 #3614 #140`; FreshRSS `#328 #327 #443 #2091 #124 #5707 #1406 #2125`.
- HN Algolia API/스토리:
  - https://hn.algolia.com/api/v1/search?query=AI%20release%20tracker&tags=story&hitsPerPage=20
  - https://hn.algolia.com/api/v1/items/46119002 (AI Release Tracker 스레드+코멘트 46119003/46119250/46119350)
  - https://news.ycombinator.com/item?id=50914175 (OSWorld 2.1, aireleasetracker 링크 — 검색 인덱스 결과)
  - https://hn.algolia.com/api/v1/search?query=Artifact%20news%20app%20shut%20down&tags=comment&hitsPerPage=8 (코멘트 `39906695`, `39908009`)
  - https://hn.algolia.com/api/v1/search?query=Google%20Reader%20shutdown&tags=comment&hitsPerPage=8 (코멘트 `8709545`, `8331046` 등)
  - https://hn.algolia.com/api/v1/search?query=Nuzzel%20shut%20down&tags=story (스토리 `33367338`)
  - https://hn.algolia.com/api/v1/search?query=Techmeme%20bias%20editorial&tags=comment (코멘트 `16055611`)
  - https://hn.algolia.com/api/v1/search?query=Artifact%20shut%20down%20news%20app&tags=story&hitsPerPage=6 (스토리 `39073040` 내 Artifact 종료 TechCrunch 링크)

### 5.3 직접 경쟁/인접 상용 서비스
- Techmeme: https://www.techmeme.com/ , https://www.techmeme.com/about , https://www.techmeme.com/feed.xml , https://www.techmeme.com/river , https://www.techmeme.com/lb , https://www.techmeme.com/events , https://www.techmeme.com/newsletter
- AI Release Tracker: https://www.aireleasetracker.com/ (429), https://aireleasetracker.com/benchmark/osworld-2.1 (HN 링크, 직접 fetch 미시도)
- MODELDROP: https://modeldrop.fyi (전송 오류), HN 스토리 https://news.ycombinator.com/item?id=46844996
- changedetection.io SaaS: https://changedetection.io , https://changedetection.io/MCP , API 문서 https://changedetection.io/docs/api_v1/index.html
- Folo: https://folo.is , https://app.folo.is

### 5.4 실패·정체 사례 1차 보도/원문
- TechCrunch — Artifact 종료: https://techcrunch.com/2024/01/12/instagram-co-founders-news-aggregation-startup-artifact-to-shut-down/
- The Verge — Yahoo의 Artifact 인수: https://www.theverge.com/2024/4/2/24118436/yahoo-news-artifact-acquisition
- TechCrunch — SmartNews 사용자 감소: https://techcrunch.com/2024/01/08/as-twitter-x-rivals-explode-news-aggregator-smartnews-struggles-to-retain-users/
- Google 공식 블로그 — A second spring of cleaning(Google Reader 종료): https://googleblog.blogspot.com/2013/03/a-second-spring-of-cleaning.html (리다이렉트: https://blog.google/company-news/inside-google/company-announcements/a-second-spring-of-cleaning/)
- NewsNow README: https://raw.githubusercontent.com/ourongxing/newsnow/main/README.md , 저장소 https://github.com/ourongxing/newsnow (GitHub MCP 메타데이터 조회 실패)
- hackernews-react-graphql: https://github.com/clintonwoo/hackernews-react-graphql (MCP 실측: 4,440 stars, 마지막 push 2023-03-04, MIT)
- hnrss: https://github.com/hnrss/hnrss (MCP 실측: 627 stars, 마지막 push 2024-02-16)

### 5.5 오픈소스 저장소 원문 파일
- Horizon: https://github.com/Thysrael/Horizon , https://raw.githubusercontent.com/Thysrael/Horizon/main/README.md , https://raw.githubusercontent.com/Thysrael/Horizon/main/docs/scoring.md , https://github.com/Thysrael/Horizon/blob/main/src/processing/deduplication.py , https://github.com/Thysrael/Horizon/blob/main/src/processing/selection.py , https://github.com/Thysrael/Horizon/blob/main/src/processing/filtering.py , https://github.com/Thysrael/Horizon/tree/main/src/scrapers , https://github.com/Thysrael/Horizon/tree/main/src/services , https://github.com/Thysrael/Horizon/tree/main/src/mcp
- Folo: https://github.com/RSSNext/Folo , https://raw.githubusercontent.com/RSSNext/Folo/dev/README.md , https://raw.githubusercontent.com/RSSNext/Folo/dev/package.json , https://raw.githubusercontent.com/RSSNext/Folo/dev/apps/ssr/package.json , https://github.com/RSSNext/Folo/tree/dev/apps , https://github.com/RSSNext/Folo/tree/dev/packages
- RSSHub: https://github.com/DIYgod/RSSHub , https://raw.githubusercontent.com/DIYgod/RSSHub/master/README.md , https://github.com/DIYgod/RSSHub/blob/master/lib/middleware/cache.ts , https://github.com/DIYgod/RSSHub/blob/master/lib/index.ts , https://github.com/DIYgod/RSSHub/tree/master/lib/routes , https://github.com/DIYgod/RSSHub/tree/master/lib/middleware
- Miniflux: https://github.com/miniflux/v2 , https://raw.githubusercontent.com/miniflux/v2/main/README.md , https://github.com/miniflux/v2/blob/main/internal/worker/pool.go , https://github.com/miniflux/v2/blob/main/internal/reader/processor/processor.go , https://github.com/miniflux/v2/tree/main/internal/integration , https://github.com/miniflux/v2/tree/main/internal/reader
- FreshRSS: https://github.com/FreshRSS/FreshRSS , https://raw.githubusercontent.com/FreshRSS/FreshRSS/latest/README.md , https://github.com/FreshRSS/FreshRSS/blob/latest/app/FreshRSS.php , https://github.com/FreshRSS/FreshRSS/tree/latest/app/Models , https://github.com/FreshRSS/FreshRSS/tree/latest/app/Services
- changedetection.io: https://github.com/dgtlmoon/changedetection.io , https://raw.githubusercontent.com/dgtlmoon/changedetection.io/master/README.md , https://github.com/dgtlmoon/changedetection.io/blob/master/changedetectionio/llm/evaluator.py , https://github.com/dgtlmoon/changedetection.io/blob/master/changedetectionio/notification/handler.py , https://github.com/dgtlmoon/changedetection.io/tree/master/changedetectionio/content_fetchers , https://github.com/dgtlmoon/changedetection.io/tree/master/changedetectionio/llm
- 참고(심층 제외, 패턴 인용): Huginn https://github.com/huginn/huginn , https://raw.githubusercontent.com/huginn/huginn/master/README.md ; RSS-Bridge https://github.com/RSS-Bridge/rss-bridge ; Lobsters https://github.com/lobsters/lobsters ; CommaFeed https://github.com/Athou/commafeed ; NewsBlur https://github.com/samuelclay/NewsBlur ; Newsboat https://github.com/newsboat/newsboat ; hnrss https://github.com/hnrss/hnrss
- HN Show HN(MODELDROP): https://news.ycombinator.com/item?id=46844996

### 5.6 접근 실패/미확인으로 기록한 항목
- `websearch` 도구: HTTP 429(rate limit) — 검색엔진 기반 후보 발굴 불가.
- `https://api.github.com/repos/*` 직접 호출: HTTP 403 — GitHub MCP로 대체.
- DuckDuckGo HTML 검색: 캡차 차단.
- `https://www.aireleasetracker.com/`: HTTP 429(2회) — 사이트 세부 기능 `미확인`(HN 스레드 근거만 사용).
- `https://modeldrop.fyi`: 전송 오류 — 세부 기능 `미확인`(HN 스레드 근거만 사용).
- `ourongxing/newsnow` GitHub 메타데이터(stars/forks/pushed): MCP 검색 실패 — `미확인`(README만 근거).
- 각 서비스의 내부 성능 수치(LCP/번들 크기/처리량), 비공개 서비스(Techmeme/AI Release Tracker) 아키텍처, 일부 사용자 불만 통계: `미확인`.

---

## 6. 최종 권고 요약 (의사결정자용)
1. **즉시(Track A)**: A-1 공식 릴리즈 맥락 헤드라인 → A-2 교차 출처 접기 → A-3 엣지 캐시/304 테스트 → A-4 소스별 fetch 옵션·동기화 메트릭 → A-9 OpenAPI/라이선스/번들 예산 → A-10 E2E/배포 스모크 순으로 투입. 모두 Breaking Change 없음.
2. **차별화(Track B)**: B-1 "오늘의 신호" 완료형 다이제스트(규칙 기반)와 B-4 저장 검색/로컬 규칙/읽음 상태를 먼저, 이어서 B-2 필터 RSS→웹훅/이메일 브리핑, B-3 모델 시리즈 타임라인/딥링크, B-6 Export, B-7 MCP.
3. **구조(Track C)**: C-2 파이프라인 모듈화를 C-1(KV+R2 아카이브+D1 검색)의 선행으로, C-3 클라이언트 분해는 기능 변경과 분리된 순수 리팩토링으로 진행. C-5 관측성/복구는 Track A의 E2E/스모크와 함께 착수.
4. **거버넌스**: LICENSE/CONTRIBUTING/보안·면책 문서를 가장 먼저 정리(비용 낮고 리스크 큼). AGPL(RSSHub/Folo/FreshRSS) 코드는 직접 복사하지 않는다.
