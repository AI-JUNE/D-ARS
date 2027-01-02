import { hasDB, sql, safe, load, dbUnavailable } from '@/lib/db';
import { demoSessions } from '@/lib/demo';
import { guardIngest } from '@/lib/auth';
import { parseListParams, likeParam, filterRows, sliceRows, listResponse } from '@/lib/paginate';
import { sessionAggRows, foldSessionGroups } from '@/lib/sessionsAgg';
import { parseSortParams, orderBySql, sortRowsBy } from '@/lib/sortParams';
import { SESSION_SORTS } from '@/lib/listSorts';
import { invalidJson, serverError } from '@/lib/apiError';
import { consume, ipKey } from '@/lib/apiLimits';
import { logEndedCall } from '@/lib/callLog';
export const dynamic = 'force-dynamic';

// 검색 대상: 세션ID·시나리오·노드. 전화번호(마스킹 PII)는 서버 검색 대상에서 제외.
const SESSION_SEARCH_FIELDS = ['id', 'scenario', 'node'];

// 서버 사이드 정렬 화이트리스트는 lib/listSorts.js(SESSION_SORTS) — 사용자는 키 이름만 보낼 수 있다(SQL 인젝션 무관).

// 진행 세션 조회(보드/실시간 폴백). SSE 스트림(/api/sessions/stream)이 push하는 스냅샷과 동일 스키마.
// limit/offset/q/meta 지원. 파라미터 없으면 기존과 동일(진행 세션 20건 배열).
// agg=1 : 현재 조건(검색어) **전체**에 대한 집계만 반환 → 화면 KPI가 "로드된 행"이 아니라
//         서버 총계를 쓰므로 "더 보기" 페이징에도 수치가 왜곡되지 않는다.
export async function GET(req) {
  // 읽기 과다요청 완화(정책: lib/apiLimits.read — 사무실 공유 IP 를 감안한 넉넉한 한도).
  // CDN 캐시를 우회하는 스크래핑만 걸리도록 정상 폴링 대비 수십 배로 잡았다.
  const overRead = consume('read', ipKey(req));
  if (overRead) return overRead;
  const rawUrl = req?.url || 'http://local/api/sessions';
  const p = parseListParams(rawUrl, { limit: 20 });
  const like = likeParam(p.q);

  const aggFlag = new URL(rawUrl, 'http://local').searchParams.get('agg');
  if (aggFlag === '1' || aggFlag === 'true') {
    const g = await load(async () => {
      const rows = like
        ? await sql`select step, node, count(*)::int as n, coalesce(sum(elapsed),0)::int as el
                    from visual_sessions
                    where status='진행' and (id ilike ${like} or scenario ilike ${like} or node ilike ${like})
                    group by step, node`
        : await sql`select step, node, count(*)::int as n, coalesce(sum(elapsed),0)::int as el
                    from visual_sessions where status='진행' group by step, node`;
      return rows || [];
    });
    if (!g.ok) return dbUnavailable(); // D13: DB 오류를 견본 세션 6건으로 덮지 않는다
    const groups = g.value;
    // D14: DB 가 있으면 진행 세션 0건은 조건이 없어도 0 이다(견본 6건으로 바꾸지 않는다).
    if (groups) return aggResponse(foldSessionGroups(groups));
    const demo = filterRows(demoSessions(6), p.q, SESSION_SEARCH_FIELDS);
    return aggResponse(sessionAggRows(demo));
  }

  const sort = parseSortParams(rawUrl, SESSION_SORTS);
  const order = orderBySql(sort, SESSION_SORTS, 'id asc');

  const q = await load(async () => {
    let rows;
    if (order) {
      // 정렬 지정 시에만 함수 호출 형태(sql(text, params)) — 태그드 템플릿은 컬럼명을 바인딩할 수 없다.
      // ORDER BY 조각은 화이트리스트에서 나온 서버 상수이고, 값은 여전히 $1.. 바인딩이다.
      const where = like
        ? `where status='진행' and (id ilike $1 or scenario ilike $1 or node ilike $1)`
        : `where status='진행'`;
      const args = like ? [like, p.limit, p.offset] : [p.limit, p.offset];
      const n = like ? 2 : 1;
      rows = await sql(
        `select id,phone,scenario,step,node,elapsed,status from visual_sessions ${where}
         order by ${order} limit $${n} offset $${n + 1}`,
        args
      );
    } else {
      rows = like
        ? await sql`select id,phone,scenario,step,node,elapsed,status from visual_sessions
                    where status='진행' and (id ilike ${like} or scenario ilike ${like} or node ilike ${like})
                    order by started_at desc limit ${p.limit} offset ${p.offset}`
        : await sql`select id,phone,scenario,step,node,elapsed,status from visual_sessions
                    where status='진행' order by started_at desc limit ${p.limit} offset ${p.offset}`;
    }
    const cnt = like
      ? await sql`select count(*)::int as n from visual_sessions
                  where status='진행' and (id ilike ${like} or scenario ilike ${like} or node ilike ${like})`
      : await sql`select count(*)::int as n from visual_sessions where status='진행'`;
    return { rows: rows || [], total: cnt?.[0]?.n ?? (rows?.length || 0) };
  });
  if (!q.ok) return dbUnavailable();
  const hit = q.value;
  // D14: 진행 세션은 지금 이 순간의 실제 상태라 0건이면 0건이다(견본 6건 폴백은 DB 가 없는 체험 상태만).
  if (hit) return listResponse(hit.rows, hit.total, p, 3);
  const all = sortRowsBy(filterRows(demoSessions(6), p.q, SESSION_SEARCH_FIELDS), sort, SESSION_SORTS);
  return listResponse(sliceRows(all, p), all.length, p, 3);
}

