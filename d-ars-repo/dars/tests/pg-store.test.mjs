// tests/pg-store.test.mjs: 저장 칸을 실제 PostgreSQL 엔진(PGlite)에서 실제 라우트로 확인한다. 자료는 모두 지어낸 값이다.
// 실행: PGLITE_DIR 을 주고 node --test --test-concurrency=1 tests/pg-store.test.mjs (방법은 tests/pgliteDb.mjs)
// 「다시 켠 뒤」는 따로 된 프로세스가 같은 자료 폴더를 여는 것이다. Neon 서버와 연결 풀은 확인 대상이 아니다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SKIP, installation } from './pgliteDb.mjs';
import { readFlow } from '../lib/visualFlow.js';
import { groupDaily } from '../lib/statsGroup.js';
import { statements } from '../lib/dbBackup.js';

const root = mkdtempSync(join(tmpdir(), 'dars-pg-'));
after(() => rmSync(root, { recursive: true, force: true }));
const a = installation(root, 'a');
const b = installation(root, 'b');
const demo = installation(root, 'demo');
const sql = (name) => readFileSync(new URL('../db/' + name, import.meta.url), 'utf8');
const ok = (r) => assert.equal(r.status, 0, r.stderr || r.stdout);
const statuses = (results) => results.map((r) => r.status);
const rows = async (db, q, p = []) => (await db.query(q, p)).rows;

const LABELS = ['서류 "안내" & <b>확인</b> 😀', "신청서 받기 (1') / 100% \\ ; --", '끝'];
const nodes = (labels) => [
  { id: 1, type: 'VISUAL_LAUNCH', label: '시작 화면' },
  { id: 2, type: 'SHOW_CARD', label: labels[0] },
  { id: 3, type: 'REQUEST_DOC', label: labels[1] },
  { id: 4, type: 'END', label: labels[2] },
];
const ID = 'SC-PG';
const call = (callId, scenario = '실DB 시험') => ({ route: 'cpaas/voice', method: 'POST', body: { from: '01000000000', callId, scenario } });
const tokenOf = (res) => new URL(res.body.link).searchParams.get('s');
const state = (token) => ({ route: 'visual/state', url: '/api/visual/state?s=' + encodeURIComponent(token) });
const shown = (res) => readFlow(res.body.flow)?.steps.map((s) => s.label);

test('표 만들기: 고객 설치(--install)를 두 번, 파트너 표, 보관 미리보기 SQL', { skip: SKIP }, async () => {
  ok(a.script('../scripts/db-setup.mjs', ['--install']));
  ok(a.script('../scripts/db-setup.mjs', ['--install'])); // 다시 해도 오류 없음
  await a.db(async (db) => {
    await db.exec(sql('partner.sql'));
    await db.exec(sql('partner.sql'));
    const names = (await rows(db, "select table_name from information_schema.tables where table_schema = 'public' order by 1")).map((r) => r.table_name);
    assert.deepEqual(names, ['audit_events', 'daily_stats', 'docs', 'multimodal_log', 'organizations', 'partner_attributions', 'partners', 'scenarios', 'ums_log', 'visual_sessions']);
    const preview = statements(sql('retention.sql'));
    assert.equal(preview.length, 1);
    assert.equal((await db.query(preview[0].replaceAll(':cutoff', "now() - interval '180 days'"))).rows.length, 4);
    await assert.rejects(db.query("insert into organizations (id, name, acquired_via) values ('ORG-X', '가상', 'partner')"));
  });
});

test('표 만들기: 체험용(견본 자료)을 두 번 해도 같고, 조회 라우트가 읽는다', { skip: SKIP }, async () => {
  ok(demo.script('../scripts/db-setup.mjs'));
  ok(demo.script('../scripts/db-setup.mjs'));
  await demo.db(async (db) => {
    const n = {};
    for (const t of ['scenarios', 'docs', 'daily_stats', 'multimodal_log']) n[t] = (await rows(db, `select count(*)::int as n from ${t}`))[0].n;
    assert.deepEqual(n, { scenarios: 4, docs: 5, daily_stats: 30, multimodal_log: 48 });
  });
  const routes = ['scenarios', 'docs', 'ums', 'sessions', 'multimodal', 'stats', 'notifications', 'health'];
  const { results, log } = demo.app(routes.map((route) => ({ route })));
  assert.deepEqual(statuses(results), routes.map(() => 200), log);
  assert.doesNotMatch(log, /DB (error|fallback)/);
});

