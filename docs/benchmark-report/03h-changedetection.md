# 03h. changedetection.io — 현재 프로젝트 vs changedetection.io 6축 심층 대조

- 저장소: https://github.com/dgtlmoon/changedetection.io
- 라이선스: Apache-2.0
- 실측 메타데이터(GitHub MCP, 2026-12-26): stars 36,658 / forks 2,365 / open issues 393 / created 2021-01-27 / pushed 2026-12-25 / Python / homepage https://changedetection.io
- 1차 출처: `README.md`(master), 저장소 트리(`changedetectionio/*`), `changedetectionio/llm/evaluator.py`, `changedetectionio/notification/handler.py`, GitHub Issues `#962, #2053, #3053, #2312, #2318, #2486, #156, #2198`.

---

## 1. 기능 완성도 및 엣지 케이스

### changedetection.io 기능 (README/실측)
- **웹 페이지 변경 감지 + 알림**: Discord/Email/Slack/Telegram/Webhook 등 Apprise 라이브러리 기반 다채널 알림(README 알림 예시: `discord://`, `msteams://`, `o365://`, `mailto://`, `json://`, `syslog://` 등).
- **LLM 통합**: README "Connect any LLM (OpenAI, Gemini, Anthropic, Ollama and more)... AI change detection rules — write a plain-English intent once... The AI evaluates every detected diff against your intent and silently suppresses everything irrelevant... AI change summaries — instead of staring at a raw diff, your notification reads 'Price dropped from $89.99 to $67.00'... Powered by LiteLLM, giving you access to 100+ supported providers and models."
- **추출/필터**: XPath 1/2, CSS Selectors, JSONPath, jq, regex, "Trigger on text", "Remove text by selector", "Ignore text", "Extract text" (README). PDF 텍스트 변화/파일 크기/체크섬 추적.
- **브라우저 자동화**: Playwright/WebDriver/Selenium/Puppeteer 페쳐(`content_fetchers/` 실측 `playwright.py, puppeteer.py, requests.py, webdriver_selenium.py, screenshot_handler.py, har_recorder.py`), Browser Steps(로그인/클릭/입력), Visual Selector(구독 플랜 Playwright 포함), 뷰포트 크기 설정(sockpuppetbrowser).
- **JSON API 모니터링**: JSONPath/jq로 JSON API 응답 감시, HTML 내장 JSON(`application/ld+json`) 파싱.
- **조건부 액션**: 가격 상/하한, 키워드 포함/미포함 조건 트리거.
- **스케줄링**: 시간대별/요일별 재확인 스케줄, 비즈니스 아워/주말 숏컷.
- **REST API/OpenAPI**: README "Full REST API for programmatic management of watches, tags, notifications... OpenAPI Specification(docs/api-spec.yaml)".
- **MCP**: README "Even MCP is supported — Easily connect Claude.AI / OpenAi and others to your changedetection.io dashboard".
- **Chrome 확장**: 현재 페이지 추가 + Sync.
- **가져오기**: Excel(.xlsx)/텍스트 URL 목록.
- **상용 구독**: `$8.99/월` SaaS(프록시/지원 포함, README).
- **내부 구조 실측**: `changedetectionio/` 아래 `api, blueprint, browser_steps, conditions, content_fetchers, diff(tokenizers), example_plugins, gc_cleanup.py, gc_debounce.py, guard.py, is_safe_url.py, llm(bm25_trim.py, client.py, evaluator.py, model_list.py, prompt_builder.py, response_parser.py, summary_jobs.py, ui_strings.py), login_sessions.py, login_throttle.py, model, notification(apprise_form.py, apprise_plugin, email_helpers.py, handler.py, masking.py), notification_delivery, notification_service.py, plugin_api.py, pluggy_interface.py, processors, proxy_url.py, queue_handlers.py, queuedWatchMetaData.py, realtime, restricted_address_guard.py, rss_tools.py, store, templates, tests, thread_supervisor.py, time_handler.py, validate_url.py, widgets, worker.py, worker_pool.py`.

