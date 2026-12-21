import test from 'node:test';
import assert from 'node:assert/strict';
import { diffNodes, summarizeDiff } from '../lib/scenarioVersions.js';

const H = (config) => [{ id: 1, type: 'HOURS_BRANCH', label: '운영 시간', config }];

test('운영 시간 분기 설정만 바뀌어도 설정 변경으로 잡힌다', () => {
  const d = diffNodes(H({ start: '09:00', end: '18:00' }), H({ start: '09:00', end: '19:00' }));
  assert.equal(d.reconfigured.length, 1);
  assert.equal(d.changed, 1);
  assert.equal(summarizeDiff(d), '설정 변경 1');
});

test('설정이 같으면 변경 없음, 설정이 없는 노드끼리도 변경 없음', () => {
  assert.equal(diffNodes(H({ start: '09:00' }), H({ start: '09:00' })).changed, 0);
  assert.equal(diffNodes(H(undefined), H(null)).changed, 0);
});

test('설정 없음에서 설정 추가도 변경으로 본다', () => {
  assert.equal(diffNodes(H(undefined), H({ start: '09:00' })).reconfigured.length, 1);
});
