import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHolidayBulk } from '../lib/hoursBranch.js';

test('쉼표, 공백, 줄바꿈으로 구분한 날짜를 정렬해 추가한다', () => {
  const r = parseHolidayBulk('2027-01-01, 2026-12-25\n2026-12-31', []);
  assert.deepEqual(r.holidays, ['2026-12-25', '2026-12-31', '2027-01-01']);
  assert.equal(r.count, 3);
  assert.deepEqual(r.invalid, []);
});

test('기존 목록과 입력 안의 중복은 한 번만 두고 중복으로 알린다', () => {
  const r = parseHolidayBulk('2026-12-25 2026-12-25 2027-01-01', ['2026-12-25']);
  assert.deepEqual(r.holidays, ['2026-12-25', '2027-01-01']);
  assert.equal(r.count, 1);
  assert.deepEqual(r.duplicates, ['2026-12-25', '2026-12-25']);
});

test('형식이 틀리거나 없는 날짜는 invalid 로 모은다', () => {
  const r = parseHolidayBulk('2026-02-30, 12/25, 2026-12-25', []);
  assert.deepEqual(r.invalid, ['2026-02-30', '12/25']);
  assert.equal(r.count, 1);
});

test('빈 입력은 변화가 없다', () => {
  const r = parseHolidayBulk('  ', ['2026-12-25']);
  assert.equal(r.count, 0);
  assert.deepEqual(r.holidays, ['2026-12-25']);
});
