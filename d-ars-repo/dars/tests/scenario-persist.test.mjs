// tests/scenario-persist.test.mjs: 저장한 시나리오가 앱을 다시 켠 뒤에도 그대로 고객 화면에 나오고, 설치본 밖으로는 나가지 않는다
// 설치 방식은 고객사 한 곳에 설치 한 벌(데이터베이스와 서명 키를 따로 둠)이다. 한 DB 안에서 고객사를 나누는 칸은 없으므로
// 그 경우는 시험 대상이 아니다(tests/customer-separation.test.mjs). 가짜 DB 이며 실제 DB 확인을 대신하지 않는다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFlow } from '../lib/visualFlow.js';

const dir = mkdtempSync(join(tmpdir(), 'dars-install-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const helper = fileURLToPath(new URL('./fakeInstall.mjs', import.meta.url));

const installOf = (key) => (job) => {
  const r = spawnSync(process.execPath, [helper, JSON.stringify(job)], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: `postgres://u:p@db-${key}.invalid/fake`, CPAAS_SECRET: `test-only-install-${key}-link-key-000001`,
      CPAAS_PROVIDER: 'mock', STORE: join(dir, key + '.json'),
    },
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
};
const a = installOf('a');
const b = installOf('b');

const LABELS = ['서류 "안내" & <b>확인</b> 😀', "신청서 받기 (1') / 100%", '끝'];
const nodes = (labels) => [
  { id: 1, type: 'VISUAL_LAUNCH', label: '시작 화면' },
  { id: 2, type: 'SHOW_CARD', label: labels[0] },
  { id: 3, type: 'REQUEST_DOC', label: labels[1] },
  { id: 4, type: 'END', label: labels[2] },
];
const ID = 'SC-KEEP';
const shown = (d) => readFlow(d.state.flow)?.steps.map((s) => s.label);   // 고객 화면이 읽는 방법 그대로
let token;

test('1. 저장하고 운영으로 바꾼 시나리오가 다시 켠 뒤에도 같은 글로 고객 화면에 나온다', () => {
  const first = a({ id: ID, create: { id: ID, name: '보관 시험', nodes: nodes(LABELS) }, update: { status: '운영' }, call: { from: '01012345678', callId: 'C-keep', scenario: '보관 시험' } });
  assert.deepEqual([first.created, first.updated, first.stateStatus], [201, 200, 200]);
  assert.deepEqual(shown(first), LABELS);
  token = first.token;
  const again = a({ id: ID, token });
  assert.deepEqual(shown(again), LABELS);
  assert.deepEqual(again.state.flow, first.state.flow);
  assert.deepEqual(again.saved.nodes, nodes(LABELS));
  assert.equal(again.saved.status, '운영');
  assert.ok(again.listIds.includes(ID));
});

test('2. 고쳐 저장하면 다시 켠 뒤의 고객 화면도 고친 글이다', () => {
  const next = ['바뀐 안내', '바뀐 서류', '바뀐 끝'];
  assert.equal(a({ id: ID, update: { nodes: nodes(next) } }).updated, 200);
  assert.deepEqual(shown(a({ id: ID, token })), next);
});

test('3. 다른 설치본(DB 와 키가 따로)은 이 시나리오도 고객 링크도 알지 못한다', () => {
  const other = b({ id: ID, token });
  assert.equal(other.stateStatus, 401);
  assert.deepEqual(other.saved, {});
  assert.ok(!other.listIds.includes(ID));
});
