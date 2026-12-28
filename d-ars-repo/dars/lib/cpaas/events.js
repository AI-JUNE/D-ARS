// 콜봇 이벤트 본문 읽기(D34, 순수 함수 — 라우트와 시험이 함께 쓴다)
//
// 고친 결함: 종전 라우트는 type 이 'end' 가 아니면 무엇이든(늦게 온 stt, 오타 난 종류) 상태를 「진행」으로 덮어
// 이미 끝난 통화가 실시간 보드에 되살아났다. 본문 null 은 예외로 500 이 났다.
//  · 아는 종류만 상태를 정한다: end → 완료, stt·tts·node → 진행. 모르는 종류·빈 종류는 상태를 바꾸지 않음(null).
//  · 이미 끝난 통화(ENDED_STATUSES)는 어떤 신호가 와도 그대로 둔다 — 판정은 SQL 이 저장된 값으로 한 번에 한다.
export const EVENT_TYPES = Object.freeze(['stt', 'tts', 'node', 'end']);
export const ENDED_STATUSES = Object.freeze(['완료', '이탈']);
const GENS = ['senior', 'youth', 'family'];

export function statusForType(type) {
  if (type === 'end') return '완료';
  return EVENT_TYPES.includes(type) ? '진행' : null;
}

// 본문 → { ok:true, sessionId, node, step, status, gen } | { ok:false, error }
export function parseEvent(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { ok: false, error: 'body must be an object' };
  const raw = b.sessionId ?? b.id;
  const sessionId = typeof raw === 'string' ? raw.trim() : (typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : '');
  if (!sessionId) return { ok: false, error: 'sessionId 필요' };
  const node = typeof b.node === 'string' && b.node ? b.node : null;
  const step = Number.isFinite(b.step) ? b.step : null;
  const status = statusForType(b.type);
  const gen = GENS.includes(b.gen) ? b.gen : null;   // 통화 중 세대 톤 전환
  return { ok: true, sessionId, node, step, status, gen, known: status !== null };
}
