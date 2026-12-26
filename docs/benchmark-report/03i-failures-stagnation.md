# 03i. 실패·정체 사례군 — 6축 대조 및 Pulse 안티패턴 도출

- 대상군:
  1. **Artifact** (AI 뉴스 집계·소셜 앱, 2024 종료 → Yahoo 기술 자산 인수)
  2. **Nuzzel** (소셜 타임라인 기반 뉴스 피드, Twitter 인수 후 종료)
  3. **Google Reader** (RSS 리더, 2013-07-01 종료)
  4. **SmartNews** (AI 뉴스 추천 앱, 2023 사용자/다운로드 급감)
  5. **NewsNow** (ourongxing/newsnow, OSS 실시간 핫뉴스, 차기 버전 대기 중 기여 중단 선언)
  6. **hackernews-react-graphql** (clintonwoo/hackernews-react-graphql, OSS HN 클론, 2023-03-04 이후 push 없음)
  7. **hnrss** (hnrss/hnrss, OSS HN 커스텀 RSS, 2024-02-16 이후 push 없음)
- 1차 출처: TechCrunch 2024-01-12(Artifact 종료), The Verge 2024-04-02(Yahoo 인수), Google 공식 블로그 2013-03-13("A second spring of cleaning"), TechCrunch 2024-01-08(SmartNews), NewsNow `README.md`, GitHub MCP 메타데이터(hackernews-react-graphql, hnrss), HN Algolia 코멘트(예: `39906695`, `39908009`, `8709545`, `8331046`, `33367338`).

---

## 1. 기능 완성도 및 엣지 케이스

### 각 사례의 기능/운영 실태
- **Artifact**: The Verge/TechCrunch 보도 — SmartNews 유사 뉴스 리더로 출발해 AI 요약, 클릭베이트 헤드라인 재작성, 개인화 추천, 사용자 큐레이션/포스트/댓글 소셜 기능까지 빠르게 확장. TechCrunch 원문: "the slate of changes had perhaps diluted the original value of the product, which was a simple news app... The end result was something more akin to a Twitter replacement — but that's a market with numerous competitors". 사용자 수: 다운로드/확장 한계, Artifact는 "core news capability"를 2024년 2월 말까지 유지 후 종료, 2024-04-02 Yahoo가 기술 자산 인수("acquiring Artifact's tech rather than its team").
- **Nuzzel**: HN Show HN `33367338`(2022-10-28) 작성자 설명: "after Twitter acquired and shut it down last year, the basic idea is that you connect your Twitter account and receive a unique RSS feed that gives you all the links that would show up in your Twitter timeline" — 즉 핵심 기능이 **제3자 플랫폼(Twitter) API/타임라인에 전적으로 종속**되어 플랫폼 인수 후 종료.
- **Google Reader**: Google 공식 블로그 원문 "We launched Google Reader in 2005... While the product has a loyal following, over the years usage has declined. So, on July 1, 2013, we will retire Google Reader. Users and developers interested in RSS alternatives can export their data, including their subscriptions, with Google Takeout". 종료는 2013년 "second spring of cleaning" 70개 서비스 정리의 하나.
- **SmartNews**: TechCrunch 2024-01-08 원문 — 2023년 1월 대규모 해고(비일본 직원 40% 감원 보도), CEO 교체, Appfigures 기준 2023년 일일 다운로드 절반/2022년 대비 1/4 미만, Sensor Tower 기준 2023 Q1~Q3 월평균 170만 DAU(전년 대비 28% 하락), 월간 500만~600만 MAU(전년 대비 30% 하락), 2021년 $2B 밸류에이션 이후 추가 지분 라운드 없음. 기능 이슈: "SmartTake" 긍정 뉴스 섹션이 여전히 자극적 뉴스(암살/살인/작가 파업 등)를 노출해 비판받았고, "Project Atlas" 앱 개편은 2023년 말 예정에서 지연.
- **NewsNow**: README — 실시간 핫뉴스, GitHub OAuth 데이터 동기화, 30분 기본 캐시(로그인 사용자 강제 새로고침), 소스 업데이트 빈도 기반 **적응형 스크래핑 간격(최소 2분)**, Cloudflare D1, MCP 서버. 그러나 "The new version is coming soon and we will no longer accept contributions", "NewsNext, the next gen of NewsNow, is coming soon" — **차기 버전 예고와 함께 기여 중단**.
- **hackernews-react-graphql**: React+GraphQL HN 클론, 4,440 stars, 마지막 push 2023-03-04(2026-12-26 조회 기준 약 3년 9개월 정체), open issues 26.
- **hnrss**: HN 커스텀 실시간 RSS, 627 stars, 마지막 push 2024-02-16(약 2년 10개월 정체), open issues 28.