### Pulse 대조
| 항목 | changedetection.io | Pulse (현재) | 판정 |
| --- | --- | --- | --- |
| 핵심 목적 | 임의 URL 변경 감지+알림 | AI/컴퓨팅 릴리즈·루머 신호 피드 | 목적 다름, 패턴 이식 |
| LLM 변경 요약 | diff→LLM 요약 + 의도 기반 노이즈 억제(intent) | 루머 배치 LLM 평가(고정 프롬프트) | **격차**: 사용자 의도 기반 필터/요약 없음 |
| 알림 채널 | Apprise 100+ (이메일/슬랙/디스코드/웹훅 등) | 없음 | **격차** |
| HTML/JSON 선택 추출 | XPath/CSS/JSONPath/jq/regex + Visual Selector | Cursor Changelog 전용 정규식 파서, OpenRouter JSON 필드 고정 파싱 | 범용 추출기 부재 |
| 브라우저 자동화 | Playwright/WebDriver/Selenium + Browser Steps | JS 실행 불가(단순 HTTP fetch), Cursor HTML 정적 파싱 | JS 렌더 사이트 대응 불가 |
| OpenAPI/REST | OpenAPI 스펙 + REST API | `/api/updates`, `/api/sources` (OpenAPI 미제공) | 문서화 격차 |
| MCP | 지원 | 없음 | 차별 기회 |
| 가격 모델 | 무료 OSS + $8.99/월 SaaS | 무료 공개 | 운영 모델 참고 |
| LLM 쿼터/폴백 | 사용자 BYOK + LiteLLM 100+ provider | 무료 Gemini 체인+OpenRouter 무료+규칙 폴백 (쿼터 영속화) | Pulse가 쿼터 관리 정교 |

### 경쟁작의 미해결 공백(Gap)
- changedetection.io는 변경 **감지/요약**에 특화되어 있고, **교차 출처 클러스터링/소스 평판/신뢰도 평가/도메인(category/vendor/importance) 분류**는 없다. Pulse의 `RumorEvaluation`+`Importance/Category` 도메인 모델이 비교 우위.
- 이슈 `#962`(closed, comments 135): "Change triggered/detected as Blank Diff on some sites when filter availability fluctuates" — 노이즈/빈 diff 문제.
- 이슈 `#2053`(open, comments 40): "UI - 304 'Not Modified' cached handling causes some requests to fail, can affect reverse-proxies".
- 이슈 `#3053`(closed, comments 40): "Broken RSS after 0.49.5" — RSS 출력 회귀.
- 이슈 `#2318`(open, comments 37): XPath 필터에서 `'str' object has no attribute '__name__'` 오류.
- 이슈 `#2198`(open, comments 33): "Improve 'bot-detection' evasion techniques" — 봇 차단 우회 요구.
- 이슈 `#2486`: 인코딩(charmap) 디코드 오류로 다수 watch 실패.
- 이슈 `#156`: Heroku 무료 플랜 배포 지원 요청.

---

## 2. UX/UI 및 인터랙션 디자인

### changedetection.io (README/실측)
- Watch(감시 항목) 대시보드: 가격/재고 감지, 그래프(가격 추이), diff 뷰(단어/라인/문자 단위), Visual Selector(요소 클릭), Browser Steps(로그인/클릭 자동화 단계 설정).
- 스케줄 UI: 시간대/요일 선택 + 프리셋 버튼(비즈니스 아워/주말).
- 알림 설정: Apprise URL 문자열 입력 + Jinja2 템플릿으로 알림 제목/본문 커스터마이즈.
- LLM 설정: 애플리케이션 전역/태그/watch별 intent, provider 선택(OpenAI/Gemini/Anthropic/Ollama/OpenAI-compatible 셀프호스팅).
- Chrome 확장으로 현재 페이지 추가/동기화.
- 이슈 #2053: 304 처리 버그가 리버스 프록시 환경에서 요청 실패를 유발 — 캐시/프록시 상호작용 UX 리스크.

