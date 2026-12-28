// lib/loadGate.js — 조회 결과를 내려받거나 인쇄해도 되는지 판정(순수 함수, React 비의존).
// D24: 운영 리포트(/report)와 이용 통계(/stats)는 기간을 바꾼 조회가 실패하면 옛 숫자를 그대로 두고
// 기간 글과 파일 이름만 새 기간으로 바꿨다. 그래서 「최근 7일」 이름의 종이·파일에 전체 기간 숫자가 나갈 수 있었다.
// 또 빨리 바꾸면 늦게 온 옛 답이 새 답을 덮을 수 있었다.
// 이제 숫자가 어느 기간 것인지(loadedFor) 따로 들고, 고른 기간과 같고 조회가 끝났고 실패가 없을 때만 내보낸다.

export const GATE_REASONS = {
  loading: '조회 중입니다. 조회가 끝나면 내려받거나 인쇄할 수 있습니다.',
  error: '조회에 실패해 고른 기간의 숫자가 아닙니다. 다시 시도한 뒤 내려받거나 인쇄하십시오.',
  stale: '고른 기간의 숫자를 아직 받지 못했습니다. 다시 시도한 뒤 내려받거나 인쇄하십시오.',
};

// want: 고른 기간 키, loadedFor: 지금 보이는 숫자의 기간 키(받은 적 없으면 null),
// loading: 조회 중, error: 마지막 조회의 실패 글(없으면 빈 값).
export function exportGate({ want, loadedFor, loading, error } = {}) {
  if (loading) return { ok: false, reason: GATE_REASONS.loading };
  if (error) return { ok: false, reason: GATE_REASONS.error };
  if (loadedFor == null || loadedFor !== want) return { ok: false, reason: GATE_REASONS.stale };
  return { ok: true, reason: '' };
}

// 마지막으로 보낸 조회만 결과를 쓰게 하는 번호표. next() 로 번호를 받고, 답이 오면 isLatest(번호)를 본다.
export function latestGuard() {
  let last = 0;
  return {
    next() { last += 1; return last; },
    isLatest(id) { return id === last; },
  };
}