test('시나리오: 저장, 운영, 인입 뒤 다시 켜도 고객 화면에 같은 글', { skip: SKIP }, () => {
  const first = a.app([
    { route: 'scenarios', method: 'POST', body: { id: ID, name: '실DB 시험', nodes: nodes(LABELS) } },
    { route: 'scenarios', method: 'POST', body: { id: ID, name: '겹친 번호' } },
    { route: 'scenarios/[id]', method: 'PUT', id: ID, body: { status: '운영', base_version: 1 } },
    call('PG-1'),
  ]).results;
  assert.deepEqual(statuses(first), [201, 409, 200, 200]);
  const token = tokenOf(first[3]);

  const again = a.app([state(token), { route: 'scenarios/[id]', id: ID }, { route: 'scenarios' }]);
  const [screen, saved, list] = again.results;
  assert.deepEqual(statuses(again.results), [200, 200, 200], again.log);
  assert.deepEqual(shown(screen), LABELS);
  assert.deepEqual(saved.body.nodes, nodes(LABELS));
  assert.deepEqual([saved.body.status, saved.body.version], ['운영', 2]);
  assert.deepEqual(list.body.map((s) => s.id), [ID]);
});

test('시나리오: 옛 판으로 덮기 거절, 고친 글이 화면에, 검색과 정렬과 기간', { skip: SKIP }, () => {
  const next = ['바뀐 안내', '바뀐 서류', '바뀐 끝'];
  const r = a.app([
    { route: 'scenarios/[id]', method: 'PUT', id: ID, body: { name: '덮어쓰기', base_version: 1 } },
    { route: 'scenarios/[id]', method: 'PUT', id: ID, body: { nodes: nodes(next), base_version: 2 } },
    call('PG-2'),
    { route: 'scenarios', url: '/api/scenarios?q=' + encodeURIComponent('실DB') },
    { route: 'scenarios', url: '/api/scenarios?sort=name&dir=desc&status=' + encodeURIComponent('운영') + '&q=' + encodeURIComponent('실DB') + '&days=7' },
    { route: 'scenarios', url: '/api/scenarios?days=7&status=' + encodeURIComponent('미운영') },
    { route: 'scenarios/[id]', method: 'PUT', id: 'SC-NONE', body: { name: 'x' } },
    { route: 'scenarios', method: 'POST', body: { id: 'SC-DEL', name: '지울 것' } },
    { route: 'scenarios/[id]', method: 'DELETE', id: 'SC-DEL' },
  ]);
  const res = r.results;
  assert.deepEqual(statuses(res), [409, 200, 200, 200, 200, 200, 404, 201, 200], r.log);
  assert.equal(res[0].body.current_version, 2);
  assert.deepEqual([res[3].body.length, res[4].body.length, res[5].body.length], [1, 1, 0]);
  const after = a.app([state(tokenOf(res[2])), { route: 'scenarios' }]).results;
  assert.deepEqual(shown(after[0]), next);
  assert.deepEqual(after[1].body.map((s) => s.id), [ID]);
});

test('필요서류: 추가, 수정, 검색, 정렬이 다시 켠 뒤에도 남는다', { skip: SKIP }, () => {
  const made = a.app([
    { route: 'docs', method: 'POST', body: { id: 'D-PG', biz: '시험 업무', name: "가상 '신청서'" } },
    { route: 'docs', method: 'POST', body: { id: 'D-PG', name: '겹침' } },
    { route: 'docs/[id]', method: 'PUT', id: 'D-PG', body: { in_use: false } },
    { route: 'docs/[id]', method: 'PUT', id: 'D-NONE', body: { name: 'x' } },
  ]).results;
  assert.deepEqual(statuses(made), [201, 409, 200, 404]);
  const again = a.app([
    { route: 'docs' },
    { route: 'docs', url: '/api/docs?q=' + encodeURIComponent('가상') + '&meta=1' },
    { route: 'docs', url: '/api/docs?sort=name&dir=asc&q=D-PG' },
  ]).results;
  assert.deepEqual(statuses(again), [200, 200, 200]);
  assert.deepEqual(again[0].body, [{ id: 'D-PG', biz: '시험 업무', name: "가상 '신청서'", req: 0, sent: 0, done: 0, in_use: false }]);
  assert.equal(again[2].body.length, 1);
});

