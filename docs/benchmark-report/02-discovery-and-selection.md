# 02. Discovery & Selection — 유사 서비스·오픈소스 발굴 및 선정

- 조사일: 2026-12-26
- 1차 수집 수단: GitHub MCP 저장소/이슈 검색, GitHub 원문 README(raw), HN Algolia API, TechCrunch/The Verge/Techmeme 원문 페이지, 각 서비스 공식 페이지/README.
- 제약 기록: `websearch` 도구는 HTTP 429(rate limit)로 사용 불가, `api.github.com` 직접 호출은 403, DuckDuckGo HTML은 캡차 차단, `aireleasetracker.com`/`modeldrop.fyi` 직접 페이지는 429/전송 오류로 접근 실패. 따라서 아래 수치는 GitHub MCP 실측 메타데이터와 직접 접근 가능한 1차 문서로만 기록했고, 접근 실패 항목은 `미확인`으로 명시한다.

---

## 1. 현재 프로젝트의 본질적 문제·도메인·아키텍처 기준

Phase 1(`01-as-is-baseline.md`)에서 확정한 벤치마킹 기준:
- **도메인**: AI·컴퓨팅 공식 릴리즈(official) + 루머/초기 신호(rumor)의 이중 트랙 실시간 피드, 44개 소스(ai 28 / hardware 16).
- **핵심 차별 자산**: 교차 출처 중복 제거(Stage 1 URL canonical, Stage 2 LLM semantic merge) + 루머 신뢰도/근거/반증 구조화(`RumorEvaluation`) + 공식/루머 분리 트랙 + 한/영 이중 로케일.
- **구조적 약점**: 단일 KV JSON 블롭 전체 스캔, 15분 GitHub Actions 로테이션 크론(최대 60분 신선도), 무료 LLM 쿼터 종속, 단일 1,169줄 클라이언트 컴포넌트, 검색/알림/딥링크/아카이브 부재, 실브라우저 E2E 부재.
- **벤치마킹 질문**:
  1. 경쟁 서비스는 클러스터링/큐레이션/신뢰도 표시를 어떻게 UX로 풀어내는가?
  2. 상위 OSS는 소스 확장·수집 스케줄·중복 제거·알림 전달·개인화를 어떤 구조로 분리했는가?
  3. 인접 도메인(변경 감지/에이전트/피드 리더)의 성능·안정성 패턴 중 이식 가능한 것은 무엇인가?
  4. 유사 서비스가 정체/종료된 원인은 무엇이며 Pulse가 반복하지 말아야 할 안티패턴은 무엇인가?

---

## 2. 카테고리별 후보 전수 발굴 (실측 메타데이터)

### 2.1 직접 경쟁 상용 서비스

