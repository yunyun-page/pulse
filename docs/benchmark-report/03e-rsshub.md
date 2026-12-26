# 03e. RSSHub (DIYgod/RSSHub) — 현재 프로젝트 vs RSSHub 6축 심층 대조

- 저장소: https://github.com/DIYgod/RSSHub
- 라이선스: AGPL-3.0
- 실측 메타데이터(GitHub MCP, 2026-12-26): stars 47,806 / forks 10,335 / pushed 2026-12-26 / TypeScript / homepage https://docs.rsshub.app
- 1차 출처: `README.md`(master), 저장소 트리(`lib/`, `lib/routes/`, `lib/middleware/`), `lib/middleware/cache.ts`, `lib/index.ts`, GitHub Issues `#11882, #16260, #14622, #14990, #2172, #4863, #18879, #12461`, README 뱃지/배포 파일 실측(`wrangler.toml`, `wrangler.config.ts`, `vercel.json`, `railway.json`, `fly.toml`, `Dockerfile`, `cloudflare.config.ts`, `tsdown-worker.config.ts`).

---

## 1. 기능 완성도 및 엣지 케이스

### RSSHub 기능 (1차 확인)
- README: "RSSHub is the world's largest RSS network, consisting of over 5,000 global instances. RSSHub delivers millions of contents aggregated from all kinds of sources, our vibrant open source community is ensuring the deliver of RSSHub's new routes, new features and bug fixes."
- **라우트 생태계**: `lib/routes/` 실측 디렉토리 수백 개(사이트/서비스별 라우트). 대표 예: `openai`?, `anthropic`, `claude`, `github`, `hackernews`, `huggingface`, `arxiv`, `youtube`, `reddit`, `bilibili`, `weibo`, `zhihu`, `telegram`, `twitter` 등 `lib/routes` 목록에서 AI/커뮤니티/미디어 소스 다수 확인.
- **RSSHub Radar**: 브라우저 확장으로 현재 사이트의 RSS/RSSHub 라우트 자동 발견(README Related Projects).
- **다중 런타임 배포**: README/저장소 실측 `Dockerfile`, `docker-compose.yml`, `wrangler.toml`, `wrangler.config.ts`, `wrangler.production.toml`, `wrangler-container.toml`, `cloudflare.config.ts`, `tsdown-worker.config.ts`, `vercel.json`, `railway.json`, `fly.toml`, `app.json`(Heroku).
- **미들웨어 파이프라인**: `lib/middleware/` 실측 `access-control.ts, anti-hotlink.ts, cache.ts, debug.ts, header.ts, honeybadger.ts, logger.ts, parameter.ts, sentry.ts, template.tsx, trace.ts` — 접근 제어, 안티 핫링크, 캐시, 디버그, 헤더, 파라미터 템플릿, 에러 리포팅/트레이싱.
- **캐시 조정**: `lib/middleware/cache.ts` 원문 — 요청 키 `rsshub:koa-redis-cache:{requestKey}`, 제어 키 `rsshub:path-requested:{requestKey}`, 원자적 백엔드에서 `claim(controlKey, config.cache.requestTimeout)`로 동시 요청 조정, `RequestInProgressError('This path is currently fetching, please come back later!')`, 캐시 히트 시 `RSSHub-Cache-Status: HIT` 헤더, `bypassList = ['/', '/robots.txt', '/logo.png', '/favicon.ico']`.
- **배포/클러스터**: `lib/index.ts` 원문 — `@hono/node-server` + `cluster` 모듈, `config.enableCluster` 시 `os.availableParallelism()` 개수만큼 worker fork, unix socket 지원, stale socket 제거.
- **프로젝트 거버넌스**: `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `oxlint`/`eslint`/`pre-commit`, `vitest.config.ts`, `vitest.workers.config.ts`(Workers 환경 테스트), Codecov.

### Pulse 대조
| 항목 | RSSHub | Pulse (현재) | 판정 |
| --- | --- | --- | --- |
| 소스 범위 | 수천 개 사이트 라우트(커뮤니티 기여) | 44개 고정 소스(Phase 1 실측) | **격차**: 소스 확장 속도/범위 |
| 소스 유형 | HTML/API/브라우저 렌더 라우트 | RSS/Atom/OpenRouter JSON/HTML changelog/HN Algolia/HF papers | Pulse는 수집기 5종 코드 구현, RSSHub는 라우트별 모듈 |
| 출력 | RSS/Atom/JSON 피드 | 웹 피드 UI + RSS(`/ai/rss.xml`, `/compute/rss.xml`) + JSON API | RSSHub는 피드 생성 인프라, Pulse는 소비 UI+큐레이션 |
| 큐레이션 | 없음(원문 전달) | 공식/루머 분리, 루머 LLM 평가/중복제거/번역 | Pulse 고유 강점 |
| 캐시 조정 | Redis/원자적 캐시 + 동시 요청 조정 | KV 스토어 + `/api/updates` `max-age=30, s-maxage?` 없음, ETag | **격차**: 고빈도 동시 요청 시 stampede 방지 없음 |
| 다중 런타임 | Docker/Vercel/Cloudflare/Railway/Fly/Heroku | Cloudflare Workers(vinext) 단일 | 운영 유연성 격차 |
| 테스트 | vitest + workers config + Codecov | 40개 tsx 테스트, E2E 없음 | 보강 필요 |
| 에러 리포팅 | sentry/honeybadger 미들웨어 | 없음(Worker 로그만) | 관측성 격차 |

### 경쟁작의 미해결 공백(Gap)
- RSSHub는 원문을 피드로 전달할 뿐 **교차 출처 중복 제거, 루머 신뢰도 평가, 요약/번역, 공식/루머 트랙 분리**를 하지 않는다. Pulse의 가치 제안은 "RSSHub가 수집한 원시 신호를 평가·정제한 결과"이며, 실제로 Pulse 소스의 일부(GitHub Atom, 공식 RSS)는 RSSHub 라우트로도 대체 가능하다.
- RSSHub 라우트는 외부 사이트 구조 변경 시 자주 깨진다(Issues #11882, #16260, #14990, #12461: Zhihu/Bilibili 라우트失效/불완전). Pulse도 `html_changelog`(Cursor)처럼 구조 변경에 취약한 수집기가 있어 동일 리스크를 갖는다.
- RSSHub 이슈 #14622(Vercel 배포 실패 500), #4863(특정 Instagram 사용자만 실패)는 배포/소스별 부분 장애가 빈번함을 보여준다.

---

## 2. UX/UI 및 인터랙션 디자인

### RSSHub
- RSSHub는 최종 사용자 웹 UI가 아니라 **피드 엔드포인트 서비스**다. 문서 사이트(docs.rsshub.app)와 라우트 파라미터 템플릿(`lib/middleware/template.tsx`, `lib/routes/*/namespace.ts` 등)이 UX 표면. `lib/middleware/parameter.ts`로 필터/제한/출력 옵션 파라미터 지원(파일 실측).
- RSSHub Radar 확장으로 사이트 방문 시 자동 발견 UX(README).
- 에러 시 `RequestInProgressError` 메시지로 "현재 fetching 중" 안내(`cache.ts` 원문) — 피드 소비자(리더 앱)에게 상태를 전달.

### Pulse 대조 및 차용 포인트
- Pulse는 풍부한 웹 UI(필터/카드/접근성/테마)를 보유하므로 RSSHub와 UX 비교 대상은 다르다. 차용 가치는 **피드 파라미터 계약**과 **소스 발견 UX**다.
- **차용 포인트**:
  1. **RSSHub Radar식 소스 발견**: Pulse `SourcesModal`에서 도메인별/벤더별 소스 목록 + 상태 + 원문 피드 링크를 이미 제공(`src/lib/sourcesClient.ts`, `src/app/api/sources/route.ts`). 여기에 "이 소스를 OPML로 내보내기" 기능을 추가하면 RSS 사용자에게 직접 가치.
  2. **피드 파라미터**: Pulse `/ai/rss.xml`, `/compute/rss.xml`은 전체 피드만 제공(라우트 파일 실측). RSSHub `parameter.ts`처럼 `?track=official&vendor=OpenAI&credibility=medium_plus&limit=50` 필터 파라미터를 지원하면 개인화 RSS 구독(알림 대안)이 저비용으로 가능.
  3. **에러 상태 노출**: `SourcesModal`에 소스별 lastError/lastSuccess 시각 표시를 명확히(현재 `lastReport` 데이터는 `/api/sources`에 포함됨).

---

## 3. 아키텍처 및 코드베이스 설계

### RSSHub 구조 (실측)
```
lib/
  app.ts / app.worker.tsx / server.ts / index.ts / worker.ts   Hono 기반 앱 + Node cluster / Workers 엔트리
  registry.ts / registry-helpers.ts / route-paths.d.ts          라우트 레지스트리
  routes/<namespace>/...                                        사이트별 라우트 모듈
  middleware/                                                   access-control, anti-hotlink, cache, debug, header, parameter, template, trace, sentry, honeybadger
  utils/                                                        cache, time, common-utils 등
  views/                                                        뷰 템플릿
  shims/                                                        런타임 호환 shim
  errors/
  config.ts
```
- **라우트 플러그인 모델**: 라우트별 `namespace` + `routes` 정의, 레지스트리(`registry.ts`)가 경로 매핑. `user-routes.ts`로 사용자 정의 라우트도 지원.
- **런타임 추상화**: Node(`@hono/node-server` + cluster), Cloudflare Workers(`app.worker.tsx`, `worker.ts`, `wrangler`), Vercel, Docker 동일 코드베이스 + shim.
- **캐시 계층**: `utils/cache/index`(Redis/메모리/KV 등 백엔드 추상화, `supportsAtomicClaims` flag) + `middleware/cache.ts` 조정 로직.
- **빌드**: tsdown 다중 타깃(`tsdown.config.ts`, `tsdown-worker.config.ts`, `tsdown-vercel.config.ts`, `tsdown-container.config.ts`), pnpm workspace, oxlint/oxfmt.
- **테스트**: `vitest.config.ts` + `vitest.workers.config.ts`, 각 미들웨어/유틸 `.test.ts` 다수.

### Pulse 대조 및 도입 가능 패턴
- Pulse는 `src/lib/collectors.ts`의 `switch (source.type)`가 소스 유형 확장 지점이다. RSSHub처럼 **소스별 모듈 레지스트리**(예: `src/lib/collectors/rss.ts`, `openrouter.ts`, `htmlChangelog.ts`, `hn.ts`, `hfPapers.ts` + `registry.ts`)로 분리하면 수집기 추가/테스트 용이성이 커진다. 현재 `collectors.ts` 1,137줄 단일 파일.
- **캐시 stampede 방지**: RSSHub `cache.ts`는 원자적 claim + 재시도(6초 간격 10회) + `RequestInProgressError`로 동시 수집 중복을 막는다. Pulse는 KV 스토어 읽기만 있고 `/api/updates`에서 계산 결과를 공유 캐시하지 않으며, 15분 크론 실행 시 KV 락은 `get`→`put` 비원자적(Phase 1). Cloudflare Workers 환경에서는 Durable Object 또는 KV `cacheTtl`/`Cache API`로 `/api/updates` 응답을 캐시하고, cron 대신 Worker `scheduled` + Queues/Durable Object 락을 검토할 수 있다(RSSHub가 Workers 배포를 지원하므로 참고 가능).
- **런타임 추상화**: RSSHub `shims/`처럼 Pulse도 Node(CLI `tsx scripts/sync.ts`)와 Worker(Next.js API)에서 `storage.ts`가 KV/파일 폴백을 분기한다(이미 Node `node:fs/promises` 동적 import 사용). 이 패턴은 유지하되, `node:dns/promises`/`undici` 의존 수집기(`collectors.ts:1-3`)는 Worker에서 직접 실행 불가하므로 수집은 Actions 러너에 남기는 현재 설계가 타당(README 명시).
- **라우트 레지스트리/파라미터 계약**: RSSHub의 `parameter.ts` 파라미터 검증 패턴을 Pulse API 쿼리 파서(`src/lib/feedQuery.ts` `parseUpdatesApiQuery`)와 RSS 라우트에 일관 적용 가능.

---

## 4. 성능 및 최적화

### RSSHub
- `cache.ts` 원문: 캐시 키/제어 키 분리, 원자적 백엔드에서만 동시 수집 조정(주석: "HTTP/KV may return stale control keys after a completed request, while their feed cache stays useful"), 재시도 루프, cache status 헤더.
- `lib/index.ts`: Node cluster로 CPU 코어 수만큼 worker fork(`os.availableParallelism()`), unix socket 지원.
- `utils/cache/route-key.ts`로 경로+쿼리 기반 캐시 키 생성.
- Vitest Workers 테스트 설정으로 Cloudflare Workers 런타임 테스트 수행.
- 실제 지연/처리량 수치(벤치마크)는 저장소 문서에 없음 → `미확인`.

### Pulse 대조
- Pulse `/api/updates`는 `Cache-Control: public, max-age=30, stale-while-revalidate=120`과 ETag를 반환하지만, Cloudflare Worker가 KV에서 읽고 매 요청 JSON 파싱·필터링을 수행한다(`src/app/api/updates/route.ts` 실측). RSSHub식 캐시 계층이 없어 동시 요청 시 동일 연산이 반복된다.
- **차용 포인트**:
  1. **Cache API/`caches.default` 계층**: `/api/updates`와 `/api/sources` 응답을 엣지 캐시에 저장하고 `lastSyncedAt`을 키/ETag에 포함(현재 ETag가 이미 이 역할). Cloudflare Cache API는 Workers에서 무료로 사용 가능하며 KV 읽기 횟수를 줄인다.
  2. **요청 조정**: 스토어 갱신 중 읽기 일관성은 KV 최종 일관성 문제로, `readStore`가 빈 스토어를 반환할 때 이전 캐시 폴백을 두는 방어 로직 검토.
  3. **수집기 병렬화/제한**: Pulse `sync.ts`는 도메인 소스 전체를 `Promise.allSettled`로 한꺼번에 실행한다(`sync.ts:182-189`). 28개 소스가 동시에 외부 요청을 보내 rate limit을 유발할 수 있으므로, RSSHub `config.cache.requestTimeout`과 같은 동시성/타임아웃 예산을 소스 유형별로 제한(예: 도메인별 동시 6개)하는 것이 안정적이다. 현재 각 소스 10초 타임아웃(`collectors.ts:172`), 5MB 상한(`collectors.ts:120`).
  4. **번들/런타임**: RSSHub tsdown 다중 타깃 빌드처럼 Pulse도 Worker 번들 크기 예산(현재 `dist/client` 1,046,617 bytes 실측)을 CI에서 검사(`scripts/generate-assets.mjs` 옆에 check 스크립트) 권장.

---

## 5. 안정성, 보안 및 운영성

### RSSHub
- **보안 미들웨어**: `access-control.ts`(접근 제어), `anti-hotlink.ts`(핫링크 방지), `header.ts`, `parameter.ts`, `sentry.ts`/`honeybadger.ts`(오류 보고), `trace.ts`(추적).
- **AGPL-3.0**: 네트워크 서비스로 배포 시 소스 공개 의무 발생 — Pulse가 코드를 직접 차용(복사)하면 AGPL 전염 위험. **패턴/아이디어 차용은 가능하나 코드 복사 금지**.
- **배포 유연성**: Docker/Cloudflare Workers/Vercel/Railway/Fly/Heroku. README 뱃지: Docker pulls, npm downloads, Codecov, test workflow, Telegram group.
- **테스트/CI**: `test.yml`, Codecov, vitest(workers 포함), oxlint CI config.
- **거버넌스**: CONTRIBUTING/CODE_OF_CONDUCT/SECURITY/AGENTS.md.
- 이슈 트래픽: 열린 이슈 14개 수준(홈페이지 "Issues (14)" 표시, 2026-12-26 접근 시) — 대규모 프로젝트 대비 열린 이슈가 적음(자동 close/관리 정책 추정, `미확인`).

### Pulse 대조
| 항목 | RSSHub | Pulse |
| --- | --- | --- |
| 라이선스 | AGPL-3.0 | LICENSE 없음 |
| 보안 미들웨어 | access-control, anti-hotlink, header, parameter | Worker CSP nonce, HSTS, COOP, Permissions-Policy, SSRF 방어(DNS 핀닝) |
| 오류 보고 | sentry/honeybadger | 없음 |
| 테스트 CI | vitest + workers + Codecov | tsx 40파일, E2E 없음 |
| 배포 | 6개 런타임 | Cloudflare Workers 단일 |

- **차용 포인트**:
  1. **SSRF/안티 핫링크**: Pulse는 이미 수집기 SSRF 방어가 강력하다(`collectors.ts:217-414` 공개 IPv4/IPv6 차단, HTTPS 강제, 리다이렉트 검증). 여기에 외부로 나가는 링크(카드 원문 링크)에 `rel="noopener noreferrer"`는 이미 적용(`FeedCards.tsx:93`), `referrerpolicy` 옵션 검토.
  2. **관측성**: 경량 에러 리포팅(예: Sentry Workers SDK)과 요청 트레이스 ID를 Worker에서 생성해 응답 헤더/로그에 포함.
  3. **라이선스 충돌 방지**: AGPL 코드(RSSHub/Folo/FreshRSS)는 직접 복사하지 않고 설계 패턴만 참고. Pulse 자체 라이선스를 먼저 정해야 함.
  4. **CI 확장**: `vitest.workers.config.ts`처럼 실제 Workers 런타임 테스트(vinext dev + miniflare)로 CSP nonce/헤더/리다이렉트 회귀 검증.

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### GitHub Issues 실측 (댓글 많은 이슈, 2026-12-26)
| 이슈 | 제목/요약 | 상태 | 코멘트 | 반응 | 생성일 |
| --- | --- | --- | ---: | ---: | --- |
| #11882 | 知乎用户动态 activities 라우트失效 | closed | 39 | 1 | 2023-02-16 |
| #16260 | 知乎, 获取的内容不完整 | closed | 37 | 4 | 2024-07-25 |
| #14622 | Vercel 배포 실패, 홈페이지 500 오류 | closed | 36 | 1 | 2024-03-02 |
| #14990 | Bilibili UP主动态 라우트失效 | closed | 33 | 2 | 2024-03-27 |
| #2172 | EFB v2 기반 公众号 수집 출력 지원 | closed | 34 | 10 | 2019-05-19 |
| #4863 | Instagram 일부 사용자 RSS 생성 불가 | closed | 30 | 1 | 2020-05-27 |
| #18879 | 再漫画 RSS 라우트 추가 요청 | closed | 30 | 0 | 2025-04-18 |
| #12461 | B站 up主 영상 업데이트 안 됨 | closed | 29 | 0 | 2023-05-06 |

### 핵심 칭찬 포인트 (근거 기반)
1. **압도적 라우트 커버리지**: README "5,000+ global instances", `lib/routes` 수백 개 디렉토리 — 피드 없는 사이트도 RSS화.
2. **다중 런타임/자체 호스팅**: Docker/Cloudflare/Vercel 등 6개 배포 경로.
3. **자동 발견(RSSHub Radar)** + Folo 연계 생태계.
4. **투명한 캐시/상태 헤더**(`RSSHub-Cache-Status`, `RequestInProgressError`).
5. **커뮤니티 기여 거버넌스**(CONTRIBUTING, Codecov, 테스트).

### 최악의 불만 Top 5 (실측 이슈 기반)
1. **라우트 빈번한 파손**: Zhihu/Bilibili/Instagram 라우트失效·불완전(#11882, #16260, #14990, #12461, #4863) — 외부 사이트 변경에 취약.
2. **배포 실패/500 오류**: Vercel 배포 실패(#14622).
3. **피드 파싱/업데이트 누락**: 특정 라우트의 부분 누락·업데이트 중단 반복.
4. **요청한 라우트 부재/추가 지연**: #18879 라우트 추가 요청.
5. **캐시 동시 요청 시 대기/에러**: `cache.ts`가 동시 요청 시 `RequestInProgressError`를 반환하는 구조(원문) — 사용자 관점에서 간헐적 실패로 보일 수 있음. 실제 불만 스레드 통계는 `미확인`.

### 대안 이동 계기
- 특정 라우트가 깨지면 사용자는 원본 사이트를 직접 보거나 다른 인스턴스/브리지(RSS-Bridge)로 이동한다. Pulse도 Cursor Changelog HTML 파서처럼 외부 구조 의존 수집기가 있으므로, **수집기별 실패 알림과 대체 경로(RSS/공식 API) 문서화**가 필요하다.

---

## 7. Pulse 적용 시사점 요약
1. **수집기 모듈화/레지스트리**로 `collectors.ts` 1,137줄 분할.
2. **RSS 피드 필터 파라미터**(track/vendor/credibility/limit) 추가로 개인화 구독 지원.
3. **엣지 캐시 계층 + 요청 조정**으로 KV 읽기/연산 절감, 동시 수집 소스 수 제한.
4. **OPML 내보내기 / 소스 발견 UX** 강화.
5. **관측성(trace/error reporting) + Workers 런타임 테스트** 추가.
6. **라이선스 정책 명확화**(AGPL 코드 직접 복사 금지, 자체 라이선스 선택).
