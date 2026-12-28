// tests/ops-check.test.mjs — D5: 상용 운영 점검(고객 화면 접수 경로)
// 번호만으로 남의 세션을 조작하지 못하고, 두 번 눌러도 안전하며, 기록에 개인정보가 남지 않는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

delete process.env.DATABASE_URL;
delete process.env.CALLBOT_CALLBACK_URL;
delete process.env.AUTH_ENFORCE;
process.env.CPAAS_PROVIDER = 'mock';
await import('./aliasloader.mjs');

const action = await import('../app/api/visual/action/route.js');
const { signLink } = await import('../lib/cpaas/index.js');
const { buildLogEvent } = await import('../lib/log.js');

const post = (body, ip) => new Request('http://x/api/visual/action', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('1. 세션 번호만 알아서는 접수할 수 없다(토큰 필요)', async () => {
  const r = await action.POST(post({ sessionId: 'VS-OTHER', action: 'to_agent' }, '10.5.0.1'));
  assert.equal(r.status, 400);
  const r2 = await action.POST(post({ sessionId: 'VS-OTHER', token: '', action: 'to_agent' }, '10.5.0.2'));
  assert.equal(r2.status, 400);
});

test('2. 토큰 안의 세션 번호만 쓰이고, 본문에 다른 번호를 섞어도 무시된다', async () => {
  const token = signLink('VS-MINE');
  const r = await action.POST(post({ token, sessionId: 'VS-OTHER', action: 'request_doc', value: 'x' }, '10.5.0.3'));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).sessionId, 'VS-MINE');
});

test('3. 본문이 null·배열·숫자여도 서버 오류가 아니라 400 이다', async () => {
  for (const body of ['null', '[]', '42', '"문자열"']) {
    const r = await action.POST(post(body, '10.5.0.4'));
    assert.ok(r.status === 400 || r.status === 401, `${body} → ${r.status}`);
  }
});

test('4. 같은 링크로 연달아 눌러도 매번 정상 응답하고 세션이 섞이지 않는다', async () => {
  const token = signLink('VS-DOUBLE');
  const rs = [];
  for (let i = 0; i < 3; i++) rs.push(await action.POST(post({ token, action: 'to_agent' }, '10.5.0.5')));
  for (const r of rs) {
    assert.equal(r.status, 200);
    assert.equal((await r.json()).sessionId, 'VS-DOUBLE');
  }
});

test('5. 기록에는 쿼리의 전화번호가 남지 않는다', () => {
  const ev = buildLogEvent({ method: 'GET', path: '/visual?phone=01012345678&s=abc', status: 200, msg: '문의 010-1234-5678' });
  assert.ok(!JSON.stringify(ev).includes('01012345678'));
  assert.ok(!JSON.stringify(ev).includes('1234-5678'));
});
