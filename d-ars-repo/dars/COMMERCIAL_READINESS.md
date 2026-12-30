# 상용 출시 잔여 과제 (COMMERCIAL READINESS)

작성 2026-09-01. **이 문서는 자동 개발의 최우선 백로그다.** 위에서부터 소진한다.

## 원칙
- `[ ]` 미완, `[x]` 완료. 완료 시 근거(파일·테스트)를 한 줄로 남긴다.
- **build now, activate on approval**: 코드는 끝까지 만들되 실인증·실결제·실개인정보·실발신 **활성화는 사람 승인**. 스위치는 환경변수로 분리하고 기본 OFF.
- 임의 성과·KPI 수치를 화면·문서에 넣지 않는다. 실측 전에는 기능 서술로 쓴다.
- 모든 변경은 테스트·빌드 검증 통과 후 커밋한다.

## 공통 상용 필수 (전 제품)
- [x] **에러 모니터링** — 전역 에러 캡처 + 알림 훅. DSN은 환경변수, 미설정 시 무해하게 no-op
  - 근거: `lib/monitor.js`(PII 마스킹·지문 스로틀·`MONITOR_DSN` 미설정 시 콘솔 한 줄만 · throw 없음) + `tests/monitor.test.mjs` 14케이스, 배선 `app/api/health/route.js`·`app/error.jsx`. 실제 DSN 주입은 **[승인 필요]**
  - 보완(2026-10-30) — 봉투를 **짓는** 부분을 `lib/monitorEvent.js` 로 떼어 냈다(마스킹·봉투·한 줄 포맷 ·
    환경변수·네트워크·전역 상태 한 줄 없음). 이유는 **클라이언트 번들**이다: 오류 경계 둘(`app/error.jsx`·
    `app/eum/error.jsx`)은 포맷터만 쓰고 콘솔에만 적는데, 그 둘이 전송 모듈 안에 있어 **수집기로 POST 하는
    `deliver`(`fetch(dsn, …)`)·`MONITOR_DSN` 조회·스로틀 Map 이 함께 번들에 실렸다**(빌드 산출물로 확인 —
    `app/eum/error-*.js` 6,438 B. 그 청크는 `/eum` HTML 의 head 가 **미리** 받는다). 지금 새는 값은 없다
    (공개 접두어가 아닌 환경변수는 클라이언트 번들에 끼워 넣어지지 않아 브라우저에서는 언제나 `undefined`
    이고, 화면은 그 길을 부르지도 않는다) — 이 분리는 값을 막는 일이 아니라 **경계를 지키는 일**이고,
    수집기 SDK 도입이 「승인 대기」에 예약돼 있어 그날 그 SDK 가 어르신 화면 번들을 따라 들어간다.
    `lib/monitor.js` 는 전송·스로틀·DSN 판정만 남기고 **다시 export 하지 않는다**(경로가 둘이면 단일 출처가
    말뿐이 된다). `lib/log.js` 의 마스킹 재사용도 같은 자리를 가리킨다. 재발 방지는 어르신 화면의 클라이언트
    import 등록부에 축 하나를 더한 것이다 — 「바깥으로 보내는 코드가 들어오면 사유(`net`)를 등록하거나 떼어
    내라」(종전 대조는 서버 쪽 성질과 환경변수만 보았다). 결과: 클라이언트 청크 55개 어디에도
    `MONITOR_DSN`·`captureError` 없음(`app/eum/error-*.js` 2,883 B) · `[MONITOR]` 접두어 불변 ·
    `tests/monitor.test.mjs` 는 두 모듈에서 나눠 import 한다(케이스 수 불변).
- [x] **구조화 로깅** — 요청 ID·소요시간·에러코드. PII 미기록
  - 근거: `lib/log.js`(고정 스키마 `ts·level·requestId·method·path·status·durationMs·code·msg·env` · 쿼리스트링 통째 폐기 · `scrubText` 재사용으로 마스킹 규칙 단일화 · throw 없음) + `tests/log.test.mjs` 22케이스, 배선 `app/api/health/route.js`(`X-Request-Id` 응답 반환). 외부 전송 없음(콘솔 전용)
- [x] **/health 확장** — 의존성(DB·외부API) 상태와 버전·커밋 해시 노출(민감정보 제외)
  - 근거: `lib/health.js`(`version`·`deps[]` 화이트리스트 정규화 — name·status·latencyMs·required 만 통과, URL·키는 넘겨도 응답에 안 실림 · 필수 아닌 의존성 오류는 `degraded=true`로만 200 유지) + `tests/health.test.mjs` 23케이스(export 금지 가드 포함). 외부 API 실프로브는 미실시(설정 유무만 노출) — 실프로브 활성화는 **[승인 필요]**
- [x] **표준 에러 응답** 전 API 통일 + 입력검증
  - 근거: `lib/apiError.js`(단일 봉투 `{ok:false,error,...}` · `fail`에 headers 인자 추가 — 넘겨도 `no-store`는 덮이지 않음 · `rateLimited()`가 Retry-After를 정수초·최소 1로 정규화 · `invalidJson()`)로 **app/api 20개 라우트 전부** 전환, 손수 조립한 `ok:false` 리터럴 0건. `lib/validate.badRequest`는 apiError에 위임(본문 형태 불변, no-store만 추가). 입력검증: `docs/[id]`·`scenarios/[id]` PUT이 보호되지 않은 `await req.json()`(깨진 본문 → 500)을 `readJson`+`badRequest`로 교체하고 값 클램핑(POST와 동일 규칙, 미지정 필드는 null → coalesce로 기존값 유지). 가드: `tests/routecontract.test.mjs` 6케이스(전 라우트 export 화이트리스트·`ok:false` 금지·4xx/5xx 시 헬퍼 import·`req.json()` 무보호 금지·429 시 `rateLimited()` 강제) + `tests/apierror.test.mjs` 12·`tests/validate.test.mjs` 17케이스
- [x] **rate limit** 공개 API 적용
  - 근거: `lib/apiLimits.js` 정책표(`LIMIT_POLICY` 9종)로 한도를 단일화하고 `consume(policy, key)` 한 줄로 배선 — **공개 라우트 13개 전부 적용**(login·cpaas/events·cpaas/voice·dev/simulate·sessions·visual/action·visual/state·docs·scenarios·ums·multimodal·stats·notifications). 기존에 라우트마다 흩어져 있던 `createRateLimiter` 3곳은 **값 변경 없이** 정책표로 이관하고, 라우트 내 자체 리미터 생성은 가드로 금지. **키 설계**: 서명토큰이 유효하면 세션 단위(`sessionId`), 검증 실패만 IP 단위(`tokenFail`) — CGNAT 공유 IP 환경에서 한 명의 과다요청이 같은 통신사 이용자를 함께 막는 무고한 차단을 피한다. 한도는 클라이언트 폴링 주기에서 역산한 여유값(실측 KPI 아님). 비상구 `RATE_LIMIT_DISABLED=1`(정확히 '1'일 때만 해제, 기본은 적용). 검증: `tests/apilimits.test.mjs` 16케이스(키 격리·정책 강도 역전 방지·비상구 오타 내성 포함) + `tests/routecontract.test.mjs`에 공개 API 누락 가드 3케이스 추가
  - 한계: 인메모리·인스턴스 로컬 → 서버리스 인스턴스가 늘면 실효 한도도 함께 늘어난다. 멀티노드 정합(Redis 등 공유 스토어)은 **[승인 필요]**
  - 정정(2026-09-21) — 위 「키 설계」는 **한 라우트에서 지켜지지 않고 있었다**. 이음 어르신 신청 제출
    (`/api/eum/senior/preferences`)만 토큰 검증보다 **먼저** IP 로 조여, 서명이 유효한 요청도 IP 단위로
    셌다. 하필 공유 IP 가 가장 흔한 경로다 — 복지관·경로당에서 담당자가 여러 어르신을 한 자리에 모아
    놓고 링크를 하나씩 보내는 것이 이 기능의 전형적인 사용 장면이고, 그 방은 공유기 하나 뒤에 있어
    공인 IP 가 하나다. 앞사람들의 재시도(손이 떨려 여러 번 누르는 것까지)가 한도를 채우면 **아무 잘못도
    하지 않은 뒷사람이** 「잠시 후 다시 눌러 주세요」만 보다가 5분 링크를 잃는다. 정책표 주석은
    "공유 IP 에서 잇따라 신청하는 상황도 막지 않아야 한다" 고 적고 있었지만, IP 를 키로 쓰는 한
    그것은 **코드가 보장할 수 없는 서술**이었다(CGNAT 를 피하려 만든 규칙을 스스로 어긴 셈이다).
    이제 검증을 먼저 하고, 유효한 링크는 `consumeKey`(토큰 서명 부분 — 소진 기록과 **같은 키**)로,
    검증 실패만 `tokenFail`(IP 단위)로 센다. 한도 값·응답 형태는 그대로다. 재발 방지: 검증이 한도보다
    앞서는 순서, 유효 경로에 `ipKey` 가 되살아나지 않는 것, 키 생성 실패 시 무제한 통과가 아니라 IP 로
    물러서는 것을 테스트가 고정한다(`tests/apilimits.test.mjs` +4케이스 — 같은 IP·다른 링크가 서로
    막지 않음을 실제 리미터로 확인).
