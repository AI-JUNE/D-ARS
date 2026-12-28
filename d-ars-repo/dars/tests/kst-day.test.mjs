// tests/kst-day.test.mjs — D17: 새벽 0시~9시에 날짜가 하루 어긋나지 않게(한국 날짜)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayKey, seoulToday, parseRangeParams, inRange, shiftDay, filterByDate, rangeBounds } from '../lib/statsRange.js';
import { fmtDay, fmtMD } from '../lib/ui.js';

// 한국 시각 → 같은 순간의 Date
const kst = (s) => new Date(`${s}+09:00`);
const U = (q) => `http://x/api/stats${q}`;

test('1. 오늘: 한국 00:00, 08:59, 09:00, 23:59 모두 한국 날짜', () => {
  assert.equal(seoulToday(kst('2026-12-29T00:00:00')), '2026-12-29');
  assert.equal(seoulToday(kst('2026-12-29T08:59:59')), '2026-12-29'); // 종전: 세계 표준시라 12-28
  assert.equal(seoulToday(kst('2026-12-29T09:00:00')), '2026-12-29');
  assert.equal(seoulToday(kst('2026-12-29T23:59:59')), '2026-12-29');
  assert.equal(seoulToday(kst('2026-12-30T00:00:00')), '2026-12-30');
});

test('2. 「최근 7일」은 한국 오전 9시 전에도 오늘을 넣는다', () => {
  const r = parseRangeParams(U('?days=7'), kst('2026-12-29T08:30:00'));
  assert.equal(r.to, '2026-12-29');
  assert.equal(r.from, '2026-12-23');
  const one = parseRangeParams(U('?days=1'), kst('2026-12-29T00:05:00'));
  assert.deepEqual([one.from, one.to], ['2026-12-29', '2026-12-29']);
});

test('3. 연말: 12월 31일 밤과 1월 1일 새벽', () => {
  assert.equal(seoulToday(kst('2026-12-31T23:59:00')), '2026-12-31');
  assert.equal(seoulToday(kst('2027-01-01T00:01:00')), '2027-01-01');
  const r = parseRangeParams(U('?days=7'), kst('2027-01-01T03:00:00'));
  assert.deepEqual([r.from, r.to], ['2026-12-26', '2027-01-01']);
});

test('4. 시각이 있는 값은 한국 날짜로 보인다(아침 8시 수정은 오늘)', () => {
  // 한국 12-29 08:00 = 세계 표준시 12-28 23:00
  assert.equal(fmtDay('2026-12-28T23:00:00.000Z'), '2026-12-29');
  assert.equal(fmtDay(new Date('2026-12-28T23:00:00Z')), '2026-12-29');
  assert.equal(fmtDay('2026-12-29T08:00:00+09:00'), '2026-12-29');
  // Postgres 글자 꼴(공백, +00)
  assert.equal(fmtDay('2026-12-28 23:00:00+00'), '2026-12-29');
  assert.equal(fmtDay('2026-12-28 23:00:00.123+0000'), '2026-12-29');
  assert.equal(fmtMD('2026-12-28T23:00:00Z'), '12-29');
  // 한국 23:59 는 그날 그대로
  assert.equal(fmtDay('2026-12-29T14:59:59Z'), '2026-12-29');
  assert.equal(fmtDay('2026-12-29T15:00:00Z'), '2026-12-30');
});

test('5. 날짜만 있는 값과 시간대가 없는 시각은 옮기지 않는다(daily_stats.day 가 밀리지 않음)', () => {
  assert.equal(dayKey('2026-12-29'), '2026-12-29');
  assert.equal(fmtDay('2026-12-29'), '2026-12-29');
  assert.equal(fmtDay('2026-01-01 09:00'), '2026-01-01');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(rangeBounds({ from: '2026-12-23', to: '2026-12-29' }), { from: '2026-12-23', to: '2026-12-29' });
  const daily = [{ day: '2026-12-22' }, { day: '2026-12-23' }, { day: '2026-12-29' }];
  const r = { from: '2026-12-23', to: '2026-12-29' };
  assert.deepEqual(filterByDate(daily, r).map((d) => d.day), ['2026-12-23', '2026-12-29']);
});

test('6. 견본 기록의 기간 판정도 한국 날짜(구간 끝 경계)', () => {
  const r = { from: '2026-12-23', to: '2026-12-29' };
  assert.equal(inRange('2026-12-22T15:00:00Z', r), true);  // 한국 12-23 00:00
  assert.equal(inRange('2026-12-22T14:59:59Z', r), false); // 한국 12-22 23:59
  assert.equal(inRange('2026-12-29T14:59:59Z', r), true);  // 한국 12-29 23:59
  assert.equal(inRange('2026-12-29T15:00:00Z', r), false); // 한국 12-30 00:00
});

test('7. 빈 값과 잘못된 값', () => {
  assert.equal(dayKey(''), null);
  assert.equal(dayKey('2026-13-45T00:00:00Z'), null);
  assert.equal(fmtDay(new Date('nope')), '—');
  assert.equal(fmtDay('2026/12/29'), '—');
  assert.equal(seoulToday('x'), null);
});

test('9. 통계 내려받기 파일 이름도 한국 날짜(다시 봄)', async () => {
  const { servicesCsvName, servicesXlsxName } = await import('../lib/statsCsv.js');
  assert.equal(servicesCsvName('7d', kst('2026-12-29T08:30:00')), 'd-ars-service-stats-7d-2026-12-29.csv');
  assert.equal(servicesXlsxName('7d', kst('2027-01-01T00:10:00')), 'd-ars-service-stats-7d-2027-01-01.xlsx');
  assert.equal(servicesCsvName('7d', new Date('nope')), 'd-ars-service-stats-7d-date.csv');
});

test('8. 조회의 날짜 경계는 Asia/Seoul 을 밝힌다(::date 비교가 DB 시간대를 따르지 않게)', () => {
  for (const f of ['ums', 'stats', 'multimodal', 'scenarios']) {
    const src = readFileSync(new URL(`../app/api/${f}/route.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /(ts|sent_at|updated_at)::date/, `${f}: 시각 칸을 ::date 로 자르지 않는다`);
    assert.doesNotMatch(src, /(ts|sent_at|updated_at) >= \$\{r[f]\}::date\)/, f);
    assert.match(src, /at time zone 'Asia\/Seoul'/, f);
  }
  // daily_stats.day(날짜 칸)는 그대로 비교
  const stats = readFileSync(new URL('../app/api/stats/route.js', import.meta.url), 'utf8');
  assert.match(stats, /where day >= \$\{range\.from\} and day <= \$\{range\.to\}/);
});
