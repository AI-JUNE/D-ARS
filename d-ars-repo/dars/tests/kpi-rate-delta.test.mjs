// tests/kpi-rate-delta.test.mjs — D36: 완료율이 올랐는데 「89.4% 하락」으로 보이지 않기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lastDelta } from '../lib/kpi.js';
import { completeDays, dayDelta, rateOf, rateDelta, completionText, NO_RECORDS } from '../lib/kpiDelta.js';

// 한국 시각 2026-12-29 09:00 (= 00:00Z)
const NOW = new Date('2026-12-29T00:00:00Z');
const ROWS = [
  { day: '2026-12-27', multimodal: 100, completed: 80 },
  { day: '2026-12-28', multimodal: 200, completed: 180 },
  { day: '2026-12-29', multimodal: 20, completed: 19 },
];

test('1. 재현 입력: 종전 셈은 89.4% 하락, 새 셈은 끝난 하루끼리 완료율 %p 상승', () => {
  assert.deepEqual(lastDelta(ROWS, 'completed'), { text: '89.4%', dir: 'down' }, '종전 결함 재현');
  const d = rateDelta(ROWS, 'completed', 'multimodal', NOW);
  // 12-27 80% → 12-28 90% = +10%p (오늘 12-29 은 끝나지 않아 뺌)
  assert.deepEqual(d, { text: '10%p', dir: 'up' });
});

test('2. 오늘(한국 날짜)을 빼는 경계: 한국 00:00·08:59·23:59, 날짜를 Date·시각 꼴로 받아도 같음', () => {
  const at = (iso) => new Date(iso);
  // 한국 12-29 00:00 = 12-28T15:00Z → 12-29 줄은 오늘이라 빠짐
  assert.deepEqual(completeDays(ROWS, at('2026-12-28T15:00:00Z')).map((r) => r.day), ['2026-12-27', '2026-12-28']);
  // 한국 12-28 23:59 = 12-28T14:59Z → 12-28 이 오늘, 12-29 은 미래라 둘 다 빠짐
  assert.deepEqual(completeDays(ROWS, at('2026-12-28T14:59:00Z')).map((r) => r.day), ['2026-12-27']);
  // 한국 12-29 08:59 = 12-28T23:59Z(세계 표준시로는 아직 28일) → 그래도 12-29 은 오늘
  assert.equal(completeDays(ROWS, at('2026-12-28T23:59:00Z')).length, 2);
  const withTs = [{ day: '2026-12-28T15:00:00.000Z', v: 1 }, { day: new Date('2026-12-27T15:00:00Z'), v: 2 }];
  assert.equal(completeDays(withTs, at('2026-12-29T01:00:00Z')).length, 1, '자정 Date 는 한국 날짜 12-29 → 빠짐');
});

test('3. 연말·연초: 1월 1일에 열면 12월 31일까지가 끝난 하루', () => {
  const rows = [{ day: '2026-12-30', c: 5, m: 10 }, { day: '2026-12-31', c: 8, m: 10 }, { day: '2027-01-01', c: 1, m: 1 }];
  const d = rateDelta(rows, 'c', 'm', new Date('2027-01-01T03:00:00+09:00'));
  assert.deepEqual(d, { text: '30%p', dir: 'up' });
});

test('4. 건수 배지(dayDelta)도 오늘을 빼고, 오늘이 없으면 종전 lastDelta 와 같음', () => {
  assert.deepEqual(dayDelta(ROWS, 'multimodal', NOW), { text: '100%', dir: 'up' }); // 100 → 200
  const past = ROWS.slice(0, 2);
  assert.deepEqual(dayDelta(past, 'multimodal', NOW), lastDelta(past, 'multimodal'));
  assert.equal(dayDelta([ROWS[2]], 'multimodal', NOW), null);
});

test('5. 비율 배지: 하락·분모 0·변화 없음·표본 부족·이상한 값', () => {
  const NOW2 = new Date('2027-01-10T00:00:00Z');
  assert.deepEqual(rateDelta([{ day: '2027-01-01', c: 9, m: 10 }, { day: '2027-01-02', c: 7, m: 10 }], 'c', 'm', NOW2), { text: '20%p', dir: 'down' });
  assert.equal(rateDelta([{ day: '2027-01-01', c: 0, m: 0 }, { day: '2027-01-02', c: 7, m: 10 }], 'c', 'm', NOW2), null);
  assert.equal(rateDelta([{ day: '2027-01-01', c: 5, m: 10 }, { day: '2027-01-02', c: 10, m: 20 }], 'c', 'm', NOW2), null);
  assert.equal(rateDelta([{ day: '2027-01-01', c: 5, m: 10 }], 'c', 'm', NOW2), null);
  for (const v of [null, undefined, 'x', {}, [null, null]]) assert.equal(rateDelta(v, 'c', 'm', NOW2), null);
  assert.deepEqual(rateDelta([{ day: '2027-01-01', c: 1, m: 3 }, { day: '2027-01-02', c: 2, m: 3 }], 'c', 'm', NOW2), { text: '33.3%p', dir: 'up' });
  assert.equal(rateOf({ c: '3', m: '4' }, 'c', 'm'), 75);
  assert.equal(rateOf(null, 'c', 'm'), null);
});

test('6. 날짜 없는 견본 줄은 빼지 않는다(체험 자료 그대로)', () => {
  const demo = [{ multimodal: 10 }, { multimodal: 20 }];
  assert.equal(completeDays(demo, NOW).length, 2);
  assert.deepEqual(dayDelta(demo, 'multimodal', NOW), { text: '100%', dir: 'up' });
});

test('7. 완료율 카드 글: 0건은 「기록 없음」, 못 받음은 「-」, 정상은 n%', () => {
  assert.equal(completionText({ total: 0, result: {} }), NO_RECORDS);
  assert.equal(completionText(null), '-');
  assert.equal(completionText(undefined), '-');
  assert.equal(completionText({ total: 200, byResult: { 완료: 180 } }), '90%');
  assert.equal(completionText({ total: 5, byResult: {} }), '0%', '기록은 있는데 완료 0건이면 0%');
});

test('8. 화면 연결: 대시보드는 rateDelta·completionText, 통계는 dayDelta, 숫자 없는 글은 Counter 를 거치지 않음', () => {
  const dash = readFileSync(new URL('../app/(portal)/dashboard/page.jsx', import.meta.url), 'utf8');
  assert.match(dash, /rateDelta\(daily, 'completed', 'multimodal'\)/);
  assert.match(dash, /dayDelta\(daily, 'multimodal'\)/);
  assert.match(dash, /n=\{completionText\(mmAgg\)\}/);
  assert.doesNotMatch(dash, /lastDelta\(/);
  assert.match(dash, /\/\\d\/\.test\(String\(n\)\) \? <Counter value=\{n\} \/> : n/);
  const stats = readFileSync(new URL('../app/(portal)/stats/page.jsx', import.meta.url), 'utf8');
  assert.match(stats, /d: dayDelta\(daily, key\)/);
  assert.doesNotMatch(stats, /lastDelta\(/);
});
