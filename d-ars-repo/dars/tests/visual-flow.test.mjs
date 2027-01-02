// tests/visual-flow.test.mjs: 편집기에서 저장한 시나리오 단계가 고객 화면에 나온다
// 가짜 DB(닿지 않는 DATABASE_URL 과 neon fetchFunction 가로채기). 실제 DB 나 외부로는 아무것도 보내지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flowSteps, pickScenario, currentStepIndex, buildFlow, readFlow, FLOW_LABEL_MAX } from '../lib/visualFlow.js';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
process.env.CPAAS_PROVIDER = 'mock';
await import('./aliasloader.mjs');

const NODES = [
  { id: 1, type: 'VISUAL_LAUNCH', label: '시작 화면' },
  { id: 2, type: 'SHOW_CARD', label: '주문 상세' },
  { id: 3, type: 'HOURS_BRANCH', label: '운영 시간 분기', config: {} },
  { id: 4, type: 'REQUEST_DOC', label: '<img src=x onerror=alert(1)>' },
  { id: 5, type: 'END', label: '종료' },
];
const ROW = { id: 'SC-9', name: '반품 문의', status: '운영', nodes: NODES };

test('1. 화면 단계: 안쪽 동작(런칭, 분기)과 빈 글, 모르는 종류는 빼고 글은 그대로 글자로 둔다', () => {
  const steps = flowSteps([...NODES, { type: 'NOPE', label: 'x' }, { type: 'SHOW_MENU', label: '  ' }, null]);
  assert.deepEqual(steps.map((s) => s.type), ['SHOW_CARD', 'REQUEST_DOC', 'END']);
  assert.equal(steps[1].label, '<img src=x onerror=alert(1)>');
  assert.equal(flowSteps([{ type: 'SHOW_CARD', label: 'a\u202eb\n' + 'c'.repeat(300) }])[0].label.length, FLOW_LABEL_MAX);
  assert.deepEqual(flowSteps('no'), []);
});

test('2. 고르기: 「운영」만, ID 먼저, 이름은 하나뿐일 때만', () => {
  assert.equal(pickScenario([ROW], 'SC-9'), ROW);
  assert.equal(pickScenario([ROW], '반품 문의'), ROW);
  assert.equal(pickScenario([{ ...ROW, status: '미운영' }], 'SC-9'), null);
  assert.equal(pickScenario([ROW, { ...ROW, id: 'SC-10' }], '반품 문의'), null);
  assert.equal(pickScenario([ROW], '복지 상담'), null);
  assert.equal(pickScenario([ROW], null), null);
});

test('3. 지금 단계: 콜봇 node 의 종류가 하나뿐일 때만', () => {
  const steps = flowSteps(NODES);
  assert.equal(currentStepIndex(steps, 'REQUEST_DOC'), 1);
  assert.equal(currentStepIndex(steps, 'SHOW_DOCS'), null);
  assert.equal(currentStepIndex(steps, 'VISUAL_LAUNCH'), null);
  assert.equal(currentStepIndex([...steps, { type: 'SHOW_CARD', label: '둘째' }], 'SHOW_CARD'), null);
});

test('4. 보일 것이 종료 단계뿐이면 종전 화면', () => {
  assert.equal(buildFlow([{ ...ROW, nodes: [NODES[0], NODES[4]] }], 'SC-9', null), null);
  assert.deepEqual(buildFlow([ROW], 'SC-9', 'SHOW_CARD').current, 0);
});

test('5. 화면이 받은 값 확인: 꼴이 틀리면 null', () => {
  assert.equal(readFlow(undefined), null);
  assert.equal(readFlow({ steps: [] }), null);
  assert.equal(readFlow({ steps: [{ label: 3 }] }), null);
  assert.deepEqual(readFlow({ steps: [{ label: 'a', x: 1 }], current: 5 }), { steps: [{ label: 'a' }], current: null });
});

