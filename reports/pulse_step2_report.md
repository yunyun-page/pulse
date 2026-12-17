# [pulse] Step 2 검수 리포트: UI/UX·반응형·접근성

- **최종 판정:** Conditional Go
- **검수 대상:** `http://127.0.0.1:3000/ai` (vinext dev), `https://pulse.yunyun.page/ai` (production), `src/app`, `src/components`
- **저장 파일:** `reports/pulse_step2_report.md`
- **요약:** (Blocker 0건, Major 2건, Minor 3건, 확인 불가 2건) 데스크톱(1222px)에서 가로 스크롤·터치 타겟·명도 대비는 모두 통과했고 로딩/빈/에러 상태 UI와 키보드 탭 전환·검색·URL 동기화·테마 영속화도 정상 동작했습니다. 다만 Sources 모달에서 첫 Shift+Tab이 모달 밖 배경 링크로 포커스가 이탈하는 문제가 확인되어 WCAG 2.4.3 관점의 Major로 기록했습니다. 브레이크포인트별 실렌더링 검증은 이 환경에서 뷰포트 에뮬레이션이 불가해 확인 불가로 남습니다.

## 1. 결함 목록

| ID | 심각도 | 영역 (반응형/상태UI/카피/접근성) | 위치 (`파일:라인` 또는 `URL·셀렉터`) | 근거 인용 | 재현 조건 / 개선 제안 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| S2-01 | Major | 접근성 | `src/components/SourcesModal.tsx:43-67` (`div[role=dialog]`) | 런타임 측정: 모달 오픈 직후 `Shift+Tab` → `document.activeElement = A:"llama.cpp"`, `dialog.contains(active)=false` (배경 푸터 링크) | Sources(N) 클릭 → Shift+Tab 1회. 원인: `active === modal`(tabIndex=-1 컨테이너)일 때 `modal.contains(active)`가 true라 가로채지 않음. 수정: `active === modal` 케이스를 조건에 추가(`active === first \|\| active === modal \|\| !modal.contains(active)`) |
| S2-02 | Major | 접근성 | `src/components/SourcesModal.tsx:79-92` | 런타임 측정: 모달 오픈 시 배경 `body > *` 중 `inert`/`aria-hidden=true` 0건 (`anyInert=false`) | 스크린리더/키보드 사용자가 모달 뒤 콘텐츠로 이동 가능. 수정: 배경 래퍼에 `inert` 또는 `aria-hidden` 적용, `role=dialog`+`aria-modal=true`와 병행 |
| S2-03 | Minor | 접근성 | `src/components/SourcesModal.tsx:95-100` (`h3#sources-title`) | 페이지 헤딩 `h1`(Pulse) → 카드 `h2` → 모달 `h3`로, 모달 내부에서 `h2` 없이 `h3` 사용 | 모달 제목을 `h2`로 변경하거나 `aria-level` 보정 |
| S2-04 | Minor | 접근성 | `src/components/FilterDock.tsx:160-168` (`label[for=feed-search]` + `SearchField aria-label`) | 동일 요소에 `sr-only` 라벨과 `aria-label`이 중복 부여되어 접근성 이름이 이중 선언됨(동작에는 영향 없음) | `SearchField`의 `aria-label`을 제거하고 `label`만 사용 |
| S2-05 | Minor | 카피 | `src/app/ko/**`, `src/lib/i18n/dictionaries/ko.ts` | KO 페이지 실제 렌더 확인(`lang=ko`, 카드 "그저께", "공식 릴리스") — 정상. footer의 `AI RSS`/`Compute RSS` 라벨만 en 고정 | KO footer RSS 링크 라벨 현지화(선택) |

## 2. 영역별 통과 현황

| 검수 영역 | 결과 | 비고 |
| :--- | :--- | :--- |
| 반응형 및 가로 스크롤 | Pass / Fail / Unverified | 데스크톱 1222px: `documentElement.scrollWidth - innerWidth = -15` (오버플로 없음). 고정 폭/overflow-x 유발 요소는 정적 검색으로도 미확인. 375/667/768/1024/1280/1440px 실렌더링은 Unverified |
| 상태 UI (로딩/빈/에러) | Pass | `LoadingFallback.tsx:5-19`(aria-busy+role=status), `FeedEmptyState.tsx:19-43`(빈 트랙/검색 0건 분기 + Reset Filters), `ErrorFallback.tsx:21-37`(role=alert + 재시도), `NotFoundFallback.tsx:17-35` |
| 콘텐츠·카피·이미지 alt | Pass | `Lorem ipsum`/`TODO` 0건(정적 검색). `img` 3건 모두 `alt=""`(링크 텍스트가 있는 장식 이미지) — `FeedHeader.tsx:89-96`, `YunyunHubLink.tsx` |
| WCAG AA 접근성 | Fail | 명도 대비는 전 페어 AA 통과(측정값 아래). 키보드 조작: `role=tablist`+Arrow/Home/End 정상(`track-tab-rumor`로 포커스 이동 및 `?track=rumor` 반영), 검색 디바운스·URL 동기화 정상, `Escape`로 모달 닫힘 및 opener 복귀 정상. Fail 사유는 S2-01/S2-02 |

### 명도 대비 측정 (WCAG 2.1 AA 4.5:1 기준)

| 토큰 페어 | Light | Dark |
| :--- | :--- | :--- |
| text / canvas | 14.16 | 15.75 |
| text-muted / surface | 8.41 | 9.01 |
| text-subtle / surface | 5.64 | 6.74 |
| text-subtle / canvas | 5.21 | 7.32 |
| accent / canvas | 4.97 | 8.75 |
| signal / canvas | 4.64 | 11.00 |
| tone-info / tone-info-bg | 4.77 | 7.50 |
| tone-caution / bg | 6.17 | 8.70 |
| tone-positive / bg | 4.83 | 8.46 |
| tone-negative / bg | 5.56 | 7.25 |
| tone-neutral / bg | 7.50 | 7.63 |
| tone-violet / bg | 5.74 | 6.42 |
| tone-indigo / bg | 7.37 | 7.65 |
| tone-sky / bg | 4.89 | 7.83 |

(전 항목 ≥ 4.5 → AA 통과)

### 터치 타겟 측정 (최소 24×24px)

- 데스크톱 1222px: 24px 미만 인터랙션 요소 0건.
- 코드상 모바일 최소값: `Button`/`IconButton`/`segmentClass`/`chipClasses`가 `min-h-11`(44px) 또는 `min-h-10`(40px) 사용 — `src/components/ui/index.tsx:85,106,145,160`, `FilterDock.tsx:53,117,347`.

## 3. 확인 불가 항목 (Unverified)

- 375/667/768/1024/1280/1440px 브레이크포인트별 실제 렌더링(텍스트 잘림·겹침, 모바일 가로 스크롤) — 브라우저 뷰포트 에뮬레이션/기기 모드 미지원, CSP `frame-ancestors 'none'`으로 iframe 측정도 불가.
- iOS Safari/Android Chrome 실기기 터치 타겟·다크 모드 가독성, `select` 옵션 피커의 OS 렌더링 — 실기기 육안 확인 필요.