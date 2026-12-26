# 03. Deep-Dive Analysis — 6대 축 대조 인덱스 및 교차 분석

- 작성일: 2026-12-26
- 기준 프로젝트: Pulse (`C:\Users\qqeew\Projects\pulse`, 커밋 `9fb07ea`)
- 세부 대상별 원문: 아래 `03a`~`03i` 하위 파일에 6개 축(기능 완성도/엣지 케이스, UX/UI, 아키텍처, 성능, 안정성·보안·운영, 실제 사용자 피드백)을 대상별로 1:1 대조 기록.

---

## 1. 대상별 하위 파일 인덱스

| 파일 | 대상 | 카테고리 | 라이선스 | 실측 규모(2026-12-26) | 핵심 벤치마킹 포인트 |
| --- | --- | --- | --- | --- | --- |
| `03a-techmeme.md` | Techmeme | 직접 경쟁(상용) | 독점(비공개) | 비공개, 2005~, 5개 대륙 편집팀 | 다출처 "More:" 클러스터 카드, 서술형 헤드라인, River 뷰, Archives 스냅샷, Leaderboards |
| `03b-ai-release-tracker.md` | AI Release Tracker | 직접 경쟁(니치) | `미확인` | 사이트 429로 세부 `미확인`, HN 스레드 `46119002` | 모델 시리즈 타임라인, 예상 다음 릴리즈 날짜, 벤치마크 페이지(`/benchmark/{slug}`), 알림 |
| `03c-horizon.md` | Horizon (Thysrael/Horizon) | OSS | MIT | 18,585 stars / 2,618 forks / open issues 3 | 프로필 0~10 루브릭, 토픽 중복 제거, 카테고리 쿼터 다이제스트, 다채널 배달, MCP/Agent Skill |
| `03d-folo.md` | Folo (RSSNext/Folo) | OSS | AGPL-3.0 | 39,572 stars / 2,172 forks / open issues 118 | 커맨드 팔레트/단축키, Timeline Summary, AI Tasks, Actions, 통합 8종, 크로스플랫폼 동기화 |
| `03e-rsshub.md` | RSSHub (DIYgod/RSSHub) | OSS | AGPL-3.0 | 47,806 stars / 10,335 forks | 라우트 생태계, 캐시 claim 조정, 다중 런타임 배포, 미들웨어(접근제어/안티핫링크/트래이스) |
| `03f-miniflux.md` | Miniflux v2 | OSS | Apache-2.0 | 10,078 stars / 1,015 forks / open issues 294 | 단일 바이너리 최소주의, 워커 풀, regex block/keep 필터, 29개 통합, GReader/Fever API |
| `03g-freshrss.md` | FreshRSS | OSS | AGPL-3.0 | 16,878 stars / 1,445 forks / open issues 717 | WebSub 푸시, XPath 스크래핑, 사용자 쿼리 재공유, Export/Import 서비스, GReader API |
| `03h-changedetection.md` | changedetection.io | 인접(OSS+상용) | Apache-2.0 | 36,658 stars / 2,365 forks / open issues 393 | LLM intent 기반 노이즈 억제, diff 요약, Apprise 알림, Visual Selector/Browser Steps, OpenAPI/MCP, 플러그인 API |
| `03i-failures-stagnation.md` | 실패·정체 사례군 (Artifact, Nuzzel, Google Reader, SmartNews, NewsNow, hackernews-react-graphql, hnrss) | 실패·정체 | 혼합(Artifact/Nuzzel/Google Reader/SmartNews 독점·종료, NewsNow MIT, hackernews-react-graphql MIT, hnrss 미표기) | Artifact 2024 종료, Nuzzel 2022 종료, Google Reader 2013 종료, SmartNews 2023 MAU -30%, NewsNow 기여 중단, hackernews-react-graphql 마지막 push 2023-03-04, hnrss 2024-02-16 | 안티패턴 6종(정체성 표류, 플랫폼 종속, Export 부재, 자극적 콘텐츠, 전환기 기여 중단, 장기 정체) |

---

## 2. 6대 축 교차 비교 매트릭스

### 2.1 기능 완성도 및 엣지 케이스
| 축 | Pulse 현재 | 벤치마크 최상위 | 가장 시급한 격차 |
| --- | --- | --- | --- |
| 소스 수/수집 방식 | 44개(ai 28, hw 16), 5종 수집기, Actions 15분 로테이션 | RSSHub 수백 라우트(5,000+ 인스턴스), Horizon 9종 소스(HN/Reddit/X/GitHub 등) | 소스 확장 구조(플러그인/레지스트리), JS 렌더 사이트 대응 |
| 중복 제거/클러스터링 | Stage 1 canonical URL + Stage 2 LLM merges, corroboratingSources ≤10 | Techmeme 아날로그 편집 클러스터 + 소셜 반응 묶음, Horizon URL 정규화(추적 파라미터 16종)+AI 토픽 병합 | 추적 파라미터 정규화 보강, "More:" 접기 UI, 토픽 단위 중복 제거 |
| 루머 평가/신뢰도 | `RumorEvaluation`(credibility/evidenceBasis/claim/impact/evidenceSummary/caveat), 무료 Gemini 체인+OpenRouter+규칙 폴백 | 해당 없음(경쟁자 대부분 부재) — Pulse 고유 강점 | 신뢰도 점수 캘리브레이션/표본 검증 |
| 다이제스트/브리핑 | 없음(최신순 피드) | Horizon 프로필 루브릭+임계값+쿼터 다이제스트, Folo Timeline Summary, Techmeme 헤드라인 | **다이제스트/완료형 브리핑 부재** |
| 알림/배달 | RSS 2종(`/ai/rss.xml`, `/compute/rss.xml`)만 | changedetection Apprise 100+, Horizon Email/Webhook/WeChat, Folo AI Tasks, AI Release Tracker 알림 | **알림/구독 전달 경로 부재** |
| 사용자 정의 소스/규칙 | 고정 카탈로그, pinned vendor(localStorage), 고정 필터 9종 | FreshRSS 사용자 피드/쿼리, Miniflux regex block/keep, Folo Actions | 사용자 규칙/저장 검색 부재 |
| 아카이브/과거 탐색 | 스토어 상한 official 150 / rumor 100, 날짜 탐색 없음 | Techmeme Archives 스냅샷, FreshRSS/Miniflux DB 장기 보존 | **아카이브/시점 탐색 부재** |
| 딥링크/공유 | 카드 permalink 없음(필터 URL만 공유) | Techmeme 스토리 앵커/River, AI Release Tracker 엔티티 페이지 | 항목 permalink/공유 |
| API/통합 | `/api/updates`, `/api/sources` JSON, RSS | changedetection OpenAPI+MCP, Folo MCP, Horizon MCP/Agent Skill, Miniflux 29개 통합 | **OpenAPI/MCP/웹훅 부재** |

### 2.2 UX/UI 및 인터랙션
| 축 | Pulse 현재 | 벤치마크 최상위 | 차용 방향 |
| --- | --- | --- | --- |
| 정보 밀도/레이아웃 | 카드형 단일 컬럼 + 필터 도크 + sticky chrome, 컴팩트/River 뷰 없음 | Techmeme 고밀도 스토리 카드+River, Folo 3-column/커맨드 메뉴 | 선택형 River/컴팩트 뷰(기존 뷰 유지) |
| 헤드라인/콘텐츠 표현 | 공식은 원문 제목(버전 문자열) 그대로, 루머는 LLM 합성 | Techmeme 서술형 헤드라인("anecdotally superior to original title" HN `16055611`) | 공식 릴리즈 맥락 헤드라인 합성 |
| 키보드/파워유저 | 트랙 탭 Arrow 키, skip link, 모달 포커스트랩 | Folo 커스텀 단축키+커맨드 팔레트, Miniflux 단축키/제스처 | Cmd/Ctrl+K 팔레트, j/k/o/r 단축키 |
| 상태 피드백 | aria-live polite/assertive, 에러 배너+재시도, 로딩 opacity, 빈 상태 | Folo 온디맨드 AI 요약/번역, Horizon 대화형 위자드, changedetection diff 뷰 | 스켈레톤 카드, 온디맨드 번역/요약 |
| 테마/반응형/접근성 | 시스템/라이트/다크, FOUC 방지, `min-h-10` 터치 타깃, aria-labelledby tabpanel | FreshRSS 24개 언어, Miniflux 24개 언어(단, 도메인상 Pulse는 영/한 유지 타당) | 접근성 우위 유지 + 단축키/팔레트 보강 |
| 개인화/읽음 상태 | pinned vendor만 localStorage | Folo 읽음/스타/Spotlight, Miniflux/ FreshRSS 읽음 상태 | 읽음/북마크/키워드 강조(localStorage) |
| Folo 이슈 #4651 교훈 | 현재 단순 레이아웃 | UI 개편으로 읽기 효율 악화 불만 | 기존 레이아웃 제거 금지, 프리셋 추가 방식 |