### Pulse 대조 및 차용 포인트
- Pulse는 카드형 스트림 UI, changedetection.io는 감시 목록/상세 diff/설정 폼 중심. 정보 구조는 다르지만 **LLM 의도 기반 필터**와 **알림 템플릿** 패턴이 이식 가능.
- **차용 포인트**:
  1. **자연어 의도 필터**: changedetection.io의 "notify me only when the price drops below $50"처럼 Pulse도 사용자 로컬 규칙(예: "OpenAI 공식 릴리즈만 보기", "high 신뢰도 루머만")을 자연어로 입력하면 서버에서 LLM 또는 규칙으로 필터 표현식을 생성해 `/api/updates` 쿼리에 매핑. 초기에는 정형 규칙 빌더(벤더/중요도/신뢰도 조합)로 시작하고 자연어→쿼리 변환은 선택 기능.
  2. **caveat/노이즈 억제 표시**: changedetection.io의 "AI evaluates diff against intent and suppresses irrelevant"는 Pulse의 루머 `caveat`/`credibility` 필터와 같은 목적. Pulse는 이미 credibility/rumorType 필터가 있으므로 UI에서 "왜 숨겨졌는지(prerelease 숨김 수, 필터 불일치)"를 명확히 표시.
  3. **Jinja 템플릿식 알림/브리핑 포맷**: 알림 도입 시 Markdown/JSON 템플릿을 사용자 정의 가능하게.
  4. **Visual Selector/Browser Steps**: Pulse `html_changelog` 수집기(Cursor)가 깨질 때 관리자가 CSS 셀렉터/브라우저 단계를 설정할 수 있는 내부 도구로 참고(공개 UI 아닌 운영 도구).
- **피해야 할 점**: changedetection.io 이슈 #2053(304/프록시 상호작용), #962(빈 diff)처럼 캐시/조건부 요청과 필터는 엣지 케이스가 많다. Pulse `/api/updates` ETag 304는 이미 `ifNoneMatchMatches` 단위 테스트가 있으므로, 프록시 캐시 헤더(`Vary`, `s-maxage`)와 304 조합 테스트를 추가해야 한다.

---

## 3. 아키텍처 및 코드베이스 설계

### changedetection.io 구조 (실측)
```
changedetection.py
changedetectionio/
  flask_app.py, blueprint/, api/, templates/, static/, skins/
  content_fetchers/   requests, playwright, puppeteer, webdriver_selenium, screenshot_handler, har_recorder, base, exceptions
  diff/               tokenizers
  llm/                client, evaluator, prompt_builder, response_parser, summary_jobs, bm25_trim, model_list, ui_strings
  model/              데이터 모델 (LLMSettings 등)
  notification/       apprise_form, apprise_plugin, email_helpers, handler, masking
  notification_delivery/, notification_service.py
  conditions/, processors/, browser_steps/
  store/, queue_handlers.py, worker.py, worker_pool.py, thread_supervisor.py, custom_queue.py
  plugin_api.py, pluggy_interface.py, example_plugins/, PLUGIN_README.md
  auth_decorator.py, login_sessions.py, login_throttle.py, guard.py, is_safe_url.py, validate_url.py, restricted_address_guard.py, proxy_url.py, forwarded_headers.py
  rss_tools.py, changes_report.py, realtime/, widgets/, gc_cleanup.py, gc_debounce.py, time_handler.py
```
- **플러그인 구조**: `pluggy` 기반 `plugin_api.py`/`pluggy_interface.py`, `example_plugins/`, `PLUGIN_README.md` — 플러그인 확장 공식 지원.
- **워커/큐**: `worker.py`, `worker_pool.py`, `custom_queue.py`, `queue_handlers.py`, `thread_supervisor.py` — 변경 감지 작업을 큐/워커로 분리.
- **LLM 모듈**: `llm/evaluator.py` 원문 — `evaluate_change(watch, datastore, diff, current_snapshot)` 진입점, intent 해석 순서(`watch.llm_intent` → 태그의 `llm_intent` → None), `(intent, diff)` 쌍 캐시로 동일 평가 재실행 방지, 환경변수 override(`LLM_MODEL`, `LLM_API_KEY`, `LLM_API_BASE`, `LLM_TIMEOUT` 기본 300초, `LLM_LOCAL_TIMEOUT` 기본 1800초), `LLM_FEATURES_DISABLED` 전역 비활성화. `prompt_builder.py`/`response_parser.py` 분리, `bm25_trim.py`로 대용량 diff 입력 트리밍(추정: BM25 기반 관련 구간 선택), `summary_jobs.py` 비동기 요약 잡.
- **보안 가드**: `is_safe_url.py`, `restricted_address_guard.py`(사설 주소 차단), `validate_url.py`, `login_throttle.py`, `notification/masking.py`(로그 내 알림 URL 비밀 마스킹), `forwarded_headers.py`.
- **알림**: Apprise 플러그인 + Jinja2 템플릿 + `markup_text_links_to_html`(XSS 안전 escape 후 링크 변환, `handler.py` 원문).
- **테스트**: `tests/`, `pytest.ini`, `run_*_tests.sh`, GitHub Actions 배지(`test-only.yml`).

### Pulse 대조 및 도입 가능 패턴
- **LLM 평가 캐시 키**: Pulse `summarizer.ts`는 배치 단위 평가 후 결과를 `UpdateItem`에 저장하지만, changedetection.io처럼 `(intent/prompt 버전, content hash)` 캐시 키를 명시하면 프롬프트 변경 시 재평가 범위를 통제할 수 있다. 현재 `contentHash`가 `RawCandidate`에 이미 있어(`types.ts:87-94`) 활용 가능.
- **LLM 입력 트리밍**: changedetection.io `bm25_trim.py`처럼 대용량 텍스트에서 관련 구간만 선택. Pulse는 RSS 본문 2,500자 절단 + 배치 24,000자 상한(`summarizer.ts`). 릴리즈 노트 전체를 BM25/키워드 기반으로 요약하는 것은 품질 개선 포인트.
- **플러그인 API**: Pulse는 소스 유형 switch. changedetection.io처럼 공식 플러그인 인터페이스(`plugin_api.ts`)를 정의해 수집기/출력 통합을 외부 기여로 확장할 수 있다.
- **보안 가드 재사용 검토**: Pulse `collectors.ts`의 SSRF 방어는 이미 강력. changedetection.io `notification/masking.py`처럼 알림/로그에 webhook URL 토큰 마스킹 패턴을 도입해야 한다(추후 알림 기능 시).
- **스레드/워커 vs 서버리스**: Flask+스레드 워커 구조는 Pulse의 Worker+Actions와 다르다. Pulse는 Cloudflare Queues/Durable Objects로 유사한 큐/워커를 구현하는 것이 자연스럽다(Track C).

---

## 4. 성능 및 최적화

### changedetection.io
- `worker_pool.py`/`queue_handlers.py`/`custom_queue.py`로 감시 작업 분산, `thread_supervisor.py`로 스레드 감독.
- `gc_cleanup.py`/`gc_debounce.py`로 저장소 정리.
- LLM 호출 비동기화(`summary_jobs.py`), `(intent, diff)` 캐시로 중복 평가 방지(`evaluator.py` 원문).
- BM25 기반 입력 트리밍(`bm25_trim.py`)으로 토큰 비용 제어.
- 성능 벤치마크 수치는 저장소 문서에 없음 → `미확인`.

