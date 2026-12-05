import test from 'node:test';
import assert from 'node:assert/strict';
import { groupDaily, readUnit, unitSuffix } from '../lib/statsGroup.js';

const rows = [
  { day: '2026-12-01', inbound: 10, multimodal: 5, completed: 3, dropped: 2 }, // 화
  { day: '2026-12-06', inbound: 4, multimodal: 1, completed: 1, dropped: 0 },  // 일
  { day: '2026-12-07', inbound: 6, multimodal: 2, completed: 2, dropped: 1 },  // 월
  { day: '2027-01-02', inbound: 1, multimodal: 1, completed: 0, dropped: 1 },
];

test('일별은 합치지 않고 날짜순으로 둔다', () => {
  const g = groupDaily([rows[2], rows[0]], 'day');
  assert.deepEqual(g.map((r) => r.day), ['2026-12-01', '2026-12-07']);
});

test('주별은 월요일 기준으로 합산한다', () => {
  const g = groupDaily(rows, 'week');
  assert.equal(g.length, 3);
  assert.equal(g[0].day, '2026-11-30');
  assert.equal(g[0].inbound, 14);
  assert.equal(g[1].day, '2026-12-07');
  assert.equal(g[1].inbound, 6);
});

test('월별은 달의 1일로 합산한다', () => {
  const g = groupDaily(rows, 'month');
  assert.deepEqual(g.map((r) => [r.day, r.inbound, r.dropped]), [['2026-12-01', 20, 3], ['2027-01-01', 1, 1]]);
});

test('잘못된 입력은 빈 배열, 잘못된 날짜 행은 건너뛴다', () => {
  assert.deepEqual(groupDaily(null, 'week'), []);
  assert.deepEqual(groupDaily([{ day: '2026-02-31', inbound: 1 }, { day: 'x' }, null], 'month'), []);
});

test('숫자가 아닌 값은 0으로 센다', () => {
  const g = groupDaily([{ day: '2026-12-01', inbound: 'a', completed: '3' }], 'day');
  assert.equal(g[0].inbound, 0);
  assert.equal(g[0].completed, 3);
});

test('알 수 없는 단위는 일별로 돌린다', () => {
  assert.equal(readUnit('year'), 'day');
  assert.equal(unitSuffix('week'), '주');
  assert.equal(groupDaily(rows, 'year').length, 4);
});
