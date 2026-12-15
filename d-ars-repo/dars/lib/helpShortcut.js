// lib/helpShortcut.js — 「?」 키로 단축키 안내(도움말) 열기 판정
//
// 디자인 시스템 6단계 단축키(?). 입력란, 선택 상자, 편집 영역에 글자를 치는 중이거나
// 한글 입력 조합 중, Ctrl, Alt, Meta 를 함께 누른 경우에는 열지 않는다.
// 「?」 는 Shift+/ 로 입력하므로 Shift 는 허용한다.

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export const HELP_HREF = '/help#shortcuts';

// 도움말 화면 단축키 표의 원본
export const SHORTCUTS = [
  ['/', '검색(빠른 이동) 열기'],
  ['Ctrl+K', '검색(빠른 이동) 열기와 닫기'],
  ['[', '사이드바 접기와 펼치기(넓은 화면)'],
  ['?', '단축키 안내 열기'],
  ['Esc', '열린 창 닫기'],
];

export function isHelpShortcut(e) {
  if (!e || e.key !== '?') return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  if (e.defaultPrevented) return false;
  const t = e.target;
  if (t) {
    if (TYPING_TAGS.has(String(t.tagName || '').toUpperCase())) return false;
    if (t.isContentEditable) return false;
  }
  return true;
}