// ── 상태 API ──
const { neonConfig } = await import('@neondatabase/serverless');
let session = { scenario: 'SC-9', node: 'REQUEST_DOC' };
let scenarios = [ROW];
let scenarioError = false;
const seen = [];
const TYPE = { version: 23, step: 23, nodes: 114 };
const answer = (rows) => {
  const keys = rows[0] ? Object.keys(rows[0]) : [];
  return new Response(JSON.stringify({
    command: 'SELECT', rowCount: rows.length, rowAsArray: false,
    fields: keys.map((name) => ({ name, dataTypeID: TYPE[name] || 25 })),
    rows: rows.map((r) => keys.map((k) => (r[k] == null ? null : typeof r[k] === 'object' ? JSON.stringify(r[k]) : String(r[k])))),
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};
neonConfig.fetchFunction = async (_url, init) => {
  const q = JSON.parse(init?.body || '{}');
  seen.push(q);
  if (/from scenarios/.test(q.query)) {
    if (scenarioError) throw new TypeError('fetch failed');
    return answer(scenarios);
  }
  if (/select gen/.test(q.query)) return answer([{ gen: null }]);
  return answer([{ node: session.node, step: 2, status: '진행', scenario: session.scenario }]);
};

const state = await import('../app/api/visual/state/route.js');
const { signLink } = await import('../lib/cpaas/index.js');
const OLD_KEYS = ['ok', 'sessionId', 'node', 'step', 'status', 'scenario', 'gen'];
const read = async (extra = '') => {
  seen.length = 0;
  const r = await state.GET(new Request(`http://x/api/visual/state?s=${encodeURIComponent(signLink('VS-FLOW'))}${extra}`));
  assert.equal(r.status, 200);
  return r.json();
};

test('6. 상태 API: 고른 「운영」 시나리오의 단계 라벨만 싣는다(번호, 설정, 수정자 없음)', async () => {
  const d = await read();
  assert.deepEqual(Object.keys(d), [...OLD_KEYS, 'flow']);
  assert.deepEqual(d.flow, { steps: [{ label: '주문 상세' }, { label: '<img src=x onerror=alert(1)>' }, { label: '종료' }], current: 1 });
  const q = seen.find((x) => /from scenarios/.test(x.query));
  assert.ok(q.params.includes('SC-9') && q.params.includes('운영'));
});

test('7. 상태 API: 맞는 시나리오가 없으면 종전 응답 꼴 그대로, 주소의 값으로는 고를 수 없다', async () => {
  session = { scenario: '복지 상담', node: 'SHOW_DOCS' }; scenarios = [];
  assert.deepEqual(Object.keys(await read('&scenario=SC-9')), OLD_KEYS);
  assert.ok(seen.find((x) => /from scenarios/.test(x.query)).params.every((p) => p !== 'SC-9'));
  session = { scenario: null, node: null };
  assert.deepEqual(Object.keys(await read()), OLD_KEYS);
  assert.equal(seen.some((x) => /from scenarios/.test(x.query)), false);
});

test('8. 상태 API: 시나리오 조회만 실패하면 503 이 아니라 flowStale', async () => {
  session = { scenario: 'SC-9', node: null }; scenarios = [ROW]; scenarioError = true;
  const d = await read();
  assert.equal(d.flowStale, true);
  assert.equal(d.flow, undefined);
  scenarioError = false;
});

test('9. 화면: 단계 글을 HTML 로 넣지 않고, 단계가 없으면 6단계와 메뉴를 그대로 둔다', () => {
  const page = readFileSync(new URL('../app/visual/page.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /dangerouslySetInnerHTML|innerHTML/);
  assert.match(page, /\{flow \? <FlowSteps flow=\{flow\}/);
  assert.match(page, /!flow && MENU\.map/);
  assert.match(page, /if \(!d\.flowStale\)/);
});

test('10. 편집 화면: 「운영」으로 바꾸는 단추와 고객에게 보인다는 안내가 있다', () => {
  const src = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');
  assert.match(src, /'운영으로 바꾸기'/);
  assert.match(src, /고객 화면에 단계 라벨이 그대로 보입니다/);
});
