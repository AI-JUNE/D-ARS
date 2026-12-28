// D30: 시나리오의 100개 넘는 노드와 120자 넘는 라벨이 말없이 잘리지 않는다.
// 종전: 노드 102개가 배포 전 점검을 통과한 뒤 저장에서 100개만 남아 종료 노드가 사라지고, 150자 라벨은 120자만 남았다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

delete process.env.DATABASE_URL;
delete process.env.AUTH_ENFORCE;
await import('./aliasloader.mjs');
const { scenarioSaveIssues, limitIssues, labelLength, SCENARIO_MAX_NODES, NODE_LABEL_MAX } = await import('../lib/scenarioSave.js');
const { clampNodes } = await import('../lib/validate.js');
const { preflight } = await import('../lib/scenarioPreflight.js');
const list = await import('../app/api/scenarios/route.js');
const one = await import('../app/api/scenarios/[id]/route.js');

const flowOf = (count, label = '안내') => [
  { id: 1, type: 'VISUAL_LAUNCH', label: '화면' },
  ...Array.from({ length: count - 2 }, (_, i) => ({ id: i + 2, type: 'SHOW_CARD', label })),
  { id: count, type: 'END', label: '종료' },
];

test('1. 상한값과 잘라 내는 동작은 그대로(기존 시험과 같음)', () => {
  assert.equal(SCENARIO_MAX_NODES, 100);
  assert.equal(NODE_LABEL_MAX, 120);
  assert.equal(clampNodes(flowOf(102)).length, 100, '정리 함수는 여전히 자른다');
  assert.equal(clampNodes([{ id: 1, type: 'SHOW_CARD', label: 'a'.repeat(150) }])[0].label.length, 120);
});

test('2. 경계: 100개·120자는 통과, 101개·121자는 지금 값과 상한을 알림', () => {
  assert.deepEqual(scenarioSaveIssues(flowOf(100, 'a'.repeat(120))), []);
  assert.deepEqual(scenarioSaveIssues(flowOf(101)), ['노드는 100개까지 저장할 수 있습니다. 지금 101개입니다.']);
  assert.deepEqual(scenarioSaveIssues([{ id: 1, type: 'SHOW_CARD', label: 'a'.repeat(121) }]), ['#1 노드의 라벨이 120자를 넘습니다. 지금 121자입니다.']);
  const r = scenarioSaveIssues(flowOf(102, 'b'.repeat(150)));
  assert.equal(r[0], '노드는 100개까지 저장할 수 있습니다. 지금 102개입니다.');
  assert.equal(r.length, 1 + 100, '라벨 넘는 노드 100개 각각');
  assert.match(r[1], /^#2 노드의 라벨이 120자를 넘습니다\. 지금 150자입니다\.$/);
});

test('3. 글자 수는 서버 정리와 같은 셈(제어 문자·앞뒤 공백 제외), 이상한 값', () => {
  assert.equal(labelLength('  ' + 'a'.repeat(120) + '\n\t '), 120);
  assert.deepEqual(scenarioSaveIssues([{ id: 1, label: ` ${'a'.repeat(120)} ` }]), [], '공백 때문에 막지 않음');
  assert.equal(labelLength(null), 0);
  assert.equal(labelLength(undefined), 0);
  assert.equal(labelLength(12345), 5);
  for (const v of [null, undefined, 'x', {}]) assert.deepEqual(limitIssues(v), []);
  assert.deepEqual(limitIssues([null, 1, 'a']), []);
});

test('4. 배포 전 점검도 상한을 넘으면 걸린다(점검 통과 뒤 잘림 없음)', () => {
  const r = preflight(flowOf(102));
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((x) => x.code === 'limit' && /지금 102개/.test(x.text)));
  assert.equal(preflight(flowOf(100)).ok, true, '100개는 통과');
  assert.ok(preflight([{ id: 1, type: 'VISUAL_LAUNCH', label: 'a'.repeat(121) }, { id: 2, type: 'END', label: '종료' }]).issues.some((x) => x.code === 'limit'));
});

const req = (url, method, body) => new Request(url, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.30.0.1' }, body: JSON.stringify(body) });

test('5. API: PUT·POST 가 101개, 121자에 400, 100개·120자는 그대로 저장', async () => {
  const p = await one.PUT(req('http://x/api/scenarios/SC-1', 'PUT', { nodes: flowOf(101) }), { params: { id: 'SC-1' } });
  assert.equal(p.status, 400);
  assert.match((await p.json()).error, /노드는 100개까지 저장할 수 있습니다\. 지금 101개입니다\./);
  const c = await list.POST(req('http://x/api/scenarios', 'POST', { name: '긴 안내', nodes: [{ id: 1, type: 'VISUAL_LAUNCH', label: 'a'.repeat(121) }] }));
  assert.equal(c.status, 400);
  const ok = await list.POST(req('http://x/api/scenarios', 'POST', { name: '꽉 참', nodes: flowOf(100, 'a'.repeat(120)) }));
  assert.equal(ok.status, 201);
  const row = await ok.json();
  assert.equal(row.nodes.length, 100);
  assert.equal(row.nodes[99].type, 'END', '종료 노드가 남는다');
  assert.equal(row.nodes[1].label.length, 120);
});

test('7. 다시 봄: 문제가 많으면 앞 5건과 「외 n건」(오류 띠가 읽을 수 있는 길이)', async () => {
  const { saveBlockMessage, MAX_SHOWN } = await import('../lib/scenarioSave.js');
  const issues = scenarioSaveIssues(flowOf(102, 'b'.repeat(150)));
  const msg = saveBlockMessage(issues);
  assert.equal(MAX_SHOWN, 5);
  assert.ok(msg.startsWith('저장하지 않았습니다. 노드는 100개까지 저장할 수 있습니다. 지금 102개입니다.'));
  assert.ok(msg.endsWith(` 외 ${issues.length - 5}건.`));
  assert.ok(msg.length < 400, `너무 김: ${msg.length}자`);
  const five = issues.slice(0, 5);
  assert.equal(saveBlockMessage(five), `저장하지 않았습니다. ${five.join(' ')}`, '5건이면 「외」 없음');
  assert.equal(saveBlockMessage(issues.slice(0, 6)).endsWith(' 외 1건.'), true);
});

test('6. 화면: 저장 앞단 판정이 같은 함수(요청 0회, 편집 유지)이고 상한은 한 곳에서만 정함', () => {
  const page = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');
  assert.match(page, /saveBlockMessage\(scenarioSaveIssues\(cur\.nodes\)\)/);
  const v = readFileSync(new URL('../lib/validate.js', import.meta.url), 'utf8');
  assert.match(v, /maxNodes = SCENARIO_MAX_NODES/);
  assert.match(v, /clampStr\(n\?\.label, NODE_LABEL_MAX\)/);
});
