// 약관과 방침 화면의 표시 문구에 가운뎃점이 없고 꼬리말 링크가 모두 남아 있는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const src = strip(readFileSync(new URL('../app/legal/LegalDoc.jsx', import.meta.url), 'utf8'));

test('약관 화면 표시 문구에 가운뎃점과 줄표가 없다', () => {
  assert.equal(/[·—]/u.test(src), false);
});

test('꼬리말에 약관, 방침, 요금제 링크가 남아 있다', () => {
  assert.match(src, /href="\/legal\/terms"/);
  assert.match(src, /href="\/legal\/privacy"/);
  assert.match(src, /href="\/pricing"/);
});
