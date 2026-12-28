// D27: 번호를 모르는 전화에 남의 번호로 상담 링크를 보내지 않는다.
// 종전 /api/cpaas/voice 는 번호가 없으면 기본 번호 01000000000 으로 보냈고, 본문을 JSON 만 읽어
// 폼 본문(Twilio 기본)으로 오면 번호와 통화 번호를 잃었다. anonymous, 02, 1588 에도 보냈다.
// 실제 발송 없음: http 공급자로 두고 fetch 를 가짜로 바꿔 보낸 횟수와 받는 번호만 센다.
import test from 'node:test';
import assert from 'node:assert/strict';

delete process.env.DATABASE_URL;
delete process.env.CPAAS_WEBHOOK_SECRET;
process.env.CPAAS_PROVIDER = 'http';
process.env.SMS_GATEWAY_URL = 'http://sms.invalid/send';

const sent = [];
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), body: JSON.parse(init.body) });
  return { ok: true, status: 202 };
};

await import('./aliasloader.mjs');
const voice = await import('../app/api/cpaas/voice/route.js');
const { parseInboundBody, pickCaller, pickCallId, koreanDigits, smsMobile } = await import('../lib/cpaas/inbound.js');
const { maskPhone, NO_PHONE_LABEL, sendSms } = await import('../lib/cpaas/index.js');

let ip = 0;
function call(body, contentType = 'application/json') {
  ip += 1;
  return voice.POST(new Request('http://x/api/cpaas/voice', {
    method: 'POST',
    headers: { 'content-type': contentType, 'x-forwarded-for': `10.27.0.${ip}` },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
}

test('1. 정상 010 번호(JSON)는 그 번호로 1회 보내고 visual', async () => {
  sent.length = 0;
  const res = await call({ from: '010-1234-5678', callId: 'CA-1' });
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.to, '01012345678');
  assert.equal(j.fallback.mode, 'visual');
  assert.equal(j.callId, 'CA-1');
  assert.deepEqual(Object.keys(j).sort(), ['callId', 'fallback', 'idempotent', 'link', 'ok', 'provider', 'sessionId', 'sms'].sort(), '응답 모양 그대로');
});

test('2. 폼 본문(Twilio 기본)의 From, CallSid 를 읽고 +82 를 0 으로 바꿔 보냄', async () => {
  sent.length = 0;
  const res = await call('From=%2B821012345678&CallSid=CA-form-9&To=%2B8215880000', 'application/x-www-form-urlencoded');
  const j = await res.json();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.to, '01012345678');
  assert.equal(j.callId, 'CA-form-9');
  assert.equal(j.fallback.mode, 'visual');
  // 내용 형식을 안 밝혀도 폼 꼴이면 읽는다.
  sent.length = 0;
  await call('From=821099998888&CallSid=CA-form-10', '');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.to, '01099998888');
});

test('3. 번호 없음, 빈 값, anonymous, 유선, 1588, 외국 번호는 발송 0회에 ivr(SMS_FAILED)', async () => {
  const cases = [
    {}, { from: '' }, { from: '   ' }, { From: 'anonymous' }, { caller: 'Restricted' },
    { from: '02-123-4567' }, { from: '031-123-4567' }, { phone: '1588-1234' }, { from: '+1 415 555 0100' },
    { from: '0101234' }, { from: null }, { from: { x: 1 } },
  ];
  for (const b of cases) {
    sent.length = 0;
    const res = await call(b);
    assert.equal(res.status, 200, JSON.stringify(b));
    const j = await res.json();
    assert.equal(sent.length, 0, `보내면 안 됨: ${JSON.stringify(b)}`);
    assert.equal(j.fallback.mode, 'ivr', JSON.stringify(b));
    assert.equal(j.fallback.reason, 'SMS_FAILED');
    assert.equal(j.sms.reason, 'no_mobile');
    assert.equal(JSON.stringify(j).includes('01000000000'), false);
  }
  // 폼 본문에 From 이 없거나 깨진 본문
  for (const raw of ['CallSid=CA-x', 'From=anonymous&CallSid=CA-y', 'not json at all', '[1,2]']) {
    sent.length = 0;
    const j = await (await call(raw, raw.includes('=') ? 'application/x-www-form-urlencoded' : 'application/json')).json();
    assert.equal(sent.length, 0, raw);
    assert.equal(j.fallback.mode, 'ivr', raw);
  }
});