- [x] **접근·감사 로그** — 관리 기능 접근 이력
  - 근거: 기존에는 **거부·인증 이벤트만** 남아 "누가 관리 기능을 썼는가"가 비어 있었다. `lib/auth.guardWrite` 통과 경로에 성공 기록을 추가 — 관리 API(`/api/admin/*`)는 `ADMIN_ACCESS`, 그 외 보호 API 는 `WRITE_OK`(`lib/audit.accessEventFor` 순수 분류 · 접두어 오인 `/api/administration` 방지). `detail`에 `path·method·need·enforced` 만 담고 **쿼리스트링은 폐기**(PII 유입 방어), 계정·IP 는 기존 마스킹 계약 그대로. 비강제(데모) 모드에서도 `identityOf`로 신원만 확인해 이력을 남기되 **차단 판정은 하지 않는다**(라이브 무붕괴). 화면 `/admin/audit`에 두 이벤트 라벨·필터 추가.
  - 검증: `tests/auditaccess.test.mjs` 10케이스(통과/401/403 판정 불변 · 위조 서명은 계정 미기록 · `req` 이상 객체에도 무throw · 쿼리스트링 미기록) + `tests/audit.test.mjs` +4케이스(`accessEventFor`)
  - 한계: 기본은 **콘솔 기록**(Vercel 함수 로그 보존기간에 종속) — DB 영속화는 `AUDIT_DB=1` **[승인 필요]**. 수집(ingest) 성공은 머신 트래픽 폭주를 피하려 기록하지 않는다(거부만 기록). `guardWrite`를 거치지 않는 단순 조회 라우트는 이력 대상이 아니다.
- [x] **백업·복구 절차** RUNBOOK.md 문서화 + 복구 리허설 기록
  - 근거: `RUNBOOK.md`(데이터 자산표·백업 수단·사고 유형 A/B/C 분기 복구 절차·리허설 6단계·롤백·금지선). 문서가 썩는 것을 막기 위해 **복구 확인 대상 표 목록을 코드로 단일화** — `lib/backupCheck.js`의 `COVERED_TABLES` 와 `db/*.sql` 실선언을 `tests/backupcheck.test.mjs` 가 **양방향** 대조(새 표 추가 시 누락·삭제 후 유령 항목 모두 실패) → 표가 늘거나 줄면 런북 갱신이 강제된다. 리허설 기록은 `docs/restore-rehearsal.json` 에 누적하고 `rehearsalStatus()` 가 `none|incomplete|stale|ok` 로 판정(부분 수행을 근거로 삼지 않음 · 유효기간 90일은 분기 점검 관례 기준값이지 실측 지표 아님). 행수 대조 `compareRowCounts()` 는 **감소를 무조건 실패**로 본다. 점검 CLI `npm run backup:check`(읽기 전용 · DB 무접속). 검증: `tests/backupcheck.test.mjs` 21케이스
  - 한계: 2026-12-30 시험 전용 DB 에서 과거 시점 브랜치 되살리기를 5단계까지 확인했고 **결과 확인 서명(signoff)이 남아** 상태는 `incomplete` 다. 운영 DB 대상 리허설과 `DATABASE_URL` 교체는 하지 않았다 **[승인 필요]**. RPO/RTO 목표값은 요금제·계약 종속이라 임의 수치를 적지 않고 미확정으로 남겼다. 논리 백업(pg_dump) 주기·보관처도 미결 **[승인 필요]**
- [ ] **약관·개인정보 처리방침 확정본 반영** (현재 초안, 문안은 사람이 확정)
  - **미완인 이유**: 문안 확정·법무 검토·사업자 정보는 사람의 일이고 자동화가 대신할 수 없다. 이 항목은
    사람의 차례가 올 때까지 `[ ]` 로 남는다. 자동화가 지어낸 사업자 정보·수탁자 목록은 넣지 않았다.
  - 대신 넣은 것(확정 게이트): 지금 구조에서는 `LEGAL_META.status` 를 `'published'` 로 **한 글자만 바꾸면**
    화면의 초안 배너가 사라지고, 사업자등록번호·수탁자 목록·보유기간이 빈 문서가 그대로 정식 고지가 된다.
    오류도 경고도 나지 않는다. 그래서 확정 조건을 체크리스트가 아니라 **판정**으로 옮겼다 —
    `lib/legalReadiness.js` + `npm run legal:check`(읽기 전용 · 네트워크·DB 무접속 · 환경변수 값 미출력) + CI 단계.
    초안 단계는 통과(빈 칸은 아직 사람의 차례)하되 남은 칸을 매번 출력하고, `published` 로 넘기는 순간
    빈 칸·미확정 표식이 하나라도 있으면 실패한다. 판정 코드 8종(`META_MISSING`·`PENDING_MARKERS`·
    `SUBPROCESSORS_EMPTY`·`CLAIM_AHEAD_OF_CODE`·`RETENTION_VAGUE`·`DRAFT_UNMARKED`·형식 2종).
  - 드러낸 사실(고치지 않고 **정직하게 표시**): ① 방침 7장은 "접근권한 관리(RBAC)·접근 통제를 시행합니다" 라고
    단언하는데 라이브는 `AUTH_ENFORCE` 가 꺼져 있다 — 초안 단계라 지금은 경고지만, 확정본에서 이 어긋남은
    **허위 서술**이라 차단으로 승격된다(실인증을 켜거나 **[승인 필요]**, 문안을 현재 조치만 서술하도록 고치거나).
    ② 처리위탁 수탁자 공개 목록(개인정보 보호법 §26)이 비어 있어 방침 5장이 "위탁할 수 있다" 일반론에 머문다.
    ③ 보유기간이 "지체 없이 파기" 일반론뿐이다. ④ 공식 문의 주소가 개인 메일 도메인이다(경고 아님 · 권고).
  - 정본에 **빈 칸을 명시적으로 선언**했다 — `businessNumber`·`address`·`privacyOfficer`·`retentionNotice`·
    `SUBPROCESSORS`. 비어 있는 것이 정상이고, 임의로 채워지지 않았음을 테스트가 감시한다.
  - 채울 항목·출처·게시 절차는 `docs/LEGAL_READINESS.md`. 문안 확정과 `status` 전환은 **[승인 필요]**.
  - 검증: `tests/legalreadiness.test.mjs` 15케이스(초안/게시본 판정·필수 항목 8종 개별 지목·오타 내성·
    보유기간 오탐 방지·환경변수 값 미유출·CLI 읽기 전용 가드·CI 배선 대조) · 기존 `tests/legal.test.mjs` 12케이스 유지.
  - 한계: 이 게이트는 **문안의 법적 적정성을 판정하지 않는다**(칸이 채워졌는지, 서술이 코드 상태와 어긋나지
    않는지만 본다 — 법무 검토를 대체하지 않는다). `CLAIM_AHEAD_OF_CODE` 는 접근통제 서술 하나만 대조한다.
    개정 이력(버전 누적)은 관리하지 않는다.
