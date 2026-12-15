// lib/sidebarShortcut.js — 「[」 키로 사이드바 접기와 펼치기 판정
//
// 디자인 시스템 6단계 단축키([). 입력란, 선택 상자, 편집 영역에 글자를 치는 중이거나
// 한글 입력 조합 중, Ctrl, Alt, Meta, Shift 를 함께 누른 경우에는 동작하지 않는다.

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export const SIDEBAR_KEY = 'dars.sidebar.folded';

export function isSidebarShortcut(e) {
  if (!e || e.key !== '[') return false;
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  if (e.defaultPrevented) return false;
  const t = e.target;
  if (t) {
    if (TYPING_TAGS.has(String(t.tagName || '').toUpperCase())) return false;
    if (t.isContentEditable) return false;
  }
  return true;
}