### Pulse 대조
| 항목 | 실패/정체 사례 | Pulse (현재) | 시사 |
| --- | --- | --- | --- |
| 제품 포지셔닝 | Artifact: 뉴스 앱→소셜→디스커버리로 표류 | 공식/루머 이중 트랙 + AI 평가로 명확 | **포지셔닝 유지 필수**: 소셜/커뮤니티 기능을 무분별히 추가하지 않음 |
| 외부 플랫폼 종속 | Nuzzel: Twitter 타임라인 종속 | RSS/Atom/공개 API 위주, HN Algolia·OpenRouter 의존 | 외부 API 정책 변경 리스크 항상 존재 → 소스별 대체 경로 필요 |
| 데이터 이식성 | Google Reader: Takeout 내보내기 있었음 | 스토어 250건 상한, 아카이브/내보내기 없음 | **Export(JSON/RSS/OPML) 필수** |
| 수명/유지보수 | hnrss, hackernews-react-graphql: 수년간 정체 | 활발(2026-12 커밋) | 기여자 온보딩/문서/라이선스 없으면 정체 위험 |
| 전환기 기여 중단 | NewsNow: 차기 버전 예고 후 PR/이슈 중단 | 없음 | **차기 버전(리라이트) 예고 시 기존 사용자/기여자 continuity 계획 필수** |
| 마케팅/리텐션 | SmartNews: 다운로드/DAU 급감, 기능 개편 지연 | 사용자 지표 없음 | 제품만 만들고 유입/리텐션 루프(알림/공유/SEO) 부재 시 같은 위험 |

---

## 2. UX/UI 및 인터랙션 디자인

### 사례별 UX 교훈
- **Artifact**: TechCrunch 원문 — "it hadn't quite defined what it wanted to be — a Twitter-esque conversation and discovery platform, a Pinterest rival for discovering interesting links or an AI-powered news engine. That may have led to a missed opportunity to capture users' attention, as users didn't know how the app would fit into their usual workflows."
  - → **기능 확장이 핵심 가치(단순 뉴스 읽기)를 희석**했고, 사용자가 "일상 워크플로에서의 위치"를 이해하지 못했다.
- **Nuzzel**: 사용자들은 Twitter 타임라인 링크를 RSS로 받는 대체재(Alcove)를 찾았지만(Show HN `33367338`), HN 코멘트 `39906695`(Artifact 관련)에서 사용자 TySchultz가 "My news app, Quill, focuses more on completion than endless scrolling... ~10 stories a day and you can be done"이라고 언급 — **무한 스크롤 대신 완료형(하루 10개) 뉴스 경험**에 대한 수요가 존재.
- **Google Reader 종료 후**: HN 코멘트에서 사용자가 뉴스레터로 이동하거나(`8709545`: "Ever since Google Reader shut down, I've stopped using RSS. I much prefer to get newsletters in my inbox now"), 뉴스레터/자체 호스팅(`8331046`: ttrss로 이동, theoldreader가 100피드 제한 후 30개 피드 삭제)으로 이탈.
- **SmartNews**: 긍정 뉴스 섹션조차 자극적 콘텐츠를 노출("doomscrolling" 비판), TechCrunch는 "lapsed product iterations and feature launches likely contributed to falling consumer interest" 인용.
- **NewsNow**: README "Clean and elegant UI design for optimal reading experience" — UI 품질이 강조 포인트.