| 후보 | 유형 | 실측/1차 근거 | 벤치마킹 가치 | 접근 상태 |
| --- | --- | --- | --- | --- |
| **Techmeme** (techmeme.com) | 편집+알고리즘 기술 뉴스 클러스터링 허브 | 공식 About: 2005년 런칭, 자기자본 독립 운영, "편집자가 최종 결정 + 뉴스 필터링/디스커버리 소프트웨어가 자동 재정렬 + 크롤링 기술"의 3층 피라미드, 5개 대륙 편집팀, 스폰서 포스트 $7k~$21k/월, 이벤트 $2.9k/월, 자매 사이트 Mediagazer(편집자 운영)/memeorandum·WeSmirch(무편집자 소프트웨어) | 다출처 클러스터링 표기("More:" 목록), 편집 헤드라인, River(역시간순) 뷰, 소셜 반응 묶음 표시 | 원문 접근 성공 |
| **AI Release Tracker** (aireleasetracker.com) | AI 모델 릴리즈 타임라인 + 알림 니치 서비스 | HN Show 게시글 `46119002`(2025-12-02): "ChatGPT 출시 3주년 계기로 릴리즈 타임라인과 새 릴리즈 알림을 제공"하는 사이트로 소개. 댓글에서 Qwen/Gemma 시리즈 추가 요청, 다음 릴리즈 날짜는 이전 릴리즈 간격 평균으로 추정한다고 작성자 답변. `aireleasetracker.com` 페이지 자체는 HTTP 429로 본문 미확인 | 직접 도메인 경쟁(모델 릴리즈 타임라인+알림), 벤치마크/벤치마크 페이지 URL 구조(HN 링크 `/benchmark/osworld-2.1`) | 사이트 429 → 세부 기능 `미확인` |
| **SmartNews** | AI 뉴스 추천 앱 | TechCrunch 2024-01-12 기사에서 "2023년 어려움: 해고, CEO 교체, 다운로드/활성 사용자 감소"로 언급 | 대중 뉴스 앱의 개인화·리텐션 한계 사례(실패/정체 카테고리와 교차) | 2차 보도 인용(1차 기사 내) |
| **Artifact** (종료) | AI 뉴스 집계·소셜 앱 | TechCrunch 2024-01-12 종료 보도, The Verge 2024-04-02 Yahoo 인수 보도 | "요약·클릭베이트 헤드라인 재작성·개인화"를 시도했으나 제품 정체성 혼선으로 축소된 사례 | 원문 접근 성공 |
| **Nuzzel** (종료) | 소셜 타임라인 기반 뉴스레터/피드 | HN Show HN `33367338`(2022-10-28): Twitter가 인수 후 작년에 종료, 사용자가 Twitter 타임라인 링크를 RSS로 받는 대체 서비스 Alcove 공개 | 소셜 신호 집계의 플랫폼 종속 리스크 사례 | HN API 접근 성공 |
| **Changedetection.io SaaS** | 웹 페이지 변경 감지 + AI 요약 알림 | GitHub README: `$8.99/월` 구독, 셀프호스팅 오픈소스와 동일 기능 + 프록시/지원 | 인접 상용 모델(무료 OSS + 유료 호스팅) | README 접근 성공 |
| **Folo** (app.folo.is) | AI RSS 리더 크로스플랫폼 앱 | GitHub README: App Store "Top 1 News App", Web/iOS/Android/macOS/Windows/Linux 동기화, 무료 | 상용/OSS 하이브리드 제품 UX 기준점 | README 접근 성공 |

### 2.2 최상위 오픈소스 저장소 (GitHub MCP 실측, 2026-12-26 조회)

