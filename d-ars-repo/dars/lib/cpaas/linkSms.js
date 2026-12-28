// lib/cpaas/linkSms.js — 인입 통화의 화면 링크 문자를 통화마다 한 번만, 결과를 기억해 보낸다(D38)
//
// 고친 결함: `/api/cpaas/voice` 는 같은 callId 로 다시 불리면(콜봇 재시도) 세션이 이미 있다는 것만 보고
// 「문자는 다시 보내지 않고 sms.ok:true, mode:visual」 이라고 답했다. 첫 발송이 실패했어도 그랬다 —
// 공급자 500 → 1차 응답은 ivr(맞음), 공급자가 살아난 뒤 콜봇이 다시 부르면 visual 이 되어 콜봇은
// 「화면으로도 함께 안내해 드립니다」라고 말하고 손님은 받지 못한 링크를 기다렸다.
// 또 DB 가 오류일 때는 세션이 있는지 몰라 같은 통화 3번에 문자 3통이 나갔다.
//
// 그래서 세션 번호마다 발송 결과(보내는 중, 보냄, 실패)를 이 서버의 기억에 남긴다.
//   · 앞서 보냄        → 다시 보내지 않고 visual(종전 멱등 그대로, 문자 1통)
//   · 앞서 실패        → 다시 보낸다. 성공이면 visual, 실패면 ivr
//   · 보내는 중(동시)  → 그 발송을 기다려 같은 결과를 쓴다(문자를 겹쳐 보내지 않음)
//   · 기억 없음 + 세션은 이미 있음 → 앞선 결과를 모른다. 다시 보내지 않고 ivr(reason unconfirmed)
//   · 기억 없음 + 새 세션(또는 DB 없음·오류) → 보낸다
//
// 한계(DB 구조를 바꾸지 않았기 때문): 기억은 서버 한 대의 메모리라 서버가 여러 대이거나 재시작되면
// 앞선 결과를 모른다. 그때는 위 「기억 없음」 규칙대로 visual 이라고 하지 않는다(안전 쪽). DB 오류 중의
// 중복 발송도 같은 서버 안에서만 막는다.

// 링크 유효 시간은 15분(signLink 기본값). 기억은 그 두 배까지만 둔다 — 그 뒤 재시도는 링크가 이미 끝났다.
export const LINK_SMS_TTL_MS = 30 * 60000;
export const LINK_SMS_MAX_ENTRIES = 5000;
export const SKIPPED_RESULT = Object.freeze({ ok: true, skipped: true, reason: 'idempotent: 기존 세션 재사용' });

/**
 * 할 일 판정(순수 함수).
 *   hasMobile  — 문자를 받을 휴대폰 번호가 있는가
 *   isExisting — DB 가 이 세션이 이미 있다고 했는가(DB 없음·오류면 false)
 *   prior      — 이 서버의 기억 { state: 'pending'|'sent'|'failed' } 또는 undefined
 * 반환: 'send' | 'reuse' | 'wait' | 'unconfirmed'
 */
export function planLinkSms({ hasMobile, isExisting, prior } = {}) {
  if (!hasMobile) return 'send';                      // sendSms 가 요청 없이 no_mobile 을 돌려준다(D27, ivr)
  const st = prior && typeof prior === 'object' ? prior.state : undefined;
  if (st === 'sent') return 'reuse';
  if (st === 'pending') return 'wait';
  if (st === 'failed') return 'send';
  return isExisting === true ? 'unconfirmed' : 'send';
}

/** 세션 번호 → 발송 결과 기억. 시간이 지나면 잊고, 너무 많아지면 오래된 것부터 지운다. */
export function createLinkSmsLedger({ now = () => Date.now(), ttlMs = LINK_SMS_TTL_MS, max = LINK_SMS_MAX_ENTRIES } = {}) {
  const m = new Map();
  return {
    get(id) {
      const e = m.get(id);
      if (!e) return undefined;
      if (e.state !== 'pending' && now() - e.at > ttlMs) { m.delete(id); return undefined; }
      return e;
    },
    set(id, entry) {
      m.delete(id);                                   // 넣은 순서 = 오래된 순서를 지키려고 다시 넣는다
      m.set(id, { ...entry, at: now() });
      while (m.size > max) m.delete(m.keys().next().value);
    },
    get size() { return m.size; },
  };
}

/**
 * 판정대로 보내거나 건너뛰고 sendSms 와 같은 모양의 결과를 돌려준다(절대 throw 하지 않음).
 *   send — () => Promise<{ ok, ... }> (lib/cpaas.sendSms 를 감싼 것)
 */
export async function sendLinkSmsOnce(ledger, { id, hasMobile, isExisting, send, provider } = {}) {
  const prior = ledger.get(id);
  const plan = planLinkSms({ hasMobile, isExisting, prior });
  if (plan === 'reuse') return { ...SKIPPED_RESULT };
  if (plan === 'wait') {
    const r = await prior.promise;
    return r && r.ok === true ? { ...SKIPPED_RESULT } : { ...(r || { ok: false, provider, reason: 'network' }) };
  }
  if (plan === 'unconfirmed') return { ok: false, provider, reason: 'unconfirmed' };
  if (!hasMobile) return safeSend(send, provider);
  const promise = safeSend(send, provider);
  ledger.set(id, { state: 'pending', promise });
  const r = await promise;
  ledger.set(id, { state: r && r.ok === true ? 'sent' : 'failed' });
  return r;
}

async function safeSend(send, provider) {
  try {
    const r = await send();
    return r && typeof r === 'object' ? r : { ok: false, provider, reason: 'network' };
  } catch {
    return { ok: false, provider, reason: 'network' };
  }
}

// 서버(프로세스) 하나에 하나. 개발 서버가 모듈을 다시 읽어도 기억을 잃지 않게 globalThis 에 둔다.
const KEY = '__darsLinkSmsLedger';
export const linkSmsLedger = globalThis[KEY] || (globalThis[KEY] = createLinkSmsLedger());
