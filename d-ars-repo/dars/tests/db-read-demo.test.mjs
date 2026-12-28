// tests/db-read-demo.test.mjs — D13: DB 가 없는 체험 상태는 종전처럼 견본 자료로 200
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveNotifications } from '../lib/notify.js';

delete process.env.DATABASE_URL;
delete process.env.AUTH_ENFORCE;
await import('./aliasloader.mjs');

let ipN = 0;
const get = (path) => new Request(`http://x${path}`, { headers: { 'x-forwarded-for': `10.14.0.${++ipN}` } });

test('체험 상태: 목록·통계는 견본 자료로 200', async () => {
  const ums = await (await import('../app/api/ums/route.js')).GET(get('/api/ums?meta=1'));
  assert.equal(ums.status, 200);
  const sc = await (await import('../app/api/scenarios/route.js')).GET(get('/api/scenarios'));
  assert.equal(sc.status, 200);
  assert.ok((await sc.json()).length > 0);
  const one = await (await import('../app/api/scenarios/[id]/route.js')).GET(get('/api/scenarios/x'), { params: { id: 'x' } });
  assert.equal(one.status, 200);
  const st = await (await import('../app/api/stats/route.js')).GET(get('/api/stats'));
  assert.equal(st.status, 200);
  assert.ok((await st.json()).daily.length > 0);
  const stream = await (await import('../app/api/sessions/stream/route.js')).GET(get('/api/sessions/stream'));
  assert.equal(stream.status, 200);
  await stream.body.cancel();
});

test('체험 상태 알림: 「연결이 정상」 대신 체험 자료라고 밝힌다', async () => {
  const r = await (await import('../app/api/notifications/route.js')).GET(get('/api/notifications'));
  assert.equal(r.status, 200);
  const d = await r.json();
  const sys = d.notes.find((x) => x.cat === '시스템');
  assert.equal(sys.title, '체험 자료 표시 중');
  assert.match(sys.body, /견본/);
  assert.doesNotMatch(JSON.stringify(d.notes), /연결이 정상/);
});

test('알림 요약 문구: demo 표시가 없으면 조회 사실만, 있으면 체험 자료', () => {
  assert.equal(deriveNotifications({}, 1).notes[0].title, '운영 지표 조회 완료');
  assert.equal(deriveNotifications({ demo: true }, 1).notes[0].title, '체험 자료 표시 중');
});
