// 저장된 보기 줄의 단추가 기호 문자 대신 선 아이콘을 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
const src = strip(readFileSync(new URL('../lib/SavedViews.jsx', import.meta.url), 'utf8'));

test('저장된 보기 단추 글에 기호 문자가 없다', () => {
  assert.equal(/[＋⬇⬆×✕]/u.test(src), false);
});

test('저장, 내보내기, 가져오기, 삭제 단추가 선 아이콘을 쓴다', () => {
  assert.match(src, /<svg aria-hidden="true"/);
  assert.match(src, /현재 조건 저장/);
  assert.match(src, /내보내기/);
  assert.match(src, /가져오기/);
  assert.match(src, /aria-label=\{`저장된 뷰 \$\{v\.name\} 삭제`\}/);
});
