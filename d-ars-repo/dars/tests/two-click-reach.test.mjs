import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// DS 7단계 점검표: 핵심 일은 홈에서 2클릭 이하로 닿는다.
// 사이드바 메뉴(한 번 누름)에 모든 콘솔 화면이 있으면 어느 화면에서든 1클릭이다.
const portal = fileURLToPath(new URL('../app/(portal)/', import.meta.url));
const layout = readFileSync(join(portal, 'layout.jsx'), 'utf8');

function routes(dir, base = '') {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...routes(p, base + '/' + name));
    else if (name === 'page.jsx') out.push(base || '/');
  }
  return out;
}

// help 는 메뉴가 아니라 「?」 키와 명령 팔레트로 연다(도움말 단축키 판정은 lib/helpShortcut.js).
const KEY_ONLY = new Set(['/help']);

test('콘솔 화면 경로를 찾는다', () => {
  assert.ok(routes(portal).length >= 12);
});

for (const r of routes(portal)) {
  if (KEY_ONLY.has(r)) continue;
  test(`사이드바 메뉴에서 1클릭: ${r}`, () => {
    assert.ok(
      layout.includes(`'${r}'`) || layout.includes(`href="${r}"`),
      `${r} 가 사이드바에 없다`
    );
  });
}

test('핵심 일 화면은 모바일 하단 메뉴에도 있다', () => {
  const bottom = layout.match(/const BOTTOM = \[([\s\S]*?)\];/);
  assert.ok(bottom, 'BOTTOM 정의를 찾지 못했다');
  for (const r of ['/dashboard', '/sessions', '/scenarios', '/stats']) {
    assert.ok(bottom[1].includes(`'${r}'`), `${r} 가 하단 메뉴에 없다`);
  }
});

test('도움말은 「?」 키 이동 경로가 있다', () => {
  const src = readFileSync(fileURLToPath(new URL('../lib/helpShortcut.js', import.meta.url)), 'utf8');
  assert.ok(src.includes('help'));
});
