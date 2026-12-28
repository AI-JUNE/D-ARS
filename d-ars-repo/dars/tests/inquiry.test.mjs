import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateInquiry, buildPayload, submitInquiry, COMPANY, LEAD_ENDPOINT } from '../lib/inquiry.js';

// D6: 도입 문의를 화면 양식으로 접수 서버에 보낸다. 시험은 가짜 응답만 쓰고 실제 접수는 보내지 않는다.
const good = { name: '홍길동', shop: '고원', tel: '010-1234-5678', mail: '', plan: '표준', msg: '문의', website: '', consent: true };
const resp = (ok, body) => async () => ({ ok, json: async () => body });
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('검사: 이름, 연락처 또는 이메일 하나, 동의가 필수', () => {
  assert.equal(validateInquiry(good).ok, true);
  assert.ok(validateInquiry({ ...good, name: ' ' }).errors.name);
  assert.ok(validateInquiry({ ...good, tel: '', mail: '' }).errors.contact);
  assert.equal(validateInquiry({ ...good, tel: '', mail: 'a@b.co' }).ok, true);
  assert.ok(validateInquiry({ ...good, tel: '12' }).errors.tel);
  assert.ok(validateInquiry({ ...good, mail: 'abc' }).errors.mail);
  assert.ok(validateInquiry({ ...good, consent: false }).errors.consent);
  assert.equal(validateInquiry(null).ok, false);
});

test('본문 값: service dars, src, 숨은 칸, 동의 그대로', () => {
  const p = buildPayload(good, 'https://dars.gowon.co.kr/');
  assert.equal(p.service, 'dars');
  assert.equal(p.src, 'dars.gowon.co.kr');
  assert.equal(p.consent, true);
  assert.equal(p.website, '');
  assert.equal(p.page, 'https://dars.gowon.co.kr/');
  assert.equal(p.tel, '01012345678');
  // 접수 서버가 1,000자에서 자르므로 그보다 긴 글은 보내기 전에 막는다(D12)
  assert.equal(buildPayload({ ...good, msg: 'x'.repeat(5000) }).msg.length, 1000);
  assert.ok(validateInquiry({ ...good, msg: 'x'.repeat(1500) }).errors.msg);
});

test('ok:true 일 때만 접수 성공, 보내는 곳과 형식 확인', async () => {
  let seen;
  const f = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ ok: true }) }; };
  const r = await submitInquiry(good, { fetchImpl: f, page: 'p' });
  assert.equal(r.status, 'ok');
  assert.equal(seen.url, LEAD_ENDPOINT);
  assert.equal(seen.init.method, 'POST');
  assert.equal(JSON.parse(seen.init.body).service, 'dars');
});

test('실패 경로: 거절, 서버 오류, 깨진 응답, 끊김은 접수로 쓰지 않는다', async () => {
  // 서버가 ok:false 로 답한 것만 「접수 안 됨」이 확실하다
  assert.equal((await submitInquiry(good, { fetchImpl: resp(true, { ok: false }) })).status, 'rejected');
  assert.equal((await submitInquiry(good, { fetchImpl: resp(false, { ok: false, error: 'rate' }) })).status, 'rejected');
  // 상태가 실패인데 몸통이 ok:true 처럼 앞뒤가 안 맞거나 읽을 수 없는 답은 「확인 못 함」
  assert.equal((await submitInquiry(good, { fetchImpl: resp(false, { ok: true }) })).status, 'unknown');
  assert.equal((await submitInquiry(good, { fetchImpl: async () => ({ ok: true, json: async () => { throw new Error('x'); } }) })).status, 'unknown');
  assert.equal((await submitInquiry(good, { fetchImpl: async () => { throw new Error('net'); } })).status, 'unknown');
});

test('시간 초과: 응답이 없으면 접수 여부를 모른다고 끝난다', async () => {
  const slow = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('abort'))));
  const r = await submitInquiry(good, { fetchImpl: slow, timeoutMs: 30 });
  assert.equal(r.status, 'unknown');
  assert.equal(r.reason, 'timeout');
});

test('잘못된 입력은 보내지 않는다', async () => {
  let called = false;
  const r = await submitInquiry({ ...good, consent: false }, { fetchImpl: async () => { called = true; return { ok: true }; } });
  assert.equal(r.status, 'invalid');
  assert.equal(called, false);
});

test('사업자 정보와 링크: 꼬리말 표기, 문의는 양식으로, 관리 화면 단추 없음', () => {
  assert.equal(COMPANY.businessNumber, '231-87-03617');
  assert.equal(COMPANY.phone, '0507-1419-0185');
  const home = read('../app/page.jsx');
  assert.match(home, /사업자등록번호 \$\{COMPANY\.businessNumber\}/);
  assert.match(home, /href="#lp-inquiry"/);
  assert.doesNotMatch(home, /contactHref/);
  assert.match(home, /<InquiryForm \/>/);
  for (const f of ['../app/not-found.jsx', '../app/error.jsx']) {
    assert.doesNotMatch(read(f), /href="\/dashboard"/, f);
    assert.match(read(f), /href="\/demo"/, f);
  }
  const form = read('../app/InquiryForm.jsx');
  assert.match(form, /https:\/\/www\.gowon\.co\.kr\/privacy\/|PRIVACY_URL/);
  assert.match(form, /type="checkbox"/);
});
