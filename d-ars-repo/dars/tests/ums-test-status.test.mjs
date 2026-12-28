// tests/ums-test-status.test.mjs — D15: 「시험 기록 추가」가 발송 실적에 섞이지 않기
// 가짜 DB(neon fetchFunction 가로채기)로 저장 값과 조회 조건을 확인한다. 실제 DB·문자 발송 없음.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aggregateServiceRows, foldServiceGroups, UMS_TEST_STATUS, SMS_SENT_STATUS } from '../lib/services.js';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
const seen = [];
let countN = 0;   // 실적 조건으로 센 건수
let allN = 0;     // 표 전체 건수(시험 포함)
neonConfig.fetchFunction = async (_url, init) => {
  const q = JSON.parse(init?.body || '{}');
  seen.push(q);
  const text = q.query || '';
  if (/^insert/i.test(text)) {
    const keys = ['id', 'phone', 'service', 'doc', 'status'];
    const vals = ['7', q.params[0], q.params[1], q.params[2], q.params[3]];
    return new Response(JSON.stringify({ command: 'INSERT', rowCount: 1, rows: [vals], fields: keys.map((name) => ({ name, dataTypeID: 25 })) }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (/count\(\*\)::int as n from ums_log\s*$/i.test(text.trim())) {
    return new Response(JSON.stringify({ command: 'SELECT', rowCount: 1, rows: [[String(allN)]], fields: [{ name: 'n', dataTypeID: 23 }] }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (/count\(\*\)::int as n/i.test(text)) {
    return new Response(JSON.stringify({ command: 'SELECT', rowCount: 1, rows: [[String(countN)]], fields: [{ name: 'n', dataTypeID: 23 }] }),
      { status: 200, headers: { 'content-type': 'application/json' } });
  }
  // 목록 조회: 실적 건수가 있으면 「발송완료」 1행(실제 DB 처럼 개수와 행이 어긋나지 않게)
  const keys = ['id', 'status'];
  const rows = countN > 0 ? [['1', SMS_SENT_STATUS]] : [];
  return new Response(JSON.stringify({ command: 'SELECT', rowCount: rows.length, rows, fields: keys.map((name) => ({ name, dataTypeID: 25 })) }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const ums = await import('../app/api/ums/route.js');
let ipN = 0;
const get = (path) => new Request(`http://x${path}`, { headers: { 'x-forwarded-for': `10.16.0.${++ipN}` } });
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('1. 새 시험 기록은 「발송완료」가 아니라 「시험」으로 저장된다', async () => {
  seen.length = 0;
  const r = await ums.POST(new Request('http://x/api/ums', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ service: '영수증 발급', doc: '거래 영수증' }) }));
  assert.equal(r.status, 201);
  assert.equal((await r.json()).status, UMS_TEST_STATUS);
  const ins = seen.find((q) => /^insert/i.test(q.query));
  assert.ok(ins.params.includes(UMS_TEST_STATUS));
  assert.ok(!ins.params.includes(SMS_SENT_STATUS));
});

test('2. real=1 조회는 「시험」을 빼는 조건을 싣고, 목록(real 없음)은 빼지 않는다', async () => {
  for (const qs of ['?meta=1&limit=1&offset=0&real=1', '?meta=1&real=1&sort=sent_at&dir=desc']) {
    seen.length = 0; countN = 3; allN = 4;
    const d = await (await ums.GET(get(`/api/ums${qs}`))).json();
    assert.equal(d.total, 3);
    const sel = seen.filter((q) => /from ums_log/i.test(q.query));
    assert.ok(sel.length >= 2);
    for (const q of sel.filter((x) => /where/i.test(x.query))) {
      assert.match(q.query, /status is distinct from/);
      assert.ok(q.params.includes(UMS_TEST_STATUS), qs);
    }
  }
  seen.length = 0; countN = 4;
  await ums.GET(get('/api/ums?meta=1'));
  for (const q of seen) assert.ok(!q.params.includes(UMS_TEST_STATUS), '목록은 시험 기록도 보인다');
});

test('3. 시험 기록만 있는 표는 견본 발송 30건이 아니라 실제 발송 0건', async () => {
  countN = 0; allN = 2;
  const d = await (await ums.GET(get('/api/ums?meta=1&limit=1&offset=0&real=1'))).json();
  assert.equal(d.total, 0);
  // 표가 정말 비어 있으면 종전처럼 견본(라이브 데모 무붕괴)
  allN = 0;
  const e = await (await ums.GET(get('/api/ums?meta=1&limit=1&offset=0&real=1'))).json();
  assert.ok(e.total > 0);
  assert.ok(e.rows.every((x) => x.status !== UMS_TEST_STATUS));
});

test('4. 서비스별 문자 건수: 시험 기록이 실발송 건수로 덮어쓰지 않는다', () => {
  const mm = Array.from({ length: 5 }, () => ({ service: '영수증 발급', channel: '문자 발송' }));
  // 종전에는 시험 기록 1건이 「발송완료」라 smsUms=1 이 멀티모달 문자 5건을 덮어 1 이 됐다
  const rows = aggregateServiceRows(mm, [{ service: '영수증 발급', status: UMS_TEST_STATUS }]);
  assert.equal(rows[0].sms, 5);
  // DB 경로는 통계 조회가 「발송완료」만 세므로 시험 기록은 umsGroups 에 오지 않는다
  assert.equal(foldServiceGroups([{ service: '영수증 발급', sent: 5, sms: 5 }], []).at(0).sms, 5);
  const stats = read('../app/api/stats/route.js');
  assert.match(stats, /where status = \$\{SMS_SENT_STATUS\}/);
});

test('6. 알림의 「최근 발송 100건」 조회도 시험 기록을 뺀다(다시 봄)', async () => {
  const notifications = await import('../app/api/notifications/route.js');
  seen.length = 0; countN = 0;
  const r = await notifications.GET(get('/api/notifications'));
  assert.equal(r.status, 200);
  const q = seen.find((x) => /from ums_log/i.test(x.query));
  assert.match(q.query, /status is distinct from/);
  assert.ok(q.params.includes(UMS_TEST_STATUS));
});

test('5. 발송 화면의 총계·성공률과 대시보드 문자발송 건수는 real=1 로 센다', () => {
  const page = read('../app/(portal)/ums/page.jsx');
  assert.match(page, /params: \{ status, real: '1', \.\.\.rq \}/);
  const dash = read('../app/(portal)/dashboard/page.jsx');
  assert.match(dash, /\/api\/ums\?limit=1&offset=0&meta=1&real=1/);
});
