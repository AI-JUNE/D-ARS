// lib/scenarioNodes.js — 시나리오 편집의 노드 추가와 삭제(순수 함수, 화면이 쓴다)
//
// D29: 종전 추가는 「지금 있는 노드 번호의 최댓값 + 1」이라, 「시간 외」 출구가 가리키던 #5 를 지우고
// 새 노드를 넣으면 다시 #5 를 받아 그 출구가 새 노드(예: 상담사 연결)로 이어졌고, 점검은 0건이었다.
// 새 번호는 노드 번호와 출구가 가리키는 번호 모두보다 크게 잡는다. 저장하고 다시 열어도 출구 값이
// 남아 있으므로 같은 규칙이 지켜진다. 삭제는 출구 값을 건드리지 않아, 끊긴 연결은 배포 전 점검
// (checkExitTargets 의 「없는 노드를 가리킵니다」)에 걸린다. 기존 번호, 순서, 저장 구조는 그대로다.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 노드와 출구가 쓰는 번호 가운데 가장 큰 값(없으면 0). */
export function usedMaxId(nodes) {
  let max = 0;
  for (const n of Array.isArray(nodes) ? nodes : []) {
    if (!n || typeof n !== 'object') continue;
    const id = num(n.id);
    if (id !== null && id > max) max = id;
    const exits = n.config && typeof n.config === 'object' && n.config.exits && typeof n.config.exits === 'object' ? n.config.exits : null;
    if (exits) for (const t of Object.values(exits)) { const x = num(t); if (x !== null && x > max) max = x; }
  }
  return max;
}

/** 새 노드 번호: 쓰인 적 있는 번호보다 큰 정수. */
export function nextNodeId(nodes) {
  return Math.floor(usedMaxId(nodes)) + 1;
}

/** 노드를 끝에 더한 새 배열. extra 는 config 등 덧붙일 칸. */
export function appendNode(nodes, type, label, extra = {}) {
  const list = Array.isArray(nodes) ? nodes : [];
  return [...list, { id: nextNodeId(list), type, label, ...extra }];
}

/** 노드를 뺀 새 배열. 다른 노드의 출구 값은 그대로 둔다(점검이 끊긴 연결을 알림). */
export function removeNode(nodes, id) {
  const list = Array.isArray(nodes) ? nodes : [];
  return list.filter((n) => !(n && n.id === id));
}