| 저장소 | Stars | Forks | Open Issues | 최근 push | 라이선스 | 언어 | 핵심 구현 패턴 |
| --- | ---: | ---: | ---: | --- | --- | --- | --- |
| **DIYgod/RSSHub** | 47,806 | 10,335 | (검색 응답 미포함) | 2026-12-26 | AGPL-3.0 | TypeScript | 5,000+ 글로벌 인스턴스, 라우트 생태계, Cloudflare Workers/Vercel/Docker 다중 배포, RSSHub Radar |
| **RSSNext/Folo** | 39,572 | 2,172 | 118 | 2026-12-25 | AGPL-3.0 | TypeScript | AI RSS 리더, Timeline Summary, AI 번역/요약, AI Tasks(예약 브리핑→chat/email), Actions 규칙, MCP, OPML, 커스텀 키보드 단축키 |
| **Thysrael/Horizon** | 18,585 | 2,618 | 3 | 2026-12-26 | MIT | Python | 프로필 기반 0~10 점수 루브릭, 임계값 필터, 토픽 중복 제거, 카테고리 쿼터 다이제스트, 이메일/웹훅/WeChat/GitHub Pages 배달, MCP/Agent Skill |
| **FreshRSS/FreshRSS** | 16,878 | 1,445 | 717 | 2026-12-26 | AGPL-3.0 | PHP | WebSub 푸시, XPath 웹 스크래핑, 확장, Google Reader/Fever API, 20+ 언어, 150피드/22k기사 Raspberry Pi 1 1초 미만 테스트 명시 |
| **miniflux/v2** | 10,078 | 1,015 | 294 | 2026-12-26 | Apache-2.0 | Go | 단일 Go 바이너리+PostgreSQL, 트래커 제거·외부 JS 차단, regex 필터/재작성, 25+ 통합·REST API, 패스키/OIDC 인증, 키보드 단축키 |
| **dgtlmoon/changedetection.io** | 36,658 | 2,365 | 393 | 2026-12-25 | Apache-2.0 | Python | 변경 감지, LLM 변경 요약/AI 규칙, Visual Selector, Browser Steps, Apprise 알림, JSONPath/jq, REST API/OpenAPI, MCP |
| **huginn/huginn** | 50,910 | 4,402 | 693 | 2026-12-26 | MIT | Ruby | 에이전트 방향 그래프(이벤트 생산·소비), 웹훅/MQTT/IMAP 감시, JS/Liquid/jq 변환, 커스텀 Agent gem 확장 |
| **RSS-Bridge/rss-bridge** | 9,425 | 1,291 | 298 | 2026-12-25 | Unlicense | PHP | 피드 없는 사이트용 브리지, JSON/Atom/RSS 출력 |
| **samuelclay/NewsBlur** | 7,731 | 1,053 | 280 | 2026-12-26 | MIT | HTML | 개인 뉴스 리더 + 커뮤니티, Elasticsearch/MongoDB/PostgreSQL/Redis |
| **lobsters/lobsters** | 4,883 | 1,002 | 233 | 2026-12-24 | NOASSERTION | Ruby | 컴퓨팅 링크 집계+토론, RSS 제공 |
| **newsboat/newsboat** | 3,966 | 260 | 422 | 2026-12-26 | MIT | C++ | 터미널 RSS/Atom 리더 |
| **Athou/commafeed** | 3,661 | 418 | 48 | 2026-12-26 | Apache-2.0 | Java | Google Reader 영감 셀프호스팅 리더 |
| **hnrss/hnrss** | 627 | 36 | 28 | **2024-02-16** | (미표기) | Go | HN 커스텀 실시간 RSS (2년 이상 push 없음 → 정체 사례) |
| **clintonwoo/hackernews-react-graphql** | 4,440 | 542 | 26 | **2023-03-04** | MIT | TypeScript | React+GraphQL HN 클론 (3년 이상 push 없음 → 정체 사례) |
| **ourongxing/newsnow** | (MCP 조회 실패, `미확인`) | (미확인) | (미확인) | (미확인) | MIT | TypeScript | 실시간 핫뉴스 집계, 30분 기본 캐시, 적응형 스크래핑 간격(최소 2분), Cloudflare D1, GitHub OAuth 동기화, MCP 서버. README에 "NewsNext 차기 버전 준비, 더 이상 기여를 받지 않음" 명시 |
| **okandship/MODELDROP** | (MCP 조회 실패) | (미확인) | (미확인) | (미확인) | (미확인) | (미확인) | Show HN `46844996`(2026-02-01): 생성 미디어 AI 모델 릴리즈 크로니클, GitHub 이슈 폼 제출·PR 편집·Discussions 연동 |

### 2.3 인접 도메인 베스트 프랙티스 후보
- **changedetection.io**: 변경 감지 + LLM 요약/AI 규칙 + 시각적 선택기 + Apprise 알림 + REST/OpenAPI/MCP. Pulse의 Cursor Changelog HTML 수집·LLM 평가·알림 부재 문제에 직접 이식 가능한 패턴.
- **Huginn**: 에이전트 DAG 이벤트 파이프라인, 커스텀 Agent gem 확장, 소스/액션 분리.
- **RSSHub/RSS-Bridge**: 피드 없는 소스의 라우트/브리지 플러그인 생태계, 다중 런타임 배포(Cloudflare Workers 포함).
- **Horizon**: LLM 점수 루브릭/임계값/토픽 중복 제거/쿼터 밸런싱 다이제스트, MCP 서버 노출, Agent Skill 배포.
- **Folo**: 크로스 디바이스 동기화, Actions 기반 사용자 규칙, 타임라인 요약, TTS, 키보드 단축키/커맨드 팔레트.
- **Miniflux**: 단일 바이너리 최소주의, 트래커 제거, regex 필터/재작성, 25+ 통합, API.
- **FreshRSS**: WebSub 실시간 푸시, XPath 스크래핑, 확장, Google Reader API 호환으로 모바일 앱 생태계 확보.
- **NewsNow**: 적응형 스크래핑 간격, D1 서버리스 저장, OAuth 데이터 동기화.
- **hnrss**: HN 쿼리 기반 커스텀 RSS(참고용).

