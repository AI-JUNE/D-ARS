// 고객 화면 액션 콜백 — 고객이 화면에서 누른 것을 콜봇/CTI로 되돌림
// body: { token|sessionId, action:'select_menu'|'request_doc'|'to_agent'|'send_sms', value? }
import { verifyLink, notifyCallbot } from '@/lib/cpaas';
import { invalidJson, unauthorized, gone, badRequest } from '@/lib/apiError';
import { consume, ipKey } from '@/lib/apiLimits';
import { decideRelay, fallbackEnvelope } from '@/lib/ivrFallback';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  let b = {}; try { b = await req.json(); } catch { return invalidJson(); }
  if (!b || typeof b !== 'object') return badRequest('token 필요');
  // 세션 번호만으로는 받지 않는다 — 번호를 알아도 남의 세션을 조작할 수 없게 서명 토큰만 인정한다.
  if (typeof b.token !== 'string' || !b.token) return badRequest('token 필요');
  const v = verifyLink(b.token);
  // 위조 토큰은 IP 단위(브루트포스 방어) · 유효 토큰은 아래에서 세션 단위로 제한.
  if (!v) return consume('tokenFail', ipKey(req)) || unauthorized('invalid token');
  if (v.expired) return gone();
  const sessionId = v.sessionId;
  // 콜봇으로 릴레이되는 쓰기 경로 → 세션 단위 제한(사람 손 조작 속도 대비 충분).
  const over = consume('visualAction', sessionId);
  if (over) return over;
  // 고객 브라우저가 보낸 값이 그대로 콜봇/CTI 로 넘어가므로 허용한 동작만 통과시키고 값 길이를 자른다.
  const action = typeof b.action === 'string' ? b.action : '';
  if (!['select_menu', 'request_doc', 'to_agent', 'send_sms'].includes(action)) return badRequest('unsupported action');
  const value = b.value == null ? null : String(b.value).replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 200);
  const relay = await notifyCallbot({ sessionId, action, value, at: new Date().toISOString() });
  // 릴레이 실패(재시도 소진)는 성공으로 위장하지 않는다 — fallback.mode:'ivr'(RELAY_FAILED) 로 화면이
  // "말씀으로 계속 진행" 을 안내할 수 있게 한다(lib/ivrFallback 계약).
  return Response.json({ ok: true, sessionId, action, relayed: relay, ...fallbackEnvelope(decideRelay(relay)) });
}
