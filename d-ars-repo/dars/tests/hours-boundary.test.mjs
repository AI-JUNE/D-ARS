import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, validateHours, sanitizeConfig, sanitizeClosures, parseHHMM, previewAt } from '../lib/hoursBranch.js';

const at = (kst) => new Date(`${kst}+09:00`);
const base = { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' };
const lunch = { ...base, breakStart: '12:00', breakEnd: '13:00' };

test('점심시간: 시작 시각부터 종료 직전까지 시간 외, 종료 시각에 다시 업무시간', () => {
  assert.equal(classify(at('2026-12-28T11:59:00'), lunch).exit, '업무시간');
  const r = classify(at('2026-12-28T12:00:00'), lunch);
  assert.equal(r.exit, '시간 외');
  assert.equal(r.reason, 'break');
  assert.equal(classify(at('2026-12-28T12:59:00'), lunch).reason, 'break');
  assert.equal(classify(at('2026-12-28T13:00:00'), lunch).exit, '업무시간');
});

test('점심시간 검증: 한쪽만 입력, 역순, 운영 시간 밖, 형식 오류는 거부', () => {
  assert.equal(validateHours(lunch).ok, true);
  assert.equal(validateHours({ ...base, breakStart: '12:00' }).ok, false);
  assert.equal(validateHours({ ...base, breakStart: '13:00', breakEnd: '12:00' }).ok, false);
  assert.equal(validateHours({ ...base, breakStart: '08:00', breakEnd: '10:00' }).ok, false);
  assert.equal(validateHours({ ...base, breakStart: '12:00', breakEnd: '19:00' }).ok, false);
  assert.equal(validateHours({ ...base, breakStart: 'ab', breakEnd: '13:00' }).ok, false);
});

test('종료 24:00: 23:59까지 운영, 다음 날 00:00은 시간 외', () => {
  const h = { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '24:00' };
  assert.equal(parseHHMM('24:00'), null);
  assert.equal(validateHours(h).ok, true);
  assert.equal(classify(at('2026-12-28T23:59:00'), h).exit, '업무시간');
  assert.equal(classify(at('2026-12-29T00:00:00'), h).reason, 'closed'); // 화요일 0시는 운영 시작 전
  assert.equal(validateHours({ ...h, end: '25:00' }).ok, false);
  assert.equal(sanitizeConfig({ hours: h }).hours.end, '24:00');
  assert.equal(validateHours({ ...base, start: '24:00', end: '24:00' }).ok, false); // 시작 24:00 은 허용 안 함
});

test('임시 휴무: 기간 양끝 포함, 공휴일보다 먼저 적용, 기간 밖은 정상', () => {
  const closures = [{ from: '2026-12-29', to: '2026-12-31' }];
  assert.equal(classify(at('2026-12-28T10:00:00'), base, [], closures).exit, '업무시간');
  assert.equal(classify(at('2026-12-29T10:00:00'), base, [], closures).reason, 'closure');
  assert.equal(classify(at('2026-12-31T23:59:00'), base, [], closures).reason, 'closure');
  assert.equal(classify(at('2027-01-01T10:00:00'), base, [], closures).exit, '업무시간');
  assert.equal(classify(at('2026-12-30T10:00:00'), base, ['2026-12-30'], closures).reason, 'closure');
});

test('임시 휴무와 공휴일이 겹치지 않는 날, 공휴일 휴일은 그대로 공휴일 출구', () => {
  const closures = [{ from: '2026-12-29', to: '2026-12-29' }];
  assert.equal(classify(at('2026-12-25T10:00:00'), base, ['2026-12-25'], closures).exit, '공휴일');
});

test('자정 경계: 한국 시간 기준으로 날짜가 바뀐다', () => {
  assert.equal(classify(new Date('2026-12-24T15:00:00Z'), base, ['2026-12-25']).exit, '공휴일');
  assert.equal(classify(new Date('2026-12-24T14:59:00Z'), base, ['2026-12-25']).exit, '시간 외'); // 24일 23:59 KST, 업무 종료 후
});

test('임시 휴무 정리: 잘못된 항목, 거꾸로 된 기간, 비배열은 버린다', () => {
  assert.deepEqual(sanitizeClosures(null), []);
  assert.deepEqual(sanitizeClosures([{ from: '2026-12-31', to: '2026-12-29' }, { from: 'x', to: '2026-12-29' }, null, { from: '2026-02-30', to: '2026-03-01' }]), []);
  assert.deepEqual(sanitizeClosures([{ from: '2026-12-29', to: '2026-12-29', extra: 1 }]), [{ from: '2026-12-29', to: '2026-12-29' }]);
});

test('설정 저장 정리: 점심시간과 임시 휴무 보존, 잘못된 값은 제외', () => {
  const c = sanitizeConfig({ hours: lunch, closures: [{ from: '2026-12-29', to: '2026-12-30' }, { from: 'bad', to: 'x' }] });
  assert.equal(c.hours.breakStart, '12:00');
  assert.equal(c.hours.breakEnd, '13:00');
  assert.deepEqual(c.closures, [{ from: '2026-12-29', to: '2026-12-30' }]);
  const d = sanitizeConfig({ hours: { ...base, breakStart: '12:00' } });
  assert.equal(d.hours.breakStart, undefined);
  assert.equal(d.closures, undefined);
});

test('미리 보기에도 점심시간과 임시 휴무 반영', () => {
  const nodes = [{ id: 1, label: '운영', config: sanitizeConfig({ hours: lunch, closures: [{ from: '2026-12-29', to: '2026-12-29' }] }) }, { id: 2, label: '다음' }];
  assert.equal(previewAt(nodes, 0, '2026-12-28T12:30').reason, 'break');
  assert.equal(previewAt(nodes, 0, '2026-12-29T10:00').reason, 'closure');
  assert.equal(previewAt(nodes, 0, '2026-12-28T10:00').exit, '업무시간');
});
