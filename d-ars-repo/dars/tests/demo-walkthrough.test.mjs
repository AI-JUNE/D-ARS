// tests/demo-walkthrough.test.mjs — 시연 순서를 끝까지 눌러 보고(12-31) 고친 것이 되돌아가지 않게 고정
//
// 고친 것: 완료율이 100%를 넘던 견본 통계, 반년 지난 견본 날짜, 새로 고칠 때마다 바뀌던 고객 번호,
//          체험 상태에서 추가, 저장한 것이 화면에 남지 않던 것, 확인하지 않고 쓰던 「연결됨」과 「정상」, 알림 목록 모양.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { demoDaily, demoScenarios, demoUms, demoSessions, demoMultimodal, demoDocs } from '../lib/demo.js';
import { dbStatus, helpStatus } from '../lib/linkStatus.js';
import { isDemoRow, keepDemoRow, mergeDemoRows } from '../lib/demoKeep.js';
import { labelStep } from '../lib/ui.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const NOW = new Date('2027-01-04T00:30:00Z'); // 한국 시각 1월 4일 09:30
const sum = (rows, k) => rows.reduce((a, r) => a + r[k], 0);

test('견본 통계: 한국 날짜로 오늘까지 30일, 완료율과 이탈률이 말이 된다', () => {
  const rows = demoDaily(30, NOW);
  assert.equal(rows.length, 30);
  assert.equal(rows.at(-1).day, '2027-01-04');
  assert.equal(rows[0].day, '2026-12-06');
  assert.equal(new Set(rows.map((r) => r.day)).size, 30);
  const mm = sum(rows, 'multimodal');
  assert.ok(sum(rows, 'completed') / mm > 0.6 && sum(rows, 'completed') / mm < 0.9);
  assert.ok(sum(rows, 'dropped') / mm < 0.2);
});

test('견본 통계: 한국 자정 바로 뒤에도 오늘 날짜로 끝난다(세계 표준시로는 어제)', () => {
  assert.equal(demoDaily(7, new Date('2027-01-03T15:10:00Z')).at(-1).day, '2027-01-04');
});

test('견본 목록: 같은 시각에 다시 읽으면 같은 줄이다(고객 번호가 새로 고칠 때마다 바뀌지 않는다)', () => {
  assert.deepEqual(demoDaily(30, NOW), demoDaily(30, NOW));
  assert.deepEqual(demoUms(24, NOW), demoUms(24, NOW));
  assert.deepEqual(demoSessions(6, NOW), demoSessions(6, NOW));
  assert.deepEqual(demoMultimodal(40, NOW), demoMultimodal(40, NOW));
});

