// 「[」 사이드바 접기 단축키 판정과 연결을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSidebarShortcut } from '../lib/sidebarShortcut.js';
import { SHORTCUTS } from '../lib/helpShortcut.js';

const ev = (o = {}) => ({ key: '[', target: { tagName: 'BODY' }, ...o });

test('본문에서 대괄호 키를 누르면 사이드바를 접는다', () => {
  assert.equal(isSidebarShortcut(ev()), true);
});

test('입력란, 선택 상자, 편집 영역에서는 동작하지 않는다', () => {
  assert.equal(isSidebarShortcut(ev({ target: { tagName: 'INPUT' } })), false);
  assert.equal(isSidebarShortcut(ev({ target: { tagName: 'textarea' } })), false);
  assert.equal(isSidebarShortcut(ev({ target: { tagName: 'SELECT' } })), false);
  assert.equal(isSidebarShortcut(ev({ target: { tagName: 'DIV', isContentEditable: true } })), false);
});

test('다른 키, 보조 키 조합, 입력 조합 중에는 동작하지 않는다', () => {
  assert.equal(isSidebarShortcut(ev({ key: ']' })), false);
  assert.equal(isSidebarShortcut(ev({ ctrlKey: true })), false);
  assert.equal(isSidebarShortcut(ev({ metaKey: true })), false);
  assert.equal(isSidebarShortcut(ev({ altKey: true })), false);
  assert.equal(isSidebarShortcut(ev({ shiftKey: true })), false);
  assert.equal(isSidebarShortcut(ev({ isComposing: true })), false);
  assert.equal(isSidebarShortcut(ev({ keyCode: 229 })), false);
  assert.equal(isSidebarShortcut(ev({ defaultPrevented: true })), false);
  assert.equal(isSidebarShortcut(null), false);
});

test('콘솔 틀, 스타일, 도움말 표가 연결한다', () => {
  const lay = readFileSync(new URL('../app/(portal)/layout.jsx', import.meta.url), 'utf8');
  assert.match(lay, /isSidebarShortcut\(e\)/);
  assert.match(lay, /' fold'/);
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  assert.match(css, /\.app\.fold\s*\.side\s*\{\s*display:none/);
  assert.ok(SHORTCUTS.some(([k]) => k === '['));
});
