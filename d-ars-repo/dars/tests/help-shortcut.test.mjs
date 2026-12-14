// 「?」 단축키 판정과 연결을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isHelpShortcut, SHORTCUTS, HELP_HREF } from '../lib/helpShortcut.js';

const ev = (o = {}) => ({ key: '?', shiftKey: true, target: { tagName: 'BODY' }, ...o });

test('본문에서 물음표를 누르면 단축키 안내를 연다', () => {
  assert.equal(isHelpShortcut(ev()), true);
});

test('입력란, 선택 상자, 편집 영역에서는 열지 않는다', () => {
  assert.equal(isHelpShortcut(ev({ target: { tagName: 'INPUT' } })), false);
  assert.equal(isHelpShortcut(ev({ target: { tagName: 'textarea' } })), false);
  assert.equal(isHelpShortcut(ev({ target: { tagName: 'SELECT' } })), false);
  assert.equal(isHelpShortcut(ev({ target: { tagName: 'DIV', isContentEditable: true } })), false);
});

test('다른 키, 보조 키 조합, 입력 조합 중에는 열지 않는다', () => {
  assert.equal(isHelpShortcut(ev({ key: '/' })), false);
  assert.equal(isHelpShortcut(ev({ ctrlKey: true })), false);
  assert.equal(isHelpShortcut(ev({ metaKey: true })), false);
  assert.equal(isHelpShortcut(ev({ altKey: true })), false);
  assert.equal(isHelpShortcut(ev({ isComposing: true })), false);
  assert.equal(isHelpShortcut(ev({ keyCode: 229 })), false);
  assert.equal(isHelpShortcut(ev({ defaultPrevented: true })), false);
  assert.equal(isHelpShortcut(null), false);
});

test('명령 팔레트와 도움말 화면이 연결한다', () => {
  const pal = readFileSync(new URL('../app/(portal)/CommandPalette.jsx', import.meta.url), 'utf8');
  assert.match(pal, /isHelpShortcut\(e\)/);
  assert.match(pal, /router\.push\(HELP_HREF\)/);
  const help = readFileSync(new URL('../app/(portal)/help/page.jsx', import.meta.url), 'utf8');
  assert.match(help, /id="shortcuts"/);
  assert.match(help, /SHORTCUTS\.map/);
  assert.equal(HELP_HREF, '/help#shortcuts');
  assert.ok(SHORTCUTS.some(([k]) => k === '?'));
});