### 2.4 실패·정체 사례 후보
- **Artifact**: 2024-01-12 종료 발표(시장 기회 부족), 2024-04-02 Yahoo에 기술 자산 인수. TechCrunch는 "제품이 무엇인지 정의되지 못함(Twitter 대체? Pinterest 경쟁? AI 뉴스 엔진?) → 사용자가 일상 워크플로에서의 위치를 알지 못함"을 지적. 또한 AI 요약·클릭베이트 헤드라인 재작성 등 기능 확장이 원래 가치(단순 뉴스 앱)를 희석했다고 보도.
- **Nuzzel**: Twitter 인수 후 종료, 대체 서비스들이 RSS/타임라인 링크 추출로 우회 시도.
- **Google Reader**: 2013년 서비스 종료 이후 사용자들이 뉴스레터/자체 호스팅(TT-RSS, NewsBlur 등)으로 이탈한 HN 다수 기록(1차 HN 코멘트 확인).
- **SmartNews**: 2023년 해고·CEO 교체·다운로드/활성 사용자 감소(TechCrunch).
- **NewsNow**: 차기 버전(NewsNext) 예고와 함께 기여 중단 선언(README).
- **hackernews-react-graphql**: 마지막 push 2023-03-04(실측), 4,440 stars에도 3년 이상 정체.
- **hnrss**: 마지막 push 2024-02-16(실측), 627 stars 정체.

### 2.5 발굴했으나 심층 분석에서 제외한 후보와 사유
| 후보 | 제외 사유 |
| --- | --- |
| Newsboat, RSSGuard, tt-rss | 데스크톱/터미널 로컬 리더 중심으로 Pulse의 웹 실시간 피드 UX·서버리스 아키텍처 이식 가치가 상대적으로 낮음. 단, API 호환 생태계 패턴은 FreshRSS 항목에서 커버 |
| CommaFeed | Google Reader 영감 셀프호스팅 리더로 Miniflux/FreshRSS와 패턴 중복. 3,661 stars·48 open issues로 활발하나 차별 포인트가 적음 |
| NewsBlur | 강력한 리더이나 Miniflux/FreshRSS와 기능군 중복, 대규모 인프라(Elasticsearch 등) 의존으로 서버리스 제약과 거리 |
| RSS-Bridge | RSSHub와 동일한 "피드 생성 브리지" 패턴 중복. Unlicense 장점은 기록하되 심층은 RSSHub로 대표 |
| Huginn | 50.9k stars로 가치가 크나 Rails+MySQL/PostgreSQL 상시 워커 전제라 Pulse(Cloudflare Workers+KV) 이식 범위가 제한적. Phase 3에서 패턴 참조 수준으로만 인용 |
| MODELDROP, AI Release Tracker 사이트 본문 | 직접 fetch 429/전송 오류로 기능 세부 `미확인`. AI Release Tracker는 HN 1차 스레드 기반으로 심층 분석하되 사이트 세부는 미확인으로 표기 |
| SmartNews | 오픈소스/코드베이스 부재로 6축 중 아키텍처·코드 축 검증 불가. 실패 사례 섹션에서만 다룸 |

---

## 3. 최종 심층 분석 대상 선정 (9개 그룹)

선정 기준(가중치):
1. **문제·도메인 근접도(30%)**: AI/기술 릴리즈·루머 신호, 피드 집계, 중복 제거, 알림/브리핑.
2. **이식 가능한 설계 패턴(25%)**: Next.js/RSC·Cloudflare Workers·KV 제약에서 차용 가능한 아키텍처/UX/성능 패턴.
3. **실전 검증도·유지보수 활성도(20%)**: 2026-12 push, 이슈/릴리즈 활동, 채택 규모.
4. **1차 출처 검증 가능성(15%)**: 공식 README/문서/이슈/HN/언론 원문 확인 가능성.
5. **카테고리 커버리지(10%)**: 4개 카테고리 균형.

