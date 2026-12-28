// tests/hours-night.test.mjs — D7: 야간 구간, 편집 화면의 점심시간과 임시 휴무 입력
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, validateHours, isOvernight, describeHours, addClosure, sanitizeConfig, previewAt, isAllDay, ALL_DAY } from '../lib/hoursBranch.js';

const at = (kst) => new Date(`${kst}+09:00`);
// 2026-12-28 월요일. 평일 22:00 ~ 다음 날 06:00
const night = { weekdays: [1, 2, 3, 4, 5], start: '22:00', end: '06:00' };

test('1. 야간 구간: 자정 앞뒤 1분과 시작·끝 경계', () => {
  assert.equal(isOvernight(night), true);
  assert.equal(validateHours(night).ok, true);
  assert.equal(classify(at('2026-12-28T21:59:00'), night).exit, '시간 외');
  assert.equal(classify(at('2026-12-28T22:00:00'), night).exit, '업무시간');
  assert.equal(classify(at('2026-12-28T23:59:00'), night).exit, '업무시간');
  assert.equal(classify(at('2026-12-29T00:00:00'), night).exit, '업무시간'); // 월요일 밤에서 이어짐
  assert.equal(classify(at('2026-12-29T00:01:00'), night).exit, '업무시간');
  assert.equal(classify(at('2026-12-29T05:59:00'), night).exit, '업무시간');
  assert.equal(classify(at('2026-12-29T06:00:00'), night).exit, '시간 외');
  assert.equal(classify(at('2026-12-29T12:00:00'), night).exit, '시간 외');
});

test('2. 야간 구간의 요일은 시작하는 날 기준: 금요일 밤은 토요일 새벽까지, 일요일 밤은 운영 안 함', () => {
  assert.equal(classify(at('2027-01-02T03:00:00'), night).exit, '업무시간'); // 토 03시 ← 금 22시 구간
  assert.equal(classify(at('2027-01-02T22:30:00'), night).exit, '시간 외'); // 토요일 밤은 운영 안 함
  assert.equal(classify(at('2027-01-04T03:00:00'), night).exit, '시간 외'); // 월 03시 ← 일요일 밤(운영 안 함)
});

test('3. 휴일과 겹침: 새벽 시간이 공휴일·임시 휴무 날짜면 그 날짜로 판정', () => {
  // 2026-12-31(목) 22시 ~ 2027-01-01(금, 신정) 06시
  assert.equal(classify(at('2026-12-31T23:00:00'), night, ['2027-01-01']).exit, '업무시간');
  assert.equal(classify(at('2027-01-01T01:00:00'), night, ['2027-01-01']).exit, '공휴일');
  const closures = [{ from: '2026-12-29', to: '2026-12-29' }];
  assert.equal(classify(at('2026-12-28T23:30:00'), night, [], closures).exit, '업무시간');
  assert.equal(classify(at('2026-12-29T02:00:00'), night, [], closures).reason, 'closure');
});

test('4. 시작과 끝이 같은 값, 빈 값, 24시간 운영', () => {
  assert.equal(validateHours({ ...night, start: '06:00', end: '06:00' }).ok, false);
  assert.match(validateHours({ ...night, start: '00:00', end: '00:00' }).issues.join(), /같습니다/);
  assert.equal(validateHours({ ...night, start: '', end: '06:00' }).ok, false);
  assert.equal(validateHours({ ...night, start: '22:00', end: '' }).ok, false);
  assert.equal(classify(at('2026-12-29T01:00:00'), { ...night, end: '' }).reason, 'invalid');
  const all = { weekdays: [1], start: '00:00', end: '24:00' };
  assert.equal(isOvernight(all), false);
  assert.equal(classify(at('2026-12-28T00:00:00'), all).exit, '업무시간');
  assert.equal(classify(at('2026-12-28T23:59:00'), all).exit, '업무시간');
});

test('5. 야간 구간의 휴게: 자정 앞이나 뒤 한쪽 안이면 받고, 구간 밖이면 거부', () => {
  const b = (bs, be) => validateHours({ ...night, breakStart: bs, breakEnd: be });
  assert.equal(b('02:00', '03:00').ok, true);
  assert.equal(b('23:00', '23:30').ok, true);
  assert.equal(b('12:00', '13:00').ok, false);
  assert.equal(b('05:30', '07:00').ok, false);
  const h = { ...night, breakStart: '02:00', breakEnd: '03:00' };
  assert.equal(classify(at('2026-12-29T02:30:00'), h).reason, 'break');
  assert.equal(classify(at('2026-12-29T03:00:00'), h).exit, '업무시간');
});

