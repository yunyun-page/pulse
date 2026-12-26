# 03g. FreshRSS — 현재 프로젝트 vs FreshRSS 6축 심층 대조

- 저장소: https://github.com/FreshRSS/FreshRSS
- 라이선스: GNU AGPL 3 (README 원문 "License: GNU AGPL 3")
- 실측 메타데이터(GitHub MCP, 2026-12-26): stars 16,878 / forks 1,445 / open issues 717 / created 2012-10-21 / pushed 2026-12-26 / PHP / homepage https://freshrss.org
- 1차 출처: `README.md`(latest), 저장소 트리(`app/*`, `extensions/`), `app/FreshRSS.php`, GitHub Issues `#328, #443, #5707, #1406, #2091, #2125, #124, #327`.

---

## 1. 기능 완성도 및 엣지 케이스

### FreshRSS 기능 (README 원문)
- **셀프호스팅 RSS 애그리게이터**: "multi-user application with an anonymous reading mode", 커스텀 태그.
- **WebSub 즉시 푸시**: "FreshRSS is able to receive instant push notifications from compatible sources, such as Friendica, WordPress, Blogger, Medium, etc."(WebSub 표준).
- **네이티브 웹 스크래핑**: XPath 기반으로 RSS/Atom이 없는 사이트도 수집, JSON 문서 지원.
- **공유/내보내기**: "reshare selections of articles by HTML, RSS, and OPML" — 사용자 쿼리(user queries) 기반.
- **인증**: Web form(익명 읽기 포함), HTTP Authentication(프록시 위임), OpenID Connect.
- **확장**: 익스텐션 지원(별도 `FreshRSS/Extensions` 저장소, 760 stars 실측).
- **CLI/API**: `cli/README.md` CLI, Google Reader API(README 표에서 "best") + Fever API(제한적, 덜 효율적/덜 안전)로 20여 개 모바일/데스크톱 앱 호환.
- **다국어**: 24개 이상 언어(README 번역 진행률 표: 한국어 99%, 영어 100% 등).
- **규모 실측 인용**: README "It even works on Raspberry Pi 1 with response time under a second (tested with 150 feeds, 22k articles)."
- **요구사항**: PHP 8.2+(8.4+ 권장), PostgreSQL 10+/SQLite/MariaDB 10.6+/MySQL 8.0+, Apache 2.4+/nginx/lighttpd.
- **내부 구조 파일 실측**: `app/Controllers`, `app/Models`(Entry/Feed/Category/Tag/Search/UserQuery/FilterAction/ViewStats 등 DAO + PostgreSQL/SQLite 변형), `app/Services/ExportService.php, ImportService.php`, `cli/`, `extensions/`, `tests/`, `data/`.
- **Fever/Google Reader 호환 이슈**: #443(Google Reader API level 2 호환 개선, comments 89), #1406(Fever API 호환 요청, comments 60, reactions 6), #328(모바일 RSS 리더 목록 스레드, comments 117).

### Pulse 대조
| 항목 | FreshRSS | Pulse (현재) | 판정 |
| --- | --- | --- | --- |
| 실시간 갱신 | WebSub 푸시(호환 소스) + 폴링 | 15분 Actions 크론(최대 60분) + 클라이언트 5분 폴링 | **격차**: 소스 푸시 수신 없음 |
| 수집 유연성 | RSS/Atom/JSON + XPath 웹 스크래핑 | 수집기 5종 코드(HTML changelog 정규식 포함) | Pulse는 도메인 특화 수집기, FreshRSS는 범용 XPath |
| 사용자 정의 소스 | 사용자별 피드 구독/카테고리/태그 | 고정 44개 소스, pinned vendor만 | **격차** |
| 사용자 쿼리/공유 | HTML/RSS/OPML로 재공유 | RSS 2종(전체), 공유 가능한 URL 필터만 | 차용 후보 |
| API 호환 | Google Reader API + Fever API | JSON API + RSS 2.0 | 표준 GReader API 미지원 |
| 스토어/보존 | DB(PostgreSQL/SQLite/MySQL) + 아카이브 | KV JSON 블롭 250건 상한 | **구조적 격차** |
| 인증 | 폼/HTTP Auth/OIDC/익명 모드 | 공개(인증 없음) | 공개 서비스 특성 |
| 확장 | ext 관리자 + 공식 Extensions 저장소 | 없음 | 차별 기회(수집기 플러그인) |