test('발송 기록: 시험 기록이 남고, 실적에서는 빠진다', { skip: SKIP }, () => {
  const made = a.app([
    { route: 'ums', method: 'POST', body: { phone: '010-****-0000', service: '시험 서비스', doc: '가상 신청서' } },
  ]).results;
  assert.deepEqual(statuses(made), [201]);
  const q = '&q=' + encodeURIComponent('시험');
  const again = a.app([
    { route: 'ums' },
    { route: 'ums', url: '/api/ums?real=1' },
    { route: 'ums', url: '/api/ums?days=1&sort=phone&dir=asc' + q },
    { route: 'ums', url: '/api/ums?days=1' + q },
  ]).results;
  assert.deepEqual(statuses(again), [200, 200, 200, 200]);
  assert.deepEqual([again[0].body.length, again[0].body[0].status, again[0].body[0].doc], [1, '시험', '가상 신청서']);
  assert.deepEqual([again[1].body.length, again[2].body.length, again[3].body.length], [0, 1, 1]);
});

test('통화 이력(CALL_LOG=1): 인입부터 종료까지, 이력과 통계 읽기', { skip: SKIP }, async () => {
  const on = { CALL_LOG: '1' };
  const started = a.app([call('PG-END'), call('PG-END'), call('PG-DROP')], on).results;
  assert.deepEqual(statuses(started), [200, 200, 200]);
  assert.deepEqual([started[0].body.idempotent, started[1].body.idempotent], [false, true]);
  const [end, , drop] = started.map((r) => r.body.sessionId);
  const events = (body) => ({ route: 'cpaas/events', method: 'POST', body });
  const sessions = (body) => ({ route: 'sessions', method: 'POST', body });
  const done = a.app([
    events({ sessionId: end, type: 'node', node: 'REQUEST_DOC', step: 3, gen: 'senior' }),
    state(tokenOf(started[0])),
    { route: 'sessions' },
    { route: 'sessions', url: '/api/sessions?agg=1' },
    { route: 'sessions', url: '/api/sessions?sort=elapsed&dir=desc&q=VS-' },
    events({ sessionId: end, type: 'end' }),
    events({ sessionId: end, type: 'stt' }),          // 늦게 온 신호
    events({ sessionId: 'VS-none', type: 'end' }),
    sessions({ event: 'drop', id: drop, node: 'SHOW_CARD', elapsed: 31 }),
    sessions({ event: 'progress', id: drop, step: 2 }),
  ], on);
  const res = done.results;
  assert.deepEqual(statuses(res), [200, 200, 200, 200, 200, 200, 200, 404, 200, 200], done.log);
  assert.deepEqual([res[1].body.node, res[1].body.gen, res[2].body.length, res[4].body.length], ['REQUEST_DOC', 'senior', 4, 4]);
  assert.equal(res[6].body.ignored, 'session ended');
  assert.equal(res[9].body.session.status, '이탈');

  await a.db(async (db) => {
    const s = await rows(db, 'select status, ended_at, phone from visual_sessions where id in ($1, $2) order by status', [end, drop]);
    assert.deepEqual(s.map((r) => r.status), ['완료', '이탈']);
    assert.ok(s.every((r) => r.ended_at instanceof Date), '끝난 통화에는 끝난 시각이 남아야 한다');
    assert.ok(s.every((r) => r.phone === '010-****-0000'));
    const h = await rows(db, 'select phone, scenario, node, result from multimodal_log order by result');
    assert.deepEqual(h, [
      { phone: null, scenario: '실DB 시험', node: 'REQUEST_DOC', result: '완료' },
      { phone: null, scenario: '실DB 시험', node: 'SHOW_CARD', result: '이탈' },
    ]);
  });

  const read = a.app([
    { route: 'multimodal' },
    { route: 'multimodal', url: '/api/multimodal?agg=1&days=1' },
    { route: 'multimodal', url: '/api/multimodal?sort=result&dir=asc&q=' + encodeURIComponent('실DB') },
    { route: 'stats' },
    { route: 'stats', url: '/api/stats?days=1' },
    { route: 'notifications' },
    { route: 'health' },
  ], on);
  const got = read.results;
  assert.deepEqual(statuses(got), got.map(() => 200), read.log);
  assert.doesNotMatch(read.log, /DB (error|fallback)/);
  assert.deepEqual([got[0].body.length, got[2].body.length], [2, 2]);
  for (const s of [got[3].body, got[4].body]) {
    assert.equal(s.services.reduce((n, x) => n + x.sent, 0), 2);
    assert.equal(s.nodes.reduce((n, x) => n + x.entries, 0), 2);
  }
});

