import test from 'node:test';
import assert from 'node:assert/strict';
import { fixedHolidays, parseHolidayBulk, isValidDate } from '../lib/hoursBranch.js';

test('양력 고정 공휴일 8건을 연도에 맞춰 돌려준다', () => {
  const l = fixedHolidays(2027);
  assert.equal(l.length, 8);
  assert.equal(l[0], '2027-01-01');
  assert.equal(l[7], '2027-12-25');
  assert.ok(l.every(isValidDate));
});

test('연도가 숫자가 아니거나 범위 밖이면 빈 목록', () => {
  assert.deepEqual(fixedHolidays('abc'), []);
  assert.deepEqual(fixedHolidays(1999), []);
  assert.deepEqual(fixedHolidays(2101), []);
  assert.deepEqual(fixedHolidays(''), []);
  assert.deepEqual(fixedHolidays(2026.5), []);
});

test('이미 등록된 날짜는 중복으로 세어 건수에서 뺀다', () => {
  const r = parseHolidayBulk(fixedHolidays(2026).join(' '), ['2026-12-25', '2026-01-28']);
  assert.equal(r.count, 7);
  assert.deepEqual(r.duplicates, ['2026-12-25']);
  assert.ok(r.holidays.includes('2026-01-28'));
});

test('설날, 추석 같은 음력 공휴일은 포함하지 않는다', () => {
  const l = fixedHolidays(2026);
  assert.ok(!l.includes('2026-02-17'));
  assert.ok(!l.includes('2026-09-25'));
});
