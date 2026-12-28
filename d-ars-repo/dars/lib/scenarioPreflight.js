// 시나리오 배포 전 점검(PolyFlow 23). 순수 함수, 저장소와 네트워크를 쓰지 않는다.
// 노드 목록은 위에서 아래로 이어지는 흐름이므로 「끊긴 노드」는 종료 이후에 남은 노드로 판단한다.
import { validateHours, checkExitTargets } from './hoursBranch.js';
import { limitIssues } from './scenarioSave.js';

const KNOWN = ['VISUAL_LAUNCH', 'SHOW_MENU', 'SHOW_CARD', 'REQUEST_DOC', 'RAG_ANSWER', 'CHANNEL_SWITCH', 'HOURS_BRANCH', 'END'];

export function preflight(nodes, opts = {}) {
  const list = Array.isArray(nodes) ? nodes : [];
  const issues = [];
  const add = (code, text) => issues.push({ code, text });

  if (list.length === 0) {
    add('empty', '노드가 없습니다.');
    return { ok: false, issues };
  }
  const launches = list.filter((n) => n && n.type === 'VISUAL_LAUNCH');
  const ends = list.filter((n) => n && n.type === 'END');
  if (launches.length === 0) add('no-launch', '런칭 노드가 없습니다.');
  if (launches.length > 1) add('multi-launch', `런칭 노드가 ${launches.length}개입니다. 1개만 둘 수 있습니다.`);
  if (launches.length >= 1 && list[0].type !== 'VISUAL_LAUNCH') add('launch-not-first', '런칭 노드가 첫 노드가 아닙니다.');
  if (ends.length === 0) add('no-end', '종료 노드가 없습니다.');
  const firstEnd = list.findIndex((n) => n && n.type === 'END');
  if (firstEnd >= 0 && firstEnd < list.length - 1) {
    add('after-end', `종료 노드 뒤에 노드 ${list.length - 1 - firstEnd}개가 이어져 도달하지 못합니다.`);
  }
  list.forEach((n, i) => {
    if (!n) return;
    if (!KNOWN.includes(n.type)) add('unknown-type', `#${i + 1} 노드의 유형을 알 수 없습니다.`);
    if (!String(n.label || '').trim()) add('empty-label', `#${i + 1} 노드의 라벨이 비어 있습니다.`);
    if (n.type === 'HOURS_BRANCH') {
      const v = validateHours(n.config && n.config.hours);
      v.issues.forEach((t) => add('hours-config', `#${i + 1} 운영 시간 분기: ${t}`));
      checkExitTargets(list, i).forEach((t) => add('hours-exit', `#${i + 1} 운영 시간 분기: ${t}`));
    }
  });
  // D30: 저장 상한(노드 100개, 라벨 120자)을 넘으면 점검에서도 알린다(종전에는 통과한 뒤 저장에서 잘렸다).
  limitIssues(list).forEach((t) => add('limit', t));
  if (opts.dirty) add('unsaved', '저장하지 않은 변경이 있습니다. 먼저 버전을 저장하세요.');
  return { ok: issues.length === 0, issues };
}
