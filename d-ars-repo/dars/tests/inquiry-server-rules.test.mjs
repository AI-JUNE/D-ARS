import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  validateInquiry, buildPayload, submitInquiry, normalizeTel, telProblem, rejectMessage, LIMITS,
} from '../lib/inquiry.js';

// D12: 문의 양식의 검사를 접수 서버(0. 홈피/worker/home.js 의 parseLead)와 같게 둔다.
// 가짜 응답만 쓰고 실제 접수는 보내지 않는다.
const good = { name: '홍길동', shop: '고원', tel: '010-1234-5678', mail: '', plan: '', msg: '문의', website: '', consent: true };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('국가 번호: +82 와 82 는 0으로 바꾸고 서버가 받는 꼴로 보낸다', () => {
  assert.equal(normalizeTel('+82 10-1234-5678'), '01012345678');
  assert.equal(normalizeTel('82-10-1234-5678'), '01012345678');
  assert.equal(normalizeTel('+82 (0)2-123-4567'), '021234567');
  assert.equal(normalizeTel('02-123-4567'), '021234567');
  // 다시 봄: 국제전화 접두(0082), 빈 값, 숫자 없는 값
  assert.equal(normalizeTel('0082-10-1234-5678'), '01012345678');
  assert.equal(normalizeTel('0082 2 123 4567'), '021234567');
  assert.equal(validateInquiry({ ...good, tel: '0082-10-1234-5678' }).ok, true);
  assert.equal(normalizeTel(null), '');
  assert.equal(normalizeTel('없음'), '');
  assert.ok(validateInquiry({ ...good, tel: '없음' }).errors.tel, '숫자 없는 번호는 까닭과 함께 막는다');
  assert.equal(buildPayload({ ...good, tel: '+82 10 1234 5678' }).tel, '01012345678');
  assert.equal(validateInquiry({ ...good, tel: '+82 10 1234 5678' }).ok, true);
  assert.equal(validateInquiry({ ...good, tel: '02-123-4567' }).ok, true); // 9자리
  assert.equal(validateInquiry({ ...good, tel: '031-1234-5678' }).ok, true); // 11자리
});

test('0507 12자리와 1588 은 이메일이 있어도 까닭과 함께 막는다(말없이 사라지지 않게)', () => {
  const e1 = validateInquiry({ ...good, tel: '0507-1234-5678' }).errors.tel;
  assert.match(e1, /안심번호/);
  assert.match(e1, /휴대폰 번호나 이메일/);
  const e2 = validateInquiry({ ...good, tel: '1588-1234', mail: 'a@b.co' });
  assert.equal(e2.ok, false);
  assert.match(e2.errors.tel, /대표번호/);
  assert.match(e2.errors.tel, /이메일로만 접수/);
  // 번호를 비우면 이메일만으로 접수된다
  assert.equal(validateInquiry({ ...good, tel: '', mail: 'a@b.co' }).ok, true);
  // 너무 짧거나 0으로 시작하지 않는 번호
  assert.match(telProblem('1234-5678', false), /0으로 시작하는 9~11자리/);
  assert.match(telProblem('010-123', false), /0으로 시작하는 9~11자리/);
  assert.equal(telProblem('010-1234-5678', false), '');
});

test('글자 수: 상한까지는 그대로, 넘으면 자르지 않고 보내기 전에 안내', async () => {
  assert.equal(validateInquiry({ ...good, msg: 'ㄱ'.repeat(1000) }).ok, true);
  const r = validateInquiry({ ...good, msg: 'ㄱ'.repeat(1500) });
  assert.match(r.errors.msg, /1,000자까지/);
  assert.match(r.errors.msg, /1,500자/);
  assert.ok(validateInquiry({ ...good, name: '가'.repeat(31) }).errors.name);
  assert.ok(validateInquiry({ ...good, shop: '가'.repeat(61) }).errors.shop);
  assert.ok(validateInquiry({ ...good, mail: `${'a'.repeat(95)}@b.com`, tel: '' }).errors.mail);
  // 앞뒤 공백은 세지 않는다(서버도 잘라 낸 뒤 센다)
  assert.equal(validateInquiry({ ...good, msg: `  ${'x'.repeat(1000)}  ` }).ok, true);
  // 다시 봄: 줄바꿈(\r\n)은 서버처럼 빈칸 두 개로 세고, 이모지는 서버처럼 두 칸으로 센다
  assert.equal(validateInquiry({ ...good, msg: `${'x'.repeat(998)}\r\n` + 'y' }).ok, false);
  assert.equal(validateInquiry({ ...good, msg: `${'x'.repeat(997)}\r\ny` }).ok, true);
  assert.equal(validateInquiry({ ...good, msg: '😀'.repeat(500) }).ok, true);
  assert.equal(validateInquiry({ ...good, msg: '😀'.repeat(501) }).ok, false);
  let called = false;
  const s = await submitInquiry({ ...good, msg: 'x'.repeat(1500) }, { fetchImpl: async () => { called = true; return { ok: true, json: async () => ({ ok: true }) }; } });
  assert.equal(s.status, 'invalid');
  assert.equal(called, false);
});

