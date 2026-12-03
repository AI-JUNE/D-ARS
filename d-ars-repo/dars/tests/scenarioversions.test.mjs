import test from 'node:test';
import assert from 'node:assert/strict';
import { diffNodes, summarizeDiff, pushVersion, loadVersions, saveVersions } from '../lib/scenarioVersions.js';

const A = [{ id: 1, type: 'VISUAL_LAUNCH', label: '시작' }, { id: 2, type: 'MENU', label: '메뉴' }, { id: 3, type: 'END', label: '종료' }];

test('동일한 목록은 변경 없음', () => {
  const d = diffNodes(A, A);
  assert.equal(d.changed, 0);
  assert.equal(d.unchanged, 3);
  assert.equal(summarizeDiff(d), '변경 없음');
});

test('추가, 삭제, 라벨, 순서 변경을 구분한다', () => {
  const B = [{ ...A[2], label: '끝' }, A[0], { id: 4, type: 'MENU', label: '안내' }];
  const d = diffNodes(A, B);
  assert.equal(d.added.length, 1);
  assert.equal(d.removed.length, 1);
  assert.equal(d.relabeled.length, 1);
  assert.equal(d.moved.length, 2);
  assert.equal(summarizeDiff(d), '추가 1, 삭제 1, 라벨 변경 1, 순서 변경 2');
});

test('배열이 아닌 입력에 throw 하지 않는다', () => {
  assert.equal(diffNodes(null, undefined).changed, 0);
  assert.equal(diffNodes(null, A).added.length, 3);
});

test('pushVersion: 최신이 앞, 같은 스냅샷은 건너뛰고, 최대 개수를 지킨다', () => {
  let l = pushVersion([], { version: 1, nodes: A });
  l = pushVersion(l, { version: 1, nodes: A });
  assert.equal(l.length, 1);
  l = pushVersion(l, { version: 2, nodes: A.slice(0, 2) });
  assert.equal(l[0].version, 2);
  for (let v = 3; v < 30; v++) l = pushVersion(l, { version: v, nodes: [{ id: v, type: 'END', label: 'x' }] }, 5);
  assert.equal(l.length, 5);
  assert.equal(pushVersion(l, null), l);
});

test('저장소 읽기와 쓰기, 깨진 값 처리', () => {
  const mem = new Map();
  const st = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadVersions('s1', st), []);
  assert.equal(saveVersions('s1', pushVersion([], { version: 1, nodes: A }), st), true);
  assert.equal(loadVersions('s1', st).length, 1);
  st.setItem('dars.scenarioVersions.s2', '{깨짐');
  assert.deepEqual(loadVersions('s2', st), []);
  assert.equal(saveVersions('s3', [], { setItem() { throw new Error('quota'); } }), false);
});
