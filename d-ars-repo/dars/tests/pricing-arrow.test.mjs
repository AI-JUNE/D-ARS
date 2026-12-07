// 요금 화면의 방향 표시가 화살표 문자 대신 선 아이콘을 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const src = strip(readFileSync(new URL('../app/pricing/page.jsx', import.meta.url), 'utf8'));

test('요금 화면 글에 화살표 문자가 없다', () => {
  assert.equal(/[→←]/.test(src), false);
});

test('방향 표시는 장식용 선 아이콘이다', () => {
  assert.match(src, /function Arrow/);
  assert.match(src, /<svg aria-hidden="true"/);
  assert.match(src, /<Arrow back \/>D-ARS 홈/);
  assert.match(src, /\{plan\.cta\}<Arrow \/>/);
});