test('6. 저장 정리와 미리 보기에 야간 구간 유지, 한 줄 설명', () => {
  const c = sanitizeConfig({ hours: night });
  assert.equal(c.hours.start, '22:00');
  assert.equal(c.hours.end, '06:00');
  assert.equal(describeHours(night), '22:00~다음 날 06:00');
  assert.equal(describeHours({ start: '09:00', end: '18:00' }), '09:00~18:00');
  const nodes = [{ id: 1, label: '야간', config: c }, { id: 2, label: '다음' }];
  assert.equal(previewAt(nodes, 0, '2026-12-29T01:00').exit, '업무시간');
  assert.equal(previewAt(nodes, 0, '2026-12-29T07:00').exit, '시간 외');
});

test('7. 임시 휴무 추가: 하루짜리, 기간, 역순, 형식 오류, 중복, 정렬', () => {
  let r = addClosure([], '2026-12-31', '');
  assert.deepEqual(r, { closures: [{ from: '2026-12-31', to: '2026-12-31' }], error: '' });
  r = addClosure(r.closures, '2026-12-24', '2026-12-26');
  assert.deepEqual(r.closures.map((x) => x.from), ['2026-12-24', '2026-12-31']);
  assert.match(addClosure(r.closures, '2026-12-26', '2026-12-24').error, /앞입니다/);
  assert.match(addClosure(r.closures, '', '').error, /형식/);
  assert.match(addClosure(r.closures, '2026-02-30', '').error, /형식/);
  assert.match(addClosure(r.closures, '2026-12-31', '2026-12-31').error, /이미/);
  assert.equal(addClosure(null, '2026-12-31').closures.length, 1);
  const full = Array.from({ length: 100 }, (_, i) => ({ from: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`, to: '2027-02-01' }));
  assert.match(addClosure(full, '2028-01-01').error, /100건/);
});

test('9. 다시 봄: 24시간 운영은 시각 칸이 아니라 선택 칸으로(시각 칸은 24:00 을 못 넣음)', () => {
  // 같은 시각 오류 문구가 입력할 수 없는 「24:00」 대신 선택 칸을 가리킨다
  const msg = validateHours({ ...night, start: '00:00', end: '00:00' }).issues.join();
  assert.match(msg, /「24시간 운영」을 선택/);
  assert.doesNotMatch(msg, /24:00 으로 입력/);
  assert.equal(isAllDay(ALL_DAY), true);
  assert.equal(isAllDay({ start: '00:00', end: '00:00' }), false);
  assert.equal(isAllDay({ start: '09:00', end: '24:00' }), false);
  assert.equal(isAllDay(null), false);
  const all = { weekdays: [0, 1, 2, 3, 4, 5, 6], ...ALL_DAY };
  assert.equal(validateHours(all).ok, true);
  assert.equal(sanitizeConfig({ hours: all }).hours.end, '24:00', '저장 정리 뒤에도 24:00 유지');
  assert.equal(classify(at('2026-12-28T23:59:00'), all).exit, '업무시간');
  // 화면: 선택 칸이 ALL_DAY 를 넣고, 켜져 있으면 시각 칸을 숨기며, 24:00 을 빈 시각 칸에 그대로 넣지 않는다
  const ed = readFileSync(new URL('../lib/HoursBranchEditor.jsx', import.meta.url), 'utf8');
  assert.match(ed, /checked=\{isAllDay\(cfg\.hours\)\}/);
  assert.match(ed, /\{ \.\.\.ALL_DAY \}/);
  assert.match(ed, /isAllDay\(cfg\.hours\) \? \(/);
  assert.match(ed, /cfg\.hours\.end === '24:00' \? '' : cfg\.hours\.end/);
  assert.match(ed, /종료 24:00\(자정까지\)/);
  assert.match(ed, /setCErr\(''\);\s+\/\/ 지운 뒤/);
});

test('8. 편집 화면에 점심시간과 임시 휴무 입력칸이 있고 새 메뉴는 없다', () => {
  const ed = readFileSync(new URL('../lib/HoursBranchEditor.jsx', import.meta.url), 'utf8');
  assert.match(ed, /점심 시작/);
  assert.match(ed, /점심 종료/);
  assert.match(ed, /type="date"/);
  assert.match(ed, /addClosure\(closures, cFrom, cTo\)/);
  assert.match(ed, /aria-label=\{`임시 휴무 \$\{t\} 삭제`\}/);
  assert.match(ed, /isOvernight\(cfg\.hours\)/);
});
