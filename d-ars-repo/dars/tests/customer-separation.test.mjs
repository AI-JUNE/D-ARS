// tests/customer-separation.test.mjs: 고객사 두 곳이 서로 보이지 않는 조건 (가상 자료, DB 불필요)
//
// 확인한 사실
//   1) 업무 자료 표(시나리오, 서류, 세션, 발송 이력, 일별 집계)에는 고객사 구분 칸이 없다.
//      그래서 한 설치본을 두 고객사가 함께 쓰면 서로의 자료가 보인다. 고객사 한 곳에 설치 한 벌이 원칙이다.
//   2) 설치를 두 벌로 나눠도 서명 키를 기본값으로 두면 한쪽에서 만든 로그인과 고객 링크가 다른 쪽에서 통한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// 서명 키는 모듈을 처음 읽을 때 정해지므로, 설치본마다 모듈을 따로 읽는다.
let seq = 0;
async function install(env) {
  const names = ['AUTH_SECRET', 'CPAAS_SECRET'];
  const before = Object.fromEntries(names.map((n) => [n, process.env[n]]));
  for (const n of names) {
    if (env[n] === undefined) delete process.env[n];
    else process.env[n] = env[n];
  }
  seq += 1;
  const auth = await import(`../lib/auth.js?install=${seq}`);
  const cpaas = await import(`../lib/cpaas/index.js?install=${seq}`);
  for (const n of names) {
    if (before[n] === undefined) delete process.env[n];
    else process.env[n] = before[n];
  }
  return { auth, cpaas };
}

const keysA = { AUTH_SECRET: 'test-only-install-a-login-key-0001', CPAAS_SECRET: 'test-only-install-a-link-key-0001' };
const keysB = { AUTH_SECRET: 'test-only-install-b-login-key-0002', CPAAS_SECRET: 'test-only-install-b-link-key-0002' };

test('서명 키가 다른 두 설치본: 한쪽 로그인은 다른 쪽에서 거부된다', async () => {
  const a = await install(keysA);
  const b = await install(keysB);
  const token = await a.auth.signToken({ u: 'admin', role: 'admin', name: '가상 고객사 가 관리자' });
  assert.equal((await a.auth.verifyToken(token))?.role, 'admin');
  assert.equal(await b.auth.verifyToken(token), null);
});

test('서명 키가 다른 두 설치본: 한쪽 고객 화면 링크는 다른 쪽에서 거부된다', async () => {
  const a = await install(keysA);
  const b = await install(keysB);
  const link = a.cpaas.signLink('VS-guest-a');
  assert.equal(a.cpaas.verifyLink(link)?.sessionId, 'VS-guest-a');
  assert.equal(b.cpaas.verifyLink(link), null);
});

test('서명 키를 비워 둔 두 설치본은 로그인과 링크가 서로 통한다(그래서 설치 때 반드시 넣는다)', async () => {
  const a = await install({});
  const b = await install({});
  const token = await a.auth.signToken({ u: 'admin', role: 'admin', name: '관리자' });
  assert.equal((await b.auth.verifyToken(token))?.role, 'admin');
  assert.equal(b.cpaas.verifyLink(a.cpaas.signLink('VS-guest'))?.sessionId, 'VS-guest');
});

test('고객 설치용 표 만들기(--install)는 견본 자료를 넣지 않는다', () => {
  const src = read('scripts/db-setup.mjs');
  assert.match(src, /await run\(install \? 'audit\.sql' : 'seed\.sql'\);/);
  assert.match(read('docs/INSTALL_HANDOVER.md'), /db-setup\.mjs --install/);
  // 감사 표는 다시 실행해도 안전해야 한다
  assert.doesNotMatch(read('db/audit.sql'), /^create (table|index) (?!if not exists)/im);
});

test('업무 자료 표에 고객사 구분 칸이 없고, 설치 문서가 「고객사 한 곳에 설치 한 벌」을 적는다', () => {
  const schema = read('db/schema.sql');
  const tables = [...schema.matchAll(/create table if not exists (\w+) \(([\s\S]*?)\n\);/g)];
  assert.deepEqual(tables.map((m) => m[1]).sort(), ['daily_stats', 'docs', 'multimodal_log', 'scenarios', 'ums_log', 'visual_sessions']);
  for (const [, name, body] of tables) {
    // 칸이 생기면 이 시험이 실패한다. 그때 조회 경로마다 범위를 걸고 설치 문서를 고친다.
    assert.doesNotMatch(body, /\b(org_id|organization_id|tenant_id|customer_id)\b/, name);
  }
  assert.match(read('docs/INSTALL_HANDOVER.md'), /고객사 한 곳에 설치 한 벌/);
});
