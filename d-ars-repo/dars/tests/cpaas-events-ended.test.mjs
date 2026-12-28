// tests/cpaas-events-ended.test.mjs — D34: 끝난 통화가 늦게 온 신호로 「진행」으로 되살아나지 않기
// 가짜 DB: neon 의 fetchFunction 을 바꿔 세션 한 줄을 흉내 낸다(실제 DB·외부 호출 없음).
// 가짜 DB 는 라우트가 보낸 인자(node, step, status, id)를 받아 SQL 의 case 식과 같은 규칙으로 줄을 바꾼다.
// SQL 글자에 그 규칙이 실렸는지는 따로 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
delete process.env.CPAAS_WEBHOOK_SECRET;
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
let mode = 'ok';                 // 'ok' | 'error'
const store = new Map();         // id → { status, node, step }
const queries = [];
neonConfig.fetchFunction = async (_url, init) => {
  if (mode === 'error') throw new TypeError('fetch failed');
  const q = JSON.parse(init?.body || '{}');
  queries.push(q);
  let rows = [];
  if (/^update visual_sessions set\s+node/i.test(q.query.trim())) {
    const [node, step, status, id] = q.params;
    const cur = store.get(id);
    if (cur) {
      if (!['완료', '이탈'].includes(cur.status)) {
        if (node !== null) cur.node = node;
        if (step !== null) cur.step = Number(step);
        if (status !== null) cur.status = status;
      }
      rows = [[cur.status, cur.node, cur.step === null ? null : String(cur.step)]];
    }
  }
  const fields = [{ name: 'status', dataTypeID: 25 }, { name: 'node', dataTypeID: 25 }, { name: 'step', dataTypeID: 23 }];
  return new Response(JSON.stringify({ command: 'UPDATE', rowCount: rows.length, rows, fields, rowAsArray: false }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { POST } = await import('../app/api/cpaas/events/route.js');
const { parseEvent, statusForType } = await import('../lib/cpaas/events.js');

let ipN = 0;
const send = (body, raw) => POST(new Request('http://x/api/cpaas/events', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.34.0.${++ipN % 250}` },
  body: raw ?? JSON.stringify(body),
}));
const seed = (id, status = '진행') => store.set(id, { status, node: 'VISUAL_LAUNCH', step: 0 });

test('1. end 로 끝난 통화에 늦은 stt·node·오타 종류가 와도 완료 유지(재현 입력)', async () => {
  mode = 'ok'; seed('S-1');
  let r = await send({ sessionId: 'S-1', type: 'end' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).applied.status, '완료');
  for (const type of ['stt', 'tts', 'node', 'nod', 'END', undefined]) {
    r = await send({ sessionId: 'S-1', type, node: 'LATE', step: 9 });
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.equal(d.applied.status, '완료', `type=${type}`);
    assert.equal(store.get('S-1').status, '완료');
    assert.equal(store.get('S-1').node, 'VISUAL_LAUNCH', '끝난 통화의 노드·단계도 그대로');
    assert.ok(d.ignored, '반영하지 않은 까닭을 돌려준다');
  }
  // 다시 end 가 와도 완료 그대로(성공)
  r = await send({ sessionId: 'S-1', type: 'end' });
  assert.equal((await r.json()).applied.status, '완료');
});

test('2. 이탈로 끝난 통화도 늦은 신호로 되살아나지 않음', async () => {
  seed('S-2', '이탈');
  const d = await (await send({ sessionId: 'S-2', type: 'stt' })).json();
  assert.equal(d.applied.status, '이탈');
  assert.equal(store.get('S-2').status, '이탈');
});

test('3. 진행 중 통화는 종전처럼 노드·단계를 바꾸고 end 면 완료', async () => {
  seed('S-3');
  let d = await (await send({ sessionId: 'S-3', type: 'node', node: 'SHOW_DOCS', step: 2 })).json();
  assert.deepEqual([d.applied.status, d.applied.node, d.applied.step], ['진행', 'SHOW_DOCS', 2]);
  assert.equal(d.ignored, undefined);
  d = await (await send({ sessionId: 'S-3', type: 'end' })).json();
  assert.equal(d.applied.status, '완료');
  assert.equal(store.get('S-3').node, 'SHOW_DOCS', 'end 에 노드가 없으면 앞 노드 유지');
});

test('4. 모르는 종류는 진행 중 통화의 상태를 바꾸지 않는다(노드는 반영)', async () => {
  seed('S-4', '대기');
  const d = await (await send({ sessionId: 'S-4', type: 'typo', node: 'N2' })).json();
  assert.equal(d.applied.status, '대기');
  assert.equal(d.applied.node, 'N2');
  assert.equal(d.ignored, 'unknown type');
});

test('5. DB 오류는 200 이 아니라 503(end 도), 내부 상세 없음', async () => {
  mode = 'error';
  for (const type of ['end', 'stt']) {
    const r = await send({ sessionId: 'S-3', type });
    assert.equal(r.status, 503);
    const d = await r.json();
    assert.equal(d.ok, false);
    assert.doesNotMatch(JSON.stringify(d), /db\.invalid|fetch failed/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
  mode = 'ok';
});

test('6. 없는 번호는 성공이 아니라 404', async () => {
  const r = await send({ sessionId: 'S-NONE', type: 'end' });
  assert.equal(r.status, 404);
  assert.equal((await r.json()).ok, false);
});

test('7. 본문 null·배열·글자·숫자는 400, 깨진 JSON 도 400, 번호 없음 400', async () => {
  for (const raw of ['null', '[]', '"x"', '3', '{bad']) {
    const r = await send(null, raw);
    assert.equal(r.status, 400, raw);
  }
  for (const body of [{}, { sessionId: '' }, { sessionId: '  ' }, { sessionId: {} }, { type: 'end' }]) {
    assert.equal((await send(body)).status, 400, JSON.stringify(body));
  }
});

test('8. 비밀값이 설정되면 틀린 값은 401(종전 그대로)', async () => {
  process.env.CPAAS_WEBHOOK_SECRET = 'sekret';
  try {
    seed('S-8');
    assert.equal((await send({ sessionId: 'S-8', type: 'end' })).status, 401);
    assert.equal(store.get('S-8').status, '진행');
  } finally { delete process.env.CPAAS_WEBHOOK_SECRET; }
});

test('9. 순수 함수: 종류별 상태, 본문 읽기', () => {
  assert.equal(statusForType('end'), '완료');
  for (const t of ['stt', 'tts', 'node']) assert.equal(statusForType(t), '진행');
  for (const t of ['END', 'nod', '', null, undefined, 1, {}]) assert.equal(statusForType(t), null);
  assert.deepEqual(parseEvent({ id: 'A', type: 'stt', step: 1, gen: 'senior' }),
    { ok: true, sessionId: 'A', node: null, step: 1, status: '진행', gen: 'senior', known: true });
  assert.equal(parseEvent({ sessionId: 'A', gen: 'kids' }).gen, null);
  assert.equal(parseEvent({ sessionId: 'A', step: '3' }).step, null);
  for (const b of [null, undefined, [], 'x', 3]) assert.equal(parseEvent(b).ok, false);
});

test('10. SQL 에 끝난 통화 판정이 실려 한 번에 저장한다', async () => {
  seed('S-10');
  queries.length = 0;
  await send({ sessionId: 'S-10', type: 'stt' });
  assert.equal(queries.length, 1);
  assert.match(queries[0].query, /status in \('완료', '이탈'\) then status/);
  assert.match(queries[0].query, /returning status/);
});
