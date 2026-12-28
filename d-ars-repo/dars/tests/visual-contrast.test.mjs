// tests/visual-contrast.test.mjs — D4 이어서: /visual 고객 화면의 글자·배경 색 대비를 계산으로 잰다(WCAG 2.x 공식).
// 브라우저 없이 소스에 적힌 색 짝을 그대로 읽어 잰다. 보통 글자 기준 4.5:1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = readFileSync(new URL('../app/visual/page.jsx', import.meta.url), 'utf8');
const DS = readFileSync(new URL('../app/gowon-ds.css', import.meta.url), 'utf8');
const token = (name) => DS.match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})`))[1];
const BRAND = token('--gw-blue-600');
const BRAND_D = token('--gw-blue-700');

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (c) => { const [r, g, b] = c.map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function ratio(fg, bg) {
  const a = lum(typeof fg === 'string' ? rgb(fg) : fg);
  const b = lum(typeof bg === 'string' ? rgb(bg) : bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
// 반투명 흰색을 바탕 위에 겹친 색
const over = (alpha, bg) => rgb(bg).map((c) => Math.round(alpha * 255 + (1 - alpha) * c));

// [설명, 글자색, 바탕색, 소스에서 찾을 근거]
const PAIRS = [
  ['안내 말풍선 글자', '#0f172a', '#ffffff', /color: bot \? '#0f172a'/],
  ['고객 말풍선 글자', '#1e3a6e', '#eef4ff', /'#1e3a6e'/],
  ['보조 글자(흰 바탕)', '#64748b', '#ffffff', /color: '#64748b'/],
  ['아래 안내 줄(화면 바탕)', '#64748b', '#f8fafc', /background: '#f8fafc'/],
  ['고지 띠', BRAND_D, '#eef4ff', /background: '#eef4ff', borderBottom/],
  ['끊김 안내', '#9f1239', '#fbe2e7', /color: '#9f1239'/],
  ['완료 표시 칩', '#0f6b37', '#e7f7ee', /'#e7f7ee'/],
  ['진행 칩', BRAND_D, '#eef4ff', /color: done \? '#0f6b37' : 'var\(--brand-d\)'/],
  ['말한 쪽 이름(봇)', BRAND, '#ffffff', /color: bot \? 'var\(--brand\)'/],
  ['주 단추 글자', '#ffffff', BRAND, /background: 'var\(--brand\)', color: '#fff'/],
  ['머리글(밝은 쪽 끝)', '#ffffff', BRAND, /linear-gradient\(135deg,var\(--brand\),var\(--brand-d\)\)/],
];

test('1. 고객 화면의 글자와 바탕 짝이 모두 4.5:1 이상', () => {
  const low = [];
  for (const [name, fg, bg, where] of PAIRS) {
    assert.match(PAGE, where, `${name}: 소스에서 색 짝을 찾지 못함`);
    const r = ratio(fg, bg);
    if (r < 4.5) low.push(`${name} ${r.toFixed(2)}:1`);
  }
  assert.deepEqual(low, []);
});

test('2. 머리글 상태 표시(반투명 흰 바탕 위 흰 글자)도 4.5:1 이상', () => {
  const m = PAGE.match(/background: 'rgba\(255,255,255,\.(\d+)\)'/);
  assert.ok(m, '상태 표시 바탕을 찾지 못함');
  const alpha = Number(`0.${m[1]}`);
  assert.ok(ratio('#ffffff', over(alpha, BRAND)) >= 4.5, `${ratio('#ffffff', over(alpha, BRAND)).toFixed(2)}:1`);
});

test('2-1. 머리글 부제(흰 글자 투명도)도 4.5:1 이상', () => {
  const m = PAGE.match(/fontSize: 12, opacity: (\.\d+), marginTop: 5/);
  assert.ok(m, '부제를 찾지 못함');
  const a = Number(m[1]);
  const fg = rgb(BRAND).map((c) => Math.round(a * 255 + (1 - a) * c)); // 흰 글자를 a 만큼 불투명하게 바탕 위에
  assert.ok(ratio(fg, BRAND) >= 4.5, `${ratio(fg, BRAND).toFixed(2)}:1`);
});

test('3. 계산식 확인: 검정/흰색 21:1, 같은 색 1:1', () => {
  assert.equal(Math.round(ratio('#000000', '#ffffff')), 21);
  assert.equal(ratio('#64748b', '#64748b'), 1);
});
