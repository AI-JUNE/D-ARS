// tests/db-failure.test.mjs — D9: 저장과 조회 실패를 성공처럼 보이지 않기
// 가짜 DB: DATABASE_URL 에 닿지 않는 주소를 넣고 globalThis.fetch 를 가로채 neon HTTP 응답을 흉내 낸다.
// 실제 DB 나 외부로는 아무것도 보내지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
process.env.CPAAS_PROVIDER = 'mock';
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
let mode = 'error';      // 'error' | 'empty' | 'row'
let calls = 0;
const ROW = { id: 'SC-1', name: '배송 문의', type: '인바운드', status: '운영', version: 3, nodes: [], node: 'SHOW_DOCS', step: 2, scenario: 'SC-1' };
neonConfig.fetchFunction = async () => {
  calls++;
  if (mode === 'error') throw new TypeError('fetch failed');
  // neon 은 글자 배열(raw text, array mode)로 받아 열 형식 번호로 되돌린다: 23=int4, 114=json, 25=text
  const TYPE = { version: 23, step: 23, nodes: 114 };
  const keys = Object.keys(ROW);
  const fields = keys.map((name) => ({ name, dataTypeID: TYPE[name] || 25 }));
  const rows = mode === 'row' ? [keys.map((k) => (typeof ROW[k] === 'object' ? JSON.stringify(ROW[k]) : String(ROW[k])))] : [];
  return new Response(JSON.stringify({ command: 'SELECT', rowCount: rows.length, rows, fields, rowAsArray: false }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const one = await import('../app/api/scenarios/[id]/route.js');
const list = await import('../app/api/scenarios/route.js');
const docs = await import('../app/api/docs/[id]/route.js');
const state = await import('../app/api/visual/state/route.js');
const { signLink } = await import('../lib/cpaas/index.js');
const { pollInitial, pollNext, SCREEN_LOST_AFTER } = await import('../lib/ivrFallback.js');

const put = (url, body) => new Request(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const post = (url, body) => new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
let ipN = 0;
const getState = (token) => new Request(`http://x/api/visual/state?s=${encodeURIComponent(token)}`, { headers: { 'x-forwarded-for': `10.9.0.${++ipN}` } });

test('1. 시나리오 저장 중 DB 오류면 updated:true 가 아니라 503', async () => {
  mode = 'error';
  const r = await one.PUT(put('http://x/api/scenarios/SC-1', { name: '새 이름', nodes: [] }), { params: { id: 'SC-1' } });
  assert.equal(r.status, 503);
  const d = await r.json();
  assert.equal(d.ok, false);
  assert.equal(d.updated, undefined);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(JSON.stringify(d), /db\.invalid|fetch failed/, '내부 상세를 싣지 않는다');
});

test('2. 없는 시나리오 번호를 저장하면 404, 있으면 저장된 행을 돌려준다', async () => {
  mode = 'empty';
  const r = await one.PUT(put('http://x/api/scenarios/SC-NONE', { name: 'x' }), { params: { id: 'SC-NONE' } });
  assert.equal(r.status, 404);
  mode = 'row';
  const ok = await one.PUT(put('http://x/api/scenarios/SC-1', { name: '배송 문의' }), { params: { id: 'SC-1' } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).version, 3);
});

test('3. 시나리오 만들기 중 DB 오류면 201 이 아니라 503', async () => {
  mode = 'error';
  const r = await list.POST(post('http://x/api/scenarios', { name: '새 시나리오' }));
  assert.equal(r.status, 503);
  assert.equal((await r.json()).ok, false);
  mode = 'row';
  const ok = await list.POST(post('http://x/api/scenarios', { name: '배송 문의' }));
  assert.equal(ok.status, 201);
});

test('4. 문서 사용 여부 저장도 DB 오류 503, 없는 번호 404, 깨진 본문은 여전히 400', async () => {
  mode = 'error';
  assert.equal((await docs.PUT(put('http://x/api/docs/D-1', { in_use: true }), { params: { id: 'D-1' } })).status, 503);
  mode = 'empty';
  assert.equal((await docs.PUT(put('http://x/api/docs/D-0', { in_use: true }), { params: { id: 'D-0' } })).status, 404);
  const bad = new Request('http://x/api/docs/D-1', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal((await docs.PUT(bad, { params: { id: 'D-1' } })).status, 400);
});

test('5. 고객 화면 상태 조회: DB 오류면 503, 정상이면 노드를 돌려준다', async () => {
  mode = 'error';
  const r = await state.GET(getState(signLink('VS-D9-ERR')));
  assert.equal(r.status, 503);
  assert.equal((await r.json()).ok, false);
  mode = 'row';
  const ok = await state.GET(getState(signLink('VS-D9-OK')));
  assert.equal(ok.status, 200);
  const d = await ok.json();
  assert.equal(d.ok, true);
  assert.equal(d.node, 'SHOW_DOCS');
});

test('6. 상태 조회가 거듭 503 이면 화면 판정이 끊김(음성 안내로 계속)으로 넘어간다', async () => {
  mode = 'error';
  let h = pollInitial();
  for (let i = 0; i < SCREEN_LOST_AFTER; i++) {
    const r = await state.GET(getState(signLink('VS-D9-LOST')));
    h = pollNext(h, r.ok);
  }
  assert.equal(h.lost, true);
  mode = 'row';
  const r = await state.GET(getState(signLink('VS-D9-LOST')));
  assert.equal(pollNext(h, r.ok).lost, false, '다시 되면 바로 회복');
});

test('7. 시험이 가짜 DB 에만 요청했다', () => {
  assert.ok(calls > 0);
});
