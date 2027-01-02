// tests/write-limits.test.mjs: 쓰기 API 속도 제한과 문자 하루 상한
// 실제 DB, 문자 게이트웨이로는 아무것도 보내지 않는다(DB 없는 체험 상태, 가짜 fetch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMIT_POLICY, resetLimits, resetSmsQuota, takeSmsQuota, smsDailyMax, SMS_DAILY_DEFAULT } from '../lib/apiLimits.js';

delete process.env.DATABASE_URL;
delete process.env.AUTH_ENFORCE;
delete process.env.RATE_LIMIT_DISABLED;
delete process.env.SMS_DAILY_MAX;
process.env.CPAAS_PROVIDER = 'http';
process.env.SMS_GATEWAY_URL = 'https://sms.invalid/send';
await import('./aliasloader.mjs');

const scenarios = await import('../app/api/scenarios/route.js');
const scenario = await import('../app/api/scenarios/[id]/route.js');
const docs = await import('../app/api/docs/route.js');
const doc = await import('../app/api/docs/[id]/route.js');
const ums = await import('../app/api/ums/route.js');
const { sendSms, CPAAS_FAIL_REASONS } = await import('../lib/cpaas/index.js');

const req = (method, ip) => new Request('http://x/api/t', {
  method, headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
  ...(method === 'DELETE' ? {} : { body: '{}' }),
});
const ctx = { params: { id: 'X-1' } };

test('쓰기 API: 한도를 넘으면 429 와 Retry-After, 다른 IP 는 영향 없음', async () => {
  const routes = [
    ['write', (ip) => scenarios.POST(req('POST', ip))],
    ['write', (ip) => scenario.PUT(req('PUT', ip), ctx)],
    ['write', (ip) => scenario.DELETE(req('DELETE', ip), ctx)],
    ['write', (ip) => docs.POST(req('POST', ip))],
    ['write', (ip) => doc.PUT(req('PUT', ip), ctx)],
    ['send', (ip) => ums.POST(req('POST', ip))],
  ];
  for (const [policy, call] of routes) {
    resetLimits();
    for (let i = 0; i < LIMIT_POLICY[policy].max; i++) assert.notEqual((await call('192.0.2.1')).status, 429);
    const over = await call('192.0.2.1');
    assert.equal(over.status, 429);
    assert.ok(Number(over.headers.get('retry-after')) > 0);
    assert.notEqual((await call('192.0.2.2')).status, 429);
  }
  resetLimits();
});

test('문자 하루 상한: 값 읽기(비었거나 이상하면 기본, 0 은 차단)', () => {
  assert.equal(smsDailyMax(undefined), SMS_DAILY_DEFAULT);
  for (const v of ['', 'abc', '-1', '1.5']) assert.equal(smsDailyMax(v), SMS_DAILY_DEFAULT, v);
  assert.equal(smsDailyMax('0'), 0);
  assert.equal(smsDailyMax(' 500 '), 500);
});

test('문자 하루 상한: 한국 날짜가 바뀌면 다시 센다', () => {
  process.env.SMS_DAILY_MAX = '1';
  resetSmsQuota();
  const before = Date.parse('2027-01-04T14:59:00Z'); // 한국 23:59
  assert.equal(takeSmsQuota(before), true);
  assert.equal(takeSmsQuota(before), false);
  assert.equal(takeSmsQuota(before + 120_000), true);
  delete process.env.SMS_DAILY_MAX;
});

test('sendSms: 상한을 넘으면 요청을 보내지 않고 daily_limit, 휴대폰이 아닌 번호는 몫을 쓰지 않는다', async () => {
  process.env.SMS_DAILY_MAX = '2';
  resetSmsQuota();
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, status: 200 }; };
  assert.equal((await sendSms('anonymous', 't', { fetchImpl })).reason, 'no_mobile');
  assert.equal((await sendSms('01000000001', 't', { fetchImpl })).ok, true);
  assert.equal((await sendSms('01000000002', 't', { fetchImpl })).ok, true);
  const r = await sendSms('01000000003', 't', { fetchImpl });
  assert.deepEqual(r, { ok: false, provider: 'http', reason: 'daily_limit' });
  assert.equal(calls, 2);
  assert.ok('daily_limit' in CPAAS_FAIL_REASONS);
  delete process.env.SMS_DAILY_MAX;
  resetSmsQuota();
});
