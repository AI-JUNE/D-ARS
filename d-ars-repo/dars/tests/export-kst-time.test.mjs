// D23: 내려받은 이력의 시각이 9시간 어긋나거나 날짜가 없던 것.
// 이력(ts)·시나리오(updated_at)는 세계 표준시 원문(2026-12-28T15:30:00.000Z)이, UMS(sent_at)는 'HH:MM' 만 나갔다.
// 이제 세 화면의 CSV·Excel·PDF 칸은 'YYYY-MM-DD HH:MM' 한국 시각이다. 화면 표의 시각 표시는 그대로.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dateTimeKey } from '../lib/statsRange.js';
import { fmtExportTime, fmtTime, fmtDay } from '../lib/ui.js';

test('1. 세계 표준시 원문은 한국 시각으로(자정, 08:59, 연말)', () => {
  assert.equal(fmtExportTime('2026-12-28T15:30:00.000Z'), '2026-12-29 00:30');
  assert.equal(fmtExportTime('2026-12-28T15:00:00Z'), '2026-12-29 00:00'); // 한국 자정
  assert.equal(fmtExportTime('2026-12-28T14:59:59Z'), '2026-12-28 23:59');
  assert.equal(fmtExportTime('2026-12-28T23:59:00Z'), '2026-12-29 08:59'); // 08:59 는 세계 표준시로 전날
  assert.equal(fmtExportTime('2026-12-31T15:00:00Z'), '2027-01-01 00:00'); // 연말을 넘김
  assert.equal(fmtExportTime('2028-02-28T15:10:00Z'), '2028-02-29 00:10'); // 윤일
});

test('2. 다른 시간대 표기, Date, 밀리초도 같은 한국 시각', () => {
  assert.equal(fmtExportTime('2026-12-29T00:30:00+09:00'), '2026-12-29 00:30');
  assert.equal(fmtExportTime('2026-12-28 15:30:00+00'), '2026-12-29 00:30'); // Postgres 꼴
  assert.equal(fmtExportTime(new Date('2026-12-28T15:30:00Z')), '2026-12-29 00:30');
  assert.equal(fmtExportTime(Date.parse('2026-12-28T15:30:00Z')), '2026-12-29 00:30');
});

test('3. 날짜만 있는 값은 밀리지 않고, 시간대 표시가 없는 시각은 적힌 그대로', () => {
  assert.equal(fmtExportTime('2026-06-28'), '2026-06-28');
  assert.equal(fmtExportTime('2026-01-01'), '2026-01-01');
  assert.equal(fmtExportTime('2026-12-29T00:30:00'), '2026-12-29 00:30');
  assert.equal(fmtExportTime('2026-12-29 00:30'), '2026-12-29 00:30');
});

test('4. 빈 값과 잘못된 값은 빈 칸(Invalid Date, NaN, null 글자가 새지 않음)', () => {
  for (const v of [null, undefined, '', '   ', 'abc', '2026-13-45', '2026-02-31', '2026-12-29T25:00',
    '2026-12-29T10:61', NaN, Infinity, new Date('x'), {}, '2026-12-29; drop']) {
    const out = fmtExportTime(v);
    assert.equal(out, '', `${String(v)} → ${out}`);
    assert.equal(dateTimeKey(v), null);
  }
});

test('4-1. 다시 봄: 시간대가 붙은 없는 날짜는 다음 달로 넘어가지 않고 빈 값(날짜 키도 같음)', async () => {
  const { dayKey } = await import('../lib/statsRange.js');
  for (const v of ['2026-02-31T00:00:00Z', '2026-04-31T10:00:00+09:00', '2027-02-29 01:00:00+00']) {
    assert.equal(fmtExportTime(v), '', v);
    assert.equal(dayKey(v), null, v);
  }
  // 있는 날짜는 그대로(윤년 2월 29일)
  assert.equal(dayKey('2028-02-29T00:00:00+09:00'), '2028-02-29');
});

test('5. PC 시간대를 바꿔도 결과가 같다', () => {
  const prev = process.env.TZ;
  const samples = ['2026-12-28T15:30:00.000Z', '2026-12-28T23:59:00Z', '2026-06-28', new Date('2026-12-31T15:00:00Z')];
  const outs = [];
  try {
    for (const tz of ['UTC', 'Asia/Seoul', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      outs.push(samples.map((v) => fmtExportTime(v)).join('|'));
    }
  } finally {
    if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
  }
  assert.equal(new Set(outs).size, 1, outs.join(' / '));
  assert.equal(outs[0], '2026-12-29 00:30|2026-12-29 08:59|2026-06-28|2027-01-01 00:00');
});

const src = (p) => readFileSync(new URL(`../app/(portal)/${p}/page.jsx`, import.meta.url), 'utf8');
function exportColsOf(text) {
  const i = text.indexOf('const exportCols');
  assert.ok(i >= 0, 'exportCols 가 있다');
  return text.slice(i, text.indexOf('];', i));
}

test('6. 세 화면의 내보내기 시각 칸이 fmtExportTime 을 쓴다(CSV·Excel·PDF 가 같은 칸 정의를 씀)', () => {
  const cases = [['history', 'r.ts'], ['scenarios', 's.updated_at'], ['ums', 'r.sent_at']];
  for (const [page, field] of cases) {
    const text = src(page);
    const cols = exportColsOf(text);
    assert.ok(cols.includes(`fmtExportTime(${field})`), `${page}: ${field} 를 한국 시각으로`);
    for (const fn of ['downloadCSV', 'downloadExcel', 'printPDF']) {
      assert.match(text, new RegExp(`${fn}\\([^)]*exportCols`), `${page}: ${fn} 가 exportCols 를 씀`);
    }
  }
});

test('7. 화면 표의 시각 표시는 그대로', () => {
  assert.equal(fmtTime(null), '—');
  assert.equal(fmtDay('2026-06-28'), '2026-06-28');
  assert.match(src('history'), /<td className="muted">\{fmtTime\(r\.ts\)\}<\/td>/);
  assert.match(src('scenarios'), /<td>\{fmtDay\(s\.updated_at\)\}<\/td>/);
  assert.match(src('ums'), /<td>\{time\(r\.sent_at\)\}<\/td>/);
});