test('4. 번호 판정과 본문 읽기(순수 함수)', () => {
  assert.equal(koreanDigits('+82 10-1234-5678'), '01012345678');
  assert.equal(koreanDigits('+82 010-1234-5678'), '01012345678', '0 을 함께 적은 꼴');
  assert.equal(koreanDigits('0082-10-1234-5678'), '01012345678');
  assert.equal(koreanDigits('82-2-123-4567'), '021234567');
  assert.equal(smsMobile('010.1234.5678'), '01012345678');
  assert.equal(smsMobile('011-123-4567'), '0111234567');
  assert.equal(smsMobile('01012345678'), '01012345678');
  // 다시 봄: 번호 숨김 전화를 공급자가 가짜 숫자(+266696687, +7378742833 등)로 보내도 휴대폰 번호가 아니라 막힘.
  assert.equal(smsMobile('tel:+82-10-1234-5678'), '01012345678');
  for (const bad of ['', null, undefined, 'anonymous', '+266696687', '+7378742833', '+86282452253', 'Restricted', 'unknown', '021234567', '15881234', '0101234567', '010123456789', '050712345678', '14155550100']) {
    assert.equal(smsMobile(bad), null, String(bad));
  }
  assert.deepEqual(parseInboundBody('{"from":"010"}'), { from: '010' });
  assert.deepEqual(parseInboundBody('From=%2B8210&CallSid=C1', 'application/x-www-form-urlencoded; charset=utf-8'), { From: '+8210', CallSid: 'C1' });
  assert.deepEqual(parseInboundBody('[1]'), {});
  assert.deepEqual(parseInboundBody(''), {});
  assert.deepEqual(parseInboundBody(undefined), {});
  assert.deepEqual(parseInboundBody('그냥 글'), {});
  assert.equal(pickCaller({ From: ' 010 ' }), '010');
  assert.equal(pickCaller({ from: '', phone: '01012345678' }), '01012345678');
  assert.equal(pickCaller(null), '');
  assert.equal(pickCallId({ CallSid: 'CA1' }), 'CA1');
  assert.equal(pickCallId({}), '');
});

test('5. maskPhone: +82 는 0 으로, 번호가 없으면 있지도 않은 번호로 적지 않음', () => {
  assert.equal(maskPhone('+82 10-1234-5678'), '010-****-5678');
  assert.equal(maskPhone('01012345678'), '010-****-5678');
  assert.equal(maskPhone('1588-1234'), '158-****-1234', '종전 규칙 그대로');
  for (const v of ['anonymous', '', null, undefined, '0101']) {
    assert.equal(maskPhone(v), NO_PHONE_LABEL, String(v));
    assert.doesNotMatch(maskPhone(v), /\d/);
  }
});

test('6. sendSms 자체도 휴대폰 번호가 아니면 요청을 걸지 않음(다른 호출 경로 방어)', async () => {
  sent.length = 0;
  const r = await sendSms('anonymous', 't');
  assert.deepEqual(r, { ok: false, provider: 'http', reason: 'no_mobile' });
  const r2 = await sendSms('+82 10 1111 2222', 't');
  assert.equal(r2.ok, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.to, '01011112222', '받는 번호는 0 으로 바꾼 숫자');
});

test('7. 소스: 기본 번호가 없어졌고 폼 본문을 읽음', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../app/api/cpaas/voice/route.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /01000000000/);
  assert.doesNotMatch(src, /req\.json\(\)/);
  assert.match(src, /parseInboundBody\(raw, req\.headers\.get\('content-type'\)\)/);
});