### Pulse 대조 및 차용/회피 원칙
- **회피**: Artifact식 기능 표류(소셜 포스트/댓글/디스커버리 엔진을 동시에 추구) — Pulse는 "AI·컴퓨팅 공식 릴리즈와 루머 신호의 신뢰도 평가"에 집중하고, 소셜 기능은 추가하지 않는다.
- **회피**: SmartNews식 자극적/저품질 콘텐츠 혼입 — Pulse 루머 트랙은 credibility/caveat로 품질을 표시하므로, `low`/`unverified` 루머를 기본 노출할 때 필터/라벨을 더 명확히 하고(현재 credibility 필터 존재), "신호 우선(zero fluff)" 원칙을 유지.
- **차용**: HN 코멘트 `39906695`의 "완료형 뉴스"(하루 브리핑) — Horizon의 다이제스트와 동일 방향. Pulse에 "오늘의 신호" 요약(완료형) 추가.
- **차용**: Google Reader 생태계 교훈 — 데이터 Export와 표준 API. Pulse는 RSS 2종만 있고 항목 Export/OPML/읽음 상태 내보내기가 없다.
- **회피**: NewsNow의 전환기 기여 중단 — Pulse가 리라이트/구조 개편을 할 때 기존 `/api/updates` 계약과 RSS URL을 유지하고, 변경 시 deprecation 기간을 둔다.

---

## 3. 아키텍처 및 코드베이스 설계

### 사례별 구조적 원인
- **Artifact**: 빠른 기능 이터레이션(리더→큐레이션→소셜→디스커버리)이 아키텍처/제품 복잡도를 키웠고, TechCrunch는 "it hadn't quite defined what it wanted to be"로 요약. The Verge는 Yahoo가 "content taxonomy and recommendation systems", "how the content is categorized, what signals feed into that content" 기술을 인수했다고 보도 — **분류 체계와 추천 신호가 핵심 자산**임을 확인.
- **Nuzzel**: Twitter API 의존. Show HN `33367338` 이후 Alcove도 Twitter 계정 연결 기반 → 플랫폼 종속 지속.
- **NewsNow**: README — `shared/sources`와 `server/sources` 디렉토리에 타입 정의 + "clean architecture"로 소스 추가, 적응형 스크래핑 간격, D1 권장. 구조적으로 잘 정리되어 있었으나 차기 버전(NewsNext)으로 방향 전환하며 기여 중단. 저장소 메타데이터(stars 등)는 MCP 조회 실패로 `미확인`.
- **hackernews-react-graphql / hnrss**: 소스 규모는 작지만 각각 4,440/627 stars로 수요는 있었음에도 유지보수 동력이 끊김(마지막 push 2023-03-04 / 2024-02-16 실측).

