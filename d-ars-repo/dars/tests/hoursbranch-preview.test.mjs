import test from 'node:test';
import assert from 'node:assert/strict';
import { describeBranches, previewAt, defaultConfig } from '../lib/hoursBranch.js';

const mk = (exits, holidays = []) => [
  { id: 1, label: '환영 인사' },
  { id: 2, label: '운영 시간 분기', config: { ...defaultConfig(), holidays, ...(exits ? { exits } : {}) } },
  { id: 3, label: '업무 메뉴' },
  { id: 4, label: '휴무 안내' },
];

test('분기 요약: 지정이 없으면 다음 노드, 지정하면 그 노드', () => {
  const b = describeBranches(mk({ '공휴일': 4 }), 1);
  assert.equal(b.length, 3);
  assert.deepEqual(b.map((x) => x.pos), [2, 3, 2]);
  assert.deepEqual(b.map((x) => x.explicit), [false, true, false]);
  assert.equal(b[1].label, '휴무 안내');
});

test('분기 요약: 다음 노드가 없으면 연결 없음', () => {
  const nodes = mk().slice(0, 2);
  const b = describeBranches(nodes, 1);
  assert.ok(b.every((x) => x.pos === -1 && x.id === null));
});

test('미리 보기: 평일 낮, 야간, 공휴일을 한국 시간으로 판정', () => {
  const nodes = mk({ '공휴일': 4, '시간 외': 4 }, ['2026-12-25']);
  assert.equal(previewAt(nodes, 1, '2026-12-21T10:00').exit, '업무시간');
  assert.equal(previewAt(nodes, 1, '2026-12-21T10:00').target.pos, 2);
  const night = previewAt(nodes, 1, '2026-12-21T22:30');
  assert.equal(night.exit, '시간 외');
  assert.equal(night.target.label, '휴무 안내');
  assert.equal(previewAt(nodes, 1, '2026-12-25T10:00').exit, '공휴일');
});

test('미리 보기: 형식 오류, 없는 날짜, 분기 노드가 아닌 위치는 null', () => {
  const nodes = mk();
  assert.equal(previewAt(nodes, 1, ''), null);
  assert.equal(previewAt(nodes, 1, '2026-12-21 10:00'), null);
  assert.equal(previewAt(nodes, 1, '2026-02-30T10:00'), null);
  assert.equal(previewAt(nodes, 0, '2026-12-21T10:00'), null);
});
