// tests/d36-d37-review.test.mjs — D36(완료율 증감)·D37(정산월 한국 시각) 다시 봄(12-29)
// 처음 보는 사람 눈으로 다시 읽으며 빈 값, 큰 값, 빠진 날, 시각 꼴을 고정한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

await import('./aliasloader.mjs');
const { rateDelta, dayDelta, completeDays, completionText, rateOf, NO_RECORDS } = await import('../lib/kpiDelta.js');
const { attributionTime, attributionAsOf } = await import('../lib/settlement.js');

const NOW = new Date('2026-12-29T00:30:00Z');   // 한국 12월 29일 09:30

test('D36-1. 기록이 없는 날(일요일 등)이 빠지면 직전 기록이 있는 끝난 하루와 견줌, 오늘은 빼고', () => {
  const rows = [
    { day: '2026-12-26', multimodal: 100, completed: 80 },
    // 12-27 기록 없음
    { day: '2026-12-28', multimodal: 100, completed: 90 },
    { day: '2026-12-29', multimodal: 10, completed: 1 },   // 끝나지 않은 오늘
  ];
  assert.deepEqual(completeDays(rows, NOW).map((r) => r.day), ['2026-12-26', '2026-12-28']);
  assert.deepEqual(rateDelta(rows, 'completed', 'multimodal', NOW), { text: '10%p', dir: 'up' });
});

test('D36-2. 끝난 하루가 하나뿐이거나 없으면 배지 없음', () => {
  assert.equal(rateDelta([{ day: '2026-12-28', multimodal: 5, completed: 5 }, { day: '2026-12-29', multimodal: 9, completed: 1 }], 'completed', 'multimodal', NOW), null);
  assert.equal(rateDelta([], 'completed', 'multimodal', NOW), null);
  assert.equal(rateDelta(null, 'completed', 'multimodal', NOW), null);
  assert.equal(dayDelta(undefined, 'multimodal', NOW), null);
});

test('D36-3. 분모 0, 음수, 글자 값은 배지 없음, 완료가 전환보다 많아도 멈추지 않음', () => {
  const zero = [{ day: '2026-12-27', multimodal: 0, completed: 0 }, { day: '2026-12-28', multimodal: 10, completed: 5 }];
  assert.equal(rateDelta(zero, 'completed', 'multimodal', NOW), null);
  assert.equal(rateOf({ multimodal: -3, completed: 1 }, 'completed', 'multimodal'), null);
  assert.equal(rateOf({ multimodal: 'abc', completed: 1 }, 'completed', 'multimodal'), null);
  const over = [{ day: '2026-12-27', multimodal: 10, completed: 5 }, { day: '2026-12-28', multimodal: 10, completed: 12 }];
  assert.deepEqual(rateDelta(over, 'completed', 'multimodal', NOW), { text: '70%p', dir: 'up' });
});

test('D36-4. 큰 값과 아주 작은 차이: 0.05%p 미만은 「변화 없음」(배지 없음)', () => {
  const big = [{ day: '2026-12-27', multimodal: 10_000_000, completed: 9_000_000 }, { day: '2026-12-28', multimodal: 10_000_000, completed: 9_000_100 }];
  assert.equal(rateDelta(big, 'completed', 'multimodal', NOW), null, '0.001%p');
  const small = [{ day: '2026-12-27', multimodal: 1000, completed: 900 }, { day: '2026-12-28', multimodal: 1000, completed: 899 }];
  assert.deepEqual(rateDelta(small, 'completed', 'multimodal', NOW), { text: '0.1%p', dir: 'down' });
});

test('D36-5. 완료율 카드 글: 못 받음 「-」, 0건 「기록 없음」, 그 밖은 n%', () => {
  assert.equal(completionText(null), '-');
  assert.equal(completionText('x'), '-');
  assert.equal(completionText({ total: 0 }), NO_RECORDS);
  assert.equal(completionText({ total: -1 }), NO_RECORDS);
  assert.match(completionText({ total: 3, byStatus: { 완료: 1 } }), /^\d+%$/);
});

test('D37-1. 시각 꼴: 드라이버의 Date, 소문자 t, 24:00, 25시, 7자리 소수, 빈 값', () => {
  const d = new Date('2026-12-31T14:59:59.999Z');
  assert.equal(attributionTime(d), d.getTime());
  assert.ok(Number.isNaN(attributionTime(new Date('x'))));
  assert.equal(attributionTime('2026-12-31t10:00:00z'), Date.parse('2026-12-31T10:00:00Z'));
  assert.equal(attributionTime('2026-12-31T24:00:00+09:00'), Date.parse('2027-01-01T00:00:00+09:00'), '24:00 은 다음 날 0시');
  for (const bad of ['2026-12-31T25:00:00', '2026-12-31T23:60', '2026-12-31T10:00:00.1234567Z', '', '   ', null, undefined, 0, 'Thu Dec 31 2026']) {
    assert.ok(Number.isNaN(attributionTime(bad)), String(bad));
  }
});

test('D37-2. 1월 1일 0시(한국)에 바꾼 것은 12월에 들지 않고, 12월 31일 23:59:59.999 는 듦, 시각 없는 줄은 거름', () => {
  const base = { org_id: 'O-1', channel: 'partner' };
  const rows = [
    { ...base, id: 1, partner_id: 'P-001', created_at: '2026-11-01' },
    { ...base, id: 2, partner_id: 'P-002', created_at: '2027-01-01T00:00:00+09:00' },
    { ...base, id: 3, partner_id: 'P-003', created_at: null },
  ];
  assert.equal(attributionAsOf(rows, '2026-12-31').partner_id, 'P-001');
  assert.equal(attributionAsOf(rows, '2027-01-31').partner_id, 'P-002');
  const edge = [rows[0], { ...base, id: 4, partner_id: 'P-004', created_at: '2026-12-31T14:59:59.999Z' }];
  assert.equal(attributionAsOf(edge, '2026-12-31').partner_id, 'P-004');
  assert.equal(attributionAsOf([], '2026-12-31'), null);
  assert.equal(attributionAsOf(undefined, '2026-12-31'), null);
});