| ID | 대상 | 카테고리 | 선정 근거 | Phase 3 파일 |
| --- | --- | --- | --- | --- |
| A | **Techmeme** | 직접 경쟁(상용) | 다출처 클러스터링·편집 헤드라인·River 뷰·소셜 반응 결합의 업계 표준. Pulse의 "교차 출처 보강 + 헤드라인 합성"과 정면 비교 가능 | `03a-techmeme.md` |
| B | **AI Release Tracker** | 직접 경쟁(니치 상용/인디) | AI 모델 릴리즈 타임라인+알림이라는 동일 니치. HN 스레드에서 사용자 요청(Qwen/Gemma, 예상 날짜 산정) 확인 | `03b-ai-release-tracker.md` |
| C | **Horizon (Thysrael/Horizon)** | OSS | MIT, 18.6k stars, 2026-02 생성 후 급성장. 프로필 루브릭 점수화·토픽 중복 제거·쿼터 다이제스트·다채널 배달·MCP가 Pulse 루머 평가/다이제스트 고도화에 직접 대응 | `03c-horizon.md` |
| D | **Folo (RSSNext/Folo)** | OSS | 39.6k stars, AGPL-3.0, 2026-12 활발. AI 요약/번역, Actions 규칙, 통합, 단축키, 다중 플랫폼 동기화 UX | `03d-folo.md` |
| E | **RSSHub (DIYgod/RSSHub)** | OSS | 47.8k stars, AGPL-3.0, 5,000+ 인스턴스. 라우트 생태계·Cloudflare Workers 배포·소스 확장 구조 | `03e-rsshub.md` |
| F | **Miniflux v2** | OSS | Apache-2.0, 10.1k stars. 단일 바이너리 최소주의, 트래커 제거, regex 필터/재작성, 25+ 통합, 인증/보안 모델 | `03f-miniflux.md` |
| G | **FreshRSS** | OSS | AGPL-3.0, 16.9k stars. WebSub 푸시, XPath 스크래핑, 확장, Google Reader/Fever API로 앱 생태계 확보 | `03g-freshrss.md` |
| H | **changedetection.io** | 인접(OSS+상용) | Apache-2.0, 36.7k stars. LLM 변경 요약/AI 규칙, Visual Selector, Apprise 알림, REST/OpenAPI/MCP — Pulse 수집·평가·알림 확장에 직접 참고 | `03h-changedetection.md` |
| I | **실패·정체 사례군** (Artifact, Nuzzel, Google Reader, SmartNews, NewsNow, hackernews-react-graphql, hnrss) | 실패·정체 | 제품 정체성 혼선, 플랫폼 종속, 유지보수 중단, 차기 버전 대기 중 기여 중단 등 Pulse가 반복할 안티패턴 | `03i-failures-stagnation.md` |

---

## 4. 자동 결정 내역 (Phase 2)
- **직접 경쟁 상용 후보 범위**: AI 릴리즈/테크 뉴스 집계로 한정(Techmeme, AI Release Tracker, SmartNews, Artifact, Nuzzel, Folo 유료/앱, changedetection SaaS). 일반 뉴스 앱(Apple News, Google News)은 도메인 특화도가 낮아 제외.
- **GitHub 스타 기준**: "스타 수보다 설계 품질 우선" 원칙에 따라 스타 하한을 두지 않고, 도메인 적합성+2026년 유지보수 활동+패턴 이식성으로 선정. 그 결과 627~50,910 stars 범위에서 선정.
- **실패 사례 심층 범위**: 폐쇄 서비스 4개(Artifact, Nuzzel, Google Reader, SmartNews) + OSS 정체 3개(NewsNow, hackernews-react-graphql, hnrss)를 하나의 그룹 파일(`03i`)로 묶어 6축 대조.
- **제외 후보 처리**: 제외 사유를 표로 남기고, 관련 패턴은 인용(예: Huginn의 에이전트 DAG, RSS-Bridge의 Unlicense)하는 방식으로 보존.
- **미확인 처리**: `aireleasetracker.com`/`modeldrop.fyi` 직접 페이지, NewsNow 저장소 메타데이터는 접근 실패로 `미확인` 표기하고 HN/README 1차 자료만 근거로 사용.
