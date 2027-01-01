// lib/demoKeep.js — 체험 상태(DB 없음)에서 고친 것을 이 창에서만 보이게 하는 순수 함수
//
// 문제(12-31): 체험 상태의 저장 API 는 성공으로 답하지만 아무 데도 남기지 않는다. 그래서 「시나리오 추가」를 눌러도
//   목록에 생기지 않고, 저장하면 「버전을 올렸습니다」라고 하면서 버전이 빈칸이 되었다.
// 규칙:
//   - 서버가 demo:true 로 답한 줄만 창의 기억에 둔다. 서버에는 남기지 않는다(다른 방문자와 섞이지 않게).
//   - 새로 고침하면 사라진다. 화면은 이 사실을 문구로 알린다(DEMO_KEEP_NOTE).
//   - DB 가 있으면 demo 표시가 없으므로 아무 일도 하지 않는다.

export const DEMO_KEEP_NOTE = '체험용이라 이 창에서만 보이고, 새로 고침하면 처음으로 돌아갑니다.';

const store = new Map(); // 목록 주소 → (id → 고친 줄). 화면을 옮겨 다녀도 이어지고 새로 고침하면 비워진다.

export function isDemoRow(row) {
  return !!(row && typeof row === 'object' && row.demo === true && row.id != null);
}

// 고친 줄을 기억한다. 체험 응답이 아니면 false.
export function keepDemoRow(base, row, map = store) {
  if (!isDemoRow(row)) return false;
  const kept = map.get(base) || new Map();
  const { demo, updated, ...rest } = row;
  kept.set(String(row.id), { ...(kept.get(String(row.id)) || {}), ...rest });
  map.set(base, kept);
  return true;
}

// 새 줄이 지금 검색어, 상태 조건에 맞는가(기간은 방금 만든 줄이라 늘 맞는다).
function matches(row, { q = '', status = '' } = {}) {
  if (status && status !== '전체' && row.status !== status) return false;
  const word = String(q || '').trim().toLowerCase();
  if (!word) return true;
  return ['id', 'name', 'type', 'status', 'biz', 'service', 'doc'].some((k) => String(row[k] ?? '').toLowerCase().includes(word));
}

// 서버가 준 목록에 고친 줄을 겹친다: 있던 줄은 바꾸고, 없던 줄은 맨 앞에 둔다.
export function mergeDemoRows(base, rows, total, cond = {}, map = store) {
  const kept = map.get(base);
  if (!kept || !kept.size) return { rows, total };
  const seen = new Set(rows.map((r) => String(r.id)));
  const added = [...kept.values()].filter((r) => r.isNew && !seen.has(String(r.id)) && matches(r, cond)).reverse();
  return {
    rows: [...added, ...rows.map((r) => (kept.has(String(r.id)) ? { ...r, ...kept.get(String(r.id)) } : r))],
    total: total + added.length,
  };
}
