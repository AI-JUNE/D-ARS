// 약관과 방침 화면이 화살표, 이모지, 사내 표기 대신 선 아이콘과 표준 문장을 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const src = strip(readFileSync(new URL('../app/legal/LegalDoc.jsx', import.meta.url), 'utf8'));

test('약관 화면 글에 화살표 문자와 이모지가 없다', () => {
  assert.equal(/[→←⚠]/u.test(src), false);
  assert.equal(/\p{Extended_Pictographic}/u.test(src), false);
});

test('되돌아가기 표시는 장식용 선 아이콘이다', () => {
  assert.match(src, /function BackArrow/);
  assert.match(src, /<svg aria-hidden="true"/);
  assert.match(src, /<BackArrow \/>D-ARS 홈/);
});

test('초안 안내에 사내 표기가 보이지 않는다', () => {
  assert.equal(src.includes('[승인 필요]'), false);
  assert.match(src, /법무 검토 전 초안/);
});