### 2.3 아키텍처/코드베이스
| 축 | Pulse 현재 | 벤치마크 최상위 | 차용 방향 |
| --- | --- | --- | --- |
| 수집기 구조 | `collectors.ts` 1,137줄 switch | RSSHub 라우트 레지스트리, Horizon `scrapers/`+`extractors/`, Miniflux `reader/*` | 수집기 모듈 분리+레지스트리 |
| 오케스트레이션 | `sync.ts` `runSyncInternal` 약 350줄이 수집~번역~저장 | Horizon `orchestrator.py`+`processing/*` 단계 분리, changedetection 큐/워커 | 단계 함수화+pipeline 테스트 |
| 스토리지 | KV JSON 블롭 1개 + 파일 폴백 | FreshRSS DAO 다중 DB, Miniflux PostgreSQL, NewsNow D1, changedetection store/queue | `ArchiveStore` 인터페이스(R2/D1) 단계 도입 |
| 클라이언트 상태 | `UpdateFeedClient.tsx` 1,169줄에 필터/폴링/테마/모달/알림 집중 | Folo react-query+jotai+packages/internal, Horizon MCP 분리 | 커스텀 훅 분리, 키 기반 캐시 |
| 확장 구조 | 소스 유형 switch, 고정 `SOURCES` | changedetection pluggy 플러그인, Miniflux integrations/<name>, Horizon profiles Markdown | 플러그인 API/설정 데이터화 |
| API 계약 | `/api/updates`/`/api/sources` 타입+테스트, OpenAPI 없음 | changedetection OpenAPI 스펙 | OpenAPI YAML+CI 검증 |
| 국제화 | en 소스+ko 타입 검증(컴파일 안전) | FreshRSS 24개 언어 자동 진행률, Folo i18next | 유지(강점) |
| 라이선스/거버넌스 | LICENSE/CONTRIBUTING 없음 | MIT/Apache/AGPL 명시+CONTRIBUTING+SECURITY | 자체 라이선스/기여 문서 추가 |

### 2.4 성능/최적화
| 축 | Pulse 현재(실측) | 벤치마크 최상위 | 차용 방향 |
| --- | --- | --- | --- |
| 초기 로딩/번들 | `dist/client` 1,046,617 bytes, 최대 JS 청크 218,755 bytes, `/ai` async 3청크+preload 10청크 | Techmeme 정적 HTML 경량, Miniflux 미니멀 | 번들 예산 CI 검사, 컴포넌트 지연 로드 확대 |
| 렌더링 | 카드 20건 단위 증분, 최대 100건, 가상화 없음, `memo` 카드 | Techmeme 스토리 접기 나열 | 교차 출처 접기, 가상화는 100건 초과 시 검토 |
| 서버/API | KV 전체 읽기+선형 필터, ETag 304, `max-age=30, swr=120` | RSSHub 캐시 claim+재시도, NewsNow 적응형 스크래핑+30분 캐시 | 엣지 Cache API, 소스별 차등 수집 주기 |
| 수집 동시성 | 도메인 소스 전체 `Promise.allSettled`, 소스 10초 타임아웃/5MB 상한 | RSSHub 원자적 캐시 claim, Miniflux 워커 풀/프록시 로테이터 | 도메인별 동시성 제한, 소스별 fetch 옵션 |
| LLM 비용/쿼터 | Gemini 무료 체인(모델별 RPD 20~500, dailyBudget), OpenRouter 무료 18RPM/런 12요청, 배치 10건/동시성 3/입력 24k자, Pacific 자정 KV 쿼터 | changedetection `(intent,diff)` 캐시+BM25 트리밍, Horizon 입력 샘플링+토픽 중복 | 평가 캐시 키 명시, BM25/샘플링 트리밍 |
| 관측성 | `syncLogs`(status/fetched/new/error), `/api/sources`, Cloudflare analytics beacon | RSSHub sentry/honeybadger/trace, Folo Sentry+tracker, Miniflux metric | 수집 소요시간 메트릭, 클라이언트 에러 리포팅 |

