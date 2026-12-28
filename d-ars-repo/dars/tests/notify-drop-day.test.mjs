// D32: 이탈률 알림의 날짜를 읽을 수 있게.
// 종전: DB date 칸이 Date 로 와서 「Mon Dec 28 2026 00:00:00 GMT+0900 (한국 표준시) 인입 100건」.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveNotifications, dropDayLabel } from '../lib/notify.js';

const dropNote = (day) => {
  const { notes } = deriveNotifications({ daily: [{ day, inbound: 100, dropped: 40 }] }, 0);
  return notes.find((n) => n.cat === '통계');
};

test('1. DB date 값(드라이버가 그 서버의 자정 Date 로 줌)은 서버 시간대가 UTC 여도 한국이어도 2026-12-28', () => {
  const saved = process.env.TZ;
  try {
    for (const tz of ['UTC', 'Asia/Seoul', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      const d = new Date(2026, 11, 28); // pg 가 date 칸을 읽는 꼴(그 서버 시간대의 자정)
      const n = dropNote(d);
      assert.ok(n, tz);
      assert.equal(n.body, '2026-12-28 인입 100건 중 이탈 40건. 시나리오 초반 이탈 지점을 점검하세요.', tz);
      assert.doesNotMatch(n.body, /GMT|표준시|Mon/);
    }
  } finally {
    if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved;
  }
});

test('2. 글자 날짜와 시각 값', () => {
  assert.equal(dropDayLabel('2026-12-28'), '2026-12-28');
  assert.equal(dropDayLabel('2026-12-28T15:30:00Z'), '2026-12-29', '시간대가 적힌 시각은 한국 날짜');
  assert.equal(dropDayLabel('2026-12-28 00:00:00+00'), '2026-12-28');
});

test('3. 짧은 날짜 글은 그대로, 빈 값과 잘못된 값은 「최근일」', () => {
  assert.equal(dropDayLabel('07-02'), '07-02');
  assert.equal(dropNote('07-02').body.startsWith('07-02 인입'), true);
  for (const v of [undefined, null, '', '  ', new Date('x')]) assert.equal(dropDayLabel(v), '최근일', String(v));
  assert.equal(dropNote(undefined).body.startsWith('최근일 인입'), true);
});

test('4. 이탈률 계산과 기준값은 그대로', () => {
  const below = deriveNotifications({ daily: [{ day: '2026-12-28', inbound: 100, dropped: 1 }] }, 0).notes;
  assert.equal(below.some((n) => n.cat === '통계'), false);
  assert.equal(dropNote('2026-12-28').title, '이탈률 40%');
});
