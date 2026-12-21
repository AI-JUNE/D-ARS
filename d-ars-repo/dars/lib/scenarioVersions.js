// lib/scenarioVersions.js — 시나리오 버전 이력과 비교(순수 로직 + 브라우저 저장 보조).
// 서버 이력 표(db)는 스키마 변경이라 승인 전이다. 그동안 이 브라우저에 저장 시점의 노드 목록을 남긴다.
// 서버 모듈이 아니므로 route 파일과 무관하다.

export const MAX_VERSIONS = 20;

const nodeKey = (n) => String((n && n.id) ?? '');

// 두 노드 목록을 비교한다. a = 이전, b = 이후.
// 반환: { added, removed, relabeled, retyped, moved, unchanged, changed }
export function diffNodes(a, b) {
  const A = Array.isArray(a) ? a : [];
  const B = Array.isArray(b) ? b : [];
  const am = new Map(A.map((n, i) => [nodeKey(n), { n, i }]));
  const bm = new Map(B.map((n, i) => [nodeKey(n), { n, i }]));
  const out = { added: [], removed: [], relabeled: [], retyped: [], moved: [], reconfigured: [], unchanged: 0 };
  for (const [k, { n, i }] of bm) {
    const prev = am.get(k);
    if (!prev) { out.added.push({ id: n.id, type: n.type, label: n.label, pos: i + 1 }); continue; }
    let same = true;
    if (prev.n.label !== n.label) { same = false; out.relabeled.push({ id: n.id, from: prev.n.label, to: n.label }); }
    if (prev.n.type !== n.type) { same = false; out.retyped.push({ id: n.id, from: prev.n.type, to: n.type }); }
    if (prev.i !== i) { same = false; out.moved.push({ id: n.id, from: prev.i + 1, to: i + 1 }); }
    if (JSON.stringify(prev.n.config ?? null) !== JSON.stringify(n.config ?? null)) { same = false; out.reconfigured.push({ id: n.id, label: n.label }); }
    if (same) out.unchanged += 1;
  }
  for (const [k, { n, i }] of am) {
    if (!bm.has(k)) out.removed.push({ id: n.id, type: n.type, label: n.label, pos: i + 1 });
  }
  out.changed = out.added.length + out.removed.length + out.relabeled.length + out.retyped.length + out.moved.length + out.reconfigured.length;
  return out;
}

// 비교 결과를 한 문장으로 요약한다. 변경이 없으면 「변경 없음」.
export function summarizeDiff(d) {
  if (!d || !d.changed) return '변경 없음';
  const parts = [];
  if (d.added.length) parts.push(`추가 ${d.added.length}`);
  if (d.removed.length) parts.push(`삭제 ${d.removed.length}`);
  if (d.relabeled.length) parts.push(`라벨 변경 ${d.relabeled.length}`);
  if (d.retyped.length) parts.push(`유형 변경 ${d.retyped.length}`);
  if (d.moved.length) parts.push(`순서 변경 ${d.moved.length}`);
  if (d.reconfigured && d.reconfigured.length) parts.push(`설정 변경 ${d.reconfigured.length}`);
  return parts.join(', ');
}

// 이력 목록(최신이 앞)에 새 스냅샷을 더한다. 직전과 노드가 같으면 더하지 않는다. 입력은 바꾸지 않는다.
export function pushVersion(list, snap, max = MAX_VERSIONS) {
  const cur = Array.isArray(list) ? list : [];
  if (!snap || !Array.isArray(snap.nodes)) return cur;
  const last = cur[0];
  if (last && last.version === snap.version && JSON.stringify(last.nodes) === JSON.stringify(snap.nodes)) return cur;
  const entry = {
    version: snap.version,
    at: snap.at || '',
    by: snap.by || '',
    nodes: snap.nodes.map((n) => ({ ...n })),
  };
  return [entry, ...cur].slice(0, Math.max(1, max));
}

const KEY = (id) => `dars.scenarioVersions.${id}`;

export function loadVersions(id, storage) {
  try {
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!s) return [];
    const v = JSON.parse(s.getItem(KEY(id)) || '[]');
    return Array.isArray(v) ? v.filter((e) => e && Array.isArray(e.nodes)) : [];
  } catch { return []; }
}

export function saveVersions(id, list, storage) {
  try {
    const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!s) return false;
    s.setItem(KEY(id), JSON.stringify(list));
    return true;
  } catch { return false; }
}
