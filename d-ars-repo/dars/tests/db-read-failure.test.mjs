// tests/db-read-failure.test.mjs — D13: DB 가 설정된 채 조회가 실패하면 견본 자료로 덮지 않고 503
// 가짜 DB: 닿지 않는 DATABASE_URL 을 넣고 neon 의 fetchFunction 을 가로챈다. 실제 DB 나 외부로는 아무것도 보내지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
let mode = 'error'; // 'error' | 'empty'
let failAfter = Infinity; // 몇 번째 쿼리부터 실패할지(부분 실패 시험)
let calls = 0;
neonConfig.fetchFunction = async () => {
  calls++;
  if (mode === 'error' || calls > failAfter) throw new TypeError('fetch failed');
  return new Response(JSON.stringify({ command: 'SELECT', rowCount: 0, rows: [], fields: [{ name: 'n', dataTypeID: 23 }], rowAsArray: false }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

let ipN = 0;
const get = (path) => new Request(`http://x${path}`, { headers: { 'x-forwarded-for': `10.13.${Math.floor(++ipN / 250)}.${ipN % 250}` } });

const ROUTES = {
  ums: await import('../app/api/ums/route.js'),
  sessions: await import('../app/api/sessions/route.js'),
  stream: await import('../app/api/sessions/stream/route.js'),
  stats: await import('../app/api/stats/route.js'),
  multimodal: await import('../app/api/multimodal/route.js'),
  scenarios: await import('../app/api/scenarios/route.js'),
  scenario: await import('../app/api/scenarios/[id]/route.js'),
  docs: await import('../app/api/docs/route.js'),
  notifications: await import('../app/api/notifications/route.js'),
};
const CASES = [
  ['발송 이력', () => ROUTES.ums.GET(get('/api/ums'))],
  ['발송 이력(상태·기간)', () => ROUTES.ums.GET(get('/api/ums?status=실패&days=7'))],
  ['진행 세션', () => ROUTES.sessions.GET(get('/api/sessions'))],
  ['진행 세션 집계', () => ROUTES.sessions.GET(get('/api/sessions?agg=1'))],
  ['세션 스트림', () => ROUTES.stream.GET(get('/api/sessions/stream'))],
  ['통계', () => ROUTES.stats.GET(get('/api/stats'))],
  ['통계(최근 7일)', () => ROUTES.stats.GET(get('/api/stats?days=7'))],
  ['멀티모달 목록', () => ROUTES.multimodal.GET(get('/api/multimodal'))],
  ['멀티모달 집계', () => ROUTES.multimodal.GET(get('/api/multimodal?agg=1'))],
  ['시나리오 목록', () => ROUTES.scenarios.GET(get('/api/scenarios'))],
  ['시나리오 하나', () => ROUTES.scenario.GET(get('/api/scenarios/SC-001'), { params: { id: 'SC-001' } })],
  ['서류 목록', () => ROUTES.docs.GET(get('/api/docs'))],
  ['알림', () => ROUTES.notifications.GET(get('/api/notifications'))],
];

for (const [name, run] of CASES) {
  test(`DB 오류면 503·no-store·내부 상세 없음: ${name}`, async () => {
    mode = 'error'; failAfter = Infinity; calls = 0;
    const r = await run();
    assert.equal(r.status, 503, name);
    assert.equal(r.headers.get('cache-control'), 'no-store', `${name}: 공유 캐시에 남지 않아야 함`);
    const text = await r.text();
    assert.doesNotMatch(text, /db\.invalid|fetch failed/, '내부 상세를 싣지 않는다');
    assert.doesNotMatch(text, /정상/, '오류 때 「정상」 문구가 없다');
    const d = JSON.parse(text);
    assert.equal(d.code, 'DB_UNAVAILABLE');
    assert.equal(d.rows, undefined, '견본 행이 실리지 않는다');
  });
}

test('통계: 일부 조회만 실패해도(문자 건수 등) 0 이나 견본을 섞지 않고 503', async () => {
  for (const n of [1, 2, 3]) {
    mode = 'empty'; failAfter = n; calls = 0;
    const r = await ROUTES.stats.GET(get('/api/stats?days=7'));
    assert.equal(r.status, 503, `${n + 1}번째 쿼리 실패`);
  }
  failAfter = Infinity;
});

test('알림: 네 조회 가운데 하나만 실패해도 503 이고 「연결이 정상」이라 하지 않는다', async () => {
  for (const n of [0, 1, 2, 3]) {
    mode = 'empty'; failAfter = n; calls = 0;
    const r = await ROUTES.notifications.GET(get('/api/notifications'));
    assert.equal(r.status, 503, `${n + 1}번째 쿼리 실패`);
  }
  failAfter = Infinity;
});

test('DB 가 정상이면 200 이고, 알림은 연결을 검사한 것처럼 「정상」이라 단정하지 않는다', async () => {
  mode = 'empty'; failAfter = Infinity;
  for (const [name, run] of CASES.filter(([n]) => n !== '세션 스트림')) {
    const r = await run();
    assert.equal(r.status, 200, name);
  }
  const d = await (await ROUTES.notifications.GET(get('/api/notifications'))).json();
  const sys = d.notes.find((x) => x.cat === '시스템');
  assert.equal(sys.title, '운영 지표 조회 완료');
  assert.doesNotMatch(JSON.stringify(d.notes), /연결이 정상/);
});
