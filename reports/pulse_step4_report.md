# [pulse] Step 4 검수 리포트: 성능·호환성·SEO·보안

- **최종 판정:** Conditional Go
- **검수 기준:** `fb266e4` / `npm audit`, `npm run build`, `curl` 헤더·ETag, 브라우저 trace(12s), Lighthouse 미지원(미측정)
- **저장 파일:** `reports/pulse_step4_report.md`
- **요약:** (Blocker 0건, Major 6건, Minor 4건, 확인 불가 3건) 하드코딩 시크릿·인가 우회·인젝션은 발견되지 않았고 보안 헤더·CSP·HSTS가 정상 적용되며 번들/Worker에 LLM 키가 없음을 확인했습니다. 반면 의존성 취약점 11건(high 5), `If-None-Match` 미동작(304 미반환, 375KB 매 폴링), CSP가 Cloudflare Insights beacon을 차단(분석 미수집), 소프트 404(200), 빌드 산출물에 `.dev.vars`(실키) 포함이 Major로 확인되었습니다.

## 1. 보안 및 비기능 결함 목록

| ID | 심각도 | 분류 (보안/성능/SEO/법무) | 위치 (`파일:라인`) | 원문 코드 인용 | 영향 / 공격·장애 경로 | 권고 조치 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S4-01 | Major | 보안 | `package-lock.json` (via `package.json:28,35,47`) | `npm audit`: `next 9.3.4-canary.0 - 16.3.0-preview.10 Depends on vulnerable versions of postcss`, `postcss <=8.5.22`, `ws 8.0.0 - 8.22.2`, `fflate 0.7.0 - 0.7.4` | 11건(6 moderate / 5 high). postcss XSS·sourceMappingURL 임의 파일 열람, ws DoS(메모리 고갈), fflate ZIP64 무한 루프. `wrangler`/`miniflare`/`vinext` 전이 의존성 | `next`·`vinext` 상위 버전 업그레이드, `overrides`로 `postcss`/`ws`/`fflate` 핀, CI에 `npm audit --audit-level=high` 게이트 추가 |
| S4-02 | Major | 성능 | `src/app/api/updates/route.ts:47-54` | `const etag = W/"${store.lastSyncedAt ?? "none"}-${filtered.length}-${APP_BUILD_ID}"` / `if (request.headers.get("if-none-match") === etag)` | 실측: ETag `W/"2026-12-14T17:28:20.073Z-250-mxrgzton-7bg5"` 고정이나 `If-None-Match` 재요청도 `200`, `size_download=374840`. 5분 폴링 × 클라이언트 수만큼 375KB 반복 전송(KV 읽기·JSON 직렬화 포함) | vinext가 조건부 헤더를 전달하는지 확인, 미전달 시 Worker 계층에서 304 처리 또는 `Cache-Control`+`stale-while-revalidate` 활용 |
| S4-03 | Major | 성능/보안 | `worker/index.ts:14-26` | `"script-src 'self' 'unsafe-inline'"` | 운영 콘솔 실측: `Loading the script 'https://static.cloudflareinsights.com/beacon.min.js/...' violates the following Content Security Policy directive: "script-src 'self' 'unsafe-inline'" ... The action has been blocked.` → Cloudflare Web Analytics 미수집(관측성 공백) | CSP에 `https://static.cloudflareinsights.com` 추가(또는 beacon 사용 중단), `script-src`에 nonce/hash 기반으로 `unsafe-inline` 제거 검토 |
| S4-04 | Major | SEO | `src/app/ai/[vendor]/page.tsx:20-22`, `src/app/compute/[vendor]/page.tsx` | `if (!hub) { notFound(); }` | `curl` 실측 `/ai/vendor-does-not-exist` → `200` + `<meta name="robots" content="noindex">`. Search Console 소프트 404 처리·크롤 예산 낭비 | 404 상태코드 반환 확인(vinext notFound→status), 미지원 시 Worker에서 404 매핑 |
| S4-05 | Major | 보안 | 빌드 산출물 `dist/server/.dev.vars` (원본 `.dev.vars`, `.gitignore:25`) | 빌드 로그: `dist/server/.dev.vars  0.09 kB` / 파일 내용 키: `OPENROUTER_API_KEY=<redacted>` | 실제 LLM Provider 키가 빌드 디렉터리에 복사됨. `dist/`는 gitignore·배포 대상(`main: index.js`, assets `dist/client`)이 아니어서 즉시 유출은 아니나, 아티팩트 업로드·로그 수집 시 유출 경로가 됨 | 빌드 시 `.dev.vars` 제외(vinext/Cloudflare 플러그인 옵션 또는 `dist` 정리 스텝), CI에서 `dist` 아티팩트 업로드 금지 |
| S4-06 | Major | SEO | `src/app/sitemap.xml/route.ts:17-44` | `entries` 초기값에 `/ai`, `/compute` + 벤더 허브만 추가 | `/ko/ai`, `/ko/compute`, `/ko/{vendor}`가 sitemap에 없음(메타데이터의 `hreflang`은 정상: `hrefLang="en"/"ko"/"x-default"` 확인) | sitemap에 KO 경로 및 `xhtml:link rel=alternate` 추가 |
| S4-07 | Minor | SEO | `src/app/layout.tsx:18-69` | `metadataBase: new URL(SITE_URL)` / `robots: { index: true, follow: true }` | `/ai`, `/ko/ai` 모두 `index, follow` + canonical 정상. 중복 콘텐츠 위험은 낮으나 KO/EN 동일 `og:image:alt`(영문) | KO 전용 `og:image:alt` 현지화(선택) |
| S4-08 | Minor | 성능 | `dist/client/_next/static/chunks/*` | `client JS bytes: 588431` (gzip 약 185KB), CSS `31886` | 초기 전송 231KB, 요청 25건, FCP 388ms, load 787ms, 50ms 초과 롱태스크 0건 — 목표(CWV) 대비 여유. `lucide-react` barrel export 최적화 skip 경고가 번들 절약을 막음 | `lucide-react`를 아이콘 단위 import로 전환하여 tree-shaking 경고 제거 |
| S4-09 | Minor | 법무 | 부재 (페이지 없음) | `glob` 결과 `privacy`/`terms` 페이지 0건 | 공개 서비스+Cloudflare Insights(비쿠키)로 실질 리스크는 낮으나, 개인정보처리방침·이용약관 페이지 부재 | `/privacy`, `/terms` 페이지 추가 및 footer 링크(선택) |
| S4-10 | Minor | 보안 | `wrangler.jsonc:29-31`, `src/lib/storage.ts:222-244` | `// Local dev (vite/miniflare) reads the deployed KV ... "remote": true` | 로컬 dev가 운영 KV를 읽음(쓰기는 sync runner의 CLOUDFLARE_* 필요). best-effort 락은 경합 창(window)이 남음 | dev용 KV namespace 분리 또는 `remote` 플래그 제거, 락은 KV CAS/ Durable Object로 보강(선택) |

