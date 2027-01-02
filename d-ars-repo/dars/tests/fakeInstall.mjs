// tests/fakeInstall.mjs: 설치본 한 벌을 따로 된 프로세스로 흉내 낸다(헬퍼, 시험 파일 아님).
// 환경의 DATABASE_URL 과 서명 키를 쓰고, 가짜 DB 의 내용은 STORE 파일에 남는다. 프로세스가 끝나면 메모리는 모두 사라지므로
// 다음 프로세스가 읽는 것은 「껐다 켠 뒤 다시 읽기」다. 실제 DB 나 외부로는 아무것도 보내지 않는다.
//   node tests/fakeInstall.mjs '<할 일 JSON>'  → 마지막 줄에 결과 JSON
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import './aliasloader.mjs';

const store = existsSync(process.env.STORE) ? JSON.parse(readFileSync(process.env.STORE, 'utf8')) : { scenarios: {}, sessions: {} };
const keep = () => writeFileSync(process.env.STORE, JSON.stringify(store));

const TYPE = { version: 23, step: 23, n: 23, nodes: 114 };
const answer = (rows) => {
  const keys = rows[0] ? Object.keys(rows[0]) : [];
  return new Response(JSON.stringify({
    command: 'SELECT', rowCount: rows.length, rowAsArray: false,
    fields: keys.map((name) => ({ name, dataTypeID: TYPE[name] || 25 })),
    rows: rows.map((r) => keys.map((k) => (r[k] == null ? null : String(r[k])))),
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const { neonConfig } = await import('@neondatabase/serverless');
neonConfig.fetchFunction = async (_url, init) => {
  const { query: q, params: p } = JSON.parse(init.body);
  if (/insert into scenarios/.test(q)) {
    const [id, name, type, status, nodes, updated_by] = p;
    store.scenarios[id] = { id, name, type, status, version: 1, nodes, updated_by };
    keep();
    return answer([store.scenarios[id]]);
  }
  if (/update scenarios set/.test(q)) {
    const [name, type, status, nodes, updated_by, id] = p;
    const s = store.scenarios[id];
    if (!s) return answer([]);
    Object.assign(s, { name: name ?? s.name, type: type ?? s.type, status: status ?? s.status, nodes: nodes ?? s.nodes, version: s.version + 1, updated_by });
    keep();
    return answer([s]);
  }
  if (/insert into visual_sessions/.test(q)) {
    const [id, phone, scenario] = p;
    store.sessions[id] = { id, phone, scenario, step: 0, node: 'VISUAL_LAUNCH', status: '진행' };
    keep();
    return answer([{ id }]);
  }
  if (/select node, step, status, scenario from visual_sessions/.test(q)) return answer(store.sessions[p[0]] ? [store.sessions[p[0]]] : []);
  if (/select gen/.test(q)) return answer([]);
  const all = Object.values(store.scenarios);
  if (/select id, name, status, nodes from scenarios/.test(q)) return answer(all.filter((s) => s.status === p[0] && (s.id === p[1] || s.name === p[1])));
  if (/select \* from scenarios where id/.test(q)) return answer(all.filter((s) => s.id === p[0]));
  if (/count\(\*\)::int as n from scenarios/.test(q)) return answer([{ n: all.length }]);
  if (/from scenarios/.test(q)) return answer(all);
  return answer([]);
};

const job = JSON.parse(process.argv[2]);
let ip = 0;
const req = (path, method = 'GET', body) => new Request('http://x' + path, {
  method, headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.79.0.${++ip}` }, body: body ? JSON.stringify(body) : undefined,
});
const list = await import('../app/api/scenarios/route.js');
const one = await import('../app/api/scenarios/[id]/route.js');
const params = { params: { id: job.id } };
const out = {};

if (job.create) out.created = (await list.POST(req('/api/scenarios', 'POST', job.create))).status;
if (job.update) out.updated = (await one.PUT(req('/api/scenarios/' + job.id, 'PUT', job.update), params)).status;
let token = job.token;
if (job.call) {
  const voice = await import('../app/api/cpaas/voice/route.js');
  const d = await (await voice.POST(req('/api/cpaas/voice', 'POST', job.call))).json();
  token = new URL(d.link).searchParams.get('s');
  out.token = token;
}
if (token) {
  const state = await import('../app/api/visual/state/route.js');
  const r = await state.GET(req('/api/visual/state?s=' + encodeURIComponent(token)));
  out.stateStatus = r.status;
  out.state = await r.json();
}
if (job.id) out.saved = await (await one.GET(req('/api/scenarios/' + job.id), params)).json();
out.listIds = (await (await list.GET(req('/api/scenarios'))).json()).map((s) => s.id);
console.log(JSON.stringify(out));
