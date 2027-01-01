import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// 01-01 통합 시험(모든 메뉴와 단추): 눌러도 아무 일이 없는 단추를 두지 않는다.
test('시나리오 노드는 맨 위에서 「위로」, 맨 아래에서 「아래로」를 눌 수 없게 둔다', () => {
  const src = read('app/(portal)/scenarios/page.jsx');
  assert.match(src, /disabled=\{i === 0\} onClick=\{\(\)=>move\(n\.id,-1\)\}/);
  assert.match(src, /disabled=\{i === cur\.nodes\.length - 1\} onClick=\{\(\)=>move\(n\.id,1\)\}/);
});

test('시작 화면 미리보기의 「필요서류 안내받기」는 모양만 보이고 단추가 아니다', () => {
  const src = read('app/(portal)/launcher/page.jsx');
  assert.doesNotMatch(src, /<button[^>]*>필요서류 안내받기<\/button>/);
  assert.match(src, />필요서류 안내받기<\/div>/);
});