test('감사 기록과 정산: 저장한 시각과 계약일이 그대로 읽힌다', { skip: SKIP }, async () => {
  await a.db(async (db) => {
    await db.exec(`
      insert into partners (id, name) values ('P-001', '가상 파트너');
      insert into organizations (id, name, partner_id, acquired_via, contracted_at) values ('ORG-001', '가상 고객사', 'P-001', 'partner', '2026-03-01');
      insert into partner_attributions (org_id, partner_id, channel, contracted_at, attributed_by, reason, created_at)
        values ('ORG-001', 'P-001', 'partner', '2026-03-01', '시험 담당', '가상 근거', '2026-03-02T00:00:00Z');`);
  });
  const wrong = { route: 'auth/login', method: 'POST', body: { username: 'nobody-pg', password: 'x' } };
  const r = a.app([wrong, wrong, { route: 'admin/audit', url: '/api/admin/audit?limit=1&event=AUTH_LOGIN_FAIL' }, { route: 'admin/settlement', url: '/api/admin/settlement?month=2026-04' }],
    { AUDIT_DB: '1', TZ: 'Asia/Seoul' });
  const [, , audit, settle] = r.results;
  assert.deepEqual(statuses(r.results), [401, 401, 200, 200], r.log);
  assert.deepEqual([audit.body.events.length, audit.body.hasMore, audit.body.events[0].event], [1, true, 'AUTH_LOGIN_FAIL']);
  assert.match(audit.body.events[0].ts, /^\d{4}-\d{2}-\d{2}T/);
  const next = a.app([{ route: 'admin/audit', url: `/api/admin/audit?limit=5&event=AUTH_LOGIN_FAIL&before=${audit.body.nextBefore}` }], { AUDIT_DB: '1' }).results[0];
  assert.deepEqual([next.body.events.length, next.body.hasMore], [1, false]);
  const line = settle.body.partners[0].lines[0];
  assert.equal(line.contractedAt, '2026-03-01');
  assert.equal(line.basis.attributedAt, '2026-03-02T00:00:00.000Z');
});

test('일별 통계: 한국 시간대 서버에서도 저장한 날짜 그대로 나간다', { skip: SKIP }, async () => {
  await a.db((db) => db.exec("insert into daily_stats (day, inbound, multimodal, completed, dropped) values ('2027-01-01', 10, 4, 3, 1)"));
  const [s, csvRange] = a.app([{ route: 'stats' }, { route: 'stats', url: '/api/stats?from=2027-01-01&to=2027-01-01' }], { TZ: 'Asia/Seoul' }).results;
  assert.deepEqual([s.status, csvRange.status], [200, 200]);
  assert.deepEqual(s.body.daily.map((d) => d.day), ['2027-01-01']);
  assert.deepEqual(groupDaily(s.body.daily, 'month').map((d) => d.day), ['2027-01-01']); // 화면의 월별 묶음
  assert.equal(csvRange.body.daily.length, 1);
});

test('설치본 둘(DB 와 키가 따로): 한쪽 자료가 다른 쪽에 나오지 않는다', { skip: SKIP }, () => {
  ok(b.script('../scripts/db-setup.mjs', ['--install']));
  const mine = a.app([call('PG-SEP')]).results[0];
  const other = b.app([
    state(tokenOf(mine)),
    { route: 'scenarios/[id]', id: ID },
    { route: 'scenarios', url: '/api/scenarios?meta=1&q=' + encodeURIComponent('실DB') },
    { route: 'docs', url: '/api/docs?q=D-PG' },
    { route: 'ums', url: '/api/ums?days=30' },
    { route: 'multimodal', url: '/api/multimodal?days=30' },
    { route: 'sessions' },
    { route: 'scenarios', method: 'POST', body: { id: ID, name: '둘째 설치의 것' } },
  ]).results;
  assert.deepEqual(statuses(other), [401, 200, 200, 200, 200, 200, 200, 201]);
  assert.deepEqual(other[1].body, {});
  assert.deepEqual(other.slice(3, 7).map((r) => r.body), [[], [], [], []]);
  const back = a.app([{ route: 'scenarios/[id]', id: ID }]).results[0];
  assert.equal(back.body.name, '실DB 시험');
});
