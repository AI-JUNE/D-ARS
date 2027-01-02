// 이벤트 릴레이 — 콜봇/CPaaS가 STT·TTS·시나리오 노드 이벤트를 push
// body: { sessionId, type:'stt'|'tts'|'node'|'end', node?, step?, text? }
// visual_sessions에 진행 상태를 update → 기존 SSE(/api/sessions/stream)가 화면에 반영
// 보안(v1.1): voice와 동일하게 x-webhook-secret 검증 → 가짜 이벤트 주입 차단
// D34: 끝난 통화(완료·이탈)는 늦게 온 신호로 「진행」으로 되살리지 않는다(저장된 값으로 SQL 이 한 번에 판정).
//      모르는 종류는 상태를 바꾸지 않음. DB 오류는 503, 없는 번호는 404, 본문 null·배열은 400.
//      DB 가 없는 체험 상태는 종전처럼 ok:true.
import { sql, hasDB, safe, attempt, dbUnavailable } from '@/lib/db';
import { verifyWebhook } from '@/lib/cpaas';
import { parseEvent } from '@/lib/cpaas/events';
import { logEndedCall } from '@/lib/callLog';
import { unauthorized, invalidJson, badRequest, notFound } from '@/lib/apiError';
import { consume, ipKey } from '@/lib/apiLimits';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// 과다요청/플러딩 완화. 한도는 lib/apiLimits 의 정책표(cpaasEvents)에 있다 — 라우트에 숫자를 두지 않는다.
// 시크릿 브루트포스도 함께 완화하기 위해 verifyWebhook **이전에** 검사한다.
export async function POST(req) {
  const over = consume('cpaasEvents', ipKey(req));
  if (over) return over;
  if (!verifyWebhook(req)) return unauthorized();
  let b; try { b = await req.json(); } catch { return invalidJson(); }
  const ev = parseEvent(b);
  if (!ev.ok) return badRequest(ev.error);
  const { sessionId, node, step, status, gen } = ev;
  if (!hasDB) return Response.json({ ok: true, sessionId, applied: { node, step, status, gen } });

  // 경과(초)는 신호를 받을 때마다 시작 시각부터 잰다(12-31: 콜봇이 값을 보내지 않아 관리자 화면이 늘 00:00 이었다).
  // 끝난 통화는 그대로 두고, 신호가 끊긴 세션의 시간은 더 늘리지 않는다.
  const r = await attempt(() => sql`update visual_sessions set
    node   = case when status in ('완료', '이탈') then node   else coalesce(${node}, node) end,
    step   = case when status in ('완료', '이탈') then step   else coalesce(${step}, step) end,
    status = case when status in ('완료', '이탈') then status else coalesce(${status}, status) end,
    elapsed = case when status in ('완료', '이탈') then elapsed else greatest(elapsed, floor(extract(epoch from now() - started_at))::int) end
    where id = ${sessionId}
    returning status, node, step`);
  if (!r.ok) return dbUnavailable();
  const row = Array.isArray(r.value) ? r.value[0] : null;
  if (!row) return notFound('session not found', { code: 'SESSION_NOT_FOUND' });
  if (gen) await safe(() => sql`update visual_sessions set gen = ${gen} where id = ${sessionId}`, null);
  // 끝난 시각을 남긴다(종전: 콜봇 종료 신호로 끝난 통화는 ended_at 이 비었다). 처음 끝난 시각은 바꾸지 않는다.
  if (status === '완료') await safe(() => sql`update visual_sessions set ended_at = coalesce(ended_at, now()) where id = ${sessionId} and status = '완료'`, null);
  if (status === '완료') await logEndedCall(sessionId);   // 끝난 통화의 이력(CALL_LOG=1 일 때만)
  const ended = status !== row.status;   // 보낸 상태가 반영되지 않음(이미 끝난 통화) 또는 모르는 종류
  return Response.json({
    ok: true, sessionId,
    applied: { node: row.node ?? null, step: row.step ?? null, status: row.status ?? null, gen },
    ...(ended && status ? { ignored: 'session ended' } : {}),
    ...(!ev.known ? { ignored: 'unknown type' } : {}),
  });
}