test('보낸 값이 서버가 저장할 값과 같다(잘림 없음)', async () => {
  let body;
  const msg = '가'.repeat(1000);
  const f = async (url, init) => { body = JSON.parse(init.body); return { ok: true, json: async () => ({ ok: true }) }; };
  const r = await submitInquiry({ ...good, msg, tel: '+82 10-9999-0000' }, { fetchImpl: f });
  assert.equal(r.status, 'ok');
  assert.equal(body.msg, msg);
  assert.equal(body.tel, '01099990000');
  assert.match(body.tel, /^0[0-9]{8,10}$/);
});

test('결과 나누기: 서버 거절은 「접수 못 함」과 까닭, 답 없음은 「확인 못 함」', async () => {
  const reply = (status, b) => async () => ({ ok: status < 400, status, json: async () => b });
  assert.deepEqual(await submitInquiry(good, { fetchImpl: reply(429, { ok: false, error: 'rate' }) }), { status: 'rejected', code: 'rate' });
  assert.deepEqual(await submitInquiry(good, { fetchImpl: reply(400, { ok: false, error: 'tel' }) }), { status: 'rejected', code: 'tel' });
  assert.equal((await submitInquiry(good, { fetchImpl: reply(503, { ok: false, error: 'not-ready' }) })).status, 'rejected');
  // 중간 장비의 오류 화면(JSON 아님)은 받았는지 모른다
  const html = async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token <'); } });
  assert.deepEqual(await submitInquiry(good, { fetchImpl: html }), { status: 'unknown', reason: 'unreadable' });
  assert.deepEqual(await submitInquiry(good, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), { status: 'unknown', reason: 'network' });
  assert.match(rejectMessage('rate'), /10분/);
  assert.match(rejectMessage('tel'), /전화번호/);
  assert.match(rejectMessage('mail'), /이메일/);
  assert.equal(rejectMessage('not-ready'), '');
  assert.equal(rejectMessage(undefined), '');
});

test('화면: 시간 초과는 단정하지 않고, 실패해도 쓴 내용을 남기며, 문의 칸은 글자를 자르지 않는다', () => {
  const form = read('../app/InquiryForm.jsx');
  assert.match(form, /접수 여부를 확인하지 못했습니다/);
  assert.match(form, /이미 접수됐을 수 있으니/);
  assert.match(form, /쓰신 내용은 그대로 있습니다/);
  // 성공일 때만 비운다
  assert.equal((form.match(/setV\(EMPTY\)/g) || []).length, 1);
  assert.match(form, /r\.status === 'ok'\) \{ setV\(EMPTY\)/);
  // 붙여 넣은 글이 말없이 잘리지 않게 maxLength 를 두지 않는다
  assert.doesNotMatch(form, /maxLength/);
  assert.match(form, /LIMITS\.msg/);
});

// 접수 서버 소스가 같은 PC 에 있으면 상한과 번호 규칙이 어긋나지 않았는지 대조한다(없으면 건너뜀).
const SERVER = new URL('../../../../0. 홈피/worker/home.js', import.meta.url);
test('접수 서버의 상한·번호 규칙과 같다', { skip: !existsSync(SERVER) && '접수 서버 소스 없음' }, () => {
  const src = readFileSync(SERVER, 'utf8');
  const m = src.match(/const MAX = \{([^}]*)\}/);
  assert.ok(m, 'MAX 를 찾지 못함');
  for (const k of Object.keys(LIMITS)) {
    const km = m[1].match(new RegExp(`\\b${k}:\\s*(\\d+)`));
    assert.ok(km, `${k} 상한 없음`);
    assert.equal(Number(km[1]), LIMITS[k], k);
  }
  assert.match(src, /\/\^0\[0-9\]\{8,10\}\$\//);
});
