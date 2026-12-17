# [pulse] Step 5 검수 리포트: 배포 전 최종 점검 (Pre-Flight)

- **최종 배포 판정:** Conditional Go
- **대상 릴리즈:** `main` / `fb266e4` (Cloudflare Workers `pulse`, custom domain `pulse.yunyun.page`)
- **저장 파일:** `reports/pulse_step5_report.md`
- **요약:** (Blocker 0건, Major 5건, Minor 3건, 확인 불가 3건) 클린 빌드·타입체크·테스트가 모두 통과하고 스테이징 잔재(DEBUG/noindex/테스트 결제키)가 없으며 DB 마이그레이션도 없어 배포 자체는 안전합니다. 다만 헬스체크 엔드포인트·롤백 런북·릴리즈 노트·에러 트래킹/업타임 알람이 부재하고, 빌드 산출물에 `.dev.vars`(실키)가 포함되며, `npm audit` high 5건이 배포 전 미해결 상태입니다.

## 1. 빌드 및 사전 검증 실행 결과

| 항목 | 실행 명령 | 결과 | 비고 |
| :--- | :--- | :--- | :--- |
| Lint / Typecheck / Build | `npm run typecheck` | Pass | `tsc --noEmit` 무경고 |
| Lint / Typecheck / Build | `npm run build` | Pass | 5/5 stages, 3.0~3.2s/stage |
| Lint / Typecheck / Build | `npm run lint` | Skip | 스크립트 미존재(`package.json:5-22`) |
| Test | `npm test` | Pass | 79/79 |
| Dependency | `npm audit` | Fail | high 5 / moderate 6 (Step 4 S4-01) |
| CI 파이프라인 | `gh run list` | Pass | 2026-12-15 CI 43s success, Deploy 54s success, Scheduled Sync 최근 5회 success |
| 환경 변수 대조 | `.env.example` vs 코드 참조 | Pass | Worker 런타임 참조 변수 0건(LLM 키는 sync runner 전용), `.env.example`에 `GEMINI_API_KEY`/`OPENROUTER_API_KEY` 정의 |
| 스테이징 잔재 | 정적 검색 | Pass | `DEBUG=true`, `noindex`(운영 페이지), 테스트 결제키, staging 도메인 하드코딩 0건 |
| DB 마이그레이션 | `prisma/migrations`, `migrations/` | N/A | 저장소에 마이그레이션 디렉터리 없음(KV 단일 키 `store:v2`/`store:hw:v2`) |
| 롤백/헬스체크 | `wrangler.jsonc`, `.github/workflows/deploy.yml` | Fail | `/health`·`/ready` 라우트 0건, `versioning`/롤백 스텝 미설정 |

## 2. 발견된 배포 리스크 및 결함

| ID | 심각도 | 영역 (설정/DB/롤백/모니터링) | 위치 (`파일:라인`) | 근거 인용 | 배포 전 필수 조치 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S5-01 | Major | 모니터링 | 부재 (`src/app/**/route.ts` 전체 0건) | `grep -E 'health\|readyz' src` 결과 0건. `wrangler.jsonc`에 `triggers`/healthcheck 설정 없음 | `/health`(200 + KV ping) 엔드포인트 추가, Cloudflare Health check/업타임 알람 등록 |
| S5-02 | Major | 롤백 | `.github/workflows/deploy.yml:42-46` | `run: npm run deploy` — 배포 후 검증/스모크/롤백 스텝 없음. `wrangler.jsonc`에 `versioning`/gradual rollout 없음 | 배포 직후 `/ai`,`/compute`,`/api/updates` 스모크 스텝 + 실패 시 `wrangler rollback`(또는 Workers Versioning) 스텝 추가 |
| S5-03 | Major | 모니터링 | `wrangler.jsonc:34-40` | `observability.enabled=true`, `logs.head_sampling_rate=1` — 로그 수집은 켜져 있으나 에러 트래킹(Sentry 등)·알람 규칙 부재 | Workers Logs/Trace 기반 알람(5xx율, KV 지연) + 릴리즈 노트·Known Issues 문서(`docs/releases/`) 추가 |
| S5-04 | Major | 설정 | `dist/server/.dev.vars` (원본 `.dev.vars`) | 빌드 로그 `dist/server/.dev.vars 0.09 kB`, 키 `OPENROUTER_API_KEY` | 빌드 산출물에서 `.dev.vars` 제외, 배포 전 `dist` 내 `.dev.vars` 삭제 |
| S5-05 | Major | 설정 | `package.json:29-48` / `npm audit` | high 5건( `next`→`postcss`, `wrangler`→`ws`, `vinext`→`fflate`) | 배포 전 `npm audit --audit-level=high` 통과 또는 예외 승인 기록 |
| S5-06 | Minor | 설정 | `vite.config.ts:5`, `src/lib/build-info.ts` | `APP_BUILD_ID`가 빌드 시마다 랜덤 생성 → 배포마다 ETag/`buildId` 변경(의도된 동작) | 업그레이드 배너 문구·릴리즈 노트에 "새 빌드" 의미 1줄 명시 |
| S5-07 | Minor | 설정 | `wrangler.jsonc:3-6` | `compatibility_date: "2026-11-26"`, `nodejs_compat` — 최신 권장값 대비 구버전 | Cloudflare 권장 compatibility_date로 갱신(회귀 테스트 후) |
| S5-08 | Minor | 문서 | `README.md:32-58` | 배포 절차는 있으나 "배포 후 확인" 절차/롤백 명령 부재 | README에 Post-deploy 체크리스트 5줄 추가 |

## 3. 운영자 수동 확인 필요 항목 (Human-in-the-Loop)

- 배포 직전 Cloudflare KV 스냅샷/백업 및 이전 버전 Worker(Version) 활성 상태 확인 — 에이전트가 운영 콘솔에 접근 불가.
- GitHub Secrets(`CLOUDFLARE_API_TOKEN`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`)와 Variables(`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_KV_NAMESPACE_ID`)의 만료·권한(스코프) 확인 — 값 미출력 원칙.
- 온콜 담당자 대기 및 배포 승인(Change Approval) 여부.
- 배포 후 24시간 관측(5xx율·에러율·KV 지연) 담당자 지정.