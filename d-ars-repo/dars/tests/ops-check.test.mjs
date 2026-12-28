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

// 콜봇 전달 횟수를 세는 가짜 fetch. 실제 전송은 하지 않는다.
async function withFakeCallbot(okResponse, fn) {
  const prevUrl = process.env.CALLBOT_CALLBACK_URL;
  const prevFetch = globalThis.fetch;
  let calls = 0;
  process.env.CALLBOT_CALLBACK_URL = 'http://callbot.invalid/cb';
  globalThis.fetch = async () => { calls++; return new Response('{}', { status: okResponse ? 200 : 500 }); };
  try { await fn(() => calls); } finally {
    globalThis.fetch = prevFetch;
    if (prevUrl === undefined) delete process.env.CALLBOT_CALLBACK_URL; else process.env.CALLBOT_CALLBACK_URL = prevUrl;
  }
}

test('6. 같은 동작을 잇따라 눌러도 콜봇에는 한 번만 전달된다', async () => {
  await withFakeCallbot(true, async (calls) => {
    const token = signLink('VS-ONCE');
    const a = await action.POST(post({ token, action: 'to_agent' }, '10.5.1.1'));
    const b = await action.POST(post({ token, action: 'to_agent' }, '10.5.1.1'));
    assert.equal(a.status, 200); assert.equal(b.status, 200);
    assert.equal(calls(), 1);
    assert.equal((await a.json()).duplicate, undefined);
    assert.equal((await b.json()).duplicate, true);
  });
});

test('7. 동시에 두 번 와도 한 번만 전달된다', async () => {
  await withFakeCallbot(true, async (calls) => {
    const token = signLink('VS-PARALLEL');
    const rs = await Promise.all([1, 2, 3].map(() => action.POST(post({ token, action: 'send_sms' }, '10.5.1.2'))));
    for (const r of rs) assert.equal(r.status, 200);
    assert.equal(calls(), 1);
  });
});

test('8. 값이나 동작이 다르면 따로 전달되고, 다른 세션과 섞이지 않는다', async () => {
  await withFakeCallbot(true, async (calls) => {
    const t1 = signLink('VS-DIFF1'); const t2 = signLink('VS-DIFF2');
    await action.POST(post({ token: t1, action: 'select_menu', value: 'SHOW_DOCS' }, '10.5.1.3'));
    await action.POST(post({ token: t1, action: 'select_menu', value: 'SHOW_TRIO_MATCH' }, '10.5.1.3'));
    await action.POST(post({ token: t1, action: 'request_doc' }, '10.5.1.3'));
    await action.POST(post({ token: t2, action: 'select_menu', value: 'SHOW_DOCS' }, '10.5.1.3'));
    assert.equal(calls(), 4);
  });
});

test('9. 전달에 실패한 접수는 기억하지 않아 다시 눌러 재시도된다', async () => {
  await withFakeCallbot(false, async (calls) => {
    const token = signLink('VS-RETRY');
    const a = await action.POST(post({ token, action: 'to_agent' }, '10.5.1.4'));
    const first = calls();
    assert.ok(first >= 1);
    assert.equal((await a.json()).fallback.mode, 'ivr');
    await action.POST(post({ token, action: 'to_agent' }, '10.5.1.4'));
    assert.ok(calls() > first, '실패한 뒤 다시 누르면 전달을 다시 시도해야 한다');
  });
});

test('5. 기록에는 쿼리의 전화번호가 남지 않는다', () => {
  const ev = buildLogEvent({ method: 'GET', path: '/visual?phone=01012345678&s=abc', status: 200, msg: '문의 010-1234-5678' });
  assert.ok(!JSON.stringify(ev).includes('01012345678'));
  assert.ok(!JSON.stringify(ev).includes('1234-5678'));
});
