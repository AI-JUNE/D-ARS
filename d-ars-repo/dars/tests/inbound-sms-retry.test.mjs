// tests/inbound-sms-retry.test.mjs — D38: 링크 문자가 실패한 통화를 다시 불렀을 때 visual 이라고 하지 않기
// 가짜 DB(neon fetchFunction)와 가짜 문자 공급자(fetch)로 돌린다. 실제 DB·발송 없음.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL = 'postgres://u:p@db.invalid/fake';
delete process.env.AUTH_ENFORCE;
delete process.env.CPAAS_WEBHOOK_SECRET;
process.env.CPAAS_PROVIDER = 'http';
process.env.SMS_GATEWAY_URL = 'https://sms.invalid/send';
await import('./aliasloader.mjs');

// 가짜 문자 공급자: smsUp 이면 200, 아니면 500. hold 가 있으면 그것이 풀릴 때까지 기다린다.
let smsUp = true; let sent = 0; let hold = null;
globalThis.fetch = async () => {
  sent += 1;
  if (hold) await hold;
  return new Response(smsUp ? '{}' : 'bad', { status: smsUp ? 200 : 500 });
};

const { neonConfig } = await import('@neondatabase/serverless');
let dbMode = 'ok';
let genDelayMs = 0;   // 세대 저장(update ... set gen)만 늦게 답하게(실제 DB 지연 흉내)
const ids = new Set();
neonConfig.fetchFunction = async (_u, init) => {
  if (dbMode === 'error') throw new TypeError('fetch failed');
  const { query, params } = JSON.parse(init?.body || '{}');
  if (/set gen/i.test(query)) {
    // 숫자면 모든 세대 저장을 그만큼, 배열이면 n번째 세대 저장을 n번째 값만큼 늦춘다(첫 호출만 느린 경우).
    const d = Array.isArray(genDelayMs) ? (genDelayMs.shift() ?? 0) : genDelayMs;
    if (d) await new Promise((r) => setTimeout(r, d));
  }
  let rows = [];
  if (/insert into visual_sessions/i.test(query)) {
    if (!ids.has(params[0])) { ids.add(params[0]); rows = [[params[0]]]; }
  }
  return new Response(JSON.stringify({ command: 'INSERT', rowCount: rows.length, rows, fields: [{ name: 'id', dataTypeID: 25 }], rowAsArray: false }),
    { status: 200, headers: { 'content-type': 'application/json' } });
};

const voice = await import('../app/api/cpaas/voice/route.js');
const { sessionIdFor, CPAAS_FAIL_REASONS } = await import('../lib/cpaas/index.js');
const { planLinkSms, createLinkSmsLedger, sendLinkSmsOnce, linkSmsLedger, LINK_SMS_TTL_MS } = await import('../lib/cpaas/linkSms.js');