### 경쟁작의 미해결 공백(Gap)
- FreshRSS는 **AI 평가/요약/중복 클러스터링/루머 신뢰도/점수 다이제스트**가 없다. 순수 리더+스크래퍼.
- 이슈 `#5707`(2023-10-15, closed, comments 65): "Recurring 504 Timeouts and High Resource Usage with MariaDB Operations" — 대규모 운영 시 DB 병목.
- 이슈 `#2125`(2018-11-14, comments 58): "Rester connecté(30일 로그인 유지)가 동작하지 않음" — 세션/인증 UX.
- 이슈 `#2091`(2018-10-29, closed, comments 74): Vienna 앱 지원 문의 — API 호환 문서/설정 UX 혼란.
- open issues 717개(실측) — 이슈 트리아지 부담이 큼.

---

## 2. UX/UI 및 인터랙션 디자인

### FreshRSS (README/실측)
- 웹 UI + 익명 읽기 모드 + 모바일 지원(일부 기능 제외).
- 다국어 24개+ UI(번역 진행률 표).
- 설치: Docker/YunoHost 자동 설치 스크립트, 수동 설치 7단계(README).
- 통합/위젯: `app/Models/View*.php`, JS/CSS 뷰 모델(`ViewJavascript.php`), 테마/스킨(`Themes.php`).
- 사용자 쿼리 기반 재공유(`user_queries`) — 필터 결과를 RSS/HTML/OPML로 저장 가능.

### Pulse 대조 및 차용 포인트
- Pulse는 현대적인 React/Tailwind UI, 다크모드, 접근성(aria-live, 포커스 핸드오프), 스크롤 반응 chrome 등에서 FreshRSS보다 현대적 UX.
- FreshRSS의 강점은 **사용자 쿼리/재공유**와 **WebSub 푸시**.
- **차용 포인트**:
  1. **저장된 검색(사용자 쿼리)**: Pulse는 URL 쿼리스트링으로 필터를 공유하지만 "저장된 검색" UI가 없다. localStorage에 이름 붙인 필터 프리셋(예: "OpenAI 공식만", "고신뢰 루머")을 저장하고 하나의 `/ai?…` URL로 불러오기 → FreshRSS `UserQuery` 패턴의 경량 구현.
  2. **필터 결과 RSS 내보내기**: 현재 `/ai/rss.xml`은 전체 피드. `?track=rumor&vendor=OpenAI` 같은 필터된 RSS 엔드포인트(또는 RSS 라우트에 쿼리 파라미터 전달)를 추가하면 사용자 쿼리 공유 가치를 확보.
  3. **WebSub/푸시 수신**: Pulse 소스 중 WordPress/Medium 계열이 있으나 대부분 공식 블로그/GitHub Releases는 WebSub 미지원. GitHub Releases는 Atom 폴링이 사실상 유일. 대신 GitHub Webhook/Releases API 이벤트 폴링 주기 단축이 현실적.
  4. **읽기 모드**: 익명 읽기 모드처럼 Pulse는 로그인 없이 모든 기능 제공(장점).

---

## 3. 아키텍처 및 코드베이스 설계

