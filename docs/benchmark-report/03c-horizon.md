# 03c. Horizon (Thysrael/Horizon) — 현재 프로젝트 vs Horizon 6축 심층 대조

- 저장소: https://github.com/Thysrael/Horizon
- 라이선스: MIT
- 실측 메타데이터(GitHub MCP, 2026-12-26): stars 18,585 / forks 2,618 / open issues 3 / created 2026-02-20 / pushed 2026-12-26 / Python / homepage https://www.horizon1123.top
- 1차 출처: `README.md` 원문, `docs/scoring.md` 원문, 저장소 트리(`src/processing`, `src/scrapers`, `src/services`, `src/mcp`, `profiles/*`), `src/processing/deduplication.py`, `src/processing/selection.py`, `src/processing/filtering.py` 원문, GitHub Issues `#8, #42, #51, #69, #70, #89, #98, #133`.

---

## 1. 기능 완성도 및 엣지 케이스

### Horizon 기능 (1차 확인)
- **멀티소스 수집**: README 표 기준 Hacker News(댓글 포함), RSS/Atom(선택적 전문 추출), Reddit(서브레딧+사용자, 상위 댓글), Telegram 공개 채널, Twitter/X(타임라인/키워드, 답글 확장), GitHub(사용자 이벤트/릴리즈/Trending), OpenBB(금융 뉴스), GDELT, Google News RSS. 저장소 `src/scrapers/` 실측 파일: `base.py, collector.py, feed_text.py, gdelt.py, github.py, google_news.py, hackernews.py, openbb.py, reddit.py, rss.py, telegram.py, twitter.py, twitter_playwright.py`.
- **프로필 기반 편집 규칙**: `profiles/` 실측 5종(`tech-news`, `tech-blog`, `finance-news`, `ai-creator`, `flightsim-news`). README: "Processing Profiles give each kind of content its own scoring rubric and output structure." 프로필은 Markdown 프롬프트 폴더로 복사·편집 가능.
- **0~10 점수 루브릭 + 임계값 필터**: `docs/scoring.md` 원문 — 프로필별 `analysis.md` 루브릭으로 score/reason/summary/tags 생성, runtime `threshold`(0~10, null 허용), JSON 검증 실패 시 1회 복구 시도, 실패 시 null score 저장.
- **토픽 중복 제거**: `docs/scoring.md`의 `DigestSelector`(`src/processing/selection.py`)가 프로필 내 토픽 중복 제거 수행, Twitter 답글 확장 활성화 시 새 답글 있는 트윗만 재점수화(재점수 실패 시 원래 분석 유지).
- **교차 출처 URL 병합**: `src/processing/deduplication.py` 원문 — URL에서 fragment와 추적 파라미터(`utm_*`, `_ga`, `fbclid`, `gclid` 등 16종) 제거 후 `(scheme, user, pass, host, port, path, query)` 키로 그룹핑, `URL_IS_FALLBACK_KEY`(피드 URL 같은 대체 URL) 항목은 별도 그룹, 그룹 내 가장 긴 content+comments를 가진 항목을 primary로 선택하고 다른 출처 content를 `--- From {source_type} ---` 헤더로 병합, `merged_sources` 메타데이터 기록. 추가로 AI 식별 토픽 그룹을 URL 매칭과 병합(`merge_cross_source_duplicates`, `_topic_clusters`).
- **밸런싱 다이제스트**: `src/processing/filtering.py` `apply_balanced_digest` — 카테고리 그룹별 quota(`category_groups.*.limit`), `max_items`, `default_group_limit` 적용, 점수순 정렬 유지. `docs/scoring.md` 예시: `max_items: 20`, `ai` 그룹 limit 5.
- **브리핑 생성 + 다채널 배달**: `src/services/` 실측 `email.py, feishu.py, pages.py, publisher.py, webhook.py, wecom.py, wechat.py`. README Delivery Channels: Markdown Archive(`data/summaries/`), GitHub Pages Daily Site, Email Subscription(SMTP/IMAP 구독/해지 처리), Webhook(Feishu/Lark, DingTalk, Slack, Discord, custom), WeChat(iLink Bot). 다국어(영어/중국어) 브리핑.
- **MCP + Agent Skill**: `src/mcp/` 실측 `server.py, service.py, horizon_adapter.py, run_store.py, errors.py, integration.md, README.md`; README "invoke individual stages from an AI assistant via MCP". Node.js 22.20+에서 `npx skills add Thysrael/Horizon --skill horizon -g`로 Claude Code/Codex/OpenCode/OpenClaw용 스킬 설치.
- **기타**: `history_search`(과거 브리핑 컨텍스트), 웹 배경 검색(`web_search` 도구), 작성자 참여 스레드/QQ 그룹, 커뮤니티 프로젝트 MastHead/Hovq, `uv run horizon-wizard` 대화형 설정, `horizon --hours N` 시간 윈도우, Docker, `.github/workflows/daily-summary.yml.disabled` 스케줄 워크플로 템플릿.

