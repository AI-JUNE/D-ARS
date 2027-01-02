// lib/visualFlow.js: 편집기에서 저장한 시나리오 단계를 고객 화면에 보이기(순수 함수, 상태 API 와 화면이 같이 쓴다)
//
// 고르는 방법: 콜봇이 인입 때 보내는 `scenario` 값(세션에 저장됨)이 「운영」 상태 시나리오의
// ID 나 이름과 같을 때만 고른 것으로 본다. 맞는 것이 없으면 null 을 돌려주고, 상태 API 와 화면은
// 종전 6단계 카드 그대로다. 콜봇과 주고받는 칸은 늘리거나 바꾸지 않는다.
// 지금 단계: 콜봇 `node` 값은 단계 종류 이름이라, 그 종류가 화면 단계에 하나뿐일 때만 표시한다.
// 같은 종류가 둘 이상이면 어느 단계인지 알 수 없으므로 아무것도 표시하지 않는다(추측하지 않음).
// 글은 React 가 글자 그대로 그린다(HTML 로 넣지 않음). 길이는 여기서 한 번 더 자른다.

// 고객에게 보이는 단계 종류. 화면 런칭과 운영 시간 분기는 안쪽 동작이라 보이지 않는다.
export const FLOW_STEP_TYPES = Object.freeze(['SHOW_MENU', 'SHOW_CARD', 'REQUEST_DOC', 'RAG_ANSWER', 'CHANNEL_SWITCH', 'END']);
export const FLOW_LABEL_MAX = 120;
export const FLOW_STEPS_MAX = 100;
export const FLOW_STATUS = '운영';

// 제어 문자와 글 방향을 뒤집는 문자는 지운다.
const UNSAFE = /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g;
function cleanLabel(v) {
  return typeof v === 'string' ? v.replace(UNSAFE, '').trim().slice(0, FLOW_LABEL_MAX) : '';
}

/** 저장된 노드 배열 → 화면 단계 [{ type, label }]. 모르는 종류와 빈 글은 뺀다. */
export function flowSteps(nodes) {
  const out = [];
  for (const n of Array.isArray(nodes) ? nodes : []) {
    if (!n || !FLOW_STEP_TYPES.includes(n.type)) continue;
    const label = cleanLabel(n.label);
    if (label) out.push({ type: n.type, label });
    if (out.length >= FLOW_STEPS_MAX) break;
  }
  return out;
}

/** 조회한 행 가운데 이 통화의 시나리오. ID 가 같은 것이 먼저이고, 이름은 하나뿐일 때만 고른다. */
export function pickScenario(rows, key) {
  if (typeof key !== 'string' || !key) return null;
  const live = (Array.isArray(rows) ? rows : []).filter((r) => r && r.status === FLOW_STATUS);
  const byId = live.find((r) => r.id === key);
  if (byId) return byId;
  const byName = live.filter((r) => r.name === key);
  return byName.length === 1 ? byName[0] : null;
}

/** 콜봇 node 값에 해당하는 단계 순번(0부터). 하나로 정해지지 않으면 null. */
export function currentStepIndex(steps, node) {
  if (!node) return null;
  const hits = [];
  (Array.isArray(steps) ? steps : []).forEach((s, i) => { if (s && s.type === node) hits.push(i); });
  return hits.length === 1 ? hits[0] : null;
}

/** 상태 API 에 실을 값 { steps:[{label}], current }. 고른 시나리오에 보일 단계가 없으면 null. */
export function buildFlow(rows, key, node) {
  const picked = pickScenario(rows, key);
  if (!picked) return null;
  const steps = flowSteps(picked.nodes);
  // 종료 단계뿐인 시나리오(새로 만든 직후)는 아직 안내할 것이 없다.
  if (!steps.some((s) => s.type !== 'END')) return null;
  return { steps: steps.map((s) => ({ label: s.label })), current: currentStepIndex(steps, node) };
}

/** 화면이 받은 값을 다시 확인한다. 꼴이 틀리면 null(종전 화면). */
export function readFlow(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.steps)) return null;
  const steps = raw.steps.slice(0, FLOW_STEPS_MAX).map((s) => ({ label: cleanLabel(s?.label) }));
  if (!steps.length || steps.some((s) => !s.label)) return null;
  const current = Number.isInteger(raw.current) && raw.current >= 0 && raw.current < steps.length ? raw.current : null;
  return { steps, current };
}