### FreshRSS 구조 (실측)
```
index.php
app/
  FreshRSS.php        Minz_FrontController 기반 부트스트랩 (initSystem → auth → user conf → context → i18n → sharing → styles/scripts → extensions)
  Controllers/
  Models/             Entry/Feed/Category/Tag/Search/UserQuery/FilterAction/Stats/View/ViewJavascript/ViewMode/ReadingMode/Share/Auth/Context/Log/SystemConfiguration/UserConfiguration/Theme + DAO 및 PGSQL/SQLite 변형
  Services/           ExportService.php, ImportService.php
  SQL/
  Mailers/
  Utils/
  layout/, views/, i18n/
cli/
extensions/
data/
tests/
config.default.php, config-user.default.php
```
- **MVC + DAO**: Minz 프레임워크 기반 FrontController, 모델별 DAO와 DB 방언(PGSQL/SQLite) 구현 분리.
- **부트스트랩 순서**: `FreshRSS.php` 주석에 초기화 순서 명시("Create a configuration setter ... Init extension manager ... Init authentication system ... Init user configuration ... Init FreshRSS context ... Init i18n ... Init sharing system ... Init generic styles and scripts ... Enable user extensions"). 커스텀 로고 HTML이 있을 때만 CSP를 완화하는 분기(`_defaultCsp`)도 코드에 존재.
- **확장 매니저**: `Minz_ExtensionManager::init()` + 공식 Extensions 저장소.
- **DB 추상화**: PostgreSQL/SQLite/MySQL/MariaDB.
- **API 계층**: Google Reader API + Fever API.
- **테스트/CI**: `tests/`, `phpunit.xml`, `phpstan` 설정, `phpcs.xml`, `.github` 워크플로우, `Makefile`, `composer.json`.
- **다국어**: `app/i18n/`, README에 자동 생성 번역 진행률 섹션.

### Pulse 대조 및 도입 가능 패턴
- Pulse는 Next.js App Router + `src/lib` 순수 함수 + KV. FreshRSS의 **DAO/DB 방언 추상화**는 Pulse의 KV 단일 스토어와 대비된다.
- **도입 패턴 A — 저장소 추상화 경계 명확화**: Pulse `src/lib/storage.ts`가 KV/파일을 분기하고 `readStore/writeStore/readSnapshots/writeSnapshots/acquireSyncLock` 인터페이스를 제공한다. 여기에 **아카이브/검색 저장소 인터페이스**(예: `ArchiveStore` → R2/D1)를 추가하면 스토어 상한(150/100) 문제를 구조적으로 해결할 수 있다.
- **도입 패턴 B — CSP/설정 분기**: FreshRSS `FreshRSS.php`의 "커스텀 로고 HTML이 있을 때만 CSP 완화"처럼, Pulse `src/lib/csp.ts`는 dev에서만 `ALLOW_DEV_CSP=true`로 `unsafe-eval` 허용(이미 동일 철학). 운영 설정으로 CSP를 완화하지 않도록 유지.
- **도입 패턴 C — 부트스트랩/초기화 순서 문서화**: Pulse `FeedPageShell.tsx`/`worker/index.ts`의 요청 처리 순서(nonce 생성 → CSP → 리다이렉트 → unknown vendor → vinext → 보안 헤더)를 주석/ADR로 고정하면 회귀 방지에 도움.
- **도입 패턴 D — Export/Import 서비스**: FreshRSS `ExportService/ImportService`처럼 Pulse도 사용자 설정(핀/필터/읽음)을 JSON으로 내보내기/가져오기 하면 기기 간 이동 UX 제공(계정 없이 가능).
- **주의**: PHP/AGPL 코드이므로 직접 복사 금지. 패턴만 참고.

---

## 4. 성능 및 최적화

### FreshRSS
- README 성능 인용: Raspberry Pi 1에서 150 feeds/22k articles, 1초 미만 응답(테스트 기준). 이는 DB 인덱스/아카이브 구조의 효과를 보여준다.
- WebSub로 푸시 수신 시 폴링 부하 절감.
- 이슈 #5707: MariaDB에서 504 타임아웃과 높은 리소스 사용 — DB 쿼리/인덱스/대량 아카이브 운영 이슈.
- XPath 스크래핑은 사이트별 규칙 의존.

