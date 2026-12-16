// tests/brand-token-inline2.test.mjs — DS 6단계: 남은 화면과 아바타의 브랜드색도 토큰으로 쓴다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

const FILES = [
  'app/(portal)/templates/page.jsx',
  'app/(portal)/launcher/page.jsx',
  'app/(portal)/notifications/page.jsx',
  'app/(portal)/dashboard/page.jsx',
  'app/(portal)/stats/page.jsx',
  'app/visual/page.jsx',
  'app/pricing/page.jsx',
  'app/legal/LegalDoc.jsx',
];

test('화면 코드의 색 값 자리에 #2563eb, #1d4ed8 이 남지 않는다', () => {
  for (const f of FILES) {
    assert.doesNotMatch(read(f), /(['"])#(2563eb|1d4ed8)\1/i, `${f} 에 하드코딩 브랜드색이 남았다`);
  }
});

test('아바타 그라데이션은 브랜드 토큰으로 만든다', () => {
  const css = read('app/globals.css');
  assert.doesNotMatch(css, /linear-gradient\(135deg,#2563eb/i);
  assert.match(css, /\.who \.av\{[^}]*linear-gradient\(135deg,var\(--brand\),var\(--brand-d\)\)/);
  assert.match(css, /\.av-btn\{[^}]*linear-gradient\(135deg,var\(--brand\),var\(--brand-d\)\)/);
});

test('오류 화면과 매니페스트는 토큰을 쓸 수 없어 리터럴을 유지한다', () => {
  assert.match(read('app/global-error.jsx'), /#2563eb/);
  assert.match(read('app/manifest.js'), /theme_color: '#2563eb'/);
});