### 2.5 안정성·보안·운영성
| 축 | Pulse 현재 | 벤치마크 최상위 | 차용 방향 |
| --- | --- | --- | --- |
| 보안 헤더/입력 | CSP nonce(요청별), HSTS, X-Frame DENY, COOP, Permissions-Policy, SSRF 방어(DNS 핀닝+사설 IP 차단), URL sanitize | FreshRSS CSP, changedetection 마스킹/로그인 스로틀 | 유지 + OpenAPI/제3자 라이선스/면책 문서 |
| 인증/권한 | 없음(공개) | Miniflux 패스키/OIDC, FreshRSS OIDC/익명, changedetection 인증 | 공개 유지 시 운영 엔드포인트 보호만 검토 |
| 테스트 | `src/**/*.test.ts` 40파일, 가짜 DOM 하네스, 픽스처 | Folo vitest+e2e, RSSHub vitest workers+Codecov, Miniflux Go 테스트+CI | 실브라우저 E2E, Workers 런타임 테스트, 배포 스모크 |
| 관측성/복구 | 소스 실패 시 이전 데이터 유지+`lastError`, LLM 규칙 폴백, KV 락(get/put 비원자) | RSSHub 캐시 조정/에러 미들웨어, changedetection 큐/워커 | 소스 킬스위치/fallback, 락 원자화 검토, 알림 |
| 배포/런타임 | Cloudflare Workers(vinext) 단일, Actions 배포/크론 | RSSHub 6개 런타임, Miniflux/FreshRSS Docker | 단일 유지 타당, Cron 주기/큐 보강 |
| 라이선스 호환 | LICENSE 없음 | AGPL(RSSHub/Folo/FreshRSS), Apache(Miniflux/changedetection), MIT(Horizon) | AGPL 코드 복사 금지, 자체 라이선스 선택 |

