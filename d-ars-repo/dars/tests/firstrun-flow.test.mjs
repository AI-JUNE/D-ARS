// tests/firstrun-flow.test.mjs — D1: 처음 온 사람의 종단 흐름(라우트를 그대로 불러 돌린다)
// 시나리오 만들기 → 배포 전 확인 → 고객 화면 열기 → 접수 → 담당자 확인.
// DB 없이(데모 모드)·실발송 없이(mock 공급자) 돈다. 운영 DB, 실제 문자, 실제 전화는 쓰지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

delete process.env.DATABASE_URL;
delete process.env.CALLBOT_CALLBACK_URL;
delete process.env.AUTH_ENFORCE;
process.env.CPAAS_PROVIDER = 'mock';
await import('./aliasloader.mjs');

const scenarios = await import('../app/api/scenarios/route.js');
const state = await import('../app/api/visual/state/route.js');
const action = await import('../app/api/visual/action/route.js');
const sessions = await import('../app/api/sessions/route.js');
const notifications = await import('../app/api/notifications/route.js');
const { preflight } = await import('../lib/scenarioPreflight.js');
const { signLink } = await import('../lib/cpaas/index.js');

const H = { 'content-type': 'application/json' };
const post = (url, body, ip) => new Request(url, { method: 'POST', headers: { ...H, 'x-forwarded-for': ip || '10.1.0.1' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const get = (url, ip) => new Request(url, { headers: { 'x-forwarded-for': ip || '10.1.0.1' } });

const NODES = [
  { id: 1, type: 'VISUAL_LAUNCH', label: '화면 열기' },
  { id: 2, type: 'SHOW_MENU', label: '업무 선택' },
  { id: 3, type: 'REQUEST_DOC', label: '서류 신청 접수' },
  { id: 4, type: 'END', label: '종료' },
];

test('1. 시나리오 만들기: 노드를 보내면 만들어지고 번호가 붙는다', async () => {
  const res = await scenarios.POST(post('http://x/api/scenarios', { name: '첫 시나리오', nodes: NODES }));
  assert.equal(res.status, 201);
  const row = await res.json();
  assert.equal(row.name, '첫 시나리오');
  assert.equal(row.status, '미운영', '새 시나리오는 운영 전 상태로 시작한다');
  assert.equal(row.nodes.length, 4);
  assert.match(row.id, /^SC-/);
});

test('2. 이름과 노드를 비워 보내도 기본 시나리오가 만들어진다(빈 화면에서 막히지 않는다)', async () => {
  const res = await scenarios.POST(post('http://x/api/scenarios', {}));
  assert.equal(res.status, 201);
  const row = await res.json();
  assert.equal(row.name, '새 시나리오');
  assert.deepEqual(row.nodes.map((n) => n.type), ['VISUAL_LAUNCH', 'END']);
  assert.equal(preflight(row.nodes).ok, true, '기본 시나리오는 배포 전 확인을 바로 통과한다');
});

test('3. 깨진 JSON 은 400, 노드가 배열이 아니면 기본 노드로 만든다', async () => {
  const bad = await scenarios.POST(post('http://x/api/scenarios', '{깨짐'));
  assert.equal(bad.status, 400);
  const res = await scenarios.POST(post('http://x/api/scenarios', { name: 'x', nodes: 'abc' }));
  assert.equal(res.status, 201);
  assert.equal((await res.json()).nodes.length, 2);
});

test('4. 배포 전 확인: 완성된 시나리오는 통과, 종료 노드가 없으면 이유를 말한다', () => {
  assert.equal(preflight(NODES).ok, true);
  const r = preflight(NODES.slice(0, 3));
  assert.equal(r.ok, false);
  assert.ok(r.issues.some((i) => i.code === 'no-end' && i.text.length > 0));
  assert.equal(preflight([]).ok, false);
});

test('5. 목록 조회: 저장소 없이도 예시 시나리오가 보인다(첫 화면이 비지 않는다)', async () => {
  const res = await scenarios.GET(get('http://x/api/scenarios'));
  assert.equal(res.status, 200);
  const rows = await res.json();
  const list = Array.isArray(rows) ? rows : rows.rows || rows.items || rows.data;
  assert.ok(list.length >= 1);
  const none = await scenarios.GET(get('http://x/api/scenarios?q=없는이름zzzz'));
  const nl = await none.json();
  const nlist = Array.isArray(nl) ? nl : nl.rows || nl.items || nl.data;
  assert.equal(nlist.length, 0, '검색 결과가 없으면 빈 목록(화면이 빈 상태 안내를 띄울 수 있다)');
});

test('6. 고객 화면: 유효한 링크는 열리고, 위조는 401, 만료는 410', async () => {
  const token = signLink('VS-D1TEST');
  const ok = await state.GET(get(`http://x/api/visual/state?s=${encodeURIComponent(token)}`, '10.1.0.2'));
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.ok, true);
  assert.equal(body.sessionId, 'VS-D1TEST');

  const forged = await state.GET(get(`http://x/api/visual/state?s=${encodeURIComponent(token.slice(0, -3) + 'xxx')}`, '10.1.0.3'));
  assert.equal(forged.status, 401);
  const none = await state.GET(get('http://x/api/visual/state', '10.1.0.4'));
  assert.equal(none.status, 401);

  const expired = signLink('VS-D1OLD', -1);
  const gone = await state.GET(get(`http://x/api/visual/state?s=${encodeURIComponent(expired)}`, '10.1.0.5'));
  assert.equal(gone.status, 410);
});

test('7. 접수: 고객이 서류 신청을 누르면 접수되고, 상담사 연결도 같은 길로 간다', async () => {
  const token = signLink('VS-D1ACT');
  const a = await action.POST(post('http://x/api/visual/action', { token, action: 'request_doc', value: '기초연금 신청서' }, '10.1.0.6'));
  assert.equal(a.status, 200);
  const ab = await a.json();
  assert.equal(ab.ok, true);
  assert.equal(ab.sessionId, 'VS-D1ACT');
  assert.equal(ab.action, 'request_doc');
  assert.equal(ab.relayed.ok, true);
  const g = await action.POST(post('http://x/api/visual/action', { token, action: 'to_agent' }, '10.1.0.6'));
  assert.equal(g.status, 200);
  assert.equal((await g.json()).action, 'to_agent');
});

test('8. 접수 실패 경로: 링크 없음 400, 위조 401, 만료 410, 깨진 JSON 400', async () => {
  assert.equal((await action.POST(post('http://x/api/visual/action', { action: 'request_doc' }, '10.1.0.7'))).status, 400);
  assert.equal((await action.POST(post('http://x/api/visual/action', { token: 'a.b.c', action: 'request_doc' }, '10.1.0.8'))).status, 401);
  const expired = signLink('VS-D1OLD2', -1);
  assert.equal((await action.POST(post('http://x/api/visual/action', { token: expired, action: 'request_doc' }, '10.1.0.9'))).status, 410);
  assert.equal((await action.POST(post('http://x/api/visual/action', '{깨짐', '10.1.0.10'))).status, 400);
});

test('8-2. 접수 동작이 없거나 허용 밖이면 400, 값은 200자로 잘려 넘어간다', async () => {
  const token = signLink('VS-D1ACT2');
  for (const bad of [undefined, '', 'drop_table', 42, { a: 1 }]) {
    const r = await action.POST(post('http://x/api/visual/action', { token, action: bad }, '10.1.0.20'));
    assert.equal(r.status, 400, String(JSON.stringify(bad)));
  }
  const logs = [];
  const orig = console.log;
  console.log = (...a) => { logs.push(a.join(' ')); };
  try {
    const r = await action.POST(post('http://x/api/visual/action', { token, action: 'send_sms', value: 'a'.repeat(500) }, '10.1.0.21'));
    assert.equal(r.status, 200);
  } finally { console.log = orig; }
  const sent = logs.find((l) => l.includes('send_sms'));
  assert.ok(sent && !sent.includes('a'.repeat(201)) && sent.includes('a'.repeat(200)));
});

test('9. 담당자 확인: 진행 세션 목록과 알림이 빈 값 없이 응답한다', async () => {
  const s = await sessions.GET(get('http://x/api/sessions', '10.1.0.11'));
  assert.equal(s.status, 200);
  const sb = await s.json();
  const list = Array.isArray(sb) ? sb : sb.rows || sb.items || sb.data;
  assert.ok(Array.isArray(list) && list.length >= 1);
  for (const r of list) assert.ok(!/\d{3}-?\d{4}-?\d{4}/.test(String(r.phone || '')) || String(r.phone).includes('*'), '전화번호는 가려서 내려간다');

  const n = await notifications.GET(get('http://x/api/notifications', '10.1.0.12'));
  assert.equal(n.status, 200);
  const nb = await n.json();
  assert.ok(Array.isArray(nb.notes));
  assert.ok(nb.summary);
});