### Pulse 대조
| 항목 | Horizon | Pulse (현재) | 판정 |
| --- | --- | --- | --- |
| 소스 유형 | RSS/HN/Reddit/Telegram/X/GitHub/OpenBB/GDELT/Google News | RSS/Atom, OpenRouter JSON, HTML changelog, HN Algolia, HF Daily Papers | Pulse는 컴퓨팅 공식 릴리즈(Atom/OpenRouter)에 특화, Horizon은 범용 뉴스 채널 넓음 |
| 중요도 점수화 | 프로필별 0~10 루브릭 + 임계값 | `Importance = major/minor/patch` 규칙 분류(`buildOfficialItem`/LLM), majorOnly 필터 | **격차**: Pulse 공식 릴리즈는 점수 스케일 없음 |
| 루머 평가 구조 | 분석 JSON(score, reason, summary, tags) | `RumorEvaluation`(credibility, score, evidenceBasis, claim, impact, evidenceSummary, caveat) — Pulse가 더 도메인 특화 | Pulse 우위 |
| 중복 제거 | URL 정규화(추적 파라미터 제거) + AI 토픽 병합 + content/comments 병합 | Stage 1 canonical URL + Stage 2 LLM semantic merges, `corroboratingSources` 최대 10 | 대등(세부: Horizon은 tracking param 16종 명시, Pulse는 `canonicalizeUrl` 구현 확인 필요) |
| 다이제스트/쿼터 | 카테고리 그룹 quota + max_items | 없음(단순 최신순 피드) | **격차** |
| 배달 채널 | Email, Webhook(Feishu/DingTalk/Slack/Discord), WeChat, GitHub Pages, Markdown | RSS(`/ai/rss.xml`, `/compute/rss.xml`)만 | **가장 큰 격차** |
| MCP/에이전트 | MCP 서버 + Agent Skill | 없음 | 차별 기회 |
| 과거 컨텍스트 | `history_search` | 스토어 상한 250건, 아카이브 없음 | 격차 |
| 루머/공식 분리 | 없음(프로필 라우팅) | official/rumor 듀얼 트랙 | Pulse 고유 강점 유지 |

### 경쟁작의 미해결 공백(Gap)
- Horizon README/소스 기준으로 **릴리즈 버전 단위 GitHub Releases Atom/SDK/CLI 추적**은 GitHub 소스가 사용자 이벤트/레포 릴리즈/Trending을 다루지만 Pulse처럼 16개 벤더의 버전 릴리즈를 정규화해 OpenRouter 가격/컨텍스트 변경까지 추적하지는 않는다.
- Horizon은 static Markdown/Pages 중심 브리핑 도구로, **실시간 웹 피드(5분 폴링, ETag, 라이브 상태, 필터 URL 상태)** UX는 없다. Pulse의 웹 앱/접근성 투자(aria-live, 포커스 핸드오프, CSP nonce)는 비교 우위.
- Horizon도 공식/루머 신뢰도 구분(credibility/caveat) 같은 루머 특화 스키마는 없다.

---

## 2. UX/UI 및 인터랙션 디자인

### Horizon (1차 확인)
- README 스크린샷/설명: "Ranked Daily Briefing", "Context, Summary & Discussion", Terminal Output, Feishu/Email/WeChat 배달. 웹 UI는 `docs/` GitHub Pages 데일리 브리핑 사이트 중심(정적).
- 정보 구조: 프로필별 그룹핑 + 점수순 랭킹 + 카테고리 그룹 quota로 한 토픽이 브리핑을 독점하지 못하게 제어(docs/scoring.md).
- 설정 UX: `uv run horizon-wizard` 대화형 위자드로 관심사 입력 → `data/config.json` 생성. Agent Skill로 AI 어시스턴트에게 설치·설정·실행 위임 가능.
- 다국어: 영/중 브리핑(README). 테마/다크모드/키보드 단축키는 웹 앱 UX가 아니므로 `미확인`/해당 없음.

### Pulse 대조
- Pulse는 실시간 인터랙티브 피드(필터 9종, URL 상태, 트랙 탭 키보드 내비게이션, sticky chrome, 스킵 링크, 테마 3모드, 소스 모달, 무빌드 배너)에서 UX 복잡도·접근성 투자가 크다.
- Horizon은 **읽기 완료형 브리핑**(하루 한 번 소비) UX, Pulse는 **상시 모니터링형 스트림** UX로 목적이 다르다.
- **차용 포인트**:
  1. **"오늘의 브리핑" 뷰**: Pulse 상단에 오늘 변경/주요 루머를 점수·신뢰도 기준으로 5~10건 요약하는 다이제스트 모드(기존 필터/스토어 재사용).
  2. **프로필 개념의 경량화**: Pulse는 official/rumor 트랙별로 이미 다르게 렌더링(`OfficialCard`/`RumorCard`)하므로, 추가로 "개발자/일반" audience별 카드 밀도 프리셋을 프로필처럼 정의.
  3. **대화형 온보딩**: 첫 방문 시 관심 벤더/도메인 선택 → pinnedVendors 기본값 설정(현재 하드코딩 `DEFAULT_PINNED_AI = ["OpenAI","Anthropic","Google","Cursor"]`, `src/lib/feedQuery.ts:28`).
  4. **MCP/에이전트 인터페이스**: Pulse 피드/스토어를 MCP 도구로 노출하면 AI 어시스턴트가 최신 릴리즈/루머를 조회 가능(차별화).

---

## 3. 아키텍처 및 코드베이스 설계

### Horizon 구조 (실측)
```
src/
  ai/            LLM provider/analyzer/prompting (deduplication 프롬프트 포함)
  cli/           horizon-wizard 등 CLI
  common/
  extractors/    전문 추출(trafilatura/Firecrawl/Outcrawl/SpecStream)
  mcp/           MCP 서버/어댑터/서비스
  processing/    collection_window, content, deduplication, filtering, history, profiles, selection, tools
  scrapers/      base, collector, rss, hackernews, reddit, telegram, twitter(+playwright), github, google_news, gdelt, openbb, feed_text
  services/      email, feishu, pages, publisher, webhook, wecom, wechat
  storage/       manager.py
  models.py, orchestrator.py, main.py
profiles/        ai-creator, finance-news, flightsim-news, tech-blog, tech-news
docs/            scoring.md, configuration.md, profiles.md, scrapers.md, ...
skills/          Agent Skill 패키지
tests/
```
- 레이어 분리: `scrapers`(수집) → `extractors`(본문 추출) → `ai`(분석/요약) → `processing`(윈도우/필터/중복/선택/히스토리) → `services`(배달) → `storage`. 오케스트레이터(`orchestrator.py`)가 파이프라인 연결, MCP(`src/mcp`)는 단계별 호출 어댑터.
- 설정: `data/config.json` + 환경변수 `${VAR_NAME}` 치환(README: "Any string in data/config.json can reference environment variables via ${VAR_NAME}"), 프로필은 `profiles/` Markdown 폴더.
- 확장 구조: 새 스크래퍼는 `src/scrapers/`에, 새 프로필은 폴더 복사, 새 배달 채널은 `src/services/`에 추가. 커스텀 프로필은 "no Python changes required"(README).