let ip = 0;
async function call(callId, from = '01012345678', extra = {}) {
  ip += 1;
  const res = await voice.POST(new Request('http://x/api/cpaas/voice', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.38.${ip >> 8}.${ip & 255}` },
    body: JSON.stringify({ from, callId, ...extra }),
  }));
  return { status: res.status, body: await res.json() };
}
const reset = () => { sent = 0; smsUp = true; hold = null; dbMode = 'ok'; genDelayMs = 0; };

test('1. 재현: 1차 공급자 500 → ivr, 공급자 복구 뒤 같은 통화 → 다시 보내 성공해 visual', async () => {
  reset(); smsUp = false;
  const a = await call('D38-A1');
  assert.equal(a.status, 200);
  assert.equal(a.body.fallback.mode, 'ivr');
  assert.equal(a.body.fallback.reason, 'SMS_FAILED');
  assert.equal(sent, 1);
  smsUp = true;
  const b = await call('D38-A1');
  assert.equal(b.body.idempotent, true, 'DB 에는 세션이 이미 있다');
  assert.equal(sent, 2, '실패했던 문자를 다시 보냄');
  assert.equal(b.body.sms.ok, true);
  assert.notEqual(b.body.sms.skipped, true, '보내지 않은 것을 보낸 것처럼 적지 않음');
  assert.equal(b.body.fallback.mode, 'visual');
  // 그 뒤 재시도는 보낸 것이 확인됐으니 다시 보내지 않고 visual
  const c = await call('D38-A1');
  assert.equal(sent, 2);
  assert.equal(c.body.sms.skipped, true);
  assert.equal(c.body.fallback.mode, 'visual');
});

test('2. 다시 보내도 실패하면 ivr 이고 visual 이라고 하지 않음', async () => {
  reset(); smsUp = false;
  await call('D38-B1');
  const b = await call('D38-B1');
  assert.equal(sent, 2);
  assert.equal(b.body.sms.ok, false);
  assert.equal(b.body.fallback.mode, 'ivr');
  assert.equal(b.body.fallback.reason, 'SMS_FAILED');
});

test('3. 성공한 통화의 재시도는 문자 1통에 visual(종전 멱등 그대로)', async () => {
  reset();
  const a = await call('D38-C1');
  const b = await call('D38-C1');
  const c = await call('D38-C1');
  assert.equal(sent, 1);
  for (const r of [a, b, c]) assert.equal(r.body.fallback.mode, 'visual');
  assert.equal(b.body.sms.skipped, true);
});

test('4. 세션은 있는데 이 서버가 앞선 결과를 모르면(다른 서버, 재시작) 보내지 않고 ivr(unconfirmed)', async () => {
  reset();
  ids.add(sessionIdFor('D38-D1'));          // 다른 서버가 만든 세션
  const r = await call('D38-D1');
  assert.equal(sent, 0);
  assert.equal(r.body.idempotent, true);
  assert.equal(r.body.sms.ok, false);
  assert.equal(r.body.sms.reason, 'unconfirmed');
  assert.ok('unconfirmed' in CPAAS_FAIL_REASONS, '고정 어휘에 있음');
  assert.equal(r.body.fallback.mode, 'ivr');
});

test('5. DB 오류 중 같은 통화 3번에 문자는 1통(같은 서버 안)', async () => {
  reset(); dbMode = 'error';
  const rs = [await call('D38-E1'), await call('D38-E1'), await call('D38-E1')];
  assert.equal(sent, 1);
  for (const r of rs) { assert.equal(r.status, 200); assert.equal(r.body.fallback.mode, 'visual'); }
  // DB 오류 중 실패했다면 다음 재시도가 다시 보낸다
  smsUp = false; await call('D38-E2'); smsUp = true;
  const again = await call('D38-E2');
  assert.equal(sent, 3);
  assert.equal(again.body.fallback.mode, 'visual');
});

test('6. 동시에 들어온 같은 통화 두 번은 발송 하나를 함께 기다림', async () => {
  reset();
  let release; hold = new Promise((r) => { release = r; });
  const p1 = call('D38-F1'); const p2 = call('D38-F1');
  await new Promise((r) => setTimeout(r, 20));
  release();
  const [a, b] = await Promise.all([p1, p2]);
  assert.equal(sent, 1);
  assert.equal(a.body.fallback.mode, 'visual');
  assert.equal(b.body.fallback.mode, 'visual');
  // 동시 발송이 실패하면 둘 다 ivr
  reset(); smsUp = false;
  hold = new Promise((r) => { release = r; });
  const q1 = call('D38-F2'); const q2 = call('D38-F2');
  await new Promise((r) => setTimeout(r, 20));
  release();
  const [x, y] = await Promise.all([q1, q2]);
  assert.equal(sent, 1);
  assert.equal(x.body.fallback.mode, 'ivr');
  assert.equal(y.body.fallback.mode, 'ivr');
});

test('6-2. 다시 봄: 회선 세대(gen)가 있는 통화도 동시 두 번은 발송 하나, 둘 다 visual(보낸 문자를 ivr 로 말하지 않음)', async () => {
  for (const [gen, delay] of [['youth', 0], ['senior', 0], ['family', 0], ['youth', 15], ['senior', 40], ['family', [60, 0]]]) {
    reset(); genDelayMs = Array.isArray(delay) ? [...delay] : delay;
    let release; hold = new Promise((r) => { release = r; });
    const p1 = call(`D38-H-${gen}-${delay}`, '01012345678', { gen });
    const p2 = call(`D38-H-${gen}-${delay}`, '01012345678', { gen });
    await new Promise((r) => setTimeout(r, 20));
    release();
    const [a, b] = await Promise.all([p1, p2]);
    assert.equal(sent, 1, gen);
    assert.equal(a.body.fallback.mode, 'visual', gen);
    assert.equal(b.body.fallback.mode, 'visual', `${gen}: 문자는 나갔는데 둘째 답이 unconfirmed(ivr)이면 안 됨`);
    assert.match(a.body.link, new RegExp(`&gen=${gen}$`), '링크의 gen 그대로');
  }
  // 답은 세대 저장이 끝난 뒤에 나간다(화면 첫 조회가 서버 값을 읽게)
  reset(); genDelayMs = 30;
  let genDone = false;
  const before = neonConfig.fetchFunction;
  neonConfig.fetchFunction = async (u, init) => {
    const r = await before(u, init);
    if (/set gen/i.test(JSON.parse(init?.body || '{}').query || '')) genDone = true;
    return r;
  };
  try {
    const r = await call('D38-H-order', '01012345678', { gen: 'family' });
    assert.equal(genDone, true, '답하기 전에 세대 저장 끝');
    assert.equal(r.body.fallback.mode, 'visual');
  } finally { neonConfig.fetchFunction = before; }
  // 소스: insert 와 문자 기록 사이에 세대 저장을 기다리지 않음
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../app/api/cpaas/voice/route.js', import.meta.url), 'utf8');
  const between = src.slice(src.indexOf('on conflict (id) do nothing'), src.indexOf('const sms = await sendLinkSmsOnce'))
    .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(between, /\bawait\b/, 'insert 뒤 문자 기록 전에 await 없음');
  assert.ok(src.indexOf('if (genSaved) await genSaved;') > src.indexOf('sendLinkSmsOnce(linkSmsLedger'));
  // gen 저장이 DB 오류여도 문자와 답은 그대로
  reset(); dbMode = 'error';
  const r = await call('D38-H-dberr', '01012345678', { gen: 'youth' });
  assert.equal(r.status, 200);
  assert.equal(sent, 1);
  assert.equal(r.body.fallback.mode, 'visual');
});

test('7. 번호 없는 통화는 재시도여도 보내지 않고 ivr(D27 그대로), 기억에 남기지 않음', async () => {
  reset();
  const before = linkSmsLedger.size;
  const a = await call('D38-G1', 'anonymous');
  const b = await call('D38-G1', 'anonymous');
  assert.equal(sent, 0);
  for (const r of [a, b]) { assert.equal(r.body.fallback.mode, 'ivr'); assert.equal(r.body.sms.reason, 'no_mobile'); }
  assert.equal(linkSmsLedger.size, before);
});

test('8. 판정 함수와 기억(순수)', async () => {
  assert.equal(planLinkSms({ hasMobile: false, isExisting: true, prior: { state: 'sent' } }), 'send');
  assert.equal(planLinkSms({ hasMobile: true, isExisting: true, prior: { state: 'sent' } }), 'reuse');
  assert.equal(planLinkSms({ hasMobile: true, isExisting: true, prior: { state: 'failed' } }), 'send');
  assert.equal(planLinkSms({ hasMobile: true, isExisting: false, prior: { state: 'pending' } }), 'wait');
  assert.equal(planLinkSms({ hasMobile: true, isExisting: true }), 'unconfirmed');
  assert.equal(planLinkSms({ hasMobile: true, isExisting: false }), 'send');
  assert.equal(planLinkSms(), 'send');
  assert.equal(planLinkSms({ hasMobile: true, isExisting: true, prior: 'x' }), 'unconfirmed');

  let t = 0;
  const L = createLinkSmsLedger({ now: () => t, max: 3 });
  L.set('a', { state: 'sent' });
  t = LINK_SMS_TTL_MS; assert.equal(L.get('a').state, 'sent', '30분까지는 기억');
  t = LINK_SMS_TTL_MS + 1; assert.equal(L.get('a'), undefined, '그 뒤는 잊음');
  for (const k of ['b', 'c', 'd', 'e']) L.set(k, { state: 'sent' });
  assert.equal(L.size, 3, '상한을 넘지 않음');
  assert.equal(L.get('b'), undefined, '오래된 것부터 지움');

  // send 가 throw 하거나 이상한 값을 돌려줘도 throw 하지 않고 실패로
  const L2 = createLinkSmsLedger();
  const r1 = await sendLinkSmsOnce(L2, { id: 'x', hasMobile: true, isExisting: false, provider: 'http', send: () => { throw new Error('boom https://secret.invalid'); } });
  assert.deepEqual(r1, { ok: false, provider: 'http', reason: 'network' });
  assert.equal(L2.get('x').state, 'failed');
  const r2 = await sendLinkSmsOnce(L2, { id: 'y', hasMobile: true, isExisting: false, provider: 'http', send: async () => null });
  assert.equal(r2.ok, false);
});