### Pulse 대조 및 도입 가능 패턴
- **Artifact의 교훈 — 분류/추천 신호의 자산화**: Yahoo가 산 것은 앱이 아니라 "content taxonomy + recommendation signals"였다. Pulse는 이미 `UpdateItem`에 `vendor/category/importance/audiences/track/rumor.credibility/evidenceBasis/rumorType`이 구조화되어 있다(`src/lib/types.ts`). 이 **분류 메타데이터를 검색/추천/브리핑의 1급 시민으로 활용**하고, 메타데이터 품질(분류 정확도, 누락률)을 지표화해야 한다.
- **Nuzzel의 교훈 — 소스 다각화**: Pulse는 44개 소스 중 GitHub/HN/OpenRouter 등 외부 API 의존이 크다. 소스별 대체 경로(예: GitHub Atom 실패 시 GitHub REST/웹훅, HN Algolia 실패 시 HN Firebase API/RSS)를 `SourceConfig`에 `fallbackUrls?`로 정의 가능.
- **Google Reader의 교훈 — 표준 API/Export**: Google Reader API는 FreshRSS/Miniflux가 호환을 유지해 생태계가 살아남았다. Pulse는 표준 RSS 2.0 + JSON API는 있으나 GReader API 호환은 없다. 우선순위는 낮지만 Export(JSON/OPML)와 RSS 필터 파라미터가 현실적 대안.
- **NewsNow의 교훈 — 적응형 폴링/캐시**: NewsNow README "Adaptive scraping interval (minimum 2 minutes) based on source update frequency to optimize resource usage and prevent IP bans" — Pulse는 15분 고정 크론 로테이션. 소스별 업데이트 빈도(예: llama.cpp는 하루 수십 릴리즈, SemiAnalysis는 주 1~2회)에 따라 수집 주기를 차등화하면 Actions 시간/IP 차단 리스크를 줄인다. 현재 `sync.ts`는 도메인/트랙 단위 15분 로테이션으로 28개 소스를 매번 수집한다(`scheduled-sync.yml`).
- **hackernews-react-graphql/hnrss의 교훈 — 유지보수 지속성**: 라이선스·기여 가이드·테스트·릴리즈 노트가 있어도 단일 메인테이너 번아웃/방향 전환으로 정체된다. Pulse는 `AGENTS.md`/테스트 40파일/CI가 있어 기반은 좋으나, **기여자용 문서(아키텍처/소스 추가 가이드)와 릴리즈 정책**이 부족하다(README 외 CONTRIBUTING/LICENSE 없음 — Phase 1 glob 기준).

---

## 4. 성능 및 최적화

### 사례별 성능 교훈
- **SmartNews**: TechCrunch — "deliver the news in a zippy, AMP-style streamlined format and sell advertising against its traffic"가 초기 성공 요인이었으나, 후기에 "lapsed product iterations and feature launches likely contributed to falling consumer interest and interaction". 성능/포맷 우위만으로는 리텐션을 유지하지 못함.
- **Google Reader**: 공식 종료 사유는 "over the years usage has declined" — 성능 문제가 아니라 사용량 감소. RSS 소비의 주류 이탈(소셜/추천 피드로 이동)이 배경.
- **NewsNow**: 30분 캐시 + 적응형 스크래핑 간격으로 리소스/차단 최적화.
- **hnrss**: HN API를 실시간 폴링해 커스텀 RSS 생성 — 소규모 유틸리티의 전형적 성공 후 정체.
- **hackernews-react-graphql**: 범용 JS/GraphQL HN 클론으로 2017년 당시 최신 스택 채택.

### Pulse 대조
- Pulse는 "체감 속도"(SSR 초기 20건, ETag 304, 5분 폴링, 엣지 KV)에서 이미 기본기가 있으나, **수집 주기 최적화(소스별 차등)**와 **리텐션 루프(알림/브리핑/공유)**가 약하다.
- **차용 포인트**:
  1. **소스별 수집 주기 정책**: `SourceConfig`에 `pollIntervalMinutes?`(기본 15, llama.cpp 15, SemiAnalysis 60 등)를 두고, `scheduled-sync.yml`에서 현재 UTC 시각 기준 수집 대상 필터링. 단순하지만 Actions 실행 시간과 외부 요청량을 줄인다. (`sync.ts`의 `targetSources` 필터에 조건 추가)
  2. **ETag/조건부 요청 유지**: 현재 수집기 `fetchText`는 소스별 ETag/Last-Modified를 스냅샷에 저장해 304를 활용(`collectors.ts:484-491`). 소스별 주기 차등과 결합하면 이점이 커진다.
  3. **캐시 계층**: RSSHub/NewsNow 사례처럼 엣지 캐시 + 소스별 폴링 주기로 KV 읽기/외부 요청을 제어.
  4. **리텐션 지표**: SmartNews처럼 유입 후 이탈을 측정하지 않으면 기능 개편이 역효과를 낼 수 있다. Cloudflare Web Analytics(이미 HTML에 beacon 포함 실측)로 방문/체류/재방문을 최소 지표로 추적하고, 기능 변경 전후 비교.

