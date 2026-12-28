// D29: 지운 노드의 번호를 새 노드가 물려받아 출구가 엉뚱한 곳으로 가지 않는다.
// 종전: 「시간 외」 출구가 가리키던 #5 를 지우고 「상담사 연결」을 넣으면 다시 5번을 받아
// 토요일 22시가 상담사 연결로 갔고, 배포 전 점검은 0건이었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { usedMaxId, nextNodeId, appendNode, removeNode } from '../lib/scenarioNodes.js';
import { previewAt, sanitizeConfig } from '../lib/hoursBranch.js';
import { preflight } from '../lib/scenarioPreflight.js';
import { clampNodes } from '../lib/validate.js';

const hours = { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' };
const flow = () => [
  { id: 1, type: 'VISUAL_LAUNCH', label: '화면' },
  { id: 2, type: 'HOURS_BRANCH', label: '운영 시간', config: { hours, holidays: [], exits: { 업무시간: 3, 공휴일: 4, '시간 외': 5 } } },
  { id: 3, type: 'SHOW_MENU', label: '업무 메뉴' },
  { id: 4, type: 'SHOW_CARD', label: '휴일 안내' },
  { id: 5, type: 'SHOW_CARD', label: '시간 외 안내' },
  { id: 6, type: 'END', label: '종료' },
];
// 종전 식(화면에 있던 그대로)
const oldNext = (nodes) => Math.max(0, ...nodes.map((n) => n.id)) + 1;

test('1. 재현: 종전 식은 출구가 가리키던 지운 번호 5 를 새 노드(상담사 연결)에 다시 준다', () => {
  // 맨 뒤(종료 #6) 앞의 #5 를 지운 뒤 #6 도 지우면 최댓값이 4 → 새 노드가 5 를 받는다.
  let ns = flow().filter((n) => n.id !== 5 && n.id !== 6);
  assert.equal(oldNext(ns), 5, '종전에는 지운 번호 5 를 다시 씀');
  ns = [...ns, { id: 5, type: 'CHANNEL_SWITCH', label: '상담사 연결' }, { id: 7, type: 'END', label: '종료' }];
  const sat22 = '2027-01-02T22:00'; // 토요일 22시
  const r = previewAt(ns, 1, sat22);
  assert.equal(r.exit, '시간 외');
  assert.equal(r.target.label, '상담사 연결', '시간 외 출구가 상담사 연결로 감');
  assert.equal(preflight(ns).issues.filter((x) => x.code === 'hours-exit').length, 0, '점검도 못 잡았음');
});

test('2. 새 번호는 노드 번호와 출구가 가리키는 번호보다 큼, 끊긴 연결은 점검에 걸림', () => {
  let ns = removeNode(flow(), 5);
  ns = removeNode(ns, 6);
  assert.equal(usedMaxId(ns), 5, '출구가 가리키는 5 도 쓰인 번호');
  ns = appendNode(ns, 'CHANNEL_SWITCH', '상담사 연결');
  assert.equal(ns[ns.length - 1].id, 6);
  ns = appendNode(ns, 'END', '종료');
  assert.equal(ns[ns.length - 1].id, 7);
  const r = previewAt(ns, 1, '2027-01-02T22:00');
  assert.notEqual(r.target.label, '상담사 연결');
  const hits = preflight(ns).issues.filter((x) => x.code === 'hours-exit');
  assert.deepEqual(hits.map((x) => x.text), ['#2 운영 시간 분기: 시간 외 출구가 없는 노드를 가리킵니다.']);
});

test('3. 저장하고 다시 연 뒤에 더해도 같음(정리 단계를 거친 노드에도 출구 값이 남음)', () => {
  const saved = JSON.parse(JSON.stringify(clampNodes(removeNode(removeNode(flow(), 5), 6))));
  assert.equal(saved[1].config.exits['시간 외'], 5);
  assert.equal(nextNodeId(saved), 6);
});

test('4. 그대로: 기존 번호, 순서, 출구 미지정이면 다음 노드, 빈 목록과 이상한 값', () => {
  const ns = appendNode(flow(), 'SHOW_CARD', '추가');
  assert.deepEqual(ns.slice(0, 6), flow(), '기존 노드는 그대로');
  assert.equal(ns[6].id, 7);
  assert.equal(nextNodeId([]), 1);
  assert.equal(nextNodeId(null), 1);
  assert.equal(nextNodeId([null, 'x', { id: 'a' }, { id: 3 }, { id: 2, config: { exits: { 공휴일: 'x', 업무시간: 9 } } }]), 10);
  assert.equal(nextNodeId([{ id: 2.5 }]), 3);
  const plain = appendNode([{ id: 1, type: 'VISUAL_LAUNCH', label: '화면' }], 'HOURS_BRANCH', '운영 시간', { config: sanitizeConfig({}) });
  assert.equal(plain[1].id, 2);
  assert.equal(plain[1].config.hours.start, '09:00');
  assert.deepEqual(removeNode(flow(), 99), flow(), '없는 번호를 지우면 그대로');
  assert.deepEqual(removeNode(undefined, 1), []);
  // 출구 미지정이면 다음 노드 규칙(그대로)
  const noExit = [{ id: 1, type: 'HOURS_BRANCH', label: '운영', config: { hours } }, { id: 2, type: 'END', label: '종료' }];
  assert.equal(previewAt(noExit, 0, '2027-01-02T22:00').target.id, 2);
});

test('5. 화면이 이 함수를 쓰고 종전 식이 남지 않음', () => {
  const src = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');
  assert.match(src, /appendNode\(cur\.nodes, type, NODE_TYPES\[type\]\.name/);
  assert.match(src, /removeNode\(cur\.nodes, id\)/);
  assert.doesNotMatch(src, /Math\.max\(0,\.\.\.cur\.nodes/);
});
