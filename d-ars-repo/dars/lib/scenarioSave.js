// lib/scenarioSave.js — 시나리오 저장 앞단 판정(순수 함수, 화면과 API 가 같이 쓴다)
//
// 저장하면 서버의 정리(lib/validate.js clampNodes → sanitizeConfig)가 값을 말없이 바꾸는 입력을 찾는다.
// 화면은 이 결과가 있으면 요청을 보내지 않고 까닭을 보이며 편집 내용을 그대로 둔다.
// API(PUT, POST)는 같은 판정으로 400 을 준다. 배포 전 점검(lib/scenarioPreflight.js)과 달리
// 종료 노드 없음 같은 미완성 흐름은 막지 않는다(임시 저장 허용).
import { hoursSaveIssues } from './hoursBranch.js';

/** nodes 배열의 저장 전 문제 문장 목록. 배열이 아니면 [](서버는 종전처럼 기존 노드 유지·기본 노드). */
export function scenarioSaveIssues(nodes) {
  if (!Array.isArray(nodes)) return [];
  const out = [];
  nodes.forEach((n, i) => {
    if (!n || typeof n !== 'object') return;
    if (n.type === 'HOURS_BRANCH') {
      for (const t of hoursSaveIssues(n.config)) out.push(`#${i + 1} 운영 시간 분기: ${t}`);
    }
  });
  return out;
}

/** 화면과 API 응답에 쓸 한 문장. 문제가 없으면 ''. */
export function saveBlockMessage(issues) {
  const list = Array.isArray(issues) ? issues.filter(Boolean) : [];
  if (list.length === 0) return '';
  return `저장하지 않았습니다. ${list.join(' ')}`;
}
