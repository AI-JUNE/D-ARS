// lib/nodeStats.js — 메뉴 노드별 진입 수, 평균 처리 시간, 이탈 집계 (React·DB 비의존 순수 함수)
//
// PolyFlow 벤치마킹 4-6(보이는 ARS): 통계 화면에 노드별 진입 수, 평균 체류 시간, 이탈 구간 표.
// 원본은 multimodal_log 의 node, result, duration(초) 이다. 로그에 없는 값은 만들지 않는다:
//   - 평균 처리 시간은 duration 이 기록된 행만 평균낸다(없으면 null, 화면에는 「-」).
//   - 이탈률 = 이탈 건수 / 진입 수. 진입 수가 0 이면 null.
// 표준 행: { node, label, entries, drop, dropRate, avgSec, durN }

import { RESULT_DROP } from './services.js';

const NODE_LABELS = {
  VISUAL_LAUNCH: '화면 자동 실행',
  SHOW_CARD: '카드 표시',
  SHOW_MENU: '메뉴 표시',
  REQUEST_DOC: '서류 안내',
  RAG_ANSWER: '질문 응답',
  CHANNEL_SWITCH: '채널 전환',
};

const arr = (v) => (Array.isArray(v) ? v : []);
const cnt = (v) => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? Math.floor(x) : 0;
};

export function nodeLabel(node) {
  return NODE_LABELS[node] || (node ? String(node) : '기타');
}

function finish(map) {
  return [...map.values()]
    .map((b) => ({
      node: b.node,
      label: nodeLabel(b.node),
      entries: b.entries,
      drop: b.drop,
      dropRate: b.entries > 0 ? Math.round((b.drop / b.entries) * 1000) / 10 : null,
      avgSec: b.durN > 0 ? Math.round(b.durSum / b.durN) : null,
      durN: b.durN,
    }))
    .sort((a, b) => b.entries - a.entries || String(a.node).localeCompare(String(b.node), 'ko'));
}

function bucket(map, node) {
  const key = node == null || node === '' ? '기타' : String(node);
  if (!map.has(key)) map.set(key, { node: key, entries: 0, drop: 0, durSum: 0, durN: 0 });
  return map.get(key);
}

// 메모리 행 집계(데모 폴백용). duration 이 양수인 행만 평균에 넣는다.
export function aggregateNodeRows(rows) {
  const map = new Map();
  for (const r of arr(rows)) {
    const b = bucket(map, r?.node);
    b.entries += 1;
    if (r?.result === RESULT_DROP) b.drop += 1;
    const d = Number(r?.duration);
    if (Number.isFinite(d) && d > 0) { b.durSum += d; b.durN += 1; }
  }
  return finish(map);
}

// DB group by node 결과: [{ node, entries, dropped, dur_sum, dur_n }]
export function foldNodeGroups(groups) {
  const map = new Map();
  for (const g of arr(groups)) {
    if (!g) continue;
    const b = bucket(map, g?.node);
    b.entries += cnt(g?.entries);
    b.drop += cnt(g?.dropped ?? g?.drop);
    b.durSum += cnt(g?.dur_sum);
    b.durN += cnt(g?.dur_n);
  }
  return finish(map);
}

// 클라이언트 응답 정규화
export function readNodes(data) {
  return arr(data)
    .filter((r) => r && r.node != null)
    .map((r) => {
      const entries = cnt(r.entries);
      const drop = cnt(r.drop);
      const avg = r.avgSec == null ? null : Number(r.avgSec);
      return {
        node: String(r.node),
        label: r.label ? String(r.label) : nodeLabel(r.node),
        entries,
        drop,
        dropRate: entries > 0 ? Math.round((drop / entries) * 1000) / 10 : null,
        avgSec: avg != null && Number.isFinite(avg) && avg >= 0 ? Math.round(avg) : null,
      };
    });
}

// 이탈률 상위 n개 노드(진입 5건 이상, 이탈 1건 이상만). 건수가 적은 노드의 우연한 100%를 거른다.
export function topDropNodes(rows, n = 3, minEntries = 5) {
  return arr(rows)
    .filter((r) => r.entries >= minEntries && r.drop > 0 && r.dropRate != null)
    .sort((a, b) => b.dropRate - a.dropRate || b.entries - a.entries)
    .slice(0, n);
}

export function nodesTotal(rows) {
  const out = { entries: 0, drop: 0, dropRate: null };
  for (const r of arr(rows)) { out.entries += cnt(r?.entries); out.drop += cnt(r?.drop); }
  out.dropRate = out.entries > 0 ? Math.round((out.drop / out.entries) * 1000) / 10 : null;
  return out;
}
