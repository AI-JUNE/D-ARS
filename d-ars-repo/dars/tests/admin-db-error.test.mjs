// tests/admin-db-error.test.mjs — D40: 정산과 감사 기록이 DB 오류를 「0건」으로 보이지 않기
// 가짜 DB(neon fetchFunction). 실제 DB 없음.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
process.env.AUDIT_DB = '1';
delete process.env.AUTH_ENFORCE;
delete process.env.PARTNER_COMMISSION_RATES;
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
// mode: 'ok' | 'error'(연결 실패) | 'missing'(42P01) | 'sqlerr'(다른 SQL 오류)
let mode = 'ok';
let failOnly = null;          // 이 표 이름이 든 질의만 실패
let data = {};
neonConfig.fetchFunction = async (_u, init) => {
  const { query } = JSON.parse(init?.body || '{}');
  const hit = !failOnly || new RegExp(`from ${failOnly}\\b`, 'i').test(query);
  if (hit && mode === 'error') throw new TypeError('fetch failed');
  if (hit && (mode === 'missing' || mode === 'sqlerr')) {
    const code = mode === 'missing' ? '42P01' : '57014';
    return new Response(JSON.stringify({ message: 'x', code, severity: 'ERROR' }), { status: 400, headers: { 'content-type': 'application/json' } });
  }
  const table = (/from\s+([a-z_]+)/i.exec(query) || [])[1];
  const rows = data[table] || [];
  const cols = rows[0] ? Object.keys(rows[0]) : ['id'];
  return new Response(JSON.stringify({
    command: 'SELECT', rowCount: rows.length, rowAsArray: false,
    rows: rows.map((r) => cols.map((c) => (r[c] == null ? null : String(r[c])))),
    fields: cols.map((c) => ({ name: c, dataTypeID: 25 })),
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

const S = await import('../app/api/admin/settlement/route.js');
const A = await import('../app/api/admin/audit/route.js');
const { loadTenantRows, PG_UNDEFINED_TABLE } = await import('../lib/tenantQuery.js');

const get = (mod, url) => mod.GET(new Request('http://x' + url));
const SAMPLE = {
  partners: [{ id: 'P-001', name: '가나', status: 'active' }],
  organizations: [{ id: 'O-001', name: '고객', contracted_at: '2026-01-01', status: 'active' }],
  partner_attributions: [{ id: '1', org_id: 'O-001', partner_id: 'P-001', channel: 'partner', created_at: '2026-01-01T00:00:00+09:00' }],
};
const reset = () => { mode = 'ok'; failOnly = null; data = {}; };

test('1. 재현: DB 오류면 정산 JSON 은 503(no-store), 「파트너 0」을 주지 않음', async () => {
  reset(); mode = 'error';
  const r = await get(S, '/api/admin/settlement?month=2026-12');
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const j = await r.json();
  assert.equal(j.code, 'DB_UNAVAILABLE');
  assert.equal(j.partners, undefined);
  assert.equal(j.summary, undefined);
});

test('2. DB 오류면 CSV 파일을 주지 않음(첨부 머리 없음, csv 형식 아님)', async () => {
  reset(); mode = 'error';
  const r = await get(S, '/api/admin/settlement?month=2026-12&format=csv');
  assert.equal(r.status, 503);
  assert.equal(r.headers.get('content-disposition'), null);
  assert.doesNotMatch(r.headers.get('content-type') || '', /csv/);
});

test('3. 세 표 중 하나만 오류여도 503(귀속 이력이 빠진 정산을 주지 않음), 다른 SQL 오류도 503', async () => {
  for (const t of ['partners', 'organizations', 'partner_attributions']) {
    reset(); data = SAMPLE; mode = 'error'; failOnly = t;
    assert.equal((await get(S, '/api/admin/settlement?month=2026-12')).status, 503, t);
  }
  reset(); mode = 'sqlerr';
  assert.equal((await get(S, '/api/admin/settlement?month=2026-12')).status, 503);
});

test('4. 표가 아직 없음(42P01)과 실제 0건은 200 빈 상태', async () => {
  reset(); mode = 'missing';
  const r = await get(S, '/api/admin/settlement?month=2026-12');
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.summary.partners, 0);
  assert.equal(j.source, 'db');
  reset();
  const z = await get(S, '/api/admin/settlement?month=2026-12&format=csv');
  assert.equal(z.status, 200);
  assert.match(z.headers.get('content-type'), /csv/);
});

test('4-2. 다시 봄: 표 없음과 실제 0건을 응답에서 가름(missingTables·tableMissing)', async () => {
  reset(); mode = 'missing';
  const j = await (await get(S, '/api/admin/settlement?month=2026-12')).json();
  assert.deepEqual(j.missingTables, ['partners', 'organizations', 'partner_attributions'], '셋 다 없음');
  reset(); mode = 'missing'; failOnly = 'partner_attributions'; data = SAMPLE;
  const one = await get(S, '/api/admin/settlement?month=2026-12');
  assert.equal(one.status, 200);
  const oj = await one.json();
  assert.deepEqual(oj.missingTables, ['partner_attributions'], '귀속 표만 없음');
  reset();
  const zero = await (await get(S, '/api/admin/settlement?month=2026-12')).json();
  assert.deepEqual(zero.missingTables, [], '실제 0건은 빈 목록');
  assert.equal(zero.summary.partners, 0);
  reset(); data = SAMPLE;
  assert.deepEqual((await (await get(S, '/api/admin/settlement?month=2026-12')).json()).missingTables, []);
  // CSV 본문과 머리는 그대로(빠진 표 정보는 JSON 에만)
  reset(); mode = 'missing';
  const c = await get(S, '/api/admin/settlement?month=2026-12&format=csv');
  assert.equal(c.status, 200);
  assert.doesNotMatch(await c.text(), /missingTables/);
  // 감사 기록
  reset(); mode = 'missing';
  assert.equal((await (await get(A, '/api/admin/audit')).json()).tableMissing, true);
  reset();
  const az = await (await get(A, '/api/admin/audit')).json();
  assert.equal(az.tableMissing, false, '실제 0건');
  assert.deepEqual(az.events, []);
});

test('5. 정상 자료는 그대로(파트너 1, 금액 미산출, CSV 첨부)', async () => {
  reset(); data = SAMPLE;
  const j = await (await get(S, '/api/admin/settlement?month=2026-12')).json();
  assert.equal(j.summary.partners, 1);
  assert.equal(j.partners[0].partnerId, 'P-001');
  assert.equal(j.usageSource, 'none');
  const c = await get(S, '/api/admin/settlement?month=2026-12&format=csv');
  assert.match(c.headers.get('content-disposition'), /settlement_2026-12\.csv/);
  assert.equal((await get(S, '/api/admin/settlement?month=2026-13')).status, 400, '달 검사 그대로');
});

test('6. 달을 안 적으면 한국 날짜의 이번 달(한국 1월 1일 05시 → 2027-01)', async () => {
  reset();
  const RealDate = Date;
  const fixed = RealDate.parse('2026-12-31T20:00:00Z');   // 한국 2027-01-01 05:00
  globalThis.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(fixed); }
    static now() { return fixed; }
  };
  try {
    const j = await (await get(S, '/api/admin/settlement')).json();
    assert.equal(j.month, '2027-01');
  } finally { globalThis.Date = RealDate; }
  const j2 = await (await get(S, '/api/admin/settlement')).json();
  assert.match(j2.month, /^\d{4}-\d{2}$/);
});

test('7. 감사 기록: DB 오류 503, 표 없음 200 빈 목록, 정상 200', async () => {
  reset(); mode = 'error';
  const e = await get(A, '/api/admin/audit');
  assert.equal(e.status, 503);
  assert.equal(e.headers.get('cache-control'), 'no-store');
  reset(); mode = 'sqlerr';
  assert.equal((await get(A, '/api/admin/audit?event=LOGIN_FAIL')).status, 503);
  reset(); mode = 'missing';
  const m = await get(A, '/api/admin/audit');
  assert.equal(m.status, 200);
  const mj = await m.json();
  assert.deepEqual(mj.events, []);
  assert.equal(mj.persisted, true);
  reset(); data = { audit_events: [{ id: '5', ts: '2026-12-29T00:00:00Z', event: 'LOGIN_FAIL', actor: 'a', role: 'admin', ip: '1.1.1.1', detail: null }] };
  const okj = await (await get(A, '/api/admin/audit')).json();
  assert.equal(okj.events.length, 1);
});

test('8. loadTenantRows(순수): 성공, 표 없음, 오류, io 없음, 범위 실패', async () => {
  const rows = [{ id: 'O-1' }];
  const okIo = { sql: async () => rows, load: async (f) => ({ ok: true, value: await f() }) };
  assert.deepEqual(await loadTenantRows(okIo, 'organizations', { scope: null }), { ok: true, rows, missing: false });
  const nul = { sql: async () => null, load: async () => ({ ok: true, value: null }) };
  assert.deepEqual(await loadTenantRows(nul, 'organizations', { scope: null }), { ok: true, rows: [], missing: false }, 'DB 없는 체험');
  const miss = { sql: async () => [], load: async () => ({ ok: false, code: PG_UNDEFINED_TABLE }) };
  assert.deepEqual(await loadTenantRows(miss, 'organizations', { scope: null }), { ok: true, rows: [], missing: true });
  const bad = { sql: async () => [], load: async () => ({ ok: false, code: null }) };
  assert.deepEqual(await loadTenantRows(bad, 'organizations', { scope: null }), { ok: false });
  const thrower = { sql: async () => [], load: async () => { throw new Error('x'); } };
  assert.deepEqual(await loadTenantRows(thrower, 'organizations', { scope: null }), { ok: false });
  assert.deepEqual(await loadTenantRows(null, 'organizations', { scope: null }), { ok: true, rows: [], missing: false });
  // 범위 누락은 지금처럼 빈 결과 질의(where false)
  let seen = '';
  const spy = { sql: async (t) => { seen = t; return []; }, load: async (f) => ({ ok: true, value: await f() }) };
  assert.deepEqual(await loadTenantRows(spy, 'organizations', {}), { ok: true, rows: [], missing: false });
  assert.match(seen, /where false/);
});
