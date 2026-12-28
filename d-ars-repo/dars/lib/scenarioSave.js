// lib/scenarioSave.js — 시나리오 저장 앞단 판정(순수 함수, 화면과 API 가 같이 쓴다)
//
// 저장하면 서버의 정리(lib/validate.js clampNodes → sanitizeConfig)가 값을 말없이 바꾸는 입력을 찾는다.
// 화면은 이 결과가 있으면 요청을 보내지 않고 까닭을 보이며 편집 내용을 그대로 둔다.
// API(PUT, POST)는 같은 판정으로 400 을 준다. 배포 전 점검(lib/scenarioPreflight.js)과 달리
// 종료 노드 없음 같은 미완성 흐름은 막지 않는다(임시 저장 허용).
import { hoursSaveIssues } from './hoursBranch.js';

// D30: 서버 정리(clampNodes)의 상한. 넘으면 종전에는 말없이 잘렸다(노드 102개 → 100개라 종료 노드가 사라짐,
// 150자 안내 → 120자). 상한값과 잘라 내는 동작은 그대로 두고, 넘는 입력은 저장 앞에서 막는다.
export const SCENARIO_MAX_NODES = 100;
export const NODE_LABEL_MAX = 120;

/** clampStr 와 같은 셈(제어 문자 빼고 앞뒤 공백 뺀 길이). */
export function labelLength(v) {
  if (v == null) return 0;
  return String(v).replace(/[\x00-\x1f\x7f]/g, '').trim().length;
}

/** 노드 수와 안내 글 길이의 상한 문제만(배포 전 점검도 같이 씀). */
export function limitIssues(nodes) {
  if (!Array.isArray(nodes)) return [];
  const out = [];
  if (nodes.length > SCENARIO_MAX_NODES) {
    out.push(`노드는 ${SCENARIO_MAX_NODES}개까지 저장할 수 있습니다. 지금 ${nodes.length}개입니다.`);
  }
  nodes.forEach((n, i) => {
    if (!n || typeof n !== 'object') return;
    const len = labelLength(n.label);
    if (len > NODE_LABEL_MAX) out.push(`#${i + 1} 노드의 라벨이 ${NODE_LABEL_MAX}자를 넘습니다. 지금 ${len}자입니다.`);
  });
  return out;
}

/** nodes 배열의 저장 전 문제 문장 목록. 배열이 아니면 [](서버는 종전처럼 기존 노드 유지·기본 노드). */
export function scenarioSaveIssues(nodes) {
  if (!Array.isArray(nodes)) return [];
  const out = limitIssues(nodes);
  nodes.forEach((n, i) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'HOURS_BRANCH') {
      for (const t of hoursSaveIssues(n.config)) out.push(`#${i + 1} 운영 시간 분기: ${t}`);
    }
  });
  return out;
}

/** 화면과 API 응답에 쓸 한 문장. 문제가 없으면 ''.
 *  다시 봄(D30): 라벨이 긴 노드가 100개면 문장 101개가 오류 띠 한 줄에 늘어서 읽을 수 없었다 → 앞 MAX_SHOWN 건과 「외 n건」. */
export const MAX_SHOWN = 5;
export function saveBlockMessage(issues) {
  const list = Array.isArray(issues) ? issues.filter(Boolean) : [];
  if (list.length === 0) return '';
  const shown = list.slice(0, MAX_SHOWN).join(' ');
  const rest = list.length - MAX_SHOWN;
  return `저장하지 않았습니다. ${shown}${rest > 0 ? ` 외 ${rest}건.` : ''}`;
}