### Pulse 대조
- Pulse는 `/api/updates` 요청 시 KV 읽기+선형 필터, 클라이언트 100건 렌더. changedetection.io처럼 작업 큐/캐시를 분리하면 요청 경로가 가벼워진다.
- **차용 포인트**:
  1. **평가 결과 캐시 키 명시**: `evaluationCacheKey = sha256(promptVersion + model + contentHash)`를 항목에 저장해 프롬프트/모델 변경 시에만 재평가. KV 쓰기/LLM 호출 절감.
  2. **BM25/키워드 기반 입력 트리밍**: 긴 Cursor changelog/릴리즈 노트에서 "변경/추가/수정/fix/feat" 키워드 주변만 발췌해 LLM 입력 상한에 맞춤.
  3. **조건부 요청 가드**: `/api/updates` 304 응답이 Cloudflare 캐시와 결합될 때 `Vary`/`Cache-Control` 일관성 테스트(이슈 #2053 교훈).
  4. **알림/요약 잡 분리**: 루머 평가(동기화 내)와 요약/번역(비동기)을 분리하면 Actions 실행 시간이 줄고 쿼터 소진 시에도 수집은 완료된다. 현재 `sync.ts`는 번역을 try/catch로 감싸지만 동기 실행(`sync.ts:449-464`).

---

## 5. 안정성, 보안 및 운영성

### changedetection.io
- Apache-2.0.
- 보안 코드: `is_safe_url.py`, `restricted_address_guard.py`, `validate_url.py`, `login_throttle.py`, `masking.py`, `forwarded_headers.py`, `auth_decorator.py`, `login_sessions.py`. 알림 URL 토큰 마스킹.
- 운영: Docker/docker-compose, pip, Chrome 확장, REST API(OpenAPI), MCP, `$8.99/월` SaaS(프록시/지원).
- 테스트: `tests/`, `pytest.ini`, GitHub Actions `test-only.yml` 배지, 여러 셸 테스트 스크립트.
- 플러그인: pluggy + `PLUGIN_README.md` + `example_plugins/`.
- 라이선스 고지: `NOTICE`, `docs/THIRD-PARTY-LICENSES.md`.
- README 면책: 모니터링 대상 사이트 약관/robots.txt 준수, AI hallucination 경고, 개인정보/GDPR 책임, 제3자 AI 제공자 비용 책임.

### Pulse 대조
| 항목 | changedetection.io | Pulse |
| --- | --- | --- |
| 라이선스 | Apache-2.0 (+NOTICE/THIRD-PARTY) | LICENSE 없음 |
| SSRF/URL 안전 | is_safe_url, restricted_address_guard, validate_url | collectors.ts DNS 핀닝+IP 차단, url.ts sanitize |
| 로그인/세션 | auth_decorator, login_throttle, login_sessions | 없음(공개) |
| API 문서 | OpenAPI 스펙 | 미제공(타입/테스트만) |
| 플러그인 | pluggy 공식 API | 없음 |
| 알림 마스킹 | masking.py | 해당 없음(알림 없음) |
| 법적/면책 문서 | README 면책+제3자 라이선스 | LICENSE/면책 없음 |

- **차용 포인트**:
  1. **OpenAPI 스펙**: `/api/updates`, `/api/sources`의 OpenAPI YAML을 저장소에 추가하고 CI에서 실제 라우트와 스키마 일치 검증. 외부 소비자/에이전트 연동에 필수.
  2. **법적 문서/면책**: 외부 콘텐츠 수집·AI 요약 서비스는 저작권/사이트 약관/AI 오류 면책 고지가 필요. Pulse README에 데이터 출처/링크 정책/AI 생성 요약 면책을 명시.
  3. **알림 비밀 마스킹**: 추후 웹훅/이메일 알림 도입 시 URL/토큰 마스킹과 `LLM_FEATURES_DISABLED` 같은 전역 킬스위치 설계.
  4. **제3자 라이선스 목록**: `docs/THIRD-PARTY-LICENSES.md`처럼 의존성 라이선스 고지를 자동 생성.
  5. **입력 검증 테스트**: changedetection.io 이슈 #2318(XPath 필터 오류)/#2486(인코딩 오류)처럼 외부 텍스트 처리 예외가 잦다. Pulse `collectors.ts`/`text.ts`의 인코딩/악성 XML 픽스처 테스트를 보강.

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### GitHub Issues 실측 (2026-12-26)
| 이슈 | 제목/요약 | 상태 | 코멘트 | 반응 | 생성일 |
| --- | --- | --- | ---: | ---: | --- |
| #962 | Change triggered/detected as Blank Diff on some sites when filter availability fluctuates | closed | 135 | 4 | 2022-09-20 |
| #2053 | UI - 304 'Not Modified' cached handling causes some requests to fail, can affect reverse-proxies | open | 40 | 0 | 2023-12-21 |
| #3053 | Broken RSS after 0.49.5 (or greater) update | closed | 40 | 0 | 2025-03-24 |
| #2312 | module 'lxml.etree' has no attribute '_ElementStringResult' error since v0.45.18 | closed | 38 | 1 | 2024-04-17 |
| #2318 | `'str' object has no attribute '__name__'` error on some xpath filters | open | 37 | 0 | 2024-04-18 |
| #2486 | charmap codec can't decode byte 오류로 모든 watch 빨간색 표시 | closed | 37 | 1 | 2024-07-11 |
| #156 | Heroku Support? | closed | 33 | 0 | 2021-07-23 |
| #2198 | Improve "bot-detection" evasion techniques | open | 33 | 2 | 2024-02-16 |

### 핵심 칭찬 포인트 (README/기능 기반)
1. **노이즈 억제**: AI intent 규칙으로 무관한 변경을 조용히 무시, 평문 변경 요약.
2. **강력한 추출/필터**: XPath/CSS/JSONPath/jq/regex/PDF/JSON API.
3. **브라우저 자동화**: Playwright/WebDriver + Browser Steps + Visual Selector.
4. **Apprise 100+ 알림 채널** + Jinja2 알림 템플릿.
5. **REST API(OpenAPI) + MCP + Chrome 확장 + 플러그인 API**.
6. **셀프호스팅 무료 + $8.99/월 관리형 SaaS**, 상업 지원/보안/데이터 저널리즘 사용 사례(README).

### 최악의 불만 Top 5 (실측 이슈 기반)
1. **빈 diff/오탐·필터 불안정**: #962(comments 135) — 변경 감지 신뢰도 문제.
2. **외부 텍스트 파싱/인코딩 예외**: #2312, #2318, #2486 — lxml/encoding/xpath 오류로 watch 실패.
3. **캐시/304·프록시 호환 버그**: #2053(open) — 리버스 프록시에서 UI 요청 실패.
4. **업그레이드 회귀(RSS 깨짐)**: #3053 — 0.49.5 이후 RSS 출력 장애.
5. **봇 차단 대응 한계**: #2198(open) — 대상 사이트 봇 탐지 우회 요구가 지속.

### 대안 이동 계기
- 오탐/빈 diff와 파싱 예외가 반복되면 사용자는 수동 확인으로 회귀하거나 다른 모니터링 도구로 이동한다. Pulse도 수집기 오류(`syncLogs`)를 사용자에게 더 투명하게 보여주고, 실패한 소스의 마지막 성공 데이터 유지/원인 표시를 강화해야 한다(현재는 스토어에 기존 항목이 남아있지만 UI에 소스별 실패가 잘 드러나지 않음).

---

## 7. Pulse 적용 시사점 요약
1. **자연어/정형 의도 필터**와 **알림 템플릿** 패턴 차용(초기엔 로컬 저장 규칙).
2. **LLM 평가 캐시 키 + BM25/키워드 입력 트리밍**으로 비용·품질 개선.
3. **플러그인 API/OpenAPI 스펙/법적 면책·제3자 라이선스** 문서화.
4. **알림 도입 시 Apprise식 다채널 + 비밀 마스킹 + 킬스위치**.
5. **외부 텍스트 파싱 예외 테스트 강화**(인코딩/악성 XML/JS 렌더 필요 사이트).
6. **운영 큐/워커 분리**를 Cloudflare Queues/Durable Objects로 단계적 도입(Track C).