### Pulse 대조
- Pulse는 250건 KV 블롭 + 선형 필터(`filterUpdates`)로 현재 규모에서는 빠르지만, 아카이브 확장 시 FreshRSS식 DB 인덱스(또는 D1 + FTS5)가 필요하다.
- **차용 포인트**:
  1. **검색 인덱스**: Pulse `buildSearchHaystack`(`src/lib/filter.ts:81-106`)이 매 요청 문자열 조립 후 `includes` 검색. 항목 250건에서는 문제없지만 아카이브 확장 시 D1 FTS5(전문 검색) 또는 사전 계산 `searchIndex` 맵(이미 `FeedFilters.searchIndex` 타입 존재)을 KV/R2에 저장.
  2. **WebSub/조건부 요청**: Pulse는 이미 ETag/Last-Modified 조건부 요청을 수집기(`collectors.ts`)와 API(`/api/updates` 304)에 적용. FreshRSS WebSub 푸시는 대규모 소스 확장 시 폴링 비용을 줄이는 다음 단계.
  3. **아카이브/보존 정책**: FreshRSS는 DB에 장기 보존하고 통계(`StatsDAO`, `ViewStats.php`)를 제공. Pulse도 KB 단위 일별 스냅샷을 R2에 보관하면 "과거 시점 보기"와 통계(일별 릴리즈 수, 벤더별 활동)를 저비용으로 제공 가능.
- 트레이드오프: D1/R2 도입은 Cloudflare 바인딩/마이그레이션/테스트 복잡도를 늘린다. Phase 4 Track C에서 단계별 도입안으로 다룬다.

---

## 5. 안정성, 보안 및 운영성

### FreshRSS
- AGPL-3.0.
- 보안: 기본 CSP(`_defaultCsp`), 로그인 방식(폼/HTTP Auth/OIDC/익명), `data/` 디렉토리 비노출 권고, `p/`만 노출.
- 운영: Docker/YunoHost/클라우드 호스팅 목록, CLI, 익스텐션, 24개 언어.
- 테스트/CI: `tests/`, `phpunit.xml`, `phpstan`, `phpcs`, `.github`.
- 이슈: open 717개(실측), 오래된 이슈 다수. 보안 이슈 처리 프로세스는 `SECURITY.md` 존재(트리 실측).
- 호환성: Google Reader API/Fever API 세대차이로 모바일 앱 호환 표가 README에 상세 정리(README 표에서 앱별 GReader/Fever, 오프라인/빠른 동기화/라벨/팟캐스트 지원 여부 비교).

### Pulse 대조
| 항목 | FreshRSS | Pulse |
| --- | --- | --- |
| 라이선스 | AGPL-3.0 | LICENSE 없음 |
| CSP | 기본 CSP + 커스텀 로고 시 완화 | 요청별 nonce 엄격 CSP + dev 한정 unsafe-eval |
| 인증 | 폼/HTTP Auth/OIDC/익명 | 없음(공개) |
| 테스트 | phpunit/phpstan/phpcs | tsx 40파일, E2E 없음 |
| 관측성 | 로그 파일/UI 로그 | syncLogs + `/api/sources` |
| 이슈 규모 | open 717 | (비공개/소규모) |

