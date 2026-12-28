import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, validateHours, checkExits, parseHHMM, isValidDate, defaultConfig, sanitizeConfig, resolveExit, checkExitTargets } from '../lib/hoursBranch.js';
import { clampNodes } from '../lib/validate.js';
import { NODE_TYPES } from '../lib/ui.js';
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
  // D7 부터 시작이 종료보다 늦으면 야간 구간(다음 날 09:00 까지)으로 읽는다. 같은 값만 거부한다.
  assert.equal(validateHours({ weekdays: [1], start: '18:00', end: '09:00' }).ok, true);
  assert.equal(validateHours({ weekdays: [1], start: '09:00', end: '09:00' }).ok, false);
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
    { id: 2, type: 'HOURS_BRANCH', label: '운영 시간 분기', config: defaultConfig() },
    { id: 3, type: 'END', label: '종료' },
  ]);
  assert.equal(r.ok, true);
});

test('설정이 없거나 잘못된 운영 시간 분기 노드는 배포 전 점검에서 막힌다', () => {
  const base = [{ id: 1, type: 'VISUAL_LAUNCH', label: '시작' }, { id: 3, type: 'END', label: '종료' }];
  const none = preflight([base[0], { id: 2, type: 'HOURS_BRANCH', label: '분기' }, base[1]]);
  assert.equal(none.ok, false);
  assert.ok(none.issues.some((i) => i.code === 'hours-config'));
  const bad = defaultConfig();
  bad.hours.start = '18:00'; // 종료(18:00)와 같은 값 — D7 부터 19:00~18:00 은 야간 구간이라 정상
  const r = preflight([base[0], { id: 2, type: 'HOURS_BRANCH', label: '분기', config: bad }, base[1]]);
  assert.equal(r.ok, false);
});

test('sanitizeConfig: 잘못된 값은 버리고 기본값으로 채운다', () => {
  const c = sanitizeConfig({ hours: { weekdays: [1, 1, 9, 'x', 3], start: '25:00', end: '17:30' }, holidays: ['2026-12-25', '2026-13-40', '2026-12-25', 'abc'] });
  assert.deepEqual(c.hours.weekdays, [1, 3]);
  assert.equal(c.hours.start, '09:00');
  assert.equal(c.hours.end, '17:30');
  assert.deepEqual(c.holidays, ['2026-12-25']);
  assert.deepEqual(sanitizeConfig(null), defaultConfig());
});

test('clampNodes: 운영 시간 분기 노드만 설정을 보관한다', () => {
  const out = clampNodes([
    { id: 1, type: 'HOURS_BRANCH', label: 'a', config: { hours: { weekdays: [0], start: '08:00', end: '12:00' }, holidays: ['2027-01-01'] } },
    { id: 2, type: 'END', label: 'b', config: { x: 1 } },
  ]);
  assert.equal(out[0].config.hours.start, '08:00');
  assert.deepEqual(out[0].config.holidays, ['2027-01-01']);
  assert.equal('config' in out[1], false);
});

test('출구 연결: 지정이 없으면 다음 노드, 지정하면 그 노드로 이어진다', () => {
  const nodes = [
    { id: 1, type: 'VISUAL_LAUNCH', label: '시작' },
    { id: 2, type: 'HOURS_BRANCH', label: '분기', config: { ...defaultConfig(), exits: { 공휴일: 5 } } },
    { id: 3, type: 'SHOW_MENU', label: '메뉴' },
    { id: 5, type: 'END', label: '종료' },
  ];
  assert.equal(resolveExit(nodes, 1, '업무시간'), 3);
  assert.equal(resolveExit(nodes, 1, '공휴일'), 5);
  assert.deepEqual(checkExitTargets(nodes, 1), []);
});

test('출구 연결 점검: 없는 노드, 자기 자신, 되돌아가기, 다음 노드 없음을 막는다', () => {
  const mk = (exits) => [
    { id: 1, type: 'VISUAL_LAUNCH', label: '시작' },
    { id: 2, type: 'HOURS_BRANCH', label: '분기', config: { ...defaultConfig(), exits } },
    { id: 3, type: 'END', label: '종료' },
  ];
  assert.equal(checkExitTargets(mk({ 업무시간: 99 }), 1).length, 1);
  assert.equal(checkExitTargets(mk({ 공휴일: 2 }), 1).length, 1);
  assert.equal(checkExitTargets(mk({ '시간 외': 1 }), 1).length, 1);
  const last = [{ id: 1, type: 'HOURS_BRANCH', label: '분기', config: defaultConfig() }];
  assert.equal(checkExitTargets(last, 0).length, 3);
  const r = preflight(mk({ 업무시간: 99 }));
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.code === 'hours-exit'));
});

test('sanitizeConfig: 출구 연결은 정수 id 만 보관한다', () => {
  const c = sanitizeConfig({ exits: { 업무시간: 3, 공휴일: 'x', '시간 외': -1, 기타: 2 } });
  assert.deepEqual(c.exits, { 업무시간: 3 });
  assert.equal('exits' in sanitizeConfig({ exits: { 공휴일: 'x' } }), false);
});

test('팔레트에 운영 시간 분기 노드가 등록되어 있다', () => {
  assert.equal(NODE_TYPES.HOURS_BRANCH.name, '운영 시간 분기');
});
