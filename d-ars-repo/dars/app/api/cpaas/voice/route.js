// 인입 콜 웹훅 — CPaaS/콜봇이 전화 인입 시 호출
// body(프로바이더별 필드 표준화): { from|From|phone|caller, callId|CallSid, scenario? }
// 멱등성(v1.1): 같은 callId 재호출 시 기존 세션 재사용 + 중복 SMS 미발송(콜봇 재시도 대비)
import { signLink, sendSms, verifyWebhook, baseUrl, maskPhone, sessionIdFor, smsMobile, PROVIDER } from '@/lib/cpaas';
import { parseInboundBody, pickCaller, pickCallId } from '@/lib/cpaas/inbound';
import { sql, safe } from '@/lib/db';
import { unauthorized, fail } from '@/lib/apiError';
import { consume, ipKey } from '@/lib/apiLimits';
import { decideInbound, decideEngineError, fallbackEnvelope } from '@/lib/ivrFallback';
import { sendLinkSmsOnce, linkSmsLedger } from '@/lib/cpaas/linkSms';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 인입콜 웹훅 남용 완화(SMS 발송 남용·시크릿 브루트포스 방어). 한도는 lib/apiLimits(cpaasVoice).
// verifyWebhook **이전에** 검사해 인증 실패 요청도 카운트한다.
//
// 장애 폴백 계약(lib/ivrFallback): 응답에는 `fallback.mode` 가 항상 실린다.
//   - SMS 실패 → 200 + mode:'ivr'(SMS_FAILED)  : 엔진은 살아 있고 세션은 만들었으나 고객이 링크를 못 받음
//   - 처리 중 예외 → 503 + mode:'ivr'(ENGINE_ERROR): 콜봇은 화면 없이 음성 IVR 로 계속
//   콜봇은 2xx + mode:'visual' 일 때만 "화면을 보세요" 안내를 한다.
export async function POST(req) {
  const over = consume('cpaasVoice', ipKey(req));
  if (over) return over;
  if (!verifyWebhook(req)) return unauthorized();
  try {
    return await handleInbound(req);
  } catch (e) {
    // 오류 원문은 로그로만. 응답에는 고정 코드·문구만(콜봇이 그대로 읽어도 안전).
    console.error('[cpaas:voice] engine error:', e?.message);
    return fail('engine error', 503, fallbackEnvelope(decideEngineError()));
  }
}

async function handleInbound(req) {
  // D27: JSON 과 폼 본문(From=%2B8210…&CallSid=…) 둘 다 읽는다. 기본 번호는 두지 않는다 —
  // 휴대폰 번호가 아니면(없음·anonymous·유선·1588) 문자를 보내지 않고 음성 IVR(SMS_FAILED)로 돌린다.
  let raw = ''; try { raw = await req.text(); } catch {}
  const b = parseInboundBody(raw, req.headers.get('content-type'));
  const from = pickCaller(b);
  const to = smsMobile(from);
  const callId = pickCallId(b) || ('C' + Date.now());
  const scenario = b.scenario || '복지 상담';
  const gen = ['senior', 'youth', 'family'].includes(b.gen) ? b.gen : null;   // 회선 고정 세대 톤
  const id = sessionIdFor(callId);

  // 세션 생성 — 이미 있으면 do nothing. returning으로 신규 여부 판별(멱등).
  // DB 없으면(데모/mock) inserted=null → 신규로 간주하고 SMS 발송(mock이라 과금 없음).
  const inserted = await safe(() => sql`insert into visual_sessions (id, phone, scenario, step, node, status)
    values (${id}, ${maskPhone(from)}, ${scenario}, 0, 'VISUAL_LAUNCH', '진행')
    on conflict (id) do nothing returning id`, null);
  const isExisting = Array.isArray(inserted) ? inserted.length === 0 : false;

  // 세대 저장은 기다리지 않고 문자 발송과 함께 진행한다(D38 다시 봄). 종전에는 이것을 기다린 뒤에야
  // 「보내는 중」을 기록해, 같은 통화의 동시 재시도가 그 사이에 판정하면 문자는 나갔는데 ivr(unconfirmed)라고 답했다.
  // insert 다음부터 기록까지 await 가 없어야 한다. safe 는 throw 하지 않는다. 링크에는 gen 이 실려 있다.
  const genSaved = gen ? safe(() => sql`update visual_sessions set gen = ${gen} where id = ${id}`, null) : null;
  const token = signLink(id);
  const link = `${baseUrl()}/visual?s=${token}${gen ? `&gen=${gen}` : ''}`;

  // 콜봇 재시도: 앞서 보낸 것이 확인되면 다시 보내지 않고(중복 문자·과금 방지) visual.
  // D38: 앞선 발송이 실패했으면 다시 보내고, 결과를 모르면 visual 이라고 하지 않는다(lib/cpaas/linkSms).
  // 번호가 없으면 재시도여도 링크가 나간 적이 없으므로 skipped(visual)가 아니다 —
  // sendSms 가 휴대폰 번호가 아니면 요청 없이 no_mobile 을 돌려준다(→ ivr, SMS_FAILED).
  const sms = await sendLinkSmsOnce(linkSmsLedger, {
    id, hasMobile: !!to, isExisting, provider: PROVIDER,
    send: () => sendSms(to || from, `[복지 보이는 ARS] 상담 화면을 열어주세요 (15분 유효): ${link}`),
  });
  if (genSaved) await genSaved;   // 답하기 전에 세대 저장을 마친다(화면 첫 조회가 서버 값을 읽게)

  return Response.json({ ok: true, provider: PROVIDER, sessionId: id, callId, idempotent: isExisting, link, sms, ...fallbackEnvelope(decideInbound({ sms })) });
}
export async function GET() {
  return Response.json({ ok: true, hint: 'POST 로 인입콜 이벤트를 보내세요. 테스트는 /api/dev/simulate' });
}
