# 고객 서버 설치와 인계 순서

대상: 보이는 ARS 를 고객사 서버에 설치하고 넘기는 담당자.
비밀번호와 키는 담당자가 고객 서버에 직접 넣는다. 문서, 코드, 커밋, 대화창에는 남기지 않는다.

## 1. 원칙

- **고객사 한 곳에 설치 한 벌.** 설치 폴더, 데이터베이스, 서명 키를 고객사마다 따로 둔다.
  업무 자료 표(시나리오, 서류, 세션, 발송 이력, 일별 집계)에는 고객사 구분 칸이 없어, 한 설치본을
  두 곳이 함께 쓰면 서로의 자료가 보인다.
- **서명 키를 비워 두지 않는다.** 비워 두면 저장소에 공개된 기본값을 쓰므로, 로그인과 고객 화면 링크를
  누구나 만들 수 있고 다른 설치본의 것도 통한다.
- 실제 문자 발송, 통화 연동, 결제는 이 순서에 들어 있지 않다. 켜기 전에 따로 확인을 받는다.

## 2. 준비물

| 항목 | 내용 |
|---|---|
| 실행 환경 | Node 20.6 이상, npm, git |
| 데이터베이스 | Neon 방식 Postgres. 이 앱의 접속 부품은 Neon 전용이라 서버에 직접 설치한 일반 Postgres 에는 붙지 않는다 |
| SQL 도구 | `psql`, `pg_dump` (파일 백업과 되살리기를 할 때. 표 만들기에는 필요 없다) |
| 주소와 인증서 | HTTPS 로 여는 주소. 로그인 쿠키는 HTTPS(또는 그 서버의 localhost)에서만 저장된다 |
| 앞단(리버스 프록시) | `X-Forwarded-For` 를 덮어써 넘기고, `/api/` 응답은 저장(캐시)하지 않는다 |

데이터베이스를 고객 서버 안에 두어야 하는 곳에는 지금 구조로 설치할 수 없다.

## 3. 설치

### 3-1. 소스와 부품

```bash
git clone <저장소 주소> dars-<고객 약칭>
cd dars-<고객 약칭>/d-ars-repo/dars
git checkout <설치할 커밋>
npm ci
npm test
```

시험이 하나라도 실패하면 멈춘다. 설치한 커밋 번호를 인계서에 적는다.

### 3-2. 데이터베이스 표

3-3 의 환경값 파일을 만든 뒤에 실행한다.

```bash
node --env-file=.env.production.local scripts/db-setup.mjs --install
```

`--install` 을 빼면 견본 자료(`db/seed.sql`)가 고객 자료에 섞이므로 빼지 않는다.

### 3-3. 환경값

앱 폴더의 `.env.production.local` 에 담당자가 직접 넣는다. 이 파일은 git 에 올라가지 않는다.

| 이름 | 값 |
|---|---|
| `DATABASE_URL` | 이 고객사 전용 데이터베이스 주소 |
| `AUTH_ENFORCE` | `1` |
| `AUTH_USERS` | 계정 목록(JSON). 형식은 `docs/AUTH_ROLLOUT.md` 4장, 비밀번호는 12자 이상 |
| `AUTH_SECRET` | 새로 만든 무작위 32자 이상 |
| `RBAC_SESSION_SECRET` | 새로 만든 무작위 32자 이상(위와 다른 값) |
| `EUM_TOKEN_SECRET` | 새로 만든 무작위 32자 이상(위와 다른 값) |
| `CPAAS_SECRET` | 새로 만든 무작위 32자 이상(고객 화면 링크 서명) |
| `CPAAS_WEBHOOK_SECRET` | 새로 만든 무작위 값(통화 연동 신호 확인) |
| `INGEST_KEY` | 새로 만든 무작위 값(세션 수집 확인) |
| `AUDIT_DB` | `1` |
| `DEMO_MODE` | `0` (시뮬레이터 닫기) |
| `PUBLIC_BASE_URL` | 이 설치본의 HTTPS 주소(고객에게 보내는 링크의 앞부분) |

무작위 값은 값마다 한 번씩 `openssl rand -base64 48` 로 만든다.

`DARS_AICC_LIVE`, `PARTNER_ROLE_ENABLE`, `RETENTION_ENABLE`, `RATE_LIMIT_DISABLED` 는 넣지 않는다.

`CALL_LOG=1` 은 통화 이력을 남기기로 고객사 확인을 받은 설치에만 넣는다(기본 꺼짐). 끝난 통화의 시각,
시나리오 이름, 마지막 단계, 결과만 이력 표에 남고 전화번호와 통화 번호는 남기지 않는다.

### 3-4. 설정 점검

```bash
node --env-file=.env.production.local scripts/env-check.mjs --profile=production
node --env-file=.env.production.local scripts/auth-check.mjs
```

차단 0건이어야 다음으로 간다. 두 점검은 값을 화면에 내지 않는다.

### 3-5. 빌드와 시작

```bash
npm run build
npx next start -p 3300
```

포트는 서버 사정에 맞게 바꾼다. 서버가 다시 켜질 때 자동으로 시작하도록 서비스로 등록한다.

## 4. 설치 확인

| 번호 | 확인 | 기대 결과 |
|---|---|---|
| 1 | `GET /api/health` | 200, `db` 가 `connected` |
| 2 | 로그인 없이 `/dashboard` 열기 | `/login` 으로 이동 |
| 3 | 로그인 없이 `GET /api/scenarios` | 401 |
| 4 | 저장소의 견본 계정으로 로그인 | 거부 |
| 5 | 발급한 계정으로 로그인 | 운영 현황 화면 |
| 6 | `GET /api/dev/simulate` | 403 |
| 7 | 비밀 헤더 없이 `POST /api/cpaas/voice` | 401 |
| 8 | 시나리오를 하나 저장하고 앱을 껐다 켠 뒤 다시 열기 | 저장한 내용이 남아 있음 |

하나라도 다르면 주소를 고객에게 넘기지 않는다.

## 5. 인계

1. 주소, 설치한 커밋 번호, 설치 날짜.
2. 계정은 사람마다 하나씩 만들고 비밀번호는 본인에게 직접 전한다.
3. 환경값 파일의 보관 위치와 담당자. 데이터베이스 백업에는 환경값이 들어가지 않는다.
4. 백업과 되살리기: `RUNBOOK.md`. 인계 전에 운영이 아닌 곳에 한 번 되살려 보고 `docs/restore-rehearsal.json` 에 적는다.
5. 되돌리기: 앞서 설치한 커밋으로 `git checkout` 한 뒤 `npm ci`, `npm run build`, 다시 시작.
6. 첫 화면(`/`)은 제품 소개 화면이다. 고객사 담당자에게는 `/login` 주소를 안내한다.

## 6. 지금 되지 않는 것

- 한 설치본에서 고객사를 나눠 보는 기능.
- 서버 안 일반 Postgres 사용.
- 로그인 시도 제한과 중복 방지 기록은 서버 메모리에 있어, 서버를 여러 대로 늘리면 대마다 따로 센다.
