// lib/searchShortcut.js — 「/」 키로 검색(명령 팔레트) 열기 판정
//
// 디자인 시스템 6단계 단축키(/). 입력란, 선택 상자, 편집 영역에 글자를 치는 중이거나
// 한글 입력 조합 중, 보조 키(Ctrl, Alt, Meta)를 함께 누른 경우에는 열지 않는다.

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

// 이 keydown 이 「검색 열기」 의도인가?
export function isSearchShortcut(e) {
  if (!e || e.key !== '/') return false;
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
