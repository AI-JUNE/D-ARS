// tests/pgliteInstall.mjs: 설치본의 앱 프로세스 하나(헬퍼, 시험 파일 아님). 실제 라우트를 차례로 부르고 끝난다.
//   node --import tests/pgliteDb.mjs tests/pgliteInstall.mjs '[{ "route": "docs", "method": "GET" }]'
//   마지막 줄에 결과 JSON 배열 [{ status, body }]
import './aliasloader.mjs';
import { register } from 'node:module';

// 로그인 라우트의 `next/server` 는 빌드 도구가 풀어 주는 이름이라, Node 에는 파일 이름까지 알려 준다.
register('data:text/javascript,' + encodeURIComponent(
  "export const resolve = (s, c, next) => next(s === 'next/server' ? 'next/server.js' : s, c);",
), import.meta.url);

const calls = JSON.parse(process.argv[2]);
const results = [];
let ip = 0;
for (const c of calls) {
  const mod = await import(`../app/api/${c.route}/route.js`);
  const method = c.method || 'GET';
  const path = c.url || `/api/${c.route.replace('[id]', c.id)}`;
  const req = new Request('http://x' + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.81.0.${++ip}`, ...c.headers },
    body: c.body === undefined ? undefined : JSON.stringify(c.body),
  });
  const res = await mod[method](req, { params: { id: c.id } });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  results.push({ status: res.status, body });
}
console.log(JSON.stringify(results));