---

## 5. 안정성, 보안 및 운영성

### 사례별 운영 리스크
- **Artifact**: 시장 기회 부족 판단 → 투자 중단 → 종료 → 자산 매각. TechCrunch: "the market opportunity wasn't big enough to warrant continued investment".
- **Nuzzel**: 플랫폼(Twitter) 인수로 API/서비스 종료. 사용자 데이터 이전 경로는 RSS 대체재로 우회.
- **Google Reader**: Takeout으로 구독 데이터 내보내기 제공 후 종료(공식 블로그 원문) — **데이터 이식성은 종료 시에도 최소 신뢰를 유지**한 사례.
- **SmartNews**: 리더십 교체/해고로 제품 이터레이션 지연, Glassdoor 평점 3점 미만(TechCrunch 인용).
- **NewsNow**: 차기 버전 예고 + 기여 중단 → 유지보수 공백 리스크.
- **hackernews-react-graphql / hnrss**: 수년간 커밋 없음 → 의존성 보안 패치/호환성 깨짐 리스크.

### Pulse 대조
| 항목 | 실패/정체 사례 | Pulse 대응 상태 |
| --- | --- | --- |
| 데이터 내보내기 | Google Reader Takeout 제공 | 없음 → **추가 필요** |
| 플랫폼 종속 완화 | Nuzzel 무대응 | 소스별 단일 경로 → **fallback 필요** |
| 유지보수 문서/거버넌스 | hnrss 등 정체 | README/AGENTS/CI 있음, CONTRIBUTING/LICENSE 없음 |
| 관측성/리텐션 | SmartNews 지표 악화 후 대응 | Cloudflare analytics만, 제품 지표 정의 없음 |
| 보안 패치 | 정체 저장소 취약 | Dependabot/의존성 고정 정책 `미확인` → CI에 `npm audit`/lockfile 검증 추가 권장 |

- **차용 포인트**:
  1. **Kill switch/fallback 소스**: `SourceConfig`에 `enabled`는 있으나 런타임 비활성화는 코드 수정. KV/환경변수로 소스 비활성 목록을 받아 장애 소스를 즉시 끌 수 있게.
  2. **Export API**: `/api/export?format=json|opml`로 스토어/소스 목록 내보내기(개인정보 없음, 공개 데이터).
  3. **종료/이전 정책 문서**: 서비스 지속성/데이터 이전/API deprecation 정책을 README에 명시(Google Reader가 사용자 신뢰를 지킨 방식).
  4. **기여 거버넌스**: CONTRIBUTING(소스 추가/수집기 작성/테스트), LICENSE, 이슈/PR 템플릿, `CODE_OF_CONDUCT`를 추가해 정체 리스크 완화.

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### 사례별 1차 피드백/원인
- **Artifact**:
  - TechCrunch(2024-01-12): 제품 정체성 혼선("hadn't quite defined what it wanted to be"), "users didn't know how the app would fit into their usual workflows", 기능 확장이 원래 가치 희석.
  - HN 코멘트 `39906695`(TySchultz): "Last year artifact inspired me to build out my own AI news app... focuses more on completion than endless scrolling... ~10 stories a day and you can be done" — 사용자가 원한 것은 완료형 뉴스 경험.
  - HN 코멘트 `39908009`(redbell): 종료 팝업 원문 — "While Artifact will no longer operate as a standalone app or site, the proprietary AI-powered personalization technology... will live on and be integrated across Yahoo".
  - The Verge(2024-04-02): Artifact 공동창업자 "We have built something that a core group of users love, but we have concluded that the market opportunity isn't big enough"; Yahoo는 1.85억 월간 방문자를 보유.
- **Nuzzel**:
  - HN `33367338`: "after Twitter acquired and shut it down last year" — 대체 서비스는 RSS 피드로 우회.
