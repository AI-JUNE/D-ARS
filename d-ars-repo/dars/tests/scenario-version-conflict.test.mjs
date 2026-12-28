// tests/scenario-version-conflict.test.mjs — D35: 두 사람이 같은 시나리오를 고쳐도 먼저 저장한 내용이 말없이 사라지지 않기
// 가짜 DB: neon 의 fetchFunction 을 바꿔 scenarios 표 한 줄을 흉내 낸다(실제 DB·외부 호출 없음).
// 가짜 DB 는 라우트가 보낸 인자를 받아 SQL 의 「where id and (base is null or version = base)」와 같은 규칙으로 저장한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
await import('./aliasloader.mjs');

const { neonConfig } = await import('@neondatabase/serverless');
let mode = 'ok';
const table = new Map();
const queries = [];
const FIELDS = [['id', 25], ['name', 25], ['type', 25], ['status', 25], ['version', 23], ['nodes', 114], ['updated_by', 25]];
const toRow = (s) => FIELDS.map(([k]) => (s[k] === null || s[k] === undefined ? null : k === 'nodes' ? JSON.stringify(s[k]) : String(s[k])));
neonConfig.fetchFunction = async (_url, init) => {
  if (mode === 'error') throw new TypeError('fetch failed');
  const q = JSON.parse(init?.body || '{}');
  queries.push(q);
  let rows = []; let fields = FIELDS.map(([name, dataTypeID]) => ({ name, dataTypeID }));
  const text = q.query.trim();
  if (/^update scenarios/i.test(text)) {
    const [name, type, status, nodes, by, id, base] = q.params;
    const s = table.get(id);
    if (s && (base === null || s.version === Number(base))) {
      if (name !== null) s.name = name;
      if (type !== null) s.type = type;
      if (status !== null) s.status = status;
      if (nodes !== null) s.nodes = JSON.parse(nodes);
      s.version += 1; s.updated_by = by;
      rows = [toRow(s)];
    }
  } else if (/^select version from scenarios/i.test(text)) {
    if (mode === 'select-error') throw new TypeError('fetch failed');
    const s = table.get(q.params[0]);
    fields = [{ name: 'version', dataTypeID: 23 }];
    rows = s ? [[String(s.version)]] : [];
  }
  return new Response(JSON.stringify({ command: 'UPDATE', rowCount: rows.length, rows, fields, rowAsArray: false }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const { PUT } = await import('../app/api/scenarios/[id]/route.js');
const { readBaseVersion, baseVersionOf, CONFLICT_MESSAGE } = await import('../lib/scenarioSave.js');
const put = (id, body) => PUT(new Request(`http://x/api/scenarios/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), { params: { id } });
const seed = () => table.set('SC-1', { id: 'SC-1', name: '배송 문의', type: '인바운드', status: '운영', version: 3, nodes: [{ id: 1, type: 'GREETING', label: '처음' }], updated_by: '갑' });

test('1. 재현 입력: 둘이 3판을 열어 차례로 저장하면 뒷사람은 409, 앞사람 내용이 남음', async () => {
  mode = 'ok'; seed();
  const a = await put('SC-1', { name: '갑이 고침', base_version: 3 });
  assert.equal(a.status, 200);
  assert.equal((await a.json()).version, 4);
  const b = await put('SC-1', { name: '을이 고침', base_version: 3 });
  assert.equal(b.status, 409);
  const d = await b.json();
  assert.equal(d.ok, false);
  assert.equal(d.code, 'VERSION_CONFLICT');
  assert.equal(d.current_version, 4);
  assert.match(d.error, /다른 사람이 먼저 저장했습니다/);
  assert.equal(table.get('SC-1').name, '갑이 고침', '앞사람 내용 그대로');
  assert.equal(table.get('SC-1').version, 4, '판이 더 오르지 않음');
  assert.equal(b.headers.get('cache-control'), 'no-store');
});

test('2. 최신 판 번호로 다시 저장하면 성공(5판)', async () => {
  const r = await put('SC-1', { name: '을이 다시', base_version: '4' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).version, 5);
});

test('3. 확인과 저장은 한 번의 조건 있는 저장(성공 때 쿼리 1번, 조건이 SQL 에 실림)', async () => {
  seed(); queries.length = 0;
  await put('SC-1', { name: 'x', base_version: 3 });
  assert.equal(queries.length, 1);
  assert.match(queries[0].query, /where id=\$\d+ and \(\$\d+::int is null or version = \$\d+::int\)/);
});

test('4. 판 번호를 보내지 않는 부름은 종전처럼 저장, 없는 번호는 404(판 번호가 있어도)', async () => {
  seed();
  let r = await put('SC-1', { name: '도구에서' });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).version, 4);
  r = await put('SC-1', { name: '도구에서', base_version: null });
  assert.equal(r.status, 200);
  assert.equal((await put('SC-NONE', { name: 'x' })).status, 404);
  assert.equal((await put('SC-NONE', { name: 'x', base_version: 3 })).status, 404);
});

test('5. DB 오류는 503(저장 때, 가르는 조회 때 모두)', async () => {
  seed(); mode = 'error';
  assert.equal((await put('SC-1', { name: 'x', base_version: 3 })).status, 503);
  mode = 'select-error';
  assert.equal((await put('SC-1', { name: 'x', base_version: 1 })).status, 503);
  mode = 'ok';
});

test('6. 이상한 판 번호는 400, 저장 안 함', async () => {
  seed();
  for (const v of [-1, 1.5, 'abc', '3a', true, {}, [], '', 'NaN']) {
    const r = await put('SC-1', { name: 'x', base_version: v });
    assert.equal(r.status, 400, JSON.stringify(v));
  }
  assert.equal(table.get('SC-1').version, 3);
});

test('7. 순수 함수: readBaseVersion, baseVersionOf', () => {
  assert.deepEqual(readBaseVersion(undefined), { ok: true, value: null });
  assert.deepEqual(readBaseVersion(null), { ok: true, value: null });
  assert.deepEqual(readBaseVersion(0), { ok: true, value: 0 });
  assert.deepEqual(readBaseVersion(' 12 '), { ok: true, value: 12 });
  assert.equal(readBaseVersion(Number.MAX_SAFE_INTEGER + 1).ok, false);
  assert.equal(readBaseVersion('1234567890').ok, false);
  assert.equal(baseVersionOf({ version: 3 }), 3);
  for (const c of [null, undefined, {}, { version: '3' }, { version: -1 }, { version: 2.5 }]) assert.equal(baseVersionOf(c), undefined);
  assert.match(CONFLICT_MESSAGE, /고친 내용은 화면에 그대로/);
});

test('8. 화면: 저장에 판 번호를 싣고 409 면 충돌 문장, 편집본은 setCur 하지 않음', () => {
  const src = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');
  const save = src.slice(src.indexOf('const save = async'), src.indexOf('const create = async'));
  assert.match(save, /base_version: baseVersionOf\(cur\)/);
  assert.match(save, /status === 409 \? CONFLICT_MESSAGE : error/);
  const errLine = save.split('\n').find((l) => l.includes('status === 409'));
  assert.match(errLine, /return;/, '실패면 편집본을 바꾸기 전에 돌아간다');
  assert.ok(save.indexOf('status === 409') < save.indexOf('setCur('), '실패 처리가 setCur 앞');
});
