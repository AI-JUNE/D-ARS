// 링크 복사 단추와 요금 화면 목록 표시가 이모지, 체크 문자 대신 선 아이콘을 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const EMOJI = /[\u{1F300}-\u{1FAFF}✓✔✕]/u;
const strip = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');

test('링크 복사 단추 화면 글에 이모지와 체크 문자가 없다', () => {
  const src = strip(readFileSync(new URL('../lib/CopyLink.jsx', import.meta.url), 'utf8'));
  assert.equal(EMOJI.test(src), false);
  assert.match(src, /<svg aria-hidden="true"/);
  assert.match(src, /복사됨/);
});

test('요금 화면 기능 목록 표시는 선 아이콘이다', () => {
  const src = readFileSync(new URL('../app/pricing/page.jsx', import.meta.url), 'utf8');
  assert.equal(EMOJI.test(src), false);
  assert.match(src, /<svg aria-hidden="true"/);
});
