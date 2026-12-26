# 03b. AI Release Tracker — 현재 프로젝트 vs 니치 경쟁 서비스 6축 대조

- 대상: AI Release Tracker (`https://www.aireleasetracker.com/`)
- 카테고리: 직접 경쟁(니치 인디 상용 서비스, AI 모델 릴리즈 타임라인+알림)
- 접근 상태: 사이트 본문 직접 fetch는 HTTP 429로 실패(2026-12-26 2회 시도). 사이트 내부 기능/기술 스택은 **대부분 `미확인`**. 아래 근거는 HN Algolia 1차 데이터(`46119002` Show/게시글과 댓글 트리, `50914175` 링크 제목)로 한정한다.

---

## 1. 기능 완성도 및 엣지 케이스

### HN 1차 자료로 확인된 기능
- HN 스토리 `46119002`(제목 "AI Release Tracker", 2025-12-02, points 2, comments 6, URL `https://www.aireleasetracker.com/`):
  - 작성자 curlii 코멘트 `46119003`: "ChatGPT launched (Nov 30, 2022) ... 3 years ... useful to have a simple overview and a way to track new releases, so I built a small site that lets you see a **timeline of releases** and **get notified when new ones come out**." → 타임라인 뷰 + 신규 릴리즈 알림 존재.
  - 코멘트 `46119250`(사용자 intelkishan): "The site looks quite nice. I had a question about how you approximate the next release date. Also I would like to suggest adding some more popular model series like Qwen and Gemma." → **다음 릴리즈 예상 날짜** 표시 기능 + 모델 시리즈별 페이지 존재.
  - 작성자 답변 `46119350`: "The approximate release date is based on previous releases, so the average between releases becomes the next release date... Regarding other models, yes! I'm planning to add many more model series in the future. This is just the beginning. I also plan to add more data to each model." → 릴리즈 간격 평균 기반 예측, 모델 시리즈 확장 로드맵, 모델별 상세 데이터 확장 계획.
  - 작성자 초기 코멘트 `46119003`: "It's still early and rough in terms of features and model info" → 기능/모델 정보가 초기 단계임을 자인.
- HN 스토리 `50914175`(2026-12-16, 제목 "OSWorld 2.1", URL `https://aireleasetracker.com/benchmark/osworld-2.1`, points 1) → **벤치마크별 페이지**(`/benchmark/{slug}`) 존재 확인. 1년 만에 벤치마크 트래킹까지 범위 확장.
- HN Algolia 검색 "AI release tracker" 상위 결과에서 경쟁/유사 페이지로 `provenbrief.com/story/the-ai-data-retention-tracker-...`(2026-09-10), `modeldrop.fyi`(Show HN `46844996`, 2026-02-01: 생성 미디어 AI 모델 릴리즈 크로니클)가 함께 검색됨 → 릴리즈 트래커 니치가 다수 인디 프로젝트로 분화 중.

### 확인되지 않은 항목 (`미확인`)
- 알림 채널(이메일/웹푸시/RSS/Slack 등), 소스 수집 방식(수동 입력 vs API/크롤링), 모델 커버리지 현재 규모, 가격/계정 시스템, 다국어 지원, 검색/필터 UI, 모바일 대응.

### Pulse 대조
| 항목 | AI Release Tracker | Pulse (현재) | 판정 |
| --- | --- | --- | --- |
| 범위 | 모델 시리즈 타임라인 + 벤치마크 페이지 | AI/컴퓨팅 공식 릴리즈 44소스(GitHub Releases/SDK/CLI/OpenRouter/Changelog) + 루머 12/7소스 | Pulse가 소스 폭·자동 수집·루머 평가에서 압도 |
| 타임라인 UX | 시리즈별 릴리즈 타임라인(HN 근거) | 트랙/필터 기반 카드 피드, 시리즈/모델별 타임라인 뷰 없음 | **격차**: 모델 시리즈 축(예: GPT/Claude/Gemini/Qwen/Gemma) 횡단 타임라인 부재 |
| 예상 다음 릴리즈 | 릴리즈 간격 평균 기반 예상 날짜(HN 근거) | 없음 (릴리즈 Atom에서 새 버전 감지만) | 차별 기능 후보(신뢰도 표기 필수) |
| 벤치마크 추적 | `/benchmark/{slug}` 페이지 존재(HN 링크 근거) | 없음 (벤치마크 수치는 HF Daily Papers/뉴스 요약에만 등장) | 도메인 확장 후보(데이터 소스 필요, `HF Daily Papers`와 시너지) |
| 알림 | 신규 릴리즈 알림 존재(HN 근거), 채널 `미확인` | 없음(웹 방문/5분 폴링/수동 새로고침/RSS 피드만) | **가장 큰 기능 격차** |
| 커뮤니티 요청 반영 | Qwen/Gemma 추가 요청 → 작성자 수용 | 소스 카탈로그 정적(`src/lib/sources.ts`), 사용자 소스 요청 경로 없음 | 소스 요청/GitHub 이슈 폼 같은 참여 경로 부재 |

