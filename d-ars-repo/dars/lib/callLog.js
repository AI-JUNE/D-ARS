// lib/callLog.js: 끝난 통화를 멀티모달 이력(multimodal_log)에 남긴다. CALL_LOG=1 일 때만(기본 꺼짐).
//
// 남기는 것은 끝난 시각, 저장된 시나리오 이름, 마지막 단계 코드, 결과 네 가지다.
//  · 전화번호, 통화 번호, 세션 번호는 옮기지 않는다. 행 번호는 되돌릴 수 없는 값이고,
//    같은 통화의 신호가 다시 와도 같은 번호라 한 줄만 남는다.
//  · 콜봇이 보낸 글자를 그대로 옮기지 않는다. 시나리오는 저장된 시나리오의 ID 나 이름과 같을 때만,
//    단계는 영문 대문자 코드일 때만 남기고 아니면 비운다.
//  · 서비스, 채널, 소요 시간은 통화 한 건에서 알 수 없어 비운다(소요 칸은 표의 기본값 0).
import { createHash } from 'node:crypto';
import { hasDB, sql, attempt } from './db.js';
import { ENDED_STATUSES } from './cpaas/events.js';

export const callLogOn = (env = process.env) => env.CALL_LOG === '1';

// 숫자를 받지 않는다: 번호가 섞인 글자가 단계 칸에 남지 않게.
const NODE_CODE = /^[A-Z][A-Z_]{0,39}$/;
const HANDOFF_NODE = 'CHANNEL_SWITCH';

const iso = (v) => (v instanceof Date ? v.toISOString() : v == null ? null : String(v));

// 끝난 세션 한 줄과 후보 시나리오 → 남길 값. 끝나지 않은 통화면 null.
export function callRecord(session, scenarios = []) {
  if (!session || !ENDED_STATUSES.includes(session.status)) return null;
  const node = typeof session.node === 'string' && NODE_CODE.test(session.node) ? session.node : null;
  const key = typeof session.scenario === 'string' ? session.scenario : '';
  const list = key && Array.isArray(scenarios) ? scenarios : [];
  const hit = list.find((s) => s?.id === key) || list.find((s) => s?.name === key);
  return {
    id: 'MM-' + createHash('sha256').update(`${session.id}|${iso(session.started_at)}`).digest('hex').slice(0, 24),
    ts: iso(session.ended_at),
    scenario: hit?.name ?? null,
    node,
    result: session.status === '이탈' ? '이탈' : node === HANDOFF_NODE ? '상담원 전환' : '완료',
  };
}

async function write(db, sessionId) {
  const rows = await db`select id, scenario, node, status, started_at, ended_at from visual_sessions where id = ${sessionId}`;
  const s = rows?.[0];
  if (!s) return;
  const found = s.scenario
    ? await db`select id, name from scenarios where id = ${s.scenario} or name = ${s.scenario} order by (id = ${s.scenario}) desc, id limit 2`
    : [];
  const r = callRecord(s, found);
  if (!r) return;
  await db`insert into multimodal_log (id, ts, scenario, node, result)
    values (${r.id}, coalesce(${r.ts}::timestamptz, now()), ${r.scenario}, ${r.node}, ${r.result})
    on conflict (id) do nothing`;
}

// 콜봇 신호를 받는 라우트가 부른다. 남기지 못해도 통화 처리는 그대로 가야 하므로 던지지 않는다.
export async function logEndedCall(sessionId) {
  if (!hasDB || !callLogOn()) return;
  await attempt(() => write(sql, sessionId));
}
