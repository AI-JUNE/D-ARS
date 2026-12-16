// tests/brand-token-inline.test.mjs — DS 6단계: 콘솔 화면과 차트 부품의 인라인 브랜드색을 토큰으로 쓴다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

const FILES = [
  'lib/charts.jsx',
  'lib/SavedViews.jsx',
  'app/(portal)/dashboard/page.jsx',
  'app/(portal)/stats/page.jsx',
  'app/(portal)/history/page.jsx',
  'app/(portal)/report/page.jsx',
  'app/(portal)/help/page.jsx',
  'app/(portal)/sessions/page.jsx',
  'app/(portal)/scenarios/page.jsx',
];

test('콘솔 화면과 차트 부품에 문자열로 박힌 #2563eb 가 없다', () => {
  for (const f of FILES) {
    assert.doesNotMatch(read(f), /['"]#2563eb/i, `${f} 에 하드코딩 브랜드색이 남았다`);
  }
});

test('차트 부품 기본 색은 var(--brand), 진행바 투명도는 color-mix 로 만든다', () => {
  const c = read('lib/charts.jsx');
  assert.match(c, /color = 'var\(--brand\)'/);
  assert.doesNotMatch(c, /\$\{color\}cc/);
  assert.match(c, /color-mix\(in srgb,\$\{color\} 80%,transparent\)/);
});