## 2. 실행한 스캔·측정 결과

| 도구/명령 | 결과 요약 | 비고 |
| :--- | :--- | :--- |
| `npm audit` | 11 vulnerabilities (6 moderate, 5 high) — `fflate`/`satori`/`@vercel/og`/`vinext`/`@vinext/cloudflare`, `postcss`/`next`, `ws`/`miniflare`/`wrangler`/`@cloudflare/vite-plugin` | Exit code 1 |
| `npm run build` | Pass (5/5 stages), client JS 588,431B / CSS 31,886B | 경고 4종(deprecated middleware, SOURCEMAP_BROKEN×3, optimize-imports skip) |
| `curl -I https://pulse.yunyun.page/ai` | `200`, `Strict-Transport-Security: max-age=15552000; includeSubDomains`, `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` | Worker의 HSTS 1년(`max-age=31536000`)이 엣지에서 180일로 대체됨(Minor) |
| `curl` ETag 2회 + 조건부 | etag 동일 → 조건부 `200`, 374,840B | S4-02 |
| 브라우저 trace 12s + reload | FCP 388ms, load 787ms, resource 25건/231KB, longTasks 0, longTaskBlocking 0ms | LCP/INP/CLS는 trace로 산출 불가(미측정) |
| 번들 시크릿 스캔 | `dist/client` JS에서 `OPENROUTER_API_KEY|GEMINI_API_KEY|sk-or-\|AIza` 0건 / `dist/server/index.js`에서 LLM 키·`generativelanguage` 0건 | Worker 키 제거 목표 달성 |
| 정적 인젝션 스캔 | `dangerouslySetInnerHTML` 3건 모두 내부 상수/직렬화 JSON: `layout.tsx:95`(THEME_INIT_SCRIPT), `FeedPageShell.tsx:68-71`(`serializeJsonLd`는 `<` → `\u003c`), `src/lib/seo.ts:169` | 사용자 입력 미유입 → XSS 경로 없음 |
| SSRF/경로탐색 | `collectors.ts:69-78` `fetchText`는 `source.url` 상수 목록(`sources.ts`)만 사용, 사용자 입력 없음 | Pass |

## 3. 확인 불가 항목 (Unverified)

- Lighthouse 성능·접근성·SEO 점수 — 데스크톱 앱에 Node.js Lighthouse 미포함(`browser.lighthouse` 사용 불가).
- LCP·INP·CLS 실측값 및 모바일 4G/저사양 기기 성능 — trace는 Web Vitals을 산출하지 않음.
- 운영 부하 테스트(동시 폴링 N명), SSL 인증서 체인 상세, Cloudflare WAF·Bot 관리 설정 — 콘솔/API 접근 권한 밖.