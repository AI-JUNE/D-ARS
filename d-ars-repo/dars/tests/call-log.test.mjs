// tests/call-log.test.mjs: 끝난 통화를 멀티모달 이력에 남기기(CALL_LOG=1). 기본은 꺼짐, 전화번호는 옮기지 않는다.
// 가짜 DB(neon fetchFunction 가로채기). 실제 DB 나 외부로는 아무것도 보내지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqlite, fakeDb, readSql } from './fakeSqlite.mjs';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
for (const k of ['CALL_LOG', 'AUTH_ENFORCE', 'INGEST_KEY', 'CPAAS_WEBHOOK_SECRET']) delete process.env[k];
await import('./aliasloader.mjs');

const PHONE = '010-1234-5678';
const CALL_ID = 'CA-01012345678';
const sessions = new Map();
const scenarios = [{ id: 'SC-1', name: '반품 문의' }];
const history = new Map();
const seen = [];
let historyError = false;

const TYPE = { step: 23, n: 23, started_at: 1184, ended_at: 1184 };
const answer = (rows) => {
  const keys = rows[0] ? Object.keys(rows[0]) : [];
  return new Response(JSON.stringify({
    command: 'SELECT', rowCount: rows.length, rowAsArray: false,
    fields: keys.map((name) => ({ name, dataTypeID: TYPE[name] || 25 })),
    rows: rows.map((r) => keys.map((k) => (r[k] == null ? null : String(r[k])))),
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const { neonConfig } = await import('@neondatabase/serverless');
neonConfig.fetchFunction = async (_url, init) => {
  const { query: q, params: p } = JSON.parse(init.body);
  seen.push({ q, p });
  if (/update visual_sessions set\s+node/.test(q)) {
    const [node, step, status, id] = p;
    const s = sessions.get(id);
    if (!s) return answer([]);
    if (!['완료', '이탈'].includes(s.status)) Object.assign(s, { node: node ?? s.node, step: step ?? s.step, status: status ?? s.status });
    return answer([{ status: s.status, node: s.node, step: s.step }]);
  }
  if (/insert into visual_sessions/.test(q)) {
    const [id, call_id, phone, scenario, step, node, , status, ended_at] = p;
    const old = sessions.get(id);
    const s = old ? { ...old, status, ended_at } : { id, call_id, phone, scenario, step, node, status, started_at: '2027-01-02 01:00:00.5+00', ended_at };
    sessions.set(id, s);
    return answer([{ id, phone: s.phone, scenario: s.scenario, step: s.step, node: s.node, status: s.status }]);
  }
  if (/select id, scenario, node, status, started_at, ended_at from visual_sessions/.test(q)) {
    const s = sessions.get(p[0]);
    return answer(s ? [{ id: s.id, scenario: s.scenario, node: s.node, status: s.status, started_at: s.started_at, ended_at: s.ended_at ?? null }] : []);
  }
  if (/select id, name from scenarios/.test(q)) return answer(scenarios.filter((s) => s.id === p[0] || s.name === p[0]));
  if (/insert into multimodal_log/.test(q)) {
    if (historyError) throw new TypeError('fetch failed');
    const [id, ts, scenario, node, result] = p;
    if (!history.has(id)) history.set(id, { id, ts, scenario, node, result });
    return answer([]);
  }
  if (/count\(\*\)::int as n from multimodal_log\s+where/.test(q)) return answer([{ n: 0 }]);
  return answer([]);
};

const events = await import('../app/api/cpaas/events/route.js');
const ingest = await import('../app/api/sessions/route.js');
const { callRecord, callLogOn } = await import('../lib/callLog.js');

let ip = 0;
const post = (handler, body) => handler(new Request('http://x/api', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.77.0.${++ip}` }, body: JSON.stringify(body),
}));
const live = (id, extra = {}) => sessions.set(id, {
  id, phone: PHONE, call_id: CALL_ID, scenario: 'SC-1', step: 1, node: 'SHOW_CARD', status: '진행', started_at: '2027-01-02 01:00:00.5+00', ...extra,
});
const end = async (id, extra = {}) => {
  const r = await post(events.POST, { sessionId: id, type: 'end', ...extra });
  assert.equal(r.status, 200);
  return r.json();
};

test('1. 스위치가 없거나 1 이 아니면 꺼짐: 통화가 끝나도 조회와 저장이 늘지 않는다', async () => {
  assert.equal(callLogOn({}), false);
  assert.equal(callLogOn({ CALL_LOG: 'true' }), false);
  live('VS-off'); seen.length = 0;
  await end('VS-off');
  await post(ingest.POST, { id: 'VS-off2', event: 'complete', phone: PHONE });
  assert.equal(history.size, 0);
  assert.equal(seen.some((s) => /multimodal_log|from scenarios/.test(s.q)), false);
});

test('2. 켜면 통화 끝 신호에 한 줄: 시각, 시나리오 이름, 단계, 결과만 남고 번호는 없다', async () => {
  process.env.CALL_LOG = '1';
  live('VS-1'); history.clear(); seen.length = 0;
  await end('VS-1');
  const [row] = [...history.values()];
  assert.deepEqual(Object.keys(row), ['id', 'ts', 'scenario', 'node', 'result']);
  assert.deepEqual([row.scenario, row.node, row.result, row.ts], ['반품 문의', 'SHOW_CARD', '완료', null]);
  assert.match(row.id, /^MM-[0-9a-f]{24}$/);
  const insert = seen.find((s) => /insert into multimodal_log/.test(s.q));
  assert.doesNotMatch(insert.q, /phone|duration|service|channel/);
  assert.doesNotMatch(JSON.stringify(insert.p), /1234|VS-1|CA-/);
});

test('3. 같은 통화의 신호가 다시 와도 한 줄, 진행 중 신호는 남기지 않는다', async () => {
  history.clear(); live('VS-2');
  await post(events.POST, { sessionId: 'VS-2', type: 'node', node: 'SHOW_MENU' });
  assert.equal(history.size, 0);
  await end('VS-2'); await end('VS-2');
  await post(events.POST, { sessionId: 'VS-2', type: 'stt' });
  assert.equal(history.size, 1);
});

test('4. 콜봇이 보낸 글자를 그대로 옮기지 않는다: 저장되지 않은 시나리오와 코드가 아닌 단계는 비움', async () => {
  history.clear();
  live('VS-3', { scenario: '홍길동 010-1234-5678', node: 'P01012345678' });
  await end('VS-3');
  const [row] = [...history.values()];
  assert.deepEqual([row.scenario, row.node, row.result], [null, null, '완료']);
});

test('5. 결과: 수집 API 의 이탈은 이탈, 상담사 전환 단계에서 끝난 통화는 상담원 전환', async () => {
  history.clear();
  await post(ingest.POST, { id: 'VS-4', event: 'drop', scenario: '반품 문의', node: 'SHOW_MENU', phone: PHONE });
  live('VS-5', { node: 'CHANNEL_SWITCH' });
  await end('VS-5');
  assert.deepEqual([...history.values()].map((r) => [r.scenario, r.node, r.result]),
    [['반품 문의', 'SHOW_MENU', '이탈'], ['반품 문의', 'CHANNEL_SWITCH', '상담원 전환']]);
  assert.equal(callRecord({ id: 'a', status: '진행' }), null);
});

test('6. 이력 저장이 실패해도 통화 신호 응답은 그대로다', async () => {
  history.clear(); live('VS-6'); historyError = true;
  const d = await end('VS-6');
  assert.equal(d.applied.status, '완료');
  assert.equal(history.size, 0);
  historyError = false;
});

test('7. 켠 설치는 이력이 비어 있어도 견본 48건과 견본 통계를 보이지 않고, 끄면 종전 그대로', async () => {
  const list = await import('../app/api/multimodal/route.js');
  const stats = await import('../app/api/stats/route.js');
  const get = async (route, path) => (await route.GET(new Request('http://x' + path, { headers: { 'x-forwarded-for': `10.78.0.${++ip}` } }))).json();
  assert.deepEqual(await get(list, '/api/multimodal'), []);
  assert.equal((await get(list, '/api/multimodal?agg=1')).total, 0);
  const on = await get(stats, '/api/stats');
  assert.deepEqual([on.daily, on.services, on.nodes], [[], [], []]);
  delete process.env.CALL_LOG;
  assert.equal((await get(list, '/api/multimodal')).length, 48);
  assert.equal((await get(list, '/api/multimodal?agg=1')).total, 48);
  assert.ok((await get(stats, '/api/stats')).daily.length > 0);
});

test('8. 이력에 쓰는 세 문장이 실제 표(db/schema.sql)의 칸과 맞고, 같은 번호는 한 줄', { skip: sqlite ? false : '이 Node 에는 node:sqlite 가 없음' }, async () => {
  const f = fakeDb();
  for (const s of readSql('schema.sql').replace(/--[^\n]*/g, '').split(/;\s*\n/)) if (s.trim()) await f.query(s.trim());
  const run = (q, p) => f.db.prepare(q.replace(/\$(\d+)/g, '?$1').replace(/::timestamptz/g, '').replace(/now\(\)/g, 'current_timestamp'))
    .all(...p.map((v) => v ?? null));
  const texts = [/from visual_sessions where id/, /from scenarios/, /insert into multimodal_log/].map((re) => seen.find((s) => re.test(s.q)));
  texts.slice(0, 2).forEach((s) => run(s.q, s.p));
  run(texts[2].q, ['MM-x', null, '반품 문의', 'SHOW_CARD', '완료']);
  run(texts[2].q, ['MM-x', null, null, null, '이탈']);
  const rows = f.db.prepare('select * from multimodal_log').all();
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].phone, rows[0].duration, rows[0].result, !!rows[0].ts], [null, 0, '완료', true]);
});