- [x] **테스트** 핵심 로직 커버리지 확보, CI에서 실행
  - 근거: CI `.github/workflows/ci.yml` — push·PR 마다 Node **20·22 두 버전**에서 `npm ci` → `npm test`(`scripts/run-tests.mjs`) → `npm run coverage:check` → `npm run backup:check` 를 돌린다(읽기 전용 · 시크릿·DB·배포 없음). 지금까지 테스트 게이트는 사람이 `deploy.bat` 을 돌릴 때만 걸렸고, 로컬에서 건너뛰면 깨진 채 push 될 수 있었다.
  - 커버리지 게이트: `lib/coverage.js` + `scripts/coverage-check.mjs`. 파일명 규칙(`lib/foo.js` ↔ `tests/foo.test.mjs`) 대조가 아니라 **테스트 소스가 그 모듈을 실제로 참조하는지**로 판정한다 — 이름만 맞춘 빈 테스트로는 통과하지 못한다. 예외 목록(`COVERAGE_EXEMPT`)은 **현재 비어 있고**, 유령(파일이 사라진 예외)·낡음(테스트가 생겼는데 남은 예외) 양쪽을 자동으로 실패시켜 목록이 썩지 않는다. 현재 **로직 모듈 48/48 참조됨**. 훅 7·컴포넌트 12 는 렌더 환경이 필요해 게이트 대상에서 빼되 **수를 숨기지 않고 함께 출력**한다.
  - 함께 메운 공백: 유일하게 어떤 테스트도 부르지 않던 로직 모듈 `lib/legalContent.js`(약관·방침 정본)에 `tests/legal.test.mjs` 12케이스 추가 — 조항 누락·제목 중복·초안 상태가 조용히 사라지는 것·법정 필수 항목(수집·목적·보유·권리·책임자) 누락·임의 KPI 수치 혼입(§13-3)·화면이 정본 대신 자체 문안을 품는 것을 막는다.
  - 발견: 워크플로 파일이 `d-ars-repo/dars/.github/workflows/ci.yml` 에 있었다 — GitHub Actions 는 **저장소 루트의 `.github/workflows/` 만** 읽으므로 이 파일은 한 번도 실행된 적이 없다(26회차에 "CI 에 테스트를 넣었다"고 남은 기록은 실제로는 dormant). 옛 파일은 삭제하지 않고 상단에 미실행 사유를 명시했고, 실제 CI 는 루트로 옮겼다. 두 상태 모두 테스트가 감시한다.
  - 검증: `tests/coverage.test.mjs` 22케이스(분류·참조 추출·유령/낡은 예외·`.jsx`가 `.js`로 잘리던 정규식 회귀·실제 저장소 통합 검사 포함). 전체 `node --test "tests/*.test.mjs"` **723/723 통과**.
  - 한계(정직하게): 이 게이트는 **줄 단위 커버리지가 아니라 모듈 도달 여부**다. 퍼센트로 인용하면 안 된다. CI 에서 `next build` 는 돌리지 않는다(빌드 환경변수 주입이 필요) — 빌드 검증은 Vercel 배포가 담당.

## D-ARS 전용 (준비도 ~63%)
- [x] AUTH_ENFORCE 실인증 전환 준비 — 운영 계정·역할 매핑 문서화 **[승인 후 ON]**
  - 근거: `docs/AUTH_ROLLOUT.md`(역할 정의·경로별 최소 역할 표·계정 발급 6단계·한계) + 판정 로직 `lib/authReadiness.js` + 점검 CLI `npm run auth:check`(읽기 전용 · 환경변수를 읽기만 하고 비밀값을 출력하지 않는다 · blocker 있으면 종료코드 1). 핵심은 **"스위치를 켰다"와 "실인증이 된다"가 다른 상태**라는 점이다 — `AUTH_USERS` 미설정 상태로 `AUTH_ENFORCE=1` 을 켜면 저장소에 공개된 데모 계정 3종이 그대로 운영 계정이 되고, `AUTH_SECRET` 미설정이면 코드에 박힌 데모 키로 서명해 토큰 위조가 가능하다. 이 차이를 사람 눈이 아니라 기계가 판정하게 했다(blocker 11종·warning 5종, 모르는 코드는 보수적으로 blocker).
  - 문서 썩음 방지: 경로-역할 매핑의 단일 출처를 `lib/auth.routeRoleMatrix()`(복사본 반환)로 내보내고, 문서 표와 **양방향 대조**(누락·유령·역할 불일치) — 코드에 보호 경로가 추가되면 문서를 고치기 전까지 테스트가 실패한다(backupCheck 와 같은 방식).
  - 검증: `tests/authreadiness.test.mjs` 23케이스(비밀값·계정 아이디 미유출 · 이상 입력 무throw · `RATE_LIMIT_DISABLED` 오타 내성 · CLI 읽기 전용 가드 · 실제 문서 대조 통합 검사 포함)
  - 현재 판정: 라이브 구성은 **차단 사유 2건**(AUTH_SECRET·AUTH_USERS 미설정) — 실계정·실키 주입과 `AUTH_ENFORCE=1` 전환은 **[승인 필요]**. 자동화는 켜지 않는다. 한계: `AUTH_USERS` 는 평문 비밀번호를 환경변수에 두는 방식이라 소수 운영 계정 규모에서만 감당된다(해시 저장·SSO 미구현).
  - 보완(2026-09-30) — 이 항목이 확인해 온 것은 **켤 준비**(계정·키·역할 매핑)였고, **켠 뒤에 무엇이
    깨지는가**는 보지 않고 있었다. 미들웨어의 API 보호 matcher 는 자체 인증을 가진 접두어만 면제하는데
    (`auth|health|cpaas|visual|dev`) 그 목록이 **정규식 한 줄 안에만** 있었고 아무도 대조하지 않았다.
    실제로 「이음 어르신 신청」 제출(`/api/eum/senior/preferences`)이 빠져 있어, 스위치를 켜는 순간
    어르신의 제출은 포털 로그인 쿠키가 없어 전부 **401**로 떨어진다(화면은 그것을 「링크가 올바르지
    않습니다」로 안내하므로, 담당자가 새 링크를 보내도 결과는 매번 같다). 비강제 모드에서는 미들웨어가
    **통째로 통과**하므로 화면·테스트·점검 CLI 모두 멀쩡했다 — 켜 보는 것 말고는 드러날 방법이 없었고,
    켜는 일은 사람이 운영에서 한다. 면제 목록을 `lib/auth.SELF_AUTH_API`(접두어 + 사유)로 올리고
    matcher 리터럴·`docs/AUTH_ROLLOUT.md` 3-1 표와 **양방향 대조**했다(Next 는 matcher 를 정적
    리터럴로만 읽으므로 미들웨어가 등록부를 가져다 쓸 수 없다 — 대조가 유일한 방어선이다).
    면제는 좁게 잡았다: `/api/eum` 전체가 아니라 `/api/eum/senior/` 만이라 아직 없는 링크 발급 API 는
    생기는 날 실인증 뒤에 남는다. 재발 방지의 핵심은 「로그인 없이 쓰는 화면이 부르는 API 는 전부 면제
    목록에 있다」로, 화면 소스에서 부르는 경로를 긁어 판정한다. 검증: `tests/selfauthapi.test.mjs` 10케이스.
