// tests/contrast-tokens.test.mjs — DS 6단계: 콘솔 색 토큰 대비 4.5:1(글자)과 3:1(초점 테두리) 점검
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ds = readFileSync(resolve(root, 'app/gowon-ds.css'), 'utf8');
const globalCss = readFileSync(resolve(root, 'app/globals.css'), 'utf8');

function tok(name) {
  const m = new RegExp('--' + name + '\\s*:\\s*(#[0-9a-fA-F]{6})').exec(ds);
  assert.ok(m, `gowon-ds.css 에 --${name} 가 없다`);
  return m[1];
}

function lum(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrast(a, b) {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('contrast: 흰색 대 검정은 21, 같은 색은 1', () => {
  assert.ok(Math.abs(contrast('#ffffff', '#000000') - 21) < 0.01);
  assert.equal(contrast('#123456', '#123456'), 1);
});

test('본문, 보조 글자는 흰 바탕과 옅은 회색 바탕에서 4.5:1 이상이다', () => {
  for (const fg of ['gw-n900', 'gw-n600']) {
    for (const bg of ['#ffffff', tok('gw-n50'), tok('gw-n100')]) {
      const r = contrast(tok(fg), bg);
      assert.ok(r >= 4.5, `--${fg} 대 ${bg} 대비 ${r.toFixed(2)}`);
    }
  }
});

test('상태 글자는 각자의 연한 바탕에서 4.5:1 이상이다', () => {
  const pairs = [['gw-success', 'gw-success-bg'], ['gw-warning', 'gw-warning-bg'], ['gw-danger', 'gw-danger-bg'], ['gw-info', 'gw-info-bg']];
  for (const [fg, bg] of pairs) {
    const r = contrast(tok(fg), tok(bg));
    assert.ok(r >= 4.5, `--${fg} 대 --${bg} 대비 ${r.toFixed(2)}`);
  }
});

test('주 단추(흰 글자 대 브랜드색)와 초점 테두리(브랜드색 대 흰색)는 기준 이상이다', () => {
  assert.ok(contrast('#ffffff', tok('gw-blue-600')) >= 4.5);
  assert.ok(contrast('#ffffff', tok('gw-blue-600')) >= 3);
});

test('초점 테두리는 하드코딩 색이 아니라 브랜드 토큰을 쓴다', () => {
  const m = /--ring\s*:([^;]+);/.exec(globalCss);
  assert.ok(m, '--ring 선언이 없다');
  assert.match(m[1], /var\(--brand\)/);
  assert.doesNotMatch(m[1], /#2563eb/i);
});