### Pulse 대조 및 도입 가능 패턴
- Pulse는 `src/lib/sync.ts` 단일 함수(`runSyncInternal`, 약 350줄)가 수집·병합·평가·업그레이드·번역·저장을 한 번에 오케스트레이션한다(Phase 1). Horizon의 `orchestrator` + `processing/*` 분리처럼 Pulse도 `sync.ts`를 단계 함수로 분리하고 파이프라인 테스트를 추가할 수 있다.
- **URL 정규화 강화**: Horizon `deduplication.py`는 추적 파라미터 16종(`_ga, dclid, fbclid, gclid, igshid, li_fat_id, mc_cid, mc_eid, msclkid, ttclid, twclid, vero_id, utm_*`)을 명시 제거하고 fragment/기본 포트를 정규화한다. Pulse의 `src/lib/text.ts` `canonicalizeUrl`과 비교해 누락된 추적 파라미터가 있는지 테스트 케이스로 점검할 가치가 있다.
- **용량 기반 primary 선택**: Pulse는 먼저 수집된 항목을 유지하고 `corroboratingSources`에 추가하는 반면(`src/lib/sync.ts:219-247`), Horizon은 content+comments 길이가 가장 긴 항목을 primary로 선택하고 `merged_sources`를 남긴다. Pulse도 "가장 정보량 많은 출처를 대표로" 승격하는 규칙(예: 루머 원문이 근거 상세한 SemiAnalysis/Interconnects일 때)을 검토 가능.
- **프로필/루브릭의 데이터화**: Pulse는 `Importance`, `Category`, `Audience` enum이 코드(`src/lib/types.ts`)에 고정. Horizon처럼 규칙을 JSON/MD 설정으로 분리하면 소스 추가 시 코드 변경 최소화.
- **MCP 어댑터**: Horizon `src/mcp/README.md`/`server.py` 패턴을 참고해 Pulse KV 스토리 조회·검색을 MCP 도구로 노출(읽기 전용).

---

## 4. 성능 및 최적화

### Horizon
- `docs/scoring.md`: 분석/보강 동시성 `ai.analysis_concurrency`, `ai.enrichment_concurrency`, 결과 순서 보존 명시. 내용 준비 시 `content.analysis_max_chars`와 `content.sampling`(앞부분 또는 시작/중간/끝 발췌)으로 LLM 입력 토큰을 제한. `MAX` 류 상한: `LLM_DEFAULT_MAX_INPUT_CHARS` 등(changedetection 참고).
- 처리량 제어: digest `max_items`, `category_groups.*.limit`, `default_group_limit`으로 출력량 자체를 제한. 토픽 중복 제거 후 쿼터 적용 순서(점수 필터 → 토픽 중복 제거 → 쿼터/상한 → 보강).
- JSON 응답 파싱 실패 시 1회 복구 시도, AI 실패 지수 백오프 재시도(README/docs).
- Tweet 답글 확장 시 "새 답글이 있는 트윗만" 재점수화(불필요한 재분석 회피).
- 실제 지연/메모리 벤치마크 수치는 저장소 문서에 없음 → `미확인`.

### Pulse 대조
- Pulse는 KV 전체 스토어 읽기 + 서버 선형 필터(`filterUpdates`) + 클라이언트 100건 렌더. Horizon은 배치/CLI 실행 후 정적 산출물 배달 방식이라 요청 시점 비용이 없다. 서로 트레이드오프가 다르다.
- **차용 포인트**:
  1. **입력 길이 예산**: Pulse `summarizer.ts`는 `MAX_BATCH_INPUT_CHARS = 24_000`, 배치 10건, 동시성 3으로 이미 제한. 여기에 Horizon식 "시작/중간/끝 샘플링"을 추가하면 긴 릴리즈 노트의 핵심 변경(중간 섹션)이 누락되는 문제를 줄일 수 있다.
  2. **증분 재평가**: Pulse는 루머 업그레이드 12건/런으로 제한(`MAX_UPGRADE_RUMORS_PER_SYNC = 12`). Horizon처럼 "상태 변경(예: 교차 출처 2개 이상으로 승격된 항목)"만 우선 재평가하도록 우선순위를 세분화.
  3. **토픽 중복 제거**: Pulse는 URL/LLM 병합만 있고 "같은 토픽의 다른 사건(서로 다른 URL)" 중복 제거는 없다. Horizon `DigestSelector._deduplicate_by_profile`처럼 최신 브리핑/상위 N건에 대해 토픽 클러스터링을 적용하면 루머 트랙 품질이 올라간다.