- [x] 스테이징·운영 환경 분리 (env 매트릭스·승격 절차)
  - 근거: 문서(`docs/STAGING_OPERATIONS.md`)는 이미 있었지만 **코드를 따라오지 못했다** — 작성(2026-08-07)
    이후 추가된 설정 변수 6종(`EUM_TOKEN_SECRET`·`MONITOR_DSN`·`RATE_LIMIT_DISABLED`·`RETENTION_DAYS`·
    `RETENTION_ENABLE`·`DARS_AICC_*`)이 매트릭스에 한 줄도 없었다. 문서만 보고 운영을 구성하면 그
    변수들은 기본값(데모/OFF)으로 조용히 배포된다. 그래서 등록부를 코드로 옮겼다: `lib/envMatrix.js`
    `ENV_VARS`(28종 · scope=runtime/platform/tooling · secret·gate 표시 · 프로필별 기대값) 를 단일 출처로
    두고 **양방향 대조 3종** — (1) 소스가 실제로 읽는 `process.env.X`/`env.X` ↔ 등록부(누락·유령 모두 실패),
    (2) 등록부 ↔ 문서 표(이름·🔒·[승인 필요] 표기까지), (3) 프로필별 구성 판정.
  - 안전 요건: 이 경로는 **환경변수 값을 어디에도 담지 않는다** — 판정 결과·CLI 출력 모두 이름과
    상태(설정됨/미설정/불일치)만 다룬다. 테스트가 모든 변수에 표식값을 넣고 결과에 새는지 확인한다.
    같은 비밀값을 두 변수에 재사용하면(스테이징·운영 공유 사고) 차단하되 **값이 아니라 변수 이름 짝**만 보고한다.
  - 판정 강도: 운영 프로필의 어긋남은 차단, 스테이징·데모는 경고(구성 실험을 막지 않는다).
    비가역·과금 계열(`RETENTION_ENABLE`·`DARS_AICC_LIVE`·`DARS_AICC_APPROVAL_REF`·`RATE_LIMIT_DISABLED`)은
    **어느 프로필에서도 '켜라'고 적지 않는다**(테스트가 강제).
  - 점검 CLI `npm run env:check [-- --profile=production]`(읽기 전용·DB 무접속) + CI 단계 추가.
    현재 라이브는 데모 기준 차단 0건, 운영 기준 차단 10건(실계정·실키·실 DB 미주입) — 정상이며 주입은 **[승인 필요]**.
  - 검증: `tests/envmatrix.test.mjs` 20케이스(값 유출 2케이스·이상 입력 무throw·실제 저장소 통합 대조 3케이스 포함)
  - 한계: 등록부 대조는 정적 문자열 기준이라 동적 접근(`env[name]`)은 잡히지 않는다. 값이 **있는지**만 보고
    올바른지는 판정하지 않는다. 프로필 자동 판별은 `VERCEL_ENV` 하나에 의존한다.
- [x] 개인정보 보관·파기 정책 코드화 (보존기간 만료 자동 파기)
  - 근거: 파기 유틸(`lib/retention.js`)·실행기(`scripts/retention-purge.mjs`)·참조 SQL 은 있었지만
    **파기 대상 목록 `PII_TABLES` 가 사람이 손으로 적는 목록**이었다. 스키마에 개인정보 컬럼이 하나
    늘어도 파기 스크립트는 아무 오류 없이 "대상 0건"을 보고하고 그 컬럼만 영원히 남는다. 개인정보
    파기 의무는 "몰랐다"가 면책이 되지 않으므로, `lib/retentionScan.js` 가 `db/*.sql` 을 직접 파싱해
    개인정보 후보 컬럼을 전부 찾아내고 **파기 대상이거나 사유 있는 면제**가 아니면 실패시킨다
    (backupCheck 와 같은 양방향 대조 · 유령 면제·무사유 면제·깨진 파기 대상도 함께 판정).
  - 발견·수정한 잠복 버그: `lib/backupCheck.stripSqlComments` 가 `/--.*$/` 였다. JS 에서 `.` 는 `\r` 을
    매칭하지 않고 `m` 없는 `$` 는 문자열 끝에서만 맞아, **CRLF 파일(`db/schema.sql`)에서는 주석이 하나도
    제거되지 않았다**(오류 없이 조용히 no-op). 그 탓에 주석 뒤 컬럼(`scenarios.status`·`visual_sessions.node` 등)이
    파싱에서 통째로 사라졌다. `[^\n]` 으로 고치고 CRLF 회귀 테스트를 붙였다.
  - 정책 변경 1건: `visual_sessions.call_id` 를 파기 대상에 추가했다. 교환기 발급 통화 식별자로 통신사
    원장과 대조하면 재식별될 수 있어 전화번호와 같은 기준으로 익명화한다(행 삭제 아님 · 집계 보존).
  - 문서 `docs/PRIVACY_RETENTION.md` 를 정본으로 갱신하고 코드와 양방향 대조(사유 문구 존재까지 확인).
  - 점검 CLI `npm run retention:check`(읽기 전용 · DB 무접속 · 파기 실행 경로 없음을 테스트가 감시) + CI 단계 추가.
  - 검증: `tests/retentionscan.test.mjs` 22케이스(파서 6·탐지 4·대조 6·통합 6)
  - 한계: 탐지는 **컬럼명 기준**이라 이름이 전혀 다른 자유 입력 필드(예: `note`)에 담긴 개인정보는 잡히지 않는다.
    자동 스케줄 파기·파기 이력 영속화는 미구성 **[승인 필요]**(비가역 동작을 무인 실행하지 않는다).
    법정 의무 보존기간과의 조정은 계약 종속이라 임의 수치를 적지 않고 미확정으로 남겼다.
