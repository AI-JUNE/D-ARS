// tests/sessions-ingest-ended.test.mjs — D34 다시 봄: 통화 기록 수집(/api/sessions POST)도 끝난 통화를 되살리지 않기
// 가짜 DB: neon 의 fetchFunction 을 바꿔 visual_sessions 한 줄을 흉내 낸다(실제 DB·외부 호출 없음).
// 가짜 DB 는 upsert 인자(id, call_id, phone, scenario, step, node, elapsed, status, ended_at)를 받아
// SQL 의 case 식과 같은 규칙으로 줄을 바꾼다. SQL 글자에 규칙이 실렸는지는 따로 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
delete process.env.INGEST_KEY;
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
const store = new Map();
let lastQuery = '';
const FIELDS = [['id', 25], ['phone', 25], ['scenario', 25], ['step', 23], ['node', 25], ['elapsed', 23], ['status', 25]];
neonConfig.fetchFunction = async (_url, init) => {
  const q = JSON.parse(init?.body || '{}');
  lastQuery = q.query;
  let rows = [];
  if (/insert into visual_sessions/i.test(q.query)) {
    const [id, , phone, scenario, step, node, elapsed, status] = q.params;
    const cur = store.get(id);
    if (!cur) store.set(id, { id, phone, scenario, step: Number(step), node, elapsed: Number(elapsed), status });
    else {
      const ended = ['완료', '이탈'].includes(cur.status);
      cur.step = Math.max(Number(step), cur.step);
      cur.elapsed = Math.max(Number(elapsed), cur.elapsed);
      if (!ended) { if (node !== null) cur.node = node; cur.status = status; }
    }
    const s = store.get(id);
    rows = [FIELDS.map(([k]) => (s[k] === null || s[k] === undefined ? null : String(s[k])))];
  }
  return new Response(JSON.stringify({ command: 'INSERT', rowCount: rows.length, rows, fields: FIELDS.map(([name, dataTypeID]) => ({ name, dataTypeID })), rowAsArray: false }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { POST } = await import('../app/api/sessions/route.js');
let ipN = 0;
const send = (body, raw) => POST(new Request('http://x/api/sessions', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.35.0.${++ipN % 250}` },
  body: raw ?? JSON.stringify(body),
}));

test('1. complete 뒤 늦은 progress·launch 가 와도 완료 유지, 노드도 그대로', async () => {
  await send({ id: 'VS-1', event: 'launch' });
  let d = await (await send({ id: 'VS-1', event: 'complete' })).json();
  assert.equal(d.session.status, '완료');
  for (const event of ['progress', 'launch', 'typo']) {
    d = await (await send({ id: 'VS-1', event, node: 'LATE', step: 2 })).json();
    assert.equal(d.session.status, '완료', event);
    assert.equal(d.session.node, 'END', event);
  }
});

test('2. drop(이탈) 뒤 progress 도 이탈 유지', async () => {
  await send({ id: 'VS-2', event: 'drop' });
  const d = await (await send({ id: 'VS-2', event: 'progress', step: 1 })).json();
  assert.equal(d.session.status, '이탈');
});

test('3. 진행 중 통화는 종전처럼 단계가 오르고 완료로 끝남', async () => {
  let d = await (await send({ id: 'VS-3', event: 'progress', step: 2 })).json();
  assert.deepEqual([d.session.status, d.session.step], ['진행', 2]);
  d = await (await send({ id: 'VS-3', event: 'complete' })).json();
  assert.deepEqual([d.session.status, d.session.step], ['완료', 4]);
});

test('4. 본문 null·배열·글자는 500 이 아니라 400', async () => {
  for (const raw of ['null', '[]', '"x"', '{bad']) assert.equal((await send(null, raw)).status, 400, raw);
});

test('5. SQL 에 끝난 통화 판정이 실림', async () => {
  await send({ id: 'VS-5', event: 'progress' });
  assert.match(lastQuery, /status\s+= case when visual_sessions\.status in \('완료', '이탈'\) then visual_sessions\.status/);
  assert.doesNotMatch(lastQuery, /status\s+= excluded\.status,/);
});
