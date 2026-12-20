import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, validateHours, checkExits, parseHHMM, isValidDate } from '../lib/hoursBranch.js';
import { preflight } from '../lib/scenarioPreflight.js';

const hours = { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' };
// 2026-12-21 은 월요일. KST 10:00 = UTC 01:00
const at = (iso) => new Date(iso);

test('평일 업무시간은 업무시간 출구', () => {
  assert.equal(classify(at('2026-12-21T01:00:00Z'), hours).exit, '업무시간');
});
test('평일 종료 시각과 야간은 시간 외 출구', () => {
  assert.equal(classify(at('2026-12-21T09:00:00Z'), hours).exit, '시간 외');
  assert.equal(classify(at('2026-12-20T15:00:00Z'), hours).exit, '시간 외');
});
test('주말은 시간 외 출구', () => {
  assert.equal(classify(at('2026-12-19T03:00:00Z'), hours).exit, '시간 외');
});
test('공휴일 달력에 든 날은 업무 시간이어도 공휴일 출구', () => {
  const r = classify(at('2026-12-25T01:00:00Z'), hours, ['2026-12-25']);
  assert.equal(r.exit, '공휴일');
  assert.equal(r.date, '2026-12-25');
});
test('한국 시간 자정 경계를 UTC 가 아닌 KST 날짜로 본다', () => {
  assert.equal(classify(at('2026-12-24T15:30:00Z'), hours, ['2026-12-25']).exit, '공휴일');
});
test('잘못된 설정이나 날짜는 시간 외로 안전하게 처리한다', () => {
  assert.equal(classify(at('2026-12-21T01:00:00Z'), { weekdays: [], start: '09:00', end: '18:00' }).reason, 'invalid');
  assert.equal(classify(new Date('x'), hours).exit, '시간 외');
});
test('설정 검증과 형식 검사', () => {
  assert.equal(validateHours(hours).ok, true);
  assert.equal(validateHours({ weekdays: [1], start: '18:00', end: '09:00' }).ok, false);
  assert.equal(validateHours({ weekdays: [7], start: '09:00', end: '18:00' }).ok, false);
  assert.equal(parseHHMM('24:00'), null);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('2026-12-25'), true);
});
test('출구 3개가 모두 연결돼야 한다', () => {
  assert.equal(checkExits({ 업무시간: 2, 공휴일: 3, '시간 외': 4 }).ok, true);
  assert.deepEqual(checkExits({ 업무시간: 2 }).missing, ['공휴일', '시간 외']);
  assert.equal(checkExits(null).ok, false);
});
test('배포 전 점검이 운영 시간 분기 노드 유형을 알고 있다', () => {
  const r = preflight([
    { id: 1, type: 'VISUAL_LAUNCH', label: '시작' },
    { id: 2, type: 'HOURS_BRANCH', label: '운영 시간 분기' },
    { id: 3, type: 'END', label: '종료' },
  ]);
  assert.equal(r.ok, true);
});
