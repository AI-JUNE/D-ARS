// tests/db-zero.test.mjs — D14: DB 가 정상인데 0건이면 0 으로 보인다(견본 수로 바꾸지 않는다)
// 가짜 DB: 닿지 않는 DATABASE_URL 과 neon fetchFunction 가로채기. 모든 조회가 0건(개수 조회는 n=0)을 돌려준다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
const seen = [];
neonConfig.fetchFunction = async (_url, init) => {
  let query = '';
  try { query = JSON.parse(init?.body || '{}').query || ''; } catch {}
  seen.push(query);
  const isCount = /count\(\*\)::int as n from/i.test(query) && !/group by/i.test(query);
  const body = isCount
    ? { command: 'SELECT', rowCount: 1, rows: [['0']], fields: [{ name: 'n', dataTypeID: 23 }], rowAsArray: false }
    : { command: 'SELECT', rowCount: 0, rows: [], fields: [], rowAsArray: false };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
};

let ipN = 0;
const get = (path) => new Request(`http://x${path}`, { headers: { 'x-forwarded-for': `10.15.0.${++ipN}` } });
const json = async (p) => { const r = await p; assert.equal(r.status, 200); return r.json(); };

const ums = await import('../app/api/ums/route.js');
const sessions = await import('../app/api/sessions/route.js');
const stream = await import('../app/api/sessions/stream/route.js');
const stats = await import('../app/api/stats/route.js');
const mm = await import('../app/api/multimodal/route.js');
const scenarios = await import('../app/api/scenarios/route.js');
const notifications = await import('../app/api/notifications/route.js');

test('발송 이력: 「실패」 조건의 0건은 0(견본 실패 건수가 아님)', async () => {
  const d = await json(ums.GET(get('/api/ums?status=실패&meta=1')));
  assert.equal(d.total, 0);
  assert.deepEqual(d.rows, []);
  const plain = await json(ums.GET(get('/api/ums?status=실패')));
  assert.deepEqual(plain, []);
});

test('진행 세션: 조건이 없어도 0건이면 0(목록, 집계, 스트림)', async () => {
  assert.deepEqual(await json(sessions.GET(get('/api/sessions'))), []);
  const m = await json(sessions.GET(get('/api/sessions?meta=1')));
  assert.equal(m.total, 0);
  const agg = await json(sessions.GET(get('/api/sessions?agg=1')));
  assert.equal(agg.total, 0);
  const r = await stream.GET(get('/api/sessions/stream'));
  assert.equal(r.status, 200);
  const reader = r.body.getReader();
  let text = '';
  while (!/event: sessions/.test(text)) {
    const { value, done } = await reader.read();
    if (done) break;
    text += new TextDecoder().decode(value);
  }
  await reader.cancel();
  assert.match(text, /event: sessions\ndata: \[\]\n/);
});

test('통계: 최근 7일 0건은 일별·서비스·노드 모두 빈 값(견본 일별 값이 아님)', async () => {
  const d = await json(stats.GET(get('/api/stats?days=7')));
  assert.deepEqual(d.daily, []);
  assert.deepEqual(d.services, []);
  assert.deepEqual(d.nodes, []);
  assert.equal(d.range.days, 7);
});

test('통계: 기간 없는 첫 조회에서 표가 통째로 비면 종전처럼 견본(라이브 데모 무붕괴)', async () => {
  const d = await json(stats.GET(get('/api/stats')));
  assert.ok(d.daily.length > 0);
});

test('멀티모달: 조건(채널·기간·검색어)의 0건은 집계와 목록 총계가 모두 0 으로 같다', async () => {
  for (const qs of ['channel=SMS', 'days=7', 'q=없는말']) {
    const agg = await json(mm.GET(get(`/api/multimodal?agg=1&${qs}`)));
    const list = await json(mm.GET(get(`/api/multimodal?meta=1&${qs}`)));
    assert.equal(agg.total, 0, `${qs} 집계`);
    assert.equal(list.total, 0, `${qs} 목록`);
  }
  // 조건 없는 첫 조회는 두 쪽 모두 견본으로 같은 총계
  const agg = await json(mm.GET(get('/api/multimodal?agg=1')));
  const list = await json(mm.GET(get('/api/multimodal?meta=1')));
  assert.equal(agg.total, list.total);
});

test('시나리오: 조건 없는 첫 조회의 빈 표는 종전처럼 견본, 상태 조건 0건은 0', async () => {
  assert.ok((await json(scenarios.GET(get('/api/scenarios')))).length > 0);
  assert.deepEqual(await json(scenarios.GET(get('/api/scenarios?status=운영'))), []);
});

test('알림: DB 의 진행 세션 0건이면 「진행 세션 0건」(견본 6건이 아님)', async () => {
  const d = await json(notifications.GET(get('/api/notifications')));
  const sys = d.notes.find((x) => x.cat === '시스템');
  assert.match(sys.body, /진행 세션 0건/);
  assert.equal(d.notes.filter((x) => x.cat === '세션').length, 0);
});

test('시험이 가짜 DB 에만 요청했다', () => {
  assert.ok(seen.length > 0);
});
