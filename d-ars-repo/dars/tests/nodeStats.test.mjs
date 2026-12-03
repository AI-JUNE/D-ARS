import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateNodeRows, foldNodeGroups, readNodes, topDropNodes, nodesTotal, nodeLabel,
} from '../lib/nodeStats.js';

test('행 집계: 진입 수, 이탈, 평균 처리 시간', () => {
  const rows = [
    { node: 'SHOW_MENU', result: '완료', duration: 10 },
    { node: 'SHOW_MENU', result: '이탈', duration: 30 },
    { node: 'SHOW_CARD', result: '완료' },
  ];
  const out = aggregateNodeRows(rows);
  const menu = out.find((r) => r.node === 'SHOW_MENU');
  assert.equal(menu.entries, 2);
  assert.equal(menu.drop, 1);
  assert.equal(menu.dropRate, 50);
  assert.equal(menu.avgSec, 20);
  const card = out.find((r) => r.node === 'SHOW_CARD');
  assert.equal(card.avgSec, null); // 기록 없는 값은 만들지 않는다
  assert.equal(out[0].node, 'SHOW_MENU'); // 진입 수 내림차순
});

test('DB 그룹 병합과 비정상 입력', () => {
  const out = foldNodeGroups([{ node: 'A', entries: 4, dropped: 1, dur_sum: 40, dur_n: 4 }, { node: 'A', entries: 1, dropped: 0, dur_sum: 0, dur_n: 0 }, null]);
  assert.equal(out.length, 1);
  assert.equal(out[0].entries, 5);
  assert.equal(out[0].avgSec, 10);
  assert.deepEqual(foldNodeGroups(undefined), []);
  assert.deepEqual(aggregateNodeRows('x'), []);
  assert.equal(aggregateNodeRows([{}])[0].node, '기타');
});

test('응답 정규화와 이탈 상위 노드', () => {
  const rows = readNodes([
    { node: 'N1', entries: 10, drop: 5, avgSec: 12.4 },
    { node: 'N2', entries: 3, drop: 3, avgSec: null },
    { node: 'N3', entries: 20, drop: 2, avgSec: 'x' },
    { entries: 1 },
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].avgSec, 12);
  assert.equal(rows[2].avgSec, null);
  const top = topDropNodes(rows, 3);
  assert.deepEqual(top.map((r) => r.node), ['N1', 'N3']); // N2 는 진입 5건 미만
  assert.equal(nodesTotal(rows).entries, 33);
  assert.equal(nodesTotal([]).dropRate, null);
  assert.equal(nodeLabel('SHOW_MENU'), '메뉴 표시');
});
