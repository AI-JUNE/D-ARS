// lib/scenarioDirty.js — 시나리오 편집본이 말없이 사라지지 않게 하는 순수 함수(D16)
//
// 문제: 노드나 운영 시간을 고친 뒤 저장하지 않고 검색하거나 기간을 바꿔 편집 중인 시나리오가 목록에서 빠지면
//       첫 행으로 바뀌어 고친 것이 없어졌다. 다른 시나리오 열기, 추가, 새로 고침, 메뉴 이동 때도 묻지 않았다.
// 규칙:
//   - 「고친 것」은 열었을 때(또는 마지막으로 저장에 성공했을 때)의 모습(base)과 지금 편집본(cur)이 다른 것.
//     목록의 행과 비교하지 않는다(목록에서 빠지면 비교할 행이 없어 고친 것이 없는 것으로 보였다).
//   - 고친 것이 있으면 목록이 바뀌어도 편집본을 그대로 둔다. 다른 것을 열기, 추가, 나가기 전에는 묻는다.

export const LEAVE_MESSAGE = '저장하지 않은 변경이 있습니다. 변경을 버리고 계속할까요?';

// 비교에 쓰는 내용(저장 API 가 보내는 칸과 같다: 노드, 이름, 유형, 상태)
export function snapshot(s) {
  if (!s || typeof s !== 'object') return '';
  return JSON.stringify({ name: s.name ?? null, type: s.type ?? null, status: s.status ?? null, nodes: Array.isArray(s.nodes) ? s.nodes : [] });
}

// 기준 모습. 열거나 저장에 성공했을 때 만든다.
export function makeBase(s) {
  return s && s.id ? { id: s.id, snap: snapshot(s) } : null;
}

// 고친 것이 있는가. 기준이 다른 시나리오의 것이거나 없으면 아직 고친 것이 없다고 본다.
export function isDirty(cur, base) {
  if (!cur || !cur.id || cur.id === '-') return false;
  if (!base || base.id !== cur.id) return false;
  return snapshot(cur) !== base.snap;
}

// 목록이 다시 왔을 때 무엇을 편집 화면에 둘지.
//   keep(고친 것 있음)이면 목록에서 빠졌어도 그대로 둔다.
//   그 밖은 종전대로: 목록에 있으면 그대로, 없으면 첫 행, 불러오는 중이면 그대로, 비었으면 안내 행.
export function nextSelection(prev, rows, { loading = false, error = null, keep = false } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (keep && prev && prev.id && prev.id !== '-') return prev;
  if (prev && prev.id !== '-' && list.some((s) => s.id === prev.id)) return prev;
  const first = list[0];
  if (first) return { ...first, nodes: [...(first.nodes || [])] };
  if (loading) return prev;
  return { id: '-', name: error ? '불러오지 못함' : '데이터 없음', type: '-', version: 0, status: '-', nodes: [] };
}

// 계속해도 되는가. 고친 것이 없으면 묻지 않고 true. 있으면 ask(문구) 의 답.
export function okToLeave(dirty, ask) {
  if (!dirty) return true;
  try { return typeof ask === 'function' ? !!ask(LEAVE_MESSAGE) : false; } catch { return false; }
}

// 메뉴 링크 누르기를 가로챌지: 같은 사이트 안의 다른 주소로 가는 보통 왼쪽 누르기만.
// (새 창 열기, 수정 키, 다른 사이트, 같은 페이지 안 # 이동은 편집 화면을 떠나지 않으므로 가로채지 않는다.)
export function isLeavingClick(e, here) {
  if (!e || e.defaultPrevented || e.button !== 0) return false;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  let a = e.target;
  while (a && a.tagName !== 'A') a = a.parentElement;
  if (!a || !a.getAttribute) return false;
  const href = a.getAttribute('href');
  if (!href || href.startsWith('#') || a.getAttribute('target') === '_blank' || a.hasAttribute?.('download')) return false;
  try {
    const to = new URL(href, here);
    const from = new URL(here);
    if (to.origin !== from.origin) return false;
    return to.pathname !== from.pathname;
  } catch { return false; }
}
