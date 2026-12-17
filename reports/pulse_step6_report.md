# [pulse] Step 6 검수 리포트: 오픈 직후 운영(Production) 검증

- **운영 상태 판정:** Degraded (부분 이상 - 핫픽스 필요)
- **검증 시각:** `2026-12-17 20:28 KST`
- **대상 도메인:** `https://pulse.yunyun.page`
- **저장 파일:** `reports/pulse_step6_report.md`
- **요약:** (Blocker 0건, Major 2건, Minor 3건, 확인 불가 3건) 핵심 페이지 전수 200, `/`·`/hardware` 308, http→https 301, 404 페이지 정상, 보안 헤더 전 항목 적용, noindex 잔재 없음, 콘솔 5xx 0건으로 "Critical"은 아닙니다. 다만 Cloudflare Insights beacon이 CSP에 막혀 분석 이벤트가 수집되지 않고(콘솔 에러 1건 실측), www 서브도메인이 DNS에 없어 301 정규화가 동작하지 않습니다. 5xx/에러율 대시보드는 접근 권한이 없어 관측 불가로 남습니다.

## 1. 엔드포인트 및 리다이렉트 점검 결과

| URL | 기대 결과 | 실제 HTTP 상태 / 최종 URL | 응답 시간 | 판정 |
| :--- | :--- | :--- | :--- | :--- |
| `/` | 200 OK | 308 -> `https://pulse.yunyun.page/ai` | 0.655s | Pass |
| `/ai` | 200 OK | 200 / `/ai` | 0.933s | Pass |
| `/compute` | 200 OK | 200 / `/compute` | 0.848s | Pass |
| `/ko/ai` | 200 OK | 200 / `/ko/ai` (`lang=ko`) | 0.631s | Pass |
| `/ai/openai` | 200 OK | 200 / `/ai/openai` (18 cards) | — | Pass |
| `/ai/rss.xml` | 200 OK | 200 `application/rss+xml` | 0.633s | Pass |
| `/compute/rss.xml` | 200 OK | 200 `application/rss+xml` | 0.560s | Pass |
| `/robots.txt` | 200 OK | 200 (`Disallow: /api/`, Sitemap line) | 0.499s | Pass |
| `/sitemap.xml` | 200 OK | 200 (`/ai`, `/compute`, vendor hubs) | 0.513s | Pass |
| `/hardware` | 301/308 → `/compute` | 308 -> `https://pulse.yunyun.page/compute` | 0.531s | Pass |
| `/does-not-exist` | 404 | 404 | 0.486s | Pass |
| `/ai/vendor-does-not-exist` | 404 | **200** + `noindex` + "Page not found" | 0.476s | Fail (S6-02) |
| `http://pulse.yunyun.page/ai` | 301 → https | 301 -> `https://pulse.yunyun.page/ai` | 0.310s | Pass |
| `https://www.pulse.yunyun.page/ai` | 301 → non-www | **DNS 미해석(000)** | 0.049s | Fail (S6-03) |
| `/` + `Cookie: pulse-lang=ko` | 308 → `/ko/ai` | 308 -> `/ai` | — | Fail (S6-04) |
| `/api/updates?domain=ai` | 200 + ETag, 304 on conditional | 200, `ETag: W/"2026-12-14T17:28:20.073Z-250-mxoq3v9d-c1kj"`, 조건부 재요청도 **200 (374,840B)** | — | Fail (S6-05) |

### 보안·캐시 헤더 실측 (`/ai`)

`Strict-Transport-Security: max-age=15552000; includeSubDomains` · `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; ...; frame-ancestors 'none'` · `X-Frame-Options: DENY` · `X-Content-Type-Options: nosniff` · `Referrer-Policy: strict-origin-when-cross-origin` · `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()` · `Cross-Origin-Opener-Policy: same-origin` · `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`

### 브라우저 관측 (Production `/ai`)

- 콘솔 에러 1건: Cloudflare Insights beacon CSP 차단(아래 S6-01). 그 외 JS 예외 0건.
- 리소스 25건 / 231KB, FCP 388ms, load 787ms, 50ms 초과 롱태스크 0건.
- `h1` 1개(Pulse), `h2` 20개(카드), canonical `https://pulse.yunyun.page/ai`, `meta[name=robots] = index, follow`, `og:*` 6종, `img` 3건 모두 `alt=""`(장식) — 정상.

## 2. 발견된 운영 이상 및 결함

| ID | 심각도 | 영역 (도메인/기능/분석/에러율) | 관측 근거 (상태코드·로그·타임스탬프) | 즉시 조치 / 롤백 권고 |
| :--- | :--- | :--- | :--- | :--- |
| S6-01 | Major | 분석 | 콘솔 에러(2026-12-17T11:xxZ): `Loading the script 'https://static.cloudflareinsights.com/beacon.min.js/vce70182...' violates ... "script-src 'self' 'unsafe-inline'" ... blocked` | `worker/index.ts:16` CSP `script-src`에 `https://static.cloudflareinsights.com` 추가 후 배포. 롤백 불필요(핫픽스) |
| S6-02 | Major | SEO/기능 | `curl /ai/vendor-does-not-exist` → `200`, `<meta name="robots" content="noindex">`, `<title>Not Found · Pulse</title>` | vinext 404 상태코드 전달 확인(Step 4 S4-04와 동일). 배포 롤백 대상 아님 |
| S6-03 | Minor | 도메인 | `curl https://www.pulse.yunyun.page/ai` → `000` (DNS 없음) | Cloudflare DNS에 `www` CNAME/리다이렉트 규칙 추가(301 → apex) |
| S6-04 | Minor | 기능 | `curl -H 'Cookie: pulse-lang=ko' /` → `308 -> /ai` | `worker/index.ts:51-53`에서 쿠키 반영(Step 3 S3-01) |
| S6-05 | Minor | 성능 | 조건부 GET 2회: etag 동일, `200 / 374,840B` | Step 4 S4-02와 동일. 304 경로 복구 시 폴링 트래픽 대폭 감소 |
| S6-06 | Minor | 관측성 | 대시보드 접근 불가로 5xx율·p95·에러율 비교 미실시 | 배포 전후 지표 비교표를 운영 콘솔에서 수집해 Step 6 재검수 |

## 3. 후속 모니터링 항목 (오픈 후 24시간~1주)

- Search Console: 인덱싱 수(`ai`, `compute`, vendor hubs, `ko/*`), 소프트 404(S6-02) 및 404 추이, `sitemap.xml` 처리 상태.
- Cloudflare Workers Logs/Trace: 5xx율, KV 읽기 지연, `/api/updates` 375KB 응답량(S6-05) — 304 복구 전까지 폴링 트래픽 급증 여부.
- Cloudflare Web Analytics: S6-01 핫픽스 후 페이지뷰/전환 이벤트 수집 재개 확인.
- 사용자 CS: `pulse-lang` 쿠키가 있어도 `/` 진입 시 EN으로 떨어지는 문의(S6-04) 및 모바일 레이아웃(Step 2 Unverified) 관련 피드백.
- 에러율 안정화: 배포 후 24시간·1주 시점 p95/LCP·INP·CLS 필드 데이터 확보(현재 미측정).