- 트레이드오프: 토픽 중복 제거에 추가 LLM 호출이 필요하므로 무료 Gemini 쿼터(모델별 RPD 20~500, `src/lib/geminiQuota.ts`/`summarizer.ts`)를 소비한다. 규칙 기반(벤더+키워드+시간창) 1차 클러스터링 후 상위 불확실 건만 LLM에 위임하는 2단계가 현실적.

---

## 5. 안정성, 보안 및 운영성

### Horizon
- 라이선스 MIT (README/LICENSE).
- 테스트: `tests/` 디렉토리 존재(트리 실측), `pyproject.toml`에 pytest dev extra(`uv sync --extra dev`).
- 보안/프롬프트 인젝션 대응 문서는 README 범위에서 `미확인`. 외부 소스(Twitter/Telegram 등) 수집 시 인증 쿠키/API 키를 환경변수로 참조.
- 운영: CLI/스케줄(Actions 템플릿), Docker, GitHub Pages 정적 배포. API 키는 `.env`/환경변수, `data/config.json`에는 `${VAR_NAME}` 참조 가능.
- 관측성: 로그 레벨 `--log-level`, 터미널 출력 스크린샷. 메트릭/트레이싱 문서는 `미확인`.
- 이슈 현황: open issues 3개(실측), GitHub Issues 8건 확인 결과 대부분 사용자 설정/수집 실패(Issue #42 API 키 위치 혼란, #89/#98 Reddit 접근 오류, #51 DingTalk 봇 미수신, #70 DeepSeek 설정, #8 온라인 데모 구독 요청, #69 HTTP API 요청, #133 알림에 Impact 분리 요청). 모두 closed 상태로 응답 확인.

### Pulse 대조
| 항목 | Horizon | Pulse |
| --- | --- | --- |
| 라이선스 | MIT | LICENSE 파일 없음(실측) |
| 테스트 | pytest, `tests/` | `tsx --test`, 40개 테스트 파일, 가짜 DOM 하네스 |
| 비밀 관리 | `.env`/환경변수, `${VAR}` 참조 | GitHub Actions Secrets, Worker에 LLM 키 미보유(설계) |
| 보안 헤더 | `미확인` | CSP nonce + HSTS + COOP + Permissions-Policy + SSRF 방어 |
| 관측성 | 로그 레벨, 터미널 다이제스트 | `syncLogs` 소스별 상태 저장, `/api/sources` 노출, `SourcesModal` |

- **차용 포인트**: Horizon Issue #42(API 키 설정 혼란), #89/#98(Reddit 차단), #51(DingTalk 미수신)처럼 **외부 소스/배달 채널 장애가 사용자 설정 문제와 뒤섞여 문의된다**. Pulse는 `SourcesModal`에서 소스별 `lastError`/`lastSuccessAt`/`fetchedCount`를 이미 `/api/sources`로 제공하므로(`src/app/api/sources/route.ts`), 실패 원인·마지막 성공 시각·재시도 안내를 더 명확히 표시하면 운영 문의를 줄일 수 있다.
- **라이선스**: Pulse가 MIT 등 공개 라이선스를 명시하지 않으면 외부 기여/재사용이 불명확해진다. Horizon(MIT)과 달리 Pulse는 LICENSE 파일이 없으므로 저장소 공개 정책에 맞는 라이선스 추가가 필요(코드 수정이 아닌 저장소 정책 이슈).

---

## 6. 실제 사용자 피드백 및 이탈 트리거

### GitHub Issues (실측, 2026-12-26)
| 이슈 | 제목/요약 | 상태 | 코멘트 |
| --- | --- | --- | ---: |
| #89 | "无法访问reddit" — 프록시 설정에도 Reddit 접근 오류 | closed | 18 |
| #42 | "API 密钥配置" — `.env` 파일 위치/환경변수 설정 혼란 | closed | 16 |
| #8 | "有办法订阅你这边每天生成的日报么" — 온라인 데모 일일 브리핑 구독 요청 | closed | 14 |
| #133 | 푸시 메시지에 "Impact"를 분리해 달라는 요청 | closed | 14 |
| #51 | DingTalk 봇이 메시지를 못 받음, 내용 길이/포맷 문의 | closed | 10 |
| #98 | Reddit 오류 | closed | 9 |
| #70 | DeepSeek 설정 문의 | closed | 8 |
| #69 | HTTP API 제공 요청(제3자 시스템이 일일 브리핑 조회) | closed | 7 |

### 핵심 칭찬 포인트 (근거 기반)
1. **AI 브리핑 품질**: Issue #8 사용자 "看了下你这边的在线演示，日报内容和质量已经挺不错的了" — 데모 브리핑 품질이 구독 욕구를 유발.
2. **프로필 기반 맞춤 편집**: README가 강조하는 프로필(기술 뉴스/딥다이브/금융/AI 크리에이터/플라이트심) + 0~10 루브릭이 차별 기능.
3. **다채널 배달**: Email/Feishu/DingTalk/Slack/Discord/WeChat/GitHub Pages로 "읽던 곳에서 받는" 경험.
4. **MCP/Agent Skill**: AI 어시스턴트로 설치·설정·실행 자동화.
5. **급성장/커뮤니티**: 2026-02 생성 후 2026-12 18.5k stars, QQ 그룹·커뮤니티 프로젝트(MastHead, Hovq) 존재.

### 최악의 불만 Top 5 (실측 이슈 기반)
1. **외부 소스 차단/접근 오류(Reddit 등)**: #89, #98 — 수집 실패 원인 진단과 우회 경로 안내 부족.
2. **초기 설정/API 키 혼란**: #42, #70 — `.env` 부재, 환경변수만으로는 동작하지 않는 사례.
3. **배달 채널 포맷/수신 문제**: #51 DingTalk 미수신, #133 Impact 필드 분리 요청 — 알림 템플릿 유연성 부족.
4. **구독/공개 API 부재**: #8 일일 브리핑 구독 요청, #69 HTTP API 요청 — 개인 도구에서 서비스로 확장할 때 필요한 기능.
5. **설치/진입 장벽**: Node.js 22.20+/Python 3.11.5+/uv/API 키/프로필 폴더 등 다단계 셋업(README Quick Start 기준) — 비개발자에게 높은 진입 장벽. (정량 불만 통계는 `미확인`)

### 대안 이동 계기
- 특정 소스(Reddit)가 막히거나 API 키 설정이 실패하면 사용자는 브리핑 생성을 포기하고 원천 소스나 다른 리더로 회귀한다. Pulse는 이미 소스별 상태를 노출하지만, "실패한 소스의 다른 대체 소스 제안/자동 폴백"과 "노코드 설정"은 없다.

---

## 7. Pulse 적용 시사점 요약
1. **다이제스트/쿼터 뷰**: 프로필·카테고리 그룹 quota와 점수 필터 개념을 Pulse `Importance`+`credibility`+`category`에 매핑해 "오늘의 브리핑" 생성.
2. **교차 출처 URL 정규화 강화**: 추적 파라미터 제거 목록 확장 + fragment/기본 포트 정규화 테스트.
3. **토픽 중복 제거 2단계**: 규칙 기반 1차 → 상위 의심 건만 LLM 클러스터링(무료 쿼터 보호).
4. **배달 채널 확장**: 이메일 다이제스트/웹훅(Slack/Discord/Feishu)/개인화 RSS. Phase 3h changedetection의 Apprise 패턴과 결합.
5. **MCP 서버/에이전트 스킬**: Pulse KV 스토어 읽기 전용 MCP 도구 노출.
6. **LLM 입력 샘플링**: 릴리즈 노트 시작/중간/끝 샘플링으로 변경 요약 품질 개선.
7. **라이선스 명시** 및 소스 실패 진단 UX 강화.