- **차용 포인트**:
  1. **호환성 매트릭스 문서화**: FreshRSS README의 앱 호환 표처럼 Pulse도 `/api/updates` 소비자( 웹 UI, RSS 리더, 향후 MCP)별 지원 기능 매트릭스를 문서화하면 외부 통합이 쉬워진다.
  2. **보안 헤더 회귀 테스트**: `csp.test.ts`가 이미 있으나, Workers 실행 환경에서 실제 헤더 검증(통합 테스트) 추가.
  3. **CLI/운영 도구**: FreshRSS `cli/README.md`처럼 Pulse도 `scripts/sync.ts` 외에 `scripts/audit.ts`(스토어 무결성/상한 임박/실패 소스 요약) CLI를 제공하면 운영 편의가 좋아진다.
  4. **라이선스**: AGPL 코드 직접 차용 금지.

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### GitHub Issues 실측 (2026-12-26)
| 이슈 | 제목/요약 | 상태 | 코멘트 | 반응 | 생성일 |
| --- | --- | --- | ---: | ---: | --- |
| #328 | Liste des lecteurs RSS mobiles (모바일 리더 호환 목록 토론) | closed | 117 | 0 | 2013-12-23 |
| #327 | Appel à tester la version 0.7-bêta (베타 테스트 공지) | closed | 92 | 0 | 2013-12-23 |
| #443 | API: Improve Google Reader API level 2 compatibility | closed | 89 | 0 | 2014-03-02 |
| #2091 | Vienna Support? (Vienna 앱 연동 문의) | closed | 74 | 0 | 2018-10-29 |
| #124 | Communication (1.0 출시 커뮤니케이션 계획) | closed | 73 | 0 | 2013-08-18 |
| #5707 | Recurring 504 Timeouts and High Resource Usage with MariaDB | closed | 65 | 1 | 2023-10-15 |
| #1406 | Make API fever compatible | closed | 60 | 6 | 2017-01-13 |
| #2125 | Rester connecté(30일) 동작하지 않음 | closed | 58 | 0 | 2018-11-14 |

### 핵심 칭찬 포인트 (README/기능 기반)
1. **폭넓은 클라이언트 호환**: Google Reader API/Fever API + README의 앱별 호환 표(20여 개 앱).
2. **WebSub 즉시 푸시** 수신.
3. **XPath 웹 스크래핑 + JSON 문서**로 피드 없는 사이트 대응.
4. **사용자 쿼리 재공유(HTML/RSS/OPML)**.
5. **익명 읽기 모드/다중 사용자/커스텀 태그/확장**.
6. **24개 언어**, Raspberry Pi 1에서 150피드/2.2만 기사 1초 미만 테스트.

### 최악의 불만 Top 5 (실측 이슈 기반)
1. **DB 대규모 운영 시 타임아웃/리소스 과다**: #5707 MariaDB 504 타임아웃(comments 65).
2. **세션/로그인 유지 버그**: #2125 "30일 로그인 유지" 미동작(comments 58).
3. **모바일/외부 앱 연동 설정 혼란**: #2091 Vienna 지원 문의(comments 74), #328 리더 호환 목록 토론(117), #443 Google Reader API 호환성(89).
4. **Fever API 호환 지연**: #1406 요청 후 오랜 논의(60).
5. **이슈 트리아지 지연**: open issues 717개(실측) — 버그/기능 요청 방치 체감 가능.

### 대안 이동 계기
- 셀프호스팅 운영 부담(DB 타임아웃, 업그레이드, 이슈 방치)과 모바일 앱 호환 문제는 사용자를 SaaS(Feedly 등)나 경량 리더(Miniflux)로 이동시킨다. Pulse는 서버리스 관리형이므로 이 리스크가 작지만, 이슈/로드맵 투명성과 changelog를 제공해야 신뢰를 얻는다.

---

## 7. Pulse 적용 시사점 요약
1. **저장된 검색(사용자 쿼리) + 필터된 RSS 내보내기**.
2. **아카이브/검색 저장소 인터페이스**(R2/D1)를 통한 보존·검색 확장.
3. **설정 Export/Import**(계정 없이 기기 이동).
4. **호환성 매트릭스/운영 CLI** 문서화.
5. **장기적으로 WebSub/이벤트 기반 수집** 검토.
6. **라이선스/보안 헤더 회귀 테스트** 강화.