test('견본 날짜: 시나리오 수정일은 최근 30일 안, 준비 파일에 지난 날짜가 박혀 있지 않다', () => {
  for (const s of demoScenarios) {
    const days = (Date.now() - Date.parse(s.updated_at)) / 86400000;
    assert.ok(days >= 0 && days < 30, `${s.id} ${s.updated_at}`);
  }
  assert.doesNotMatch(read('db/seed.sql'), /'20\d\d-\d\d-\d\d/);
});

test('견본 문자: 서비스와 서류가 서로 맞는 짝이다', () => {
  const pair = new Map();
  for (const r of demoUms(60, NOW)) {
    if (pair.has(r.service)) assert.equal(pair.get(r.service), r.doc, r.service);
    pair.set(r.service, r.doc);
  }
  assert.equal(pair.get('영수증 발급'), '거래 영수증');
  assert.ok([...pair.values()].every((d) => demoDocs.some((x) => x.name === d)));
});

test('데이터베이스 표시: 확인한 것만 적는다', () => {
  assert.equal(dbStatus({ db: 'connected' }).label, '데이터베이스 연결됨');
  assert.equal(dbStatus({ db: 'demo-fallback' }).label, '체험용 샘플 데이터');
  assert.equal(dbStatus({ db: 'error' }).label, '데이터베이스 연결 오류');
  for (const v of [null, undefined, {}, 'x', { db: 'other' }]) assert.equal(dbStatus(v).label, '연결 상태 확인 중');
  assert.doesNotMatch(read('app/(portal)/layout.jsx'), /데이터베이스 연결됨/);
});

test('도움말 네 칸: 설정이 없으면 「미설정」, 조회 전에는 「확인 중」', () => {
  const v = (h) => helpStatus(h).map((x) => x[1]);
  assert.deepEqual(v(null), ['확인 중', '확인 중', '확인 중', '확인 중']);
  assert.deepEqual(v({ ok: true, db: 'demo-fallback', deps: [{ name: 'callbot', status: 'not-configured' }, { name: 'sms-gateway', status: 'not-configured' }] }), ['정상', '미설정', '미설정', '샘플']);
  assert.deepEqual(v({ ok: false, db: 'error', deps: [{ name: 'callbot', status: 'error' }, { name: 'sms-gateway', status: 'ok' }] }), ['점검', '점검', '설정됨', '오류']);
});

test('차트 날짜: 14일까지는 모두, 그 뒤로는 겹치지 않게 건너뛴다', () => {
  assert.equal(labelStep(7), 1);
  assert.equal(labelStep(14), 1);
  assert.equal(labelStep(30), 3);
  assert.equal(labelStep(90), 9);
});

test('알림 센터: 목록 모양 규칙이 화면 파일에 있다', () => {
  const src = read('app/(portal)/notifications/page.jsx');
  assert.match(src, /<style jsx/);
  const used = new Set([...src.matchAll(/className=["'{`]+([^"'`}]*noti-[^"'`}]*)/g)].flatMap((m) => m[1].match(/noti-[a-z]+/g) || []));
  assert.ok(used.size > 0);
  for (const c of used) assert.match(src, new RegExp(`\\.${c}\\b`), `${c} 규칙 없음`);
});

/* 체험 상태에서 고친 것 겹쳐 보이기 */

test('체험 줄 겹치기: 체험 응답만 기억하고, 새 줄은 맨 앞, 고친 줄은 제자리', () => {
  const map = new Map(); const base = '/api/x';
  const rows = [{ id: 'A', name: '가', in_use: true }, { id: 'B', name: '나', in_use: true }];
  assert.equal(keepDemoRow(base, { id: 'C', name: '다' }, map), false, 'DB 응답은 기억하지 않는다');
  assert.deepEqual(mergeDemoRows(base, rows, 2, {}, map), { rows, total: 2 });
  assert.equal(keepDemoRow(base, { id: 'C', name: '다', demo: true, isNew: true }, map), true);
  keepDemoRow(base, { id: 'B', in_use: false, updated: true, demo: true }, map);
  const m = mergeDemoRows(base, rows, 2, {}, map);
  assert.deepEqual(m.rows.map((r) => r.id), ['C', 'A', 'B']);
  assert.equal(m.total, 3);
  assert.deepEqual(m.rows[2], { id: 'B', name: '나', in_use: false });
  assert.deepEqual(mergeDemoRows('/api/y', rows, 2, {}, map), { rows, total: 2 }, '다른 목록에는 섞이지 않는다');
});

test('체험 줄 겹치기: 새 줄을 고쳐도 새 줄로 남고, 검색어와 상태에 맞을 때만 보인다', () => {
  const map = new Map(); const base = '/api/x';
  keepDemoRow(base, { id: 'C', name: '배송지 변경', status: '미운영', version: 1, demo: true, isNew: true }, map);
  keepDemoRow(base, { id: 'C', name: '배송지 변경', status: '미운영', version: 2, updated: true, demo: true }, map);
  assert.equal(mergeDemoRows(base, [], 0, {}, map).rows[0].version, 2);
  assert.equal(mergeDemoRows(base, [], 0, { q: '배송지' }, map).total, 1);
  assert.equal(mergeDemoRows(base, [], 0, { q: '영수증' }, map).total, 0);
  assert.equal(mergeDemoRows(base, [], 0, { status: '운영' }, map).total, 0);
  assert.equal(mergeDemoRows(base, [], 0, { status: '전체' }, map).total, 1);
  assert.equal(isDemoRow(null), false);
});

test('저장 API(체험): 버전을 올리고 이름, 유형, 수정자를 채워 돌려준다', async () => {
  delete process.env.DATABASE_URL;
  await import('./aliasloader.mjs');
  const { PUT } = await import('../app/api/scenarios/[id]/route.js');
  const id = demoScenarios[0].id;
  const call = (body, rid = id) => PUT(new Request('http://localhost/api/scenarios/' + rid, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { params: { id: rid } });
  const r = await (await call({ nodes: demoScenarios[0].nodes, base_version: 4 })).json();
  assert.equal(r.version, 5);
  assert.equal(r.name, demoScenarios[0].name);
  assert.equal(r.demo, true);
  assert.ok(r.updated_by && Number.isFinite(Date.parse(r.updated_at)));
  const n = await (await call({ name: '새 것', nodes: [], base_version: 1 }, 'S9999')).json();
  assert.equal(n.version, 2);
  assert.equal(n.name, '새 것');
});

test('화면: 추가와 저장 뒤에 체험 줄을 겹치고, 창에서만 보인다고 알린다', () => {
  for (const p of ['scenarios', 'docs']) {
    const src = read(`app/(portal)/${p}/page.jsx`);
    assert.equal((src.match(/L\.keepDemo\(data\)/g) || []).length, 2, p);
    assert.match(src, /DEMO_KEEP_NOTE/);
  }
  assert.match(read('app/(portal)/ums/page.jsx'), /L\.keepDemo\(data\)/);
});

test('견본 이력의 완료율은 여는 시각이 달라도 서비스별 전체 평균(77%)과 크게 어긋나지 않는다', async () => {
  const { demoMultimodal: mm } = await import('../lib/demo.js');
  const t0 = Date.UTC(2026, 11, 31, 3);
  for (let i = 0; i < 400; i++) {
    const rows = mm(48, t0 + i * 4 * 60000);
    const rate = rows.filter((r) => r.result === '완료').length / rows.length * 100;
    assert.ok(rate >= 72 && rate <= 82, `${i}번째 ${rate}`);
  }
});