function aggResponse(agg) {
  return Response.json(agg, { headers: { 'Cache-Control': 'no-store' } });
}

// 콜봇 이벤트 → Neon 세션 write API.
// body: { event:'launch'|'progress'|'complete'|'drop', id?, callId?, phone?, scenario?, node?, step?, elapsed? }
// 되돌리기 어려운 변경 아님(삭제·스키마 파괴 없음). visual_sessions에 upsert만 수행.
const NODE_BY_STEP = ['VISUAL_LAUNCH', 'SHOW_CARD', 'SHOW_MENU', 'REQUEST_DOC', 'END'];
function maskPhone(p) {
  if (!p) return null;
  const d = String(p).replace(/[^0-9]/g, '');
  return d.length >= 8 ? d.slice(0, 3) + '-****-' + d.slice(-4) : p;
}
export async function POST(req) {
  // 과다요청 완화(정책: lib/apiLimits.ingest). 키 검증 **이전에** 검사해 INGEST_KEY 브루트포스도 함께 막는다.
  const over = consume('ingest', ipKey(req));
  if (over) return over;
  // 머신 수집 가드: 강제 모드 + INGEST_KEY 설정 시에만 실제 검사(그 외 통과 → 라이브 무붕괴).
  const denied = await guardIngest(req, 'operator');
  if (denied) return denied;
  let body;
  try { body = await req.json(); } catch { return invalidJson(); }
  // 다시 봄(D34): 본문 null·배열·글자는 500(속성 읽기 예외)이 아니라 400.
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalidJson('body must be an object');
  const event = String(body.event || 'progress');
  const id = body.id || body.callId || 'VS-' + Date.now().toString(36).toUpperCase();
  const callId = body.callId || null;
  const phone = maskPhone(body.phone);
  const scenario = body.scenario || null;
  // 이벤트별 파생값
  let step = Number.isInteger(body.step) ? body.step : null;
  let status = '진행';
  let ended = false;
  if (event === 'launch') { step = step ?? 0; status = '진행'; }
  else if (event === 'complete') { step = 4; status = '완료'; ended = true; }
  else if (event === 'drop') { status = '이탈'; ended = true; }
  else { step = step ?? 0; status = '진행'; } // progress
  const node = body.node || (step != null ? NODE_BY_STEP[Math.min(step, 4)] : null);
  const elapsed = Number.isFinite(body.elapsed) ? Math.max(0, Math.floor(body.elapsed)) : 0;

  if (!hasDB) {
    // DB 미설정 시: 화면이 멈추지 않도록 정규화된 세션 객체만 에코(데모 폴백).
    return Response.json({ ok: true, mode: 'demo-fallback', session: { id, phone, scenario, step: step ?? 0, node, elapsed, status } });
  }
  const saved = await safe(async () => {
    const rows = await sql`
      insert into visual_sessions (id, call_id, phone, scenario, step, node, elapsed, status, started_at, ended_at)
      values (${id}, ${callId}, ${phone}, ${scenario}, ${step ?? 0}, ${node}, ${elapsed}, ${status}, now(), ${ended ? new Date().toISOString() : null})
      on conflict (id) do update set
        call_id  = coalesce(excluded.call_id, visual_sessions.call_id),
        phone    = coalesce(excluded.phone, visual_sessions.phone),
        scenario = coalesce(excluded.scenario, visual_sessions.scenario),
        step     = greatest(excluded.step, visual_sessions.step),
        node     = case when visual_sessions.status in ('완료', '이탈') then visual_sessions.node
                        else coalesce(excluded.node, visual_sessions.node) end,
        elapsed  = greatest(excluded.elapsed, visual_sessions.elapsed),
        -- 다시 봄(D34): 이미 끝난 통화(완료·이탈)는 늦게 온 launch·progress 로 「진행」이 되지 않는다
        status   = case when visual_sessions.status in ('완료', '이탈') then visual_sessions.status
                        else excluded.status end,
        ended_at = coalesce(excluded.ended_at, visual_sessions.ended_at)
      returning id, phone, scenario, step, node, elapsed, status`;
    return rows?.[0];
  }, null);
  if (!saved) return serverError('write failed', { mode: 'db-error' });
  if (ended) await logEndedCall(saved.id);   // 끝난 통화의 이력(CALL_LOG=1 일 때만)
  return Response.json({ ok: true, mode: 'db', session: saved });
}
