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
let mode = 'error';      // 'error' | 'empty' | 'row' | 'dup'(같은 번호, Postgres 23505)
let queue = [];          // 차례로 쓸 모드(비면 mode)
let calls = 0;
const sentIds = [];      // 만들기 요청에 실린 번호(자동 번호 다시 만들기 확인용)
const ROW = { id: 'SC-1', name: '배송 문의', type: '인바운드', status: '운영', version: 3, nodes: [], node: 'SHOW_DOCS', step: 2, scenario: 'SC-1' };
neonConfig.fetchFunction = async (_url, init) => {
  calls++;
  const m = queue.length ? queue.shift() : mode;
  try { const q = JSON.parse(init?.body || '{}'); if (/^insert/i.test(q.query || '')) sentIds.push(q.params?.[0]); } catch {}
  if (m === 'error') throw new TypeError('fetch failed');
  if (m === 'dup') return new Response(JSON.stringify({ message: 'duplicate key value violates unique constraint', code: '23505' }),
    { status: 400, headers: { 'content-type': 'application/json' } });
  // neon 은 글자 배열(raw text, array mode)로 받아 열 형식 번호로 되돌린다: 23=int4, 114=json, 25=text
  const TYPE = { version: 23, step: 23, nodes: 114 };
  const keys = Object.keys(ROW);
  const fields = keys.map((name) => ({ name, dataTypeID: TYPE[name] || 25 }));
  const rows = m === 'row' ? [keys.map((k) => (typeof ROW[k] === 'object' ? JSON.stringify(ROW[k]) : String(ROW[k])))] : [];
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

// ── 다시 봄(12-28 밤): 같은 종류의 빈틈(삭제, 문서 만들기)과 번호 겹침 ──
const docsList = await import('../app/api/docs/route.js');
const { httpMessage } = await import('../lib/fetchJson.js');
const del = (url) => new Request(url, { method: 'DELETE' });

test('8. 시나리오 삭제도 DB 오류면 ok:true 가 아니라 503, 이미 없는 번호는 종전처럼 ok', async () => {
  queue = []; mode = 'error';
  const r = await one.DELETE(del('http://x/api/scenarios/SC-1'), { params: { id: 'SC-1' } });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).ok, false);
  mode = 'empty';
  const ok = await one.DELETE(del('http://x/api/scenarios/SC-NONE'), { params: { id: 'SC-NONE' } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).ok, true);
});

test('9. 문서 만들기: DB 오류면 가짜 행과 201 이 아니라 503, 정상이면 201', async () => {
  queue = []; mode = 'error';
  const r = await docsList.POST(post('http://x/api/docs', { biz: '반품 교환', name: '새 서류' }));
  assert.equal(r.status, 503);
  const d = await r.json();
  assert.equal(d.ok, false);
  assert.equal(d.id, undefined, '만든 것처럼 번호를 돌려주지 않는다');
  mode = 'row';
  assert.equal((await docsList.POST(post('http://x/api/docs', { name: '새 서류' }))).status, 201);
});

test('10. 사용자가 준 번호가 이미 있으면 409(다시 해도 같으니 503 아님), 다시 넣지 않는다', async () => {
  for (const [route, url] of [[list, 'http://x/api/scenarios'], [docsList, 'http://x/api/docs']]) {
    queue = []; mode = 'dup'; sentIds.length = 0;
    const r = await route.POST(post(url, { id: 'SAME-1', name: '이름' }));
    assert.equal(r.status, 409, url);
    const d = await r.json();
    assert.equal(d.code, 'DUPLICATE_ID');
    assert.doesNotMatch(JSON.stringify(d), /unique constraint/, '내부 상세를 싣지 않는다');
    assert.deepEqual(sentIds, ['SAME-1'], '한 번만 넣어 본다');
  }
  assert.match(httpMessage(409), /이미 있습니다/);
});

test('11. 자동 번호가 겹치면 새 번호로 다시 넣어 만들고, 세 번 모두 겹치면 409', async () => {
  for (const [route, url, prefix] of [[list, 'http://x/api/scenarios', 'SC-'], [docsList, 'http://x/api/docs', 'D']]) {
    queue = ['dup']; mode = 'row'; sentIds.length = 0;
    const ok = await route.POST(post(url, { name: '이름' }));
    assert.equal(ok.status, 201, url);
    assert.equal(sentIds.length, 2);
    assert.notEqual(sentIds[0], sentIds[1], '두 번째는 다른 번호');
    assert.ok(sentIds.every((x) => x.startsWith(prefix)));
    queue = []; mode = 'dup'; sentIds.length = 0;
    const no = await route.POST(post(url, { name: '이름' }));
    assert.equal(no.status, 409);
    assert.equal(sentIds.length, 3, '끝없이 되풀이하지 않는다');
    // 겹침 다음 DB 오류는 409 가 아니라 503
    queue = ['dup', 'error']; mode = 'row';
    assert.equal((await route.POST(post(url, { name: '이름' }))).status, 503);
  }
});

test('12. 발송 기록 저장도 DB 오류면 가짜 「발송완료」 행이 아니라 503, 정상이면 201', async () => {
  const ums = await import('../app/api/ums/route.js');
  queue = []; mode = 'error';
  const r = await ums.POST(post('http://x/api/ums', { service: '영수증 발급', doc: '거래 영수증' }));
  assert.equal(r.status, 503);
  const d = await r.json();
  assert.equal(d.ok, false);
  assert.equal(d.status, undefined, '발송완료를 돌려주지 않는다');
  mode = 'row';
  assert.equal((await ums.POST(post('http://x/api/ums', { service: '영수증 발급' }))).status, 201);
});

test('7. 시험이 가짜 DB 에만 요청했다', () => {
  assert.ok(calls > 0);
});
