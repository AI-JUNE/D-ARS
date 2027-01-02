// 고객 화면 상태 조회(공개, 서명토큰 스코프) — /visual 이 폴링해 콜봇 node 이벤트를 실시간 반영
// GET /api/visual/state?s=<서명토큰>  → { ok, sessionId, node, step, status, scenario, gen }
// 통화의 scenario 가 「운영」 시나리오의 ID 나 이름이면 flow:{ steps:[{label}], current } 를 더 싣는다.
// 맞는 것이 없으면 응답 꼴은 그대로다. 시나리오 조회가 실패하면 flowStale:true(화면은 앞서 받은 단계를 유지).
import { verifyLink } from '@/lib/cpaas';
import { hasDB, sql, safe, attempt, dbUnavailable } from '@/lib/db';
import { buildFlow, FLOW_STATUS } from '@/lib/visualFlow';
import { unauthorized, gone } from '@/lib/apiError';
import { consume, ipKey } from '@/lib/apiLimits';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const u = new URL(req.url);
  const token = u.searchParams.get('s');
  const v = token ? verifyLink(token) : null;
  // 토큰이 없거나 위조면 IP 단위로 빡빡하게 제한 — 서명토큰 브루트포스만 겨냥한다.
  // (정상 사용자는 이 경로를 타지 않으므로 CGNAT 공유 IP 라도 무고한 차단이 없다.)
  if (!v) return consume('tokenFail', ipKey(req)) || unauthorized('invalid token');
  if (v.expired) return gone();
  // 토큰이 유효한 요청은 **세션 단위**로 제한한다. 한 세션의 과다요청이 같은 IP 를 쓰는
  // 다른 이용자에게 전이되지 않는다. 화면 폴링 주기(2.5초)의 5배 여유.
  const over = consume('visualState', v.sessionId);
  if (over) return over;
  // D9: DB 가 설정된 채 조회가 실패하면 ok:true 로 덮지 않고 503 → 화면이 연속 실패를 세어
  // 「전화 음성 안내로 계속」을 띄운다. DB 가 없는 체험 상태는 지금처럼 빈 상태로 ok:true.
  let rows = null;
  if (hasDB) {
    const q = await attempt(() => sql`select node, step, status, scenario from visual_sessions where id = ${v.sessionId}`);
    if (!q.ok) return dbUnavailable();
    rows = q.value;
  }
  const r = Array.isArray(rows) && rows[0] ? rows[0] : null;
  // gen 컬럼은 분리 조회(미마이그레이션 시에도 node 조회가 깨지지 않도록)
  const g = await safe(() => sql`select gen from visual_sessions where id = ${v.sessionId}`, null);
  const gen = Array.isArray(g) && g[0] ? g[0].gen ?? null : null;
  // 조회 열쇠는 세션에 저장된 값뿐이다. 요청에서 시나리오를 고를 수 없어 다른 시나리오를 훑지 못한다.
  // 고객사 한 곳에 설치 한 벌이라(docs/INSTALL_HANDOVER.md) 표에 고객사 구분 칸은 없다.
  let flow = null; let flowStale = false;
  if (r?.scenario) {
    const f = await attempt(() => sql`select id, name, status, nodes from scenarios
      where status = ${FLOW_STATUS} and (id = ${r.scenario} or name = ${r.scenario})
      order by (id = ${r.scenario}) desc, id limit 3`);
    if (f.ok) flow = buildFlow(f.value, r.scenario, r.node); else flowStale = true;
  }
  return Response.json({
    ok: true, sessionId: v.sessionId,
    node: r?.node ?? null, step: r?.step ?? null, status: r?.status ?? null, scenario: r?.scenario ?? null, gen,
    ...(flow ? { flow } : {}), ...(flowStale ? { flowStale: true } : {}),
  });
}