- [x] 감사로그 영속화 준비 (현재 콘솔) **[AUDIT_DB=1은 승인]**
  - 근거: 기록(`lib/audit.js`)·열람(`/api/admin/audit`)·스키마(`db/audit.sql`) 경로는 이미 있었다.
    빠진 것은 **"켰다"와 "실제로 남는다"가 다른 상태를 아무도 모른다**는 점이었다. 적재 실패는
    무해화 계약상 조용히 삼켜지므로(감사 기록이 로그인을 실패시키면 안 되니 옳은 동작이다),
    `db/audit.sql` 미적용·`DATABASE_URL` 누락·`AUDIT_DB=true` 오타 세 경우 모두 감사 화면이
    **"0건"** 을 보여주고 운영자는 그것을 "아무 일도 없었다"로 읽는다. 사고 조사 시점에 비어 있으면
    되돌릴 방법이 없다.
  - 넣은 것: (1) `lib/audit.js` 에 시도·성공·실패 카운터(`auditStats()` · 복사본 반환 · 오류 원문 미보유)와
    실패 시 에러 모니터 승격(동적 import · 무해화), DB 미설정 상태의 적재 시도도 **실패로 센다**.
    (2) `lib/auditReadiness.js` — 모드 판정 `console`/`db`/**`db-blind`**(켰는데 안 남는 상태 → 차단),
    플래그 오타 탐지(정확히 `'1'` 만 ON), health 상태 어휘로의 환산.
    (3) `/api/health` `deps` 에 `audit-persist` 노출 — `required` 는 붙이지 않는다(감사 적재 실패로
    서비스 전체를 503 으로 만들지 않는다). route.js export 는 `GET`·`dynamic` 뿐임을 테스트가 고정.
    (4) 점검 CLI `npm run audit:check`(읽기 전용·DB 무접속·값 미출력) + CI 단계. (5) `docs/AUDIT_PERSISTENCE.md`.
  - 검증: `tests/auditreadiness.test.mjs` 19케이스(무해화·값 유출·이상 입력 무throw·route export 계약 포함)
  - 한계: 카운터는 **서버리스 인스턴스 로컬 메모리**라 재활용 시 0으로 돌아가고 인스턴스마다 다르다
    ("최근 이 인스턴스에서 적재되는가"의 신호이지 총계가 아니다). CLI 는 DB 에 붙지 않으므로 테이블
    실제 적용 여부는 확인하지 못하고 안내 SQL 만 출력한다. 감사 이력 **보존기간은 미확정**(계약·감사
    요건 종속이라 임의 수치를 적지 않았다). 운영 DB 적용과 `AUDIT_DB=1` 전환은 **[승인 필요]**.
- [x] 세션 토큰 보안 요건 점검 — 만료·1회용·엔트로피
  - 근거: 발급 토큰 3종(`auth-session`·`rbac-session`·`eum-link`)은 모두 **무상태 HMAC 베어러**라
    서명 비밀이 유일한 방어선인데, 지금까지 확인한 것은 "비밀값을 설정했다"까지였다. `lib/tokenAudit.js`
    가 세 축을 판정한다 — **만료**(`exp` 존재·상한 초과·쿠키 maxAge 와 토큰 exp 가 같은 상수인지),
    **1회용**(요건 대비 구현 여부), **엔트로피**(`ok`/`weak`/`demo`/`missing` 4등급 · 32자·문자 8종
    기준선은 관례에 따른 운영 기준값이며 실측 지표 아님).
  - 안전 요건: 판정 어디에도 **비밀값·길이·일부 문자를 담지 않는다**(등급과 불리언만). 테스트가
    표식값을 넣고 결과·CLI 출력에 새는지 확인한다. CLI 는 토큰을 발급하지도 않는다.
  - 드러낸 사실(고치지 않고 **정직하게 표시**): ① `eum-link` 는 요건상 1회용이지만 실제로는 5분 안에
    재사용 가능한 베어러다 — 진짜 1회용은 사용 이력 저장소(DB)가 필요해 **[승인 필요]** 로 남기고,
    `TOKEN_NOT_ONE_TIME` 경고로 매번 드러나게 했다. ② `EUM_TOKEN_SECRET` 미설정 시 `AUTH_SECRET` 을
    빌려 쓰는 폴백은 한쪽 유출이 세션·링크 위조로 동시에 번지므로 `TOKEN_SECRET_DERIVED` 경고 대상이다.
    ③ URL 전달 토큰의 접근로그·리퍼러 노출을 `TOKEN_IN_URL` 로 상시 표시한다.
  - 문서 `docs/TOKEN_SECURITY.md` 와 명세를 양방향 대조하고, 선언 수명이 **실제 구현 상수**
    (`EUM_TOKEN_TTL_MS`·`SESSION_HOURS`·`DEFAULT_TTL_SEC`)와 같은지도 테스트가 확인한다.
  - 점검 CLI `npm run token:check [-- --profile=production]` + CI 단계. 현재 라이브는 데모 기준 차단 0건,
    운영 기준으로는 데모 서명키 사용 2건이 차단 — 실비밀값 주입은 **[승인 필요]**.
  - 검증: `tests/tokenaudit.test.mjs` 25케이스(값 유출 3·경계값·이상 입력 무throw·실제 구현 대조 5 포함)
  - 한계: **정적 판정**이다 — 실제로 발급된 토큰을 검사하지 않고 명세·환경 구성만 본다. 서명 키
    **무중단 회전 절차는 없다**(키를 바꾸면 기존 세션이 모두 끊긴다 — 두 키 허용 구조 미구현).
  - 정정(이번 회차) — 위 ①은 **더 이상 사실이 아닌데도 계속 그렇게 보고되고 있었다**. `lib/eumConsume`
    로 1회용 소진이 구현된 뒤에도 `TOKEN_SPECS.eum-link.oneTimeImplemented` 가 `false` 로 남아,
    `token:check` 가 매번 "요건은 1회용이지만 실제로는 재사용 가능한 베어러" 라고 **거짓 보고**했다.
    앞서 걱정한 것은 서술이 코드보다 **앞서는** 경우였는데, 이번엔 반대로 **뒤처져** 이미 한 일을 안 했다고
    말하고 있었다 — 어느 쪽이든 판정을 믿을 수 없게 만드는 것은 같다. 불리언으로는 지금 상태를 말할 수
    없어(구현됐으나 기록이 인스턴스 로컬이라 절대 보장은 아니다) 세 수준 `oneTime: none|local|durable` 로
    바꾸고, `local` 전용 경고 `TOKEN_ONE_TIME_LOCAL`(공유 저장소 영속화 **[승인 필요]**)을 새로 냈다.
    재발 방지: 선언한 수준을 **실제 소진 배선**(라우트의 `consumeStore().claim(`)과 저장 방식(`new Map()`
    이면 local · 주석은 제외하고 실행되는 줄만 본다)에 대조해, 앞뒤 어느 쪽으로 어긋나도 테스트가 실패한다.
    `docs/TOKEN_SECURITY.md` 3장·표·6장 갱신. 검증: `tests/tokenaudit.test.mjs` 25→29케이스.
- [x] 장애 폴백 — 엔진 오류 시 기존 IVR 전환 경로 검증
  - 근거: 콜봇 대면 라우트 2종이 **장애를 성공으로 위장**하고 있었다 — `/api/cpaas/voice` 는 SMS 발송 실패
    (`sms.ok=false`)에도 `ok:true`, `/api/visual/action` 은 콜백 3회 재시도 소진(`failed:true`)에도 `ok:true`.
    콜봇은 성공·장애를 구분할 수 없어 "화면을 보세요" 안내 뒤 고객이 빈 화면 앞에 남는 사고가 가능했다.
    `lib/ivrFallback.js` 를 단일 출처로 두고 응답에 `fallback:{mode:'visual'|'ivr', reason, message}` 를
    **항상** 싣는다 — SMS 실패 `SMS_FAILED`(200), 릴레이 실패 `RELAY_FAILED`(200), 핸들러 예외 `ENGINE_ERROR`(503 ·
    오류 원문은 로그만). 콜봇 측 판정은 참조 구현 `callbotShouldUseIvr` 로 고정: **2xx + ok + mode:'visual' 만 화면**,
    응답 없음·비2xx·필드 누락은 전부 음성 IVR(보수 기본값). 고객 화면 `/visual` 은 상태 폴링이 연속 4회(≈10초)
    실패하면 `aria-live="assertive"` 로 "전화 음성 안내로 계속" 을 안내하고 성공 1회로 복구(이전엔 조용히 멈춤).
    문서 `docs/IVR_FALLBACK.md` 는 코드·문구·기준값과 테스트로 양방향 대조. 신규 환경변수 0.
  - 검증: `tests/ivrfallback.test.mjs` 10케이스(판정·PII/오류원문 미유출·콜봇 참조 구현 10경우·폴링 리듀서·
    라우트/화면/문서 소스 가드) · 전체 `node --test "tests/*.test.mjs"` 899/899 통과 · coverage 게이트 58/58.
  - 한계: D-ARS 쪽 절반이다 — **콜봇 시나리오가 실제로 `fallback` 을 읽고 분기하는지는 실회선 통화 리허설**로
    확인해야 하며 **[승인 필요]**(실발신). 플랫폼 수준 장애(응답 자체 없음)는 콜봇 타임아웃 규칙이 유일한 방어선.
  - 보완(이번 회차) — 위 폴백에 **구멍이 하나 남아 있었다**: 고객 화면 폴링이 상한 없는 맨 `fetch` 라,
    연결은 살아 있는데 서버가 응답하지 않으면(모바일 음영·콜드스타트) 요청이 성공도 실패도 하지 않아
    **연속 실패 카운터가 올라가지 않고 끊김 안내가 영영 뜨지 않았다**. 즉 이 항목이 막는다고 적어 둔 바로 그
    사고 — "콜봇이 화면을 보라고 안내한 뒤 고객이 멈춘 화면 앞에 남는 것" — 가 그대로 가능했다. 세는 규칙은
    있었지만 **응답 없음이 실패로 세어지지 않았다.** `lib/fetchJson.fetchOnce`(시간 상한 · 절대 throw 없음 ·
    timeout/offline/network 구분)로 바꾸고, 주기·상한·실패 기준을 `lib/ivrFallback` 상수 단일 출처로 모았다
    (상한 2초 < 주기 2.5초 — 멈춘 요청이 다음 폴링 전에 실패로 확정되고 겹겹이 쌓이지 않는다).
    같은 결함이 화면 전반에 있어 함께 고쳤다 — 「이음 어르신 신청」 제출(단추가 disabled 인 채 "신청하는 중…"
    에서 멈추고 그 사이 5분 만료로 링크까지 죽었다) · 로그인(비JSON 오류 응답을 "네트워크 오류" 라 잘못
    안내하던 것 포함) · 로그아웃 · `/api/auth/me`·`/api/health` 조회. 이제 `app/**/*.jsx` 에 상한 없는
    맨 `fetch` 가 있으면 테스트가 실패한다(현재 0건 · 예외 목록 없음).
  - 검증: `tests/nohang.test.mjs` 11케이스(상한<주기 불변식 · 응답 없는 서버에서 폴백이 실제로 켜지는지 ·
    상한 없을 때 폴링이 끝나지 않음을 재현 · 화면 전역 스캔 · 실패 안내 문구) + `tests/fetchonce.test.mjs` 14케이스
    (timeout/offline/network 구분 · 4xx·5xx 를 실패로 뭉개지 않음 · 이상 입력 무throw · 안내 문구에 기술용어 미노출)
  - 보완(2026-10-30) — 위 보완의 **상한이 응답 머리까지만** 덮고 있었다. `fetch` 는 헤더가 오면 resolve 하고
    본문은 그 뒤에 스트림으로 오는데, `fetchOnce` 는 상한 타이머를 `finally` 에서 껐다 — 즉 화면이 이어서 하는
    `await res.json()` 에는 아무 상한도 없었다. 그래서 **이 항목이 막는다고 적어 둔 그 사고가 한 걸음 뒤에서
    그대로 가능했다**: 서버가 헤더만 보내고 본문을 흘리지 않으면(프록시·콜드스타트·모바일 음영) `/visual`
    폴링 한 바퀴가 `pollNext` 를 **한 번도 부르지 않아** 연속 실패가 쌓이지 않고 `SCREEN_LOST_MESSAGE` 가
    영영 켜지지 않는다. 더구나 바로 위에 적은 **「상한 2초 < 주기 2.5초 — 멈춌 요청이 다음 폴링 전에 실패로
    확정되고 겹겹이 쌓이지 않는다」가 참이 아니었다**(본문에서 멈춌 요청은 매 주기마다 하나씩 쌓인다).
    같은 길이 「이음 어르신 신청」 제출(「신청하는 중…」에서 멈추고 다시 누를 수도 없다 — `busy` 가 풀리지
    않는다)과 로그인(「확인 중…」)에도 있었다. 왜 안 잡혔나: 가드는 화면 소스에서 **맨 `fetch(`** 를 찾는데
    본문 읽기는 `res.json()` 이고, 재현 테스트의 폴링 헬퍼도 **본문을 읽지 않아** 정작 멈추는 자리를
    지나가고 있었다(로그인 쪽의 상한 없는 한 줄은 리터럴로 **고정**돼 있었다 — 결함을 고정하는 테스트다).
    고침: `fetchOnce(url, { json: true })` 가 본문을 **같은 타이머가 살아 있는 동안** 읽는다(상한을 넘기면
    같은 컨트롤러가 스트림을 끊으므로 요청이 쌓이지 않는다). 상태코드는 그대로 넘기고(이미 도착한 사실이다)
    못 읽은 이유는 `bodyFailure`(`timeout`·`malformed`)로 말한다(조용한 손실 금지). `/visual` 은 본문을
    못 받은 것도 실패로 센다. 재발 방지는 「화면(`app/**/*.jsx`)이 응답 본문을 직접 읽지 않는다」 전역
    대조다(예외 목록 없음 · 심어 둔 `res.json()` 으로 확인). 한계: 실제 HTTP 스트림이 중간에 멈추는 상황은
    가짜 응답으로만 재현했고 **실요청으로는 확인하지 못했다**.
  - 검증(보완): `tests/fetchonce.test.mjs` 14→21케이스 · `tests/nohang.test.mjs` 11→15케이스 ·
    전체 `node --test "tests/*.test.mjs"` **1361/1361 통과** · coverage 게이트 로직 68/68 · `npm run lint` 경고 0
  - 보완(2026-10-31) — 위 세 차례가 고친 상한은 전부 **화면이 거는 요청**이었다. 그런데 이 항목의 판정
    (`decideInbound`·`decideRelay`)이 읽는 값은 **서버가 제3자에게 건 요청의 결과**이고
    (`lib/cpaas.sendSms`·`notifyCallbot` — SMS 게이트웨이·콜봇 콜백), **그 둘에는 시간 상한이 한 줄도
    없었다.** 즉 상한이 가장 필요한 자리(바깥으로 나가는 요청)가 비어 있었고, 「응답 없는 요청은 반드시
    끝난다」 가드는 `app/**/*.jsx` 만 보아 그 자리를 한 번도 보지 않았다 — 가드가 자기 이름보다 좁았다.
    일어나는 일은 이 항목이 세 번 적어 온 것과 **같은 사고이고 한 걸음 더 앞**이다: 게이트웨이가 연결만
    살려 두고 응답하지 않으면 `sendSms` 가 성공도 실패도 돌려주지 않아 **판정이 한 번도 불리지 않고**
    `fallback` 봉투를 실은 응답이 **아예 나가지 않는다**(유일한 방어선이 콜봇 벤더 쪽 타임아웃으로
    밀려난다 — 우리 계약이 아니라 남의 설정이다). 화면 액션 쪽은 상한 없는 요청을 **3번** 되풀이했고,
    그 자리의 주석과 `docs/IVR_FALLBACK.md` 운영 절차 2번은 **백오프만 세어** "서버리스 10초 한도
    내(0.2s,0.4s)"·"≈0.6초 후" 라고 적고 있었다 — 그 절차를 실제로 밟으면 200 이 오지 않는다.
    고침: 요청 하나에 2초 상한(`RELAY_TIMEOUT_MS` · 폴링 상한·`lib/monitor.deliver` 와 같은 값)을 걸고,
    횟수·백오프·예산을 `lib/ivrFallback` 단일 출처로 모았다. **최악 소요를 요청 시간과 함께 세는**
    `relayWorstCaseMs()`(3×2초+0.6초=6.6초)가 서버리스 예산 10초 안에 드는지 테스트가 고정한다.
    재시도 횟수·백오프·판정 값·응답 형태는 그대로다 — 바뀐 것은 「끝나지 않을 수 있다」뿐이다.
  - 보완(2026-10-31 · 둘째) — 같은 응답의 **봉투 옆자리**가 오류 원문을 싣고 있었다. 두 라우트는
    `fallback` 봉투와 나란히 아웃바운드 결과를 싣는데(`sms`·`relayed`) 그 객체가
    `error: String(e?.message || e)` 를 들고 있었고, `fetch` 실패 메시지에는 **대상 주소가 붙는다**
    (`getaddrinfo ENOTFOUND …`) — 즉 `SMS_GATEWAY_URL`·`CALLBOT_CALLBACK_URL` 이 응답으로 새어 나갔고,
    하필 `/api/visual/action` 을 받는 쪽은 **고객 브라우저**다. mock 프로바이더(라이브 기본값)에서는
    `to`·`text`, 즉 **가리지 않은 발신번호와 서명 링크**까지 실렸다 — 같은 라우트가 DB 에는 `maskPhone`
    을 쓰면서 응답에는 원문을 실은 셈이다. 규칙은 두 자리에 이미 반대로 적혀 있었다(`lib/ivrFallback`
    머리 주석의 "판정 결과에 PII·URL·오류 원문을 담지 않는다" · voice 라우트의 "오류 원문은 로그로만" —
    **그 줄은 예외 경로(503)에만** 걸려 있었다). 왜 안 잡혔나: 그것을 지킨다는 테스트의 이름이
    「판정 결과에 오류 원문·URL·전화번호가 실리지 않는다」인데 실제로 대조한 것은 **봉투 한 필드**였다.
    고침: 반환 **모양 자체**를 좁혔다(라우트에서 깎지 않는다 — 깎는 자리가 셋이면 한 곳을 빠뜨린다).
    사유는 고정 어휘 `CPAAS_FAIL_REASONS`(`not_configured`·`timeout`·`network`·`http`)뿐이고 원문은
    서버 로그에만 남는다. 판정이 보는 필드(`ok`·`skipped`·`failed`·`attempts`)는 한 자도 바뀌지 않았다.
    재발 방지는 **라우트가 조립하는 본문 그대로** 대조하는 것이다(심어 둔 `error` 로 확인 — 옛 대조는
    그 상태에서도 통과한다).
  - 보완(2026-10-31 · 셋째) — 문서 대조의 「유령 코드」 예외 목록을 **사람이 적고** 있었다. 그래서 상수를
    하나 늘려 문서에 적는 순간 「유령 코드」로 실패한다 — **가드가 문서화를 벌하는** 모양이고, 위 두 건을
    적으면서 실제로 걸렸다. 목록을 소스에서 파생했다: 문서가 가리켜도 되는 것은 폴백 계약 모듈과
    `lib/cpaas` 가 **실제로 내보내는 이름**과 그들이 읽는 환경변수뿐이다(파생이 비어 통과하지 않도록
    최소 개수도 함께 본다). 덧붙여 아웃바운드 상한 상수 셋과 사유 코드 넷이 문서에 **있어야** 통과한다.
  - 검증(보완 3건): `tests/nohang.test.mjs` 15→19케이스(멈추는 게이트웨이에서 `sendSms`·`notifyCallbot`
    이 실제로 끝나는지 · 최악 소요 ↔ 예산 불변식 · **아웃바운드 호출 자리 목록을 소스에서 파생**해
    사유와 함께 등록 + 그 자리에 `AbortController`·`signal:`·`clearTimeout` 이 있는지) ·
    `tests/ivrfallback.test.mjs` 10→13케이스(응답 본문 전체 대조 · mock 결과 · 사유 등록부 양방향) ·
    전체 `node --test "tests/*.test.mjs"` **1368/1368 통과** · coverage 게이트 로직 68/68 ·
    `npm run lint` 경고 0 · env/token/auth/legal/audit/backup/retention CLI 가 변경 전과 같다
    (auth 차단 2건·legal 차단 5건은 종전 사유로 **[승인 필요]** 대기).
  - 한계(보완): **실제 게이트웨이로 확인하지 못했다** — 멈추는 상황은 abort 를 존중하는 가짜 구현으로만
    재현했다(실발신·실연동은 **[승인 필요]**). 예산 10초는 Vercel 기본값을 가리키는 값이라
    `vercel.json` 에 `maxDuration` 을 적는 날 함께 바꿔야 한다(어긋나면 최악 소요 대조가 먼저 깨진다).
    그리고 **최악 6.6초는 여전히 길다** — `/api/visual/action` 은 고객이 단추에 손을 얹고 기다리는
    경로다. 재시도 정책을 줄이는 것은 폴백 판정의 민감도를 바꾸는 일이라 이번에 건드리지 않았고,
    다음에 볼 자리로 남긴다. 아웃바운드 자리 대조는 **맨 `fetch(` 기준**이라 다른 이름으로 감싼 전송이
    늘면 보지 못한다(화면 쪽 가드가 가진 것과 같은 한계다).

## 파트너 채널 (제이투모로우원 — 운영 대행 + 수익 배분)

계약·서비스 주체는 고원, 파트너는 영업·운영을 담당하고 수익을 배분한다.
**향후 리셀러(파트너 명의 계약)로 전환될 수 있으므로, 지금은 2계층으로 확장 가능한 형태로만 열어둔다.**

- [x] **파트너(채널) 개념 도입** — 조직/계약에 `partner_id`(nullable) 추가. 없으면 직접 계약. 스키마만 준비하고 화면 노출은 최소
  - 근거: 저장소에 조직·계약 표가 **아예 없었다**(테넌트 개념 부재). `db/partner.sql` 에 `partners` · `organizations`(`partner_id` nullable → NULL=직접 계약, `acquired_via` 와의 정합을 check 제약으로 고정) 를 추가. 화면·API 배선 0, 환경변수 0. `npm run db:setup` 은 이 파일을 적용하지 않는다(테스트가 고정) — 운영 적용은 **[승인 필요]**
  - 등록부 갱신: `lib/backupCheck.COVERED_TABLES`·RUNBOOK 자산표·복구 순서, `lib/retentionScan.PII_EXEMPT`(법인명 2·운영자 표시명 1) + `docs/PRIVACY_RETENTION.md` — 기존 양방향 대조 테스트가 모두 통과하도록 같은 회차에 맞췄다. 문서 `docs/PARTNER_CHANNEL.md`
  - 검증: `tests/partner.test.mjs` 16케이스(식별자·날짜·채널 유도·정합 위반·이상 입력 무throw·스키마 check 제약 ↔ 코드 규칙 대조·PII 컬럼 부재·수수료율 하드코딩 금지·db-setup 미적용)
  - 한계: 2계층(리셀러)·화이트라벨은 미구현 — 테넌트 조회에 끼워 넣을 단일 지점(`scopeOrganizations`/`scopeSql`)만 열어 뒀다. 정산·청구는 계약서 확정 후
- [x] **매출 귀속 근거** — 어떤 고객사가 어느 파트너를 통해 유입됐는지 기록(유입 경로·계약일·담당자). 정산 분쟁을 예방하는 핵심
  - 근거: `partner_attributions`(추가 전용 이력 · `org_id`·`partner_id`·`channel`·`contracted_at`·`attributed_by`·`reason`). 정정은 갱신이 아니라 새 행이며 최신 행이 유효(`lib/partner.currentAttribution` · 동률은 id 큰 쪽). 채널은 입력값이 아니라 **`partner_id` 에서 유도**(`attributionOf`)해 "파트너 id 는 있는데 직접 계약" 같은 모순 행을 저장 전에 `CHANNEL_MISMATCH` 로 거부(`attributionProblems` 8종 코드). 담당자는 운영자 **표시명**만, 자유 서술란에 전화번호·이메일이 들어오면 `REASON_HAS_CONTACT` 로 거부(파기 대상 밖 컬럼으로의 개인정보 유입 방어)
  - 한계: 기록 화면·API 는 없다(다음 항목 파트너 역할과 함께 배선). 이력이 비어 있으면 '직접 계약'으로 **단정하지 않고** null 을 돌려준다(귀속 미기록과 직접 계약을 구분)
- [x] **파트너 역할 권한** — 파트너 담당자는 자기가 유치한 고객사만 조회. 기존 RBAC에 `partner_admin` 역할 추가(활성화는 승인)
  - 근거: `lib/auth.js` — `partner_admin` 은 직원 사다리(`ROLES` 불변) **밖**의 범위 제한 역할. 열람 등급은 viewer 와 같아 `/admin`·`/ums`·`/scenarios` 등 operator↑ 경로는 미들웨어·`guardWrite` 에서 그대로 막힌다. 데이터 범위는 `partnerScopeOf(user)` 한 함수가 판정 — 직원 `null`(전체) · 파트너 `partnerId` · 판정 불가(역할 미상·스위치 OFF·id 없음/형식 불량) `''` → `lib/partner.scopeOrganizations/scopeSql` 이 **빈 결과**를 돌려준다(판정 실패를 전체 공개로 넘기지 않음). `partnerId` 는 로그인 시 `findUser` 가 검증해 세션에 서명해 싣고, `verifyToken` 은 파트너 역할 세션에서만 복원(직원 토큰에 섞인 값은 폐기).
  - 활성화 게이트: `PARTNER_ROLE_ENABLE=1`(정확히 '1') — 기본 OFF 이며 OFF 면 파트너 계정은 **로그인·권한 판정 모두 거부**. 등록부(`lib/envMatrix`)·`docs/STAGING_OPERATIONS.md` 에 게이트로 등록, 어느 프로필에서도 '켜라'고 적지 않았다. `npm run auth:check` 는 `partner_admin` 계정의 `partnerId` 누락을 blocker, 스위치 ON 을 warning 으로 보고(계정·id 원문 미출력). 문서 `docs/AUTH_ROLLOUT.md` 2·4장, `docs/PARTNER_CHANNEL.md`.
  - 검증: `tests/partnerrole.test.mjs` 11케이스(OFF 기본·오타값 불활성·경로 게이트 결합·범위 판정 실패 → 빈 결과·토큰 왕복·로그인 라우트 소스 가드·문서/등록부 대조) · 전체 `node --test "tests/*.test.mjs"` 926/926.
  - 한계: 테넌트 조회 **화면·API 배선은 아직 없다**(조직 표 자체가 아직 운영 DB 에 없음) — `partnerScopeOf` 를 끼워 넣을 자리만 확정. 켜기 전에 배선을 마쳐야 하며 켜는 것은 **[승인 필요]**
- [x] **정산 리포트** — 파트너별 계약·이용 실적·수수료 산출 근거를 조회·내보내기. 수수료율은 설정값으로 분리(하드코딩 금지)
  - 근거: `lib/settlement.js`(순수 로직 · 무저장) + `GET /api/admin/settlement?month=YYYY-MM[&format=csv]`(admin 이중 게이트 · GET 전용).
    줄마다 **귀속 근거**(이력 id·기록일·담당 표시명·근거 문구)와 산식을 싣는다. 귀속은 `organizations.partner_id` 가 아니라
    `partner_attributions` 의 **정산월 말일 기준 최신 행**으로 판정(다음 달 정정은 소급하지 않음) · 이력 없는 고객사는 어느 파트너에도
    넣지 않고 `unattributed` 로 보고(근거 없는 정산 금지). 수수료율은 `PARTNER_COMMISSION_RATES`(JSON · 퍼센트 · `*` 기본율) 에서만 —
    코드에 율 숫자 없음(테스트 가드) · 미설정이면 0 이 아니라 `null`+`rate_missing`. 금액은 정수 연산(bp)·원 미만 half-up.
    CSV 는 `lib/export` 규약(BOM·수식 인젝션 방지) · 합계 행 없음. 개인정보는 화이트리스트로 차단. 등록부(`lib/envMatrix`)·
    `docs/STAGING_OPERATIONS.md` 갱신. 문서 `docs/PARTNER_SETTLEMENT.md`(산식·상태 코드는 테스트로 코드와 대조).
  - 검증: `tests/settlement.test.mjs` 22케이스(율 파싱 정상/실패 · half-up·부동소수 무오차 · 소급 금지 · 결정성 · PII 미유출 · CSV ·
    하드코딩/라우트 export/등록부 가드)
  - 한계(정직하게): **이용 실적(세션수·청구액)의 원천이 없다** — `visual_sessions` 는 고객사와 연결돼 있지 않고 과금 원장도 없어
    라이브 리포트의 모든 줄은 `amount_missing`(`usageSource:'none'`). 원장 연결·청구액 기준은 계약서 확정 후 **[승인 필요]**.
    운영 DB 에 `db/partner.sql` 미적용 → 라이브는 파트너 0 의 빈 리포트(오류 아님). 실수수료율 주입 **[승인 필요]**. 화면은 후속.
- [x] **2계층 확장 여지 확보** — 테넌트 조회 경로에 파트너 필터가 나중에 끼어들 수 있도록 쿼리 계층 정리. 지금 화이트라벨은 구현하지 않음
  - 근거: 여태 확보한 것은 **판정 함수**(`partnerScopeOf`·`scopeSql`)뿐이었고 실제 조회는 라우트마다 손으로 SQL 을
    적는 구조였다(정산 라우트의 `sql\`select … from organizations\``). 이 구조의 결함은 하나다 — **범위 필터를 빠뜨려도
    아무 일도 일어나지 않는다.** 빌드·테스트·화면 모두 멀쩡하고, 리셀러 전환으로 파트너 계정이 실제로 켜지는 순간
    한꺼번에 드러난다. 그래서 "끼워 넣을 수 있게" 가 아니라 **"범위를 말하지 않으면 질의가 만들어지지 않게"** 설계했다.
  - `lib/tenantQuery.js` — 테넌트 표 3종(`partners`·`organizations`·`partner_attributions`) 조회의 단일 지점.
    불변식 넷: (1) `scope` **필수 인자** — 빠뜨리면 전체가 아니라 빈 결과(`SCOPE_REQUIRED` + `where false`).
    실수의 기본값이 '전체 공개' 가 아니라 '아무것도 안 보임' 이다. (2) 표·컬럼·정렬키는 등록부 화이트리스트에서만 —
    모르는 표는 이름조차 질의에 넣지 않는다. (3) 값은 전부 `$1..` 바인딩(문자열 결합 경로 없음). (4) select 전용.
    범위 규칙은 표마다 다르다 — `organizations` 직접(`partner_id`), `partners` 자기 행, `partner_attributions` 는
    고객사를 거친 하위 질의.
  - `lib/auth.viewerScope(req)` — 요청자의 범위를 한 줄로. 비강제(데모) 모드에 신원이 없으면 `null`(전체 —
    그 모드는 인증 자체가 없어 범위 제한이 성립하지 않는다 · `guardWrite` 와 같은 계약), 강제 모드에 신원이 없으면
    빈 결과로 닫는다.
  - 이관: `/api/admin/settlement` 의 직접 조회 3건을 `selectTenantRows` 로 교체(컬럼·정렬·폴백 동일 → **동작 불변**).
    admin 게이트를 통과한 사람은 정의상 직원이지만 범위는 그래도 요청자에게서 받아 온다 — 게이트 구성이 바뀌어도
    조회가 알아서 좁아지도록.
  - 우회 금지: `app/**`·`lib/**` 전 소스를 스캔해 테넌트 표를 직접 조회하는 파일이 있으면 실패한다(예외는 사유 필수 ·
    유령·낡은 예외도 실패). 등록부 ↔ `db/partner.sql` 양방향 대조로 표·컬럼이 늘거나 줄면 등록부 갱신을 강제한다.
  - 검증: `tests/tenantquery.test.mjs` 21케이스(범위 6·화이트리스트 5·실행 헬퍼 3·우회 스캔 4·스키마 대조 3) ·
    전체 `node --test "tests/*.test.mjs"` **969/969 통과** · coverage 게이트 로직 61/61 · env/auth/backup/retention CLI 이상 없음.
  - 한계(정직하게): 이 계층을 쓰는 라우트는 **아직 정산 리포트 하나뿐**이다(테넌트 표를 읽는 유일한 라우트).
    `visual_sessions` 등 운영 데이터는 고객사와 연결돼 있지 않아 범위 대상이 아니며, 연결되는 시점에 등록부 한 줄을
    더하는 것이 남은 일이다. 화이트라벨·파트너 명의 계약(리셀러)은 여전히 **미구현**이고, `PARTNER_ROLE_ENABLE` 전환은
    **[승인 필요]** 그대로다. 우회 스캔은 정적 문자열 기준이라 동적으로 조립한 표 이름은 잡지 못한다.

> 원칙: 파트너 관련 기능도 **코드는 만들되 활성화는 승인**. 실제 정산·청구는 계약서 확정 후.

