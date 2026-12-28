// tests/inquiry-consent.test.mjs — D19: 도입 문의 동의 칸에 받는 항목, 쓰는 곳, 보관 기간, 거부 안내
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { CONSENT_NOTICE, buildPayload, validateInquiry } from '../lib/inquiry.js';

const FORM = readFileSync(new URL('../app/InquiryForm.jsx', import.meta.url), 'utf8');

test('1. 안내 네 가지가 모두 비지 않은 글이다', () => {
  for (const k of ['items', 'purpose', 'retention', 'refuse']) {
    assert.equal(typeof CONSENT_NOTICE[k], 'string', k);
    assert.ok(CONSENT_NOTICE[k].trim().length > 0, k);
  }
  assert.match(CONSENT_NOTICE.retention, /6개월/);
  assert.match(CONSENT_NOTICE.refuse, /동의하지 않을 수 있/);
});

test('2. 받는 항목이 양식이 실제로 보내는 사람 정보 칸과 같다(빠지거나 더한 것 없음)', () => {
  const p = buildPayload({ name: '가', shop: '나', tel: '01012345678', mail: 'a@b.kr', plan: '표준', msg: '다', consent: true }, 'https://x');
  const LABEL = { name: '이름', shop: '회사명', tel: '연락처', mail: '이메일', plan: '관심 요금제', msg: '문의 내용' };
  const personal = Object.keys(p).filter((k) => !['service', 'consent', 'website', 'src', 'page'].includes(k));
  assert.deepEqual(personal.sort(), Object.keys(LABEL).sort());
  const listed = CONSENT_NOTICE.items.split(',').map((x) => x.trim());
  assert.deepEqual(listed.sort(), Object.values(LABEL).sort());
});

test('3. 보관 기간이 접수 서버의 자동 삭제(180일)와 맞다(같은 PC 에 서버 소스가 있을 때)', (t) => {
  const src = new URL('../../../../0. 홈피/worker/home.js', import.meta.url);
  if (!existsSync(src)) { t.skip('접수 서버 소스 없음'); return; }
  const home = readFileSync(src, 'utf8');
  assert.match(home, /expirationTtl:\s*180\s*\*\s*DAY/);
});

test('4. 화면: 동의 칸이 안내 목록을 가리키고(aria-describedby) 네 줄을 모두 그린다', () => {
  assert.match(FORM, /aria-describedby="iq-consent-notice"/);
  assert.match(FORM, /id="iq-consent-notice"/);
  for (const k of ['items', 'purpose', 'retention', 'refuse']) {
    assert.match(FORM, new RegExp(`CONSENT_NOTICE\\.${k}`), k);
  }
});

test('5. 동의하지 않으면 여전히 막힌다(안내만 더하고 규칙은 그대로)', () => {
  const r = validateInquiry({ name: '가', tel: '01012345678', consent: false });
  assert.equal(r.ok, false);
  assert.ok(r.errors.consent);
  const ok = validateInquiry({ name: '가', tel: '01012345678', consent: true });
  assert.equal(ok.ok, true);
});
