// lib/liveMerge.js — 실시간 스트림(SSE) 스냅샷을 "페이지 누적 목록"에 반영하는 순수 유틸
//
// 배경: 세션 보드는 SSE 로 최신 진행 세션 스냅샷(최대 20건)을 2초마다 받는다.
//       한편 목록은 서버 검색·"더 보기" 페이징(50건씩 누적)으로 과거 세션까지 로드한다.
//       스냅샷으로 목록을 통째로 교체하면 **더 보기로 로드한 과거 행이 사라진다**.
//       → 스냅샷은 (1) 이미 로드된 행을 id 기준으로 **갱신**하고,
//          (2) 목록의 맨 앞(최신)에 **새 세션만 삽입**한다(검색 중에는 조건 불명확 → 삽입 금지).
// React·DB 비의존 순수 함수 → 단위 테스트 가능. 개인정보·인증·과금 로직과 무관.

const idOf = (r) => (r && r.id != null ? String(r.id) : null);

// D31: 스냅샷의 상한(스트림·폴링 모두 진행 세션 최신 20건, app/api/sessions/stream 의 limit 20).
// 스냅샷이 상한보다 적으면 그것이 지금 진행 중인 세션 **전부**다 → 거기 없는 「진행」 줄은 끝난 통화라 뺀다.
// 종전에는 없는 줄을 늘 남겨, 모두 끝나 서버가 0건을 주어도 셋 다 「진행」, 한 건씩 200통이 오고 끝나면 203줄이 됐다.
// (없는 줄을 남기던 까닭은 2026-07 「더 보기로 불러온 과거 행이 사라지지 않게」였고, 0건 스냅샷을 무시한 것은
//  DB 0건이 견본으로 바뀌던 시절이라 빈 스냅샷이 나올 일이 없었기 때문이다. D14 뒤로 0건은 정상 응답이다.)
// 스냅샷이 꽉 차면(20건) 더 오래된 진행 세션이 있을 수 있어 지우지 않는다 → 화면이 needsResync 로 목록을 다시 부른다.
export const LIVE_CAP = 20;

/** 꽉 찬 스냅샷이라 빠진 줄이 끝났는지 알 수 없을 때 true(화면이 목록을 다시 불러 맞춘다). */
export function needsResync(live, cap = LIVE_CAP) {
  return Array.isArray(live) && live.length >= cap;
}

// 꽉 찬 스냅샷일 때 목록을 다시 부를지: 마지막으로 부른 지 RESYNC_MS 가 지났고, 「더 보기」로 첫 페이지를
// 넘게 불러온 상태가 아닐 때만(다시 부르면 첫 페이지로 돌아가 더 불러온 줄이 사라지므로).
export const RESYNC_MS = 30000;
export function resyncDue({ full, now, last, loaded, pageSize, every = RESYNC_MS } = {}) {
  if (!full) return false;
  const n = Number(now), l = Number(last) || 0;
  if (!Number.isFinite(n) || n - l < every) return false;
  return Number(loaded) <= Number(pageSize);
}

// prev: 화면에 로드된 행(페이지 누적), live: SSE 스냅샷 배열
// insert=false 이면 새 세션을 삽입하지 않고 기존 행 갱신만 한다(검색어·필터가 걸린 상태).
// live 가 배열이 아니면(오류·깨진 응답) 앞 목록을 그대로 둔다.
export function applyLive(prev, live, { insert = true, cap = LIVE_CAP } = {}) {
  const base = Array.isArray(prev) ? prev : [];
  if (!Array.isArray(live)) return base;
  const snap = live;

  const byId = new Map();
  for (const r of snap) {
    const id = idOf(r);
    if (id) byId.set(id, r);
  }
  // 전부인지: 상한보다 적고 모든 줄에 번호가 있을 때만(번호 없는 줄이 섞인 응답은 믿지 않는다).
  const complete = snap.length < cap && byId.size === snap.length;
  const live0 = new Set(byId.keys());

  let changed = false;
  const kept = complete
    ? base.filter((row) => {
      const id = idOf(row);
      const ended = row && row.status === '진행' && id && !live0.has(id);
      if (ended) changed = true;
      return !ended;
    })
    : base;
  if (!snap.length) return changed ? kept : base;

  const merged = kept.map((row) => {
    const id = idOf(row);
    const hit = id ? byId.get(id) : null;
    if (!hit) return row;
    byId.delete(id); // 이미 목록에 있는 세션 → 삽입 대상에서 제외
    const next = { ...row, ...hit };
    if (equalRow(row, next)) return row;
    changed = true;
    return next;
  });

  const fresh = insert ? snap.filter((r) => { const id = idOf(r); return id && byId.has(id); }) : [];
  if (!fresh.length) return changed ? merged : base;
  // 삽입이 있으면 언제나 새 배열이다(changed 와 무관).
  return fresh.concat(merged); // 새 세션은 최신순 목록 맨 앞
}

// 얕은 비교 — 값이 그대로면 새 배열/객체를 만들지 않아 불필요한 리렌더를 줄인다.
function equalRow(a, b) {
  const ka = Object.keys(a || {});
  const kb = Object.keys(b || {});
  if (ka.length !== kb.length) return false;
  return ka.every((k) => a[k] === b[k]);
}

export default applyLive;
