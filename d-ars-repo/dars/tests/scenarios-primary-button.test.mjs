import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');

test('시나리오 화면: 주 버튼은 페이지 머리의 시나리오 추가 하나뿐이다', () => {
  const primaries = src.match(/className="btn primary/g) || [];
  assert.equal(primaries.length, 1);
  assert.match(src, /className="btn primary sm" onClick=\{create\}>시나리오 추가</);
});

test('시나리오 화면: 버전 저장은 보조 버튼이고 + 기호가 없다', () => {
  assert.match(src, /className="btn sm" onClick=\{save\}>버전 저장</);
  assert.doesNotMatch(src, />\+ 시나리오</);
});