- **Google Reader**:
  - 공식 블로그: "While the product has a loyal following, over the years usage has declined."
  - HN 다수: 뉴스레터 전환(`8709545`), ttrss/theoldreader 이동 후 theoldreader 무료 100피드 제한으로 이탈(`8331046`) — **무료 플랜 제한/서비스 종료가 이탈 트리거**.
- **SmartNews**:
  - TechCrunch(2024-01-08): 2023년 다운로드 절반, DAU -28%, MAU -30%, SmartTake 품질 비판, Project Atlas 지연, 리더십 교체.
- **NewsNow**:
  - README: "NewsNext ... coming soon, join the waitlist", "The new version is coming soon and we will no longer accept contributions".
- **hackernews-react-graphql / hnrss**:
  - GitHub MCP 실측: 마지막 push 2023-03-04 / 2024-02-16, open issues 26 / 28.

### 핵심 칭찬 포인트 (이들이 얻었던 호응)
1. **Artifact**: AI 요약/헤드라인 재작성/개인화 추천 기술의 품질 — Yahoo가 기술 자산을 인수할 정도.
2. **Nuzzel**: Twitter 타임라인 링크의 자동 큐레이션(사용자가 직접 찾을 필요 없음).
3. **Google Reader**: 단순·빠른 RSS 리더 + 생태계(Google Takeout 내보내기).
4. **SmartNews**: AMP 스타일 경량 포맷 + 개인화 추천 + 퍼블리셔 파트너십.
5. **NewsNow**: "Clean and elegant UI", 적응형 스크래핑, D1 서버리스, OAuth 동기화, MCP.
6. **hnrss**: HN의 원하는 스토리만 커스텀 RSS로 받는 실용성.

### 최악의 불만/이탈 트리거 Top 5 (근거 기반)
1. **제품 정체성/워크플로 불명확(Artifact)**: 무엇을 위한 앱인지 사용자가 이해하지 못함 → 일상 사용 습관 형성 실패.
2. **플랫폼 종속/API 종료(Nuzzel, Google Reader)**: 제3자 플랫폼 정책 변경·서비스 종료로 기능 소멸.
3. **콘텐츠 품질/자극적 피드(SmartNews)**: "doomscrolling" 콘텐츠와 긍정 섹션의 실패 — 리텐션 하락.
4. **차기 버전 대기 중 유지보수/기여 중단(NewsNow)**: 버그/소스 요청 대응 중단.
5. **장기 정체(hackernews-react-graphql, hnrss)**: 수년간 업데이트 없음 → 의존성/API 변경 미대응.

### Pulse가 반복하지 말아야 할 안티패턴 (요약)
- 범용 소셜/커뮤니티 기능으로 제품 정체성 확장(Artifact).
- 핵심 소스를 단일 외부 API에만 의존(Nuzzel).
- 데이터 내보내기/표준 API 부재(Google Reader 교훈의 반대).
- 무한 스크롤·자극적 콘텐츠로 체류 시간만 좇기(SmartNews) — Pulse의 "완료형 브리핑"과 "신호 우선" 원칙 유지.
- 차기 버전/리라이트를 이유로 기존 사용자/기여자 continuity 중단(NewsNow).
- 문서/라이선스/기여 가이드 없이 단일 메인테이너에만 의존(hackernews-react-graphql, hnrss).

---

## 7. Pulse 적용 시사점 요약
1. **완료형 "오늘의 신호" 브리핑**으로 무한 스크롤과 차별화(Artifact/HN 사용자 요구).
2. **Export + 표준 RSS 파라미터 + 대체 소스 경로(fallback)**로 플랫폼 종속/데이터 이식성 리스크 완화.
3. **소스별 차등 수집 주기 + 런타임 소스 비활성화(kill switch)**.
4. **제품 지표/리텐션 측정**(Web Analytics 최소 세트) 및 기능 변경 전후 비교.
5. **거버넌스 문서**(CONTRIBUTING/LICENSE/이슈·PR 템플릿/deprecation 정책)로 유지보수 지속성 확보.