### 경쟁작의 미해결 공백(Gap)
- HN 코멘트 기준 "model info is still early and rough", "Qwen/Gemma 미지원"이 초기 상태. 1년 뒤 벤치마크 페이지가 추가됐으나, **교차 출처 중복 제거·루머 신뢰도 평가·컴퓨팅 하드웨어(ROCm/MLX/TensorRT-LLM 등) 릴리즈**는 HN 근거상 확인되지 않는다.
- Pulse는 이미 CLI/SDK/추론 엔진/하드웨어 런타임 릴리즈와 루머 트랙을 보유하므로, AI Release Tracker가 잘하는 "모델 시리즈 타임라인 + 예측 + 벤치마크 페이지"를 흡수하는 것이 정면 대응이다.

---

## 2. UX/UI 및 인터랙션 디자인

### 확인된 UX (HN 근거 한정)
- "simple overview" 타임라인(HN `46119003`) + "looks quite nice"(HN `46119250`) — 사용자 1명의 시각 평가만 확인. 구체 레이아웃/토큰은 `미확인`.
- 예상 릴리즈 날짜를 시각적으로 표시하고, 사용자가 "어떻게 추정하는지" 질문할 정도로 예측 로직이 노출됨(HN `46119250`).
- 벤치마크 상세 페이지가 별도 URL(`/benchmark/osworld-2.1`)로 분리됨(HN `50914175`) — 딥링크 가능한 엔티티 페이지 구조.

### Pulse 대조
- Pulse는 카드 단위 딥링크가 없다(Phase 1: 항목 permalink 라우트 부재). AI Release Tracker는 `/benchmark/{slug}`처럼 **엔티티별 공유 가능한 URL**을 갖는다. Pulse의 벤더 허브(`/ai/[vendor]`)는 있으나 개별 항목/모델 페이지는 없다.
- Pulse는 필터 상태를 URL 쿼리스트링으로 저장(`src/hooks/useFeedFilters.ts`)해 공유 가능하지만, 항목 자체를 공유하면 목록 첫 화면으로 이동한다.
- **차용 포인트**: (1) 모델 시리즈별 타임라인 뷰(예: `/ai/series/claude`), (2) 예상 다음 릴리즈 날짜를 "예측" 배지와 함께 카드/헤더에 표시(과거 간격 중앙값+릴리즈 빈도, 규칙 기반), (3) 항목 permalink(`/updates/[id]` 또는 `#update-{id}`)로 공유 가능.

---

## 3. 아키텍처 및 코드베이스 설계

### 확인 불가
- AI Release Tracker는 공개 저장소/기술 블로그가 확인되지 않아 아키텍처·데이터 모델·수집 방식은 전부 `미확인`.
- HN 근거로 추론 가능한 범위: 릴리즈 데이터를 시드/수동 또는 수집 파이프라인으로 유지하고, 릴리즈 간격 평균으로 다음 예상 날짜를 계산하며, 벤치마크 엔티티 페이지를 생성하는 **정적/준정적 데이터 사이트** 형태.

### Pulse 대조 및 도입 가능 패턴
- Pulse는 데이터가 이미 정규화된 `UpdateItem[]`(`src/lib/types.ts`)으로 존재하고, OpenRouter 모델 카탈로그(`openrouter_models` 수집기)와 GitHub Releases Atom이 모델/시리즈 메타데이터의 원천이다.
- **도입 패턴 — 시리즈/엔티티 파생 뷰**: 별도 저장 없이 `vendor`+`title` 패턴(예: `v2.1.358`, `b13716`, OpenRouter 모델 ID `moonshotai/kimi-k3.2-flash`)에서 시리즈 키를 파생해 타임라인/통계 뷰를 만든다. `src/lib/vendors.ts`의 `buildVendorHubs` 패턴(클라이언트 안전 파생)을 확장.
- **도입 패턴 — 릴리즈 간격 통계**: `publishedAt` 시계열에서 중앙값 간격/최근 빈도/다음 예상 시각을 계산하는 순수 함수를 `src/lib/releases.ts`에 추가(테스트 용이, 외부 의존 없음).
- **주의**: HN에서 예측 알고리즘이 단순 평균이라는 점이 공개 질문 대상이 되었다 — Pulse가 도입한다면 평균이 아닌 중앙값+신뢰구간/표본 수를 명시하고 "예측"임을 UI에 표기해야 한다.

---

## 4. 성능 및 최적화

### AI Release Tracker
- 성능 수치/구현 세부는 사이트 429로 `미확인`.
- HN 근거상 "small site"(작성자 표현)로, 정적 페이지/경량 데이터 사이트로 추정되나 검증 불가.

