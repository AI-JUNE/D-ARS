# D-ARS CPaaS / 콜봇 실연동 가이드

D-ARS는 **provider 무관** 연계 계층을 제공합니다. 키가 없으면 `mock`으로 동작해 **키 없이 E2E 테스트**가 가능하고, 키를 꽂으면 실연동됩니다.

## 흐름
인입콜(콜봇/CPaaS) → `POST /api/cpaas/voice` → 세션 생성 + 서명링크 → **고객에게 SMS 발송** → 고객이 `/visual?s=<token>` 열기 → 콜봇 이벤트 `POST /api/cpaas/events` → SSE(`/api/sessions/stream`)로 화면 실시간 갱신 → 고객 화면 액션 `POST /api/visual/action` → 콜봇 콜백.

## 지금 바로 테스트 (키 불필요)
```
GET https://d-ars.vercel.app/api/dev/simulate?phone=01012345678
```
→ 인입콜→세션→SMS(링크)→이벤트→액션 전 흐름 결과가 JSON으로 반환됩니다. (mock: SMS/콜백은 서버 로그 출력)

## 실연동 환경변수 (Vercel > Settings > Environment Variables)
| 변수 | 설명 |
|---|---|
| `CPAAS_PROVIDER` | `mock`(기본) 또는 `http` |
| `CPAAS_SECRET` | 고객 링크 서명 시크릿(랜덤 32자 이상) |
| `CPAAS_WEBHOOK_SECRET` | 인입 웹훅 헤더 `x-webhook-secret` 검증(설정 시 필수) |
| `SMS_GATEWAY_URL` | http provider의 SMS 발송 엔드포인트(솔라피/알리고/사내 게이트웨이) |
| `SMS_DAILY_MAX` | 하루 문자 발송 상한(한국 날짜, 기본 100). 넘으면 보내지 않고 `ivr`(`sms.reason=daily_limit`). 0 이면 전부 막음. 서버 메모리로 세므로 서버별, 재시작 전까지의 수다 |
| `CALLBOT_CALLBACK_URL` | 화면 액션을 콜봇/CTI로 되돌릴 콜백 URL |
| `CPAAS_API_KEY` | 위 아웃바운드 호출 Bearer 토큰(선택) |
| `PUBLIC_BASE_URL` | 고객에게 보낼 링크 베이스(기본 d-ars.vercel.app) |

## 콜봇/통신사 연결 절차
1. 콜봇/CPaaS의 **인입콜 웹훅**을 `https://d-ars.vercel.app/api/cpaas/voice` 로 지정, 헤더 `x-webhook-secret` 설정.
2. 콜봇의 **STT/시나리오 이벤트**를 `POST /api/cpaas/events` 로 전송(sessionId·node·step). `/api/cpaas/events` 도 x-webhook-secret 헤더 필요(v1.1 보안 보강). `/api/cpaas/voice` 는 같은 callId 재호출 시 중복 SMS를 보내지 않음(멱등).
   - `type` 은 `stt`·`tts`·`node`(진행), `end`(완료)만 상태를 바꾼다. 다른 값은 상태를 그대로 둔다. 이미 완료·이탈인 통화는 늦게 온 신호로 바뀌지 않는다(응답에 `ignored`). 없는 sessionId 는 404, DB 오류는 503(다시 보내면 된다), 본문이 객체가 아니면 400.
3. D-ARS의 **화면 액션**을 받을 콜봇 콜백 URL을 `CALLBOT_CALLBACK_URL` 에 등록.
4. SMS는 `SMS_GATEWAY_URL`(국내: 솔라피/알리고). **발신번호 사전등록 필수(수일~2주)**.
5. Twilio 테스트콜: 번호 Voice 웹훅(POST)에 위 URL 지정.

## 편집한 시나리오를 고객 화면에 보이기
- 시나리오 화면에서 「운영으로 바꾸기」를 누르고 「버전 저장」을 한다.
- 콜봇은 인입 웹훅의 `scenario` 값에 그 시나리오의 ID 나 이름을 보낸다. 이름이 같은 「운영」 시나리오가 둘 이상이면 ID 를 보낸다.
- 맞는 시나리오가 있으면 `/visual` 이 단계 라벨 목록을 보인다. 화면 런칭과 운영 시간 분기 단계는 보이지 않는다. 라벨은 고객이 읽는 글로 적는다.
- 맞는 것이 없으면(값을 보내지 않음, 「미운영」, 보일 단계 없음) 종전 6단계 화면이다. `scenario` 를 보내지 않으면 `복지 상담` 으로 저장되므로, 그 이름의 「운영」 시나리오가 있으면 그것이 보인다.
- 지금 단계 표시: 이벤트 `node` 값이 `SHOW_MENU`, `SHOW_CARD`, `REQUEST_DOC`, `RAG_ANSWER`, `CHANNEL_SWITCH`, `END` 중 하나이고 그 종류의 단계가 하나뿐일 때만 표시한다. 그 밖에는 목록만 보인다.
- 운영 시간 분기가 있어도 목록은 저장한 순서 그대로다(갈래를 따라가지 않는다).

## 운영 모드
- `DEMO_MODE=0` 이면 `/api/dev/simulate` 비활성(운영 보호).
