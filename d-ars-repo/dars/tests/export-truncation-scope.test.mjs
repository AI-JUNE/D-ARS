// D25: 5,000건에서 잘린 파일을 「전체」라고 적지 않는다.
// 종전 exportRunner 는 서버 전체 수집 결과의 잘림 정보를 버리고 빈 opts 를 넘겨,
// 12,000건 가운데 5,000건만 든 PDF·Excel 머리말이 「조회 조건 없음(전체)」였다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { truncationScope, exportRunner } from '../lib/selection.js';
import { fetchAllRows, EXPORT_MAX_ROWS } from '../lib/exportAll.js';
import { toExcelHTML, stampFilename } from '../lib/export.js';

const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

test('1. 잘렸으면 머리말에 「전체 12,000건 중 5,000건」, 파일 이름에 같은 뜻', () => {
  const s = truncationScope({ rows: rows(5000), total: 12000, truncated: true }, '');
  assert.equal(s.subtitle, '조회 조건 — 조회 조건 없음 · 전체 12,000건 중 5,000건');
  assert.doesNotMatch(s.subtitle, /\(전체\)/);
  assert.equal(s.slug, '전체12000건중5000건');
  assert.match(stampFilename('ums.csv', { slug: s.slug }), /^ums_전체12000건중5000건_\d{4}-\d{2}-\d{2}\.csv$/);
});

test('2. 조회 조건이 있으면 조건 뒤에 잘림을 붙인다', () => {
  const s = truncationScope({ rows: rows(5000), total: 8123, truncated: true }, '?range=7d&status=실패');
  assert.match(s.subtitle, /^조회 조건 — 기간: 최근 7일 · 상태: 실패 · 전체 8,123건 중 5,000건$/);
  assert.equal(s.slug, '7d_실패_전체8123건중5000건');
});

test('3. 전체 건수를 모르면(서버가 total 을 안 줌) 「앞 N건만」이라고만 적는다', () => {
  const s = truncationScope({ rows: rows(5000), total: 5000, truncated: true }, '');
  assert.match(s.subtitle, /앞 5,000건만 내보냄$/);
  assert.equal(s.slug, '앞5000건');
  assert.match(truncationScope({ rows: rows(3), total: 'x', truncated: true }).subtitle, /앞 3건만/);
});

test('4. 안 잘렸거나 결과가 이상하면 {}(종전과 같음, export.js 가 조건을 자동 기록)', () => {
  for (const r of [undefined, null, {}, { rows: rows(10), total: 10, truncated: false }, { truncated: 'yes' }, 'x', 0]) {
    assert.deepEqual(truncationScope(r, '?range=7d'), {});
  }
});

test('5. exportRunner: 서버 전체 수집이 잘리면 그 표기를 넘기고, 안 잘리면 {}', () => {
  const S = { count: 0, rows: [] };
  let got;
  const cut = { run: (h) => h(rows(5000), { rows: rows(5000), total: 12000, truncated: true, error: null }) };
  exportRunner(S, cut, { search: () => '' }).run((rs, o) => { got = o; });
  assert.match(got.subtitle, /전체 12,000건 중 5,000건/);
  const whole = { run: (h) => h(rows(12), { rows: rows(12), total: 12, truncated: false, error: null }) };
  exportRunner(S, whole, { search: () => '' }).run((rs, o) => { got = o; });
  assert.deepEqual(got, {});
});

test('6. 고른 행만 내보내면 지금과 같다(선택 표기, 잘림 표기 없음)', () => {
  const S = { count: 2, rows: rows(2) };
  let got;
  exportRunner(S, { run: () => assert.fail('서버를 부르지 않는다') }, { search: () => '' }).run((rs, o) => { got = o; });
  assert.match(got.subtitle, /선택한 2건만 내보냄$/);
  assert.doesNotMatch(got.subtitle, /중 .*건$|앞 /);
});

test('7. 실제 수집기와 이어 봄: 12,000건 서버에서 5,000건 상한, Excel 머리말에 잘림이 적힘', async () => {
  const TOTAL = 12000;
  const get = async (url) => {
    const u = new URL(url, 'http://x');
    const limit = Number(u.searchParams.get('limit')); const offset = Number(u.searchParams.get('offset'));
    const n = Math.max(0, Math.min(limit, TOTAL - offset));
    return { data: { rows: rows(n).map((r) => ({ id: r.id + offset })), total: TOTAL, hasMore: offset + n < TOTAL }, error: null };
  };
  const res = await fetchAllRows('/api/ums', { get });
  assert.equal(res.rows.length, EXPORT_MAX_ROWS);
  assert.equal(res.truncated, true);
  let opts;
  exportRunner({ count: 0 }, { run: (h) => h(res.rows, res) }, { search: () => '' }).run((rs, o) => { opts = o; });
  const html = toExcelHTML(res.rows.slice(0, 2), [{ label: 'ID', value: 'id' }], 'UMS', { subtitle: opts.subtitle });
  assert.match(html, /전체 12,000건 중 5,000건/);
  assert.doesNotMatch(html, /조회 조건 없음\(전체\)/);
});

test('8. useExportAll 이 수집 결과(res)를 두 번째 인자로 넘긴다(잘림 정보가 화면까지 감)', () => {
  const src = readFileSync(new URL('../lib/useExportAll.js', import.meta.url), 'utf8');
  assert.match(src, /handler\(res\.rows, res\)/);
});
