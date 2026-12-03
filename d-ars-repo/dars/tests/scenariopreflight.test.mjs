import test from 'node:test';
import assert from 'node:assert/strict';
import { preflight } from '../lib/scenarioPreflight.js';

const ok = [
  { id: 1, type: 'VISUAL_LAUNCH', label: '시작' },
  { id: 2, type: 'SHOW_MENU', label: '메뉴' },
  { id: 3, type: 'END', label: '종료' },
];
const codes = (r) => r.issues.map((i) => i.code);

test('정상 시나리오는 통과한다', () => {
  const r = preflight(ok);
  assert.equal(r.ok, true);
  assert.deepEqual(r.issues, []);
});

test('빈 목록, null 은 실패한다', () => {
  assert.deepEqual(codes(preflight([])), ['empty']);
  assert.equal(preflight(null).ok, false);
});

test('런칭, 종료 누락과 런칭 중복을 찾는다', () => {
  assert.ok(codes(preflight([ok[1]])).includes('no-launch'));
  assert.ok(codes(preflight([ok[0], ok[1]])).includes('no-end'));
  assert.ok(codes(preflight([ok[0], { id: 9, type: 'VISUAL_LAUNCH', label: 'b' }, ok[2]])).includes('multi-launch'));
});

test('종료 뒤 노드와 첫 노드가 아닌 런칭을 찾는다', () => {
  const r = preflight([ok[0], ok[2], ok[1]]);
  assert.ok(codes(r).includes('after-end'));
  assert.ok(codes(preflight([ok[1], ok[0], ok[2]])).includes('launch-not-first'));
});

test('빈 라벨, 알 수 없는 유형, 미저장 변경을 찾는다', () => {
  const r = preflight([ok[0], { id: 2, type: 'X', label: ' ' }, ok[2]], { dirty: true });
  assert.deepEqual(codes(r).sort(), ['empty-label', 'unknown-type', 'unsaved']);
});
