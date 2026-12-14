// 「/」 검색 단축키 판정과 명령 팔레트 연결을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isSearchShortcut } from '../lib/searchShortcut.js';

const ev = (o = {}) => ({ key: '/', target: { tagName: 'BODY' }, ...o });

test('본문에서 슬래시를 누르면 검색을 연다', () => {
  assert.equal(isSearchShortcut(ev()), true);
});

test('입력란, 텍스트 영역, 선택 상자, 편집 영역에서는 열지 않는다', () => {
  assert.equal(isSearchShortcut(ev({ target: { tagName: 'INPUT' } })), false);
  assert.equal(isSearchShortcut(ev({ target: { tagName: 'textarea' } })), false);
  assert.equal(isSearchShortcut(ev({ target: { tagName: 'SELECT' } })), false);
  assert.equal(isSearchShortcut(ev({ target: { tagName: 'DIV', isContentEditable: true } })), false);
});

test('다른 키, 보조 키 조합, 입력 조합 중에는 열지 않는다', () => {
  assert.equal(isSearchShortcut(ev({ key: 'a' })), false);
  assert.equal(isSearchShortcut(ev({ ctrlKey: true })), false);
  assert.equal(isSearchShortcut(ev({ metaKey: true })), false);
  assert.equal(isSearchShortcut(ev({ altKey: true })), false);
  assert.equal(isSearchShortcut(ev({ isComposing: true })), false);
  assert.equal(isSearchShortcut(ev({ keyCode: 229 })), false);
  assert.equal(isSearchShortcut(ev({ defaultPrevented: true })), false);
  assert.equal(isSearchShortcut(null), false);
});

test('명령 팔레트가 슬래시 단축키를 연결한다', () => {
  const src = readFileSync(new URL('../app/(portal)/CommandPalette.jsx', import.meta.url), 'utf8');
  assert.match(src, /import \{ isSearchShortcut \} from '@\/lib\/searchShortcut'/);
  assert.match(src, /isSearchShortcut\(e\)/);
});