### 2.6 실제 사용자 피드백/이탈 트리거 요약
| 대상 | 핵심 칭찬 | 최악 불만(실측/1차) |
| --- | --- | --- |
| Techmeme | 서술형 헤드라인이 원문 제목보다 우수(HN `16055611`), CEO 독자층 | 편집 편향/고밀도/광고는 통계 `미확인`, AI 릴리즈 버전 추적 부재 |
| AI Release Tracker | "simple overview", "looks quite nice"(HN `46119250`) | 모델 커버리지 부족(Qwen/Gemma 요청), 예측 근거 불투명, 모델 정보 빈약 |
| Horizon | 브리핑 품질(Issue #8), 프로필 루브릭, 다채널 알림 | Reddit 접근 오류(#89/#98), API 키 설정 혼란(#42/#70), DingTalk 미수신(#51), Impact 분리 요청(#133), 구독/HTTP API 요청(#8/#69) |
| Folo | 올인원 수집, AI 번역/요약, 크로스플랫폼 동기화, 통합 | 매번 재로그인(#2473, 56코멘트), UI 개편 읽기 효율 저하(#4651), 구독 제한 오류(#4646), 인증 메일 미수신(#3731), 언어팩 미로드(#1772) |
| RSSHub | 방대한 라우트, 자체호스팅/다중 런타임 | 라우트 빈번한 파손(#11882/#16260/#14990/#12461/#4863), 배포 실패(#14622) |
| Miniflux | 미니멀·경량, 트래커 제거, 29개 통합 | 로그인 CORS 회귀(#4338, 반응 39), 장기 미해결 요청(#1925 반응 96, #770, #329), 봇 차단(#3289) |
| FreshRSS | GReader/Fever 앱 생태계, WebSub, XPath 스크래핑 | MariaDB 504 타임아웃(#5707), 로그인 유지 버그(#2125), 앱 연동 혼란(#2091/#328), open issues 717 |
| changedetection.io | AI intent 노이즈 억제, Apprise 100+, OpenAPI/MCP/플러그인 | 빈 diff 오탐(#962, 135코멘트), 파싱/인코딩 예외(#2312/#2318/#2486), 304/프록시 버그(#2053), RSS 회귀(#3053), 봇 차단(#2198) |
| 실패·정체 사례군 | Artifact AI 요약 기술력, Nuzzel 자동 큐레이션, NewsNow 깔끔한 UI | 제품 정체성 혼선(Artifact), 플랫폼 종속(Nuzzel), 콘텐츠 품질(SmartNews), 전환기 기여 중단(NewsNow), 장기 정체(hackernews-react-graphql/hnrss) |

---

## 3. Pulse의 강점(방어할 자산) vs 치명적 격차

### 방어할 강점
1. **도메인 특화 이중 트랙 + 루머 신뢰도 스키마**: Techmeme/Horizon/Folo/RSSHub/Miniflux/FreshRSS 어디에도 `credibility + evidenceBasis + caveat + corroboratingSources` 조합이 없다.
2. **무료 쿼터 방어 설계**: Gemini 모델 폴백 체인+KV 영속 쿼터+OpenRouter 무료 모델 제한+규칙 폴백은 Horizon/changedetection이 없는 수준의 운영 안정성.
3. **보안/접근성 기본기**: 요청별 CSP nonce, SSRF 방어(사설 IP 차단+DNS 핀닝), aria-live polite/assertive 분리, 포커스 핸드오프, 스크롤 방향 chrome, 테마 3모드.
4. **문서화된 API 계약 + 단위 테스트 40파일**: `/api/updates` 페이지네이션/ETag/에러 계약이 테스트로 고정.
5. **이중 도메인(AI/Compute) + 벤더 허브 + 한/영 로케일**.

### 치명적 격차 5가지
1. **알림/구독 전달 부재**: RSS 2종 외 이메일/웹훅/개인화 피드/브리핑 배달 없음 → "get notified"(AI Release Tracker), Apprise 100+(changedetection), Email/Webhook/WeChat(Horizon), AI Tasks(Folo)에 밀림.
2. **다이제스트/완료형 브리핑 부재**: 최신순 스트림만 존재 → Horizon 프로필 루브릭+쿼터 다이제스트, Techmeme 편집 헤드라인, 사용자 "완료형 뉴스" 요구(Artifact HN 스레드) 미충족.
3. **아카이브/검색/딥링크 부재**: 스토어 250건 상한으로 삭제, 항목 permalink·과거 시점 탐색 없음 → Techmeme Archives, FreshRSS DB 장기 보존 대비 격차. 검색도 `includes` 부분 문자열(`src/lib/filter.ts:81-112`).
4. **수집기/파이프라인 모놀리식 + 소스 확장 구조 부재**: `collectors.ts` 1,137줄 switch, `sync.ts` 약 350줄 단일 함수, 고정 44소스, 소스별 수집 주기/킬스위치/JS 렌더 대응 없음 → RSSHub 라우트 생태계, Horizon scrapers/extractors, Miniflux processor 파이프라인 대비 확장성 열위.
5. **배달/통합/에이전트 표면 부재 + 관측성/E2E 공백**: OpenAPI/MCP/웹훅/플러그인 없음, 실브라우저 E2E/배포 스모크/클라이언트 에러 리포팅 없음, 소스별 수집 소요시간 메트릭 없음 → changedetection(OpenAPI+MCP+플러그인), Horizon(MCP+Agent Skill), Folo(Sentry+E2E) 대비.

---

## 4. 자동 결정 내역 (Phase 3)
- **비교 깊이**: 각 대상 6개 축 전부를 문서화. 사이트 접근 실패(429/전송 오류)나 비공개 소스는 `미확인`으로 명시하고 HN/README/보도 등 1차 대체 근거만 인용.
- **실측 기준**: GitHub 메타데이터는 2026-12-26 GitHub MCP 조회값, 이슈 코멘트/반응 수는 MCP `search_issues` 응답값, Pulse 번들 크기는 `dist/client` 파일 크기 실측(비압축), `pulse.yunyun.page/ai` HTML은 webfetch 실측.
- **라이선스 처리**: AGPL(RSSHub, Folo, FreshRSS)은 패턴 벤치마크만 하고 코드 복사 제안을 배제. Apache/MIT도 마찬가지로 패턴 차용 원칙.
- **심층 분석 파일 분할**: 요청 규칙에 따라 대상별 하위 파일 `03a`~`03i`로 분할 저장하고 본 파일에서 인덱싱.
