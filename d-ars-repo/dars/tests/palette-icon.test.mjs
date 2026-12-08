// 명령 팔레트의 키 안내가 화살표 문자 대신 선 아이콘을 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const src = strip(readFileSync(new URL('../app/(portal)/CommandPalette.jsx', import.meta.url), 'utf8'));

test('팔레트 화면 글자에 화살표 문자가 없다', () => {
  assert.equal(/[↑↓↵]/.test(src), false);
});

test('팔레트 키 안내가 DirIcon 위, 아래를 쓴다', () => {
  assert.match(src, /import DirIcon from '@\/lib\/DirIcon'/);
  assert.match(src, /<DirIcon dir="up" \/>/);
  assert.match(src, /<DirIcon dir="down" \/>/);
});
