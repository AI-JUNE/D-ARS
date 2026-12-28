// tests/visual-a11y.test.mjs — D4: 고객 화면(/visual) 읽기 쉬움
// 글자 크기 바닥, 단추 크기, 화면 읽어주기 이름표가 되돌아가지 않게 소스로 고정한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/visual/page.jsx', import.meta.url), 'utf8');

test('글자 크기 바닥: 12px 아래로 내려가는 글자가 없다', () => {
  const sizes = [...src.matchAll(/fontSize:\s*(?:S\()?(\d+(?:\.\d+)?)\)?/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 10, '글자 크기 선언을 찾아야 한다');
  const small = sizes.filter((n) => n < 12);
  assert.deepEqual(small, [], `12 미만 글자 크기: ${small.join(', ')}`);
});

test('눌러야 하는 단추는 모두 높이 44px 이상을 보장한다', () => {
  const buttons = (src.match(/<button\b/g) || []).length;
  assert.ok(buttons >= 5);
  // 단추를 그리는 줄(또는 공용 btnStyle)에 minHeight: 44 가 있어야 한다.
  assert.ok(/const btnStyle = \{[^}]*minHeight: 44/.test(src), '공용 단추 스타일에 minHeight 44');
  const own = src.split('<button').slice(1).map((s) => s.slice(0, 700));
  for (const b of own) {
    assert.ok(/minHeight: 44|\.\.\.btnStyle/.test(b), `단추 높이 보장 누락: ${b.slice(0, 80)}`);
  }
});

test('이름표: 진행 단계, 안내 내용(낭독), 현재 단계 표시가 있다', () => {
  assert.match(src, /role="group" aria-label=\{`진행 단계/);
  assert.match(src, /aria-current=\{i === step \? 'step' : undefined\}/);
  assert.match(src, /role="log" aria-live="polite" aria-label="통화 안내 내용"/);
  assert.match(src, /aria-pressed=\{gen === g\.k\}/);
});

test('장식 점은 화면 읽어주기에서 뺀다', () => {
  assert.match(src, /aria-hidden="true"/);
});

test('끊김 안내 영역은 계속 DOM 에 있고 assertive 로 읽힌다', () => {
  assert.match(src, /role="status" aria-live="assertive"/);
});