### Pulse 대조
- Pulse `/ai` SSR HTML은 초기 20건 + JSON-LD + RSC 페이로드를 인라인하고, 클라이언트 JS 청크 3개를 async 로드한다(실측: `D_0iAzIr.js` 218,755 bytes 등, Phase 3a 참조). 항목 수가 늘어도 서버는 KV 전체 블롭을 읽어 필터링한다(`src/lib/feedQuery.ts`, `src/lib/filter.ts:81-112`).
- Pulse가 시리즈 타임라인 뷰를 추가할 때는 새 API를 만들지 말고 `/api/updates?vendor=...` + 기존 `queryFeedUpdates`를 재사용하고, 시리즈 통계는 정적 JSON(`/api/series` 또는 RSC 서버 계산)으로 분리해 클라이언트 번들 증가를 피한다.
- 도입 시 트레이드오프: 예측 계산은 서버 렌더 시 O(n log n) 정렬이 필요하나 스토어 상한 250건 기준으로 미미. 대신 UI에 "예측" 오해 소지 문구를 넣어 신뢰 리스크를 관리.

---

## 5. 안정성, 보안 및 운영성

### AI Release Tracker
- 공개 저장소/보안 정책/라이선스/운영 지표 `미확인`.
- HN 스레드에서 작성자가 직접 피드백에 응답(2건) — 소규모 인디 운영자의 빠른 응답성 확인.

### Pulse 대조
- Pulse는 요청별 CSP nonce, SSRF 방어(DNS 핀닝+사설 IP 차단, `src/lib/collectors.ts:217-414`), ETag 304, KV 락(`src/lib/storage.ts:272-293`), 40개 테스트 파일을 보유. 반면 AI Release Tracker의 안정성/보안 수준은 검증 불가.
- **운영 시사점**: 니치 서비스는 소규모 인디 운영자가 수동으로 모델 정보를 큐레이션할 수 있다. Pulse는 자동 수집이라 커버리지는 넓지만 "모델 시리즈 메타(파라미터 수, 라이선스, 컨텍스트, 가격)"의 정확도는 OpenRouter 응답 품질에 의존한다(`src/lib/collectors.ts:714-777`). OpenRouter 모델 메타데이터 정규화/검증 테스트를 강화하고, 원문 링크를 항상 노출해 사용자가 검증할 수 있게 해야 한다.

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### 확인된 1차 피드백 (HN `46119002` 전체 6개 코멘트 기준)
- **칭찬**: "The site looks quite nice" (intelkishan, `46119250`). "simple overview"라는 포지셔닝에 대한 작성자 자기 설명.
- **기능 요청**:
  1. 다음 릴리즈 날짜 추정 방식에 대한 설명 요구(`46119250`) → 예측 로직 투명성 요구.
  2. 인기 모델 시리즈 추가: "I would like to see Qwen and Gemma"(`46119350` 인용) → **커버리지 부족이 최우선 불만**.
  3. 모델별 상세 데이터 추가 요청에 작성자가 "plan to add more data to each model"로 응답.
- **초기 품질 한계 자인**: "still early and rough in terms of features and model info"(`46119003`).
- **HN 반응 규모**: points 2, comments 6 (`46119002`) — 공개 담론 규모는 작음. 1년 후 벤치마크 페이지 HN 게시(`50914175`)도 points 1, comments 0.
- **불만 Top 5 구성**: 위 근거로 확정 가능한 것은 (1) 모델 커버리지 부족(Qwen/Gemma), (2) 예측 근거 불투명, (3) 초기 모델 정보 빈약 3건. 나머지 2건은 사용자 리뷰 데이터 부재로 `미확인`. 추정으로 채우지 않는다.

### 대안 이동 계기
- 특정 모델 시리즈(예: Qwen, Gemma)가 없으면 사용자는 다른 트래커나 원천(GitHub Releases/공식 블로그)으로 이동한다. Pulse는 Qwen/Gemma 관련 릴리즈를 GitHub Atom(예: `vllm`, `llama.cpp`)과 루머 피드에서 간접 커버하지만, **모델 시리즈 자체의 릴리즈 타임라인은 제공하지 않는다** → Pulse가 시리즈 타임라인을 제공하면 이 이탈 트리거를 선점할 수 있다.

---

## 7. Pulse 적용 시사점 요약
1. **모델 시리즈 타임라인/엔티티 페이지**: `/ai/series/[slug]` 또는 모델 상세, 항목 permalink 도입.
2. **예측 릴리즈 표시**: 중앙값+표본 수+신뢰도 명시(평균 단독 사용 금지).
3. **벤치마크 페이지**: HF Daily Papers/뉴스에서 추출한 벤치마크 언급을 연결하는 경량 뷰(초기에는 딥링크만).
4. **알림 부재 해소**: 이메일/웹푸시/RSS 필터 피드로 니치 서비스의 "get notified" 가치를 흡수.
5. **커버리지 요청 경로**: 소스/모델 추가 요청을 GitHub Issue 템플릿 또는 `/api/sources` 기반으로 공개.
