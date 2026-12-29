// tests/inquiry-consent.test.mjs — D19: 도입 문의 동의 칸에 받는 항목, 쓰는 곳, 보관 기간, 거부 안내
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { CONSENT_NOTICE, buildPayload, validateInquiry, rejectMessage } from '../lib/inquiry.js';
import { stripSourceComments } from '../lib/sourceLint.js';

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

// 12-29 화면 검사(1440 폭 본문 글자)가 첫 화면에서 가운뎃점 1곳을 잡았다(동의 칸 「수집·이용」).
// 첫 화면에 보이는 글(양식, 안내, 오류 문장, 랜딩 본문)에는 가운뎃점을 쓰지 않는다. 주석은 셈에서 뺀다.
const DOT = '·';
// 주석 걷어내기는 단일 출처(lib/sourceLint)를 쓰고, 랜딩 템플릿의 HTML 주석만 더 걷는다.
const stripComments = (src) => stripSourceComments(src).replace(/<!--[\s\S]*?-->/g, '');

test('6. 문의 양식 화면 글에 가운뎃점이 없다(주석 제외)', () => {
  assert.equal(stripComments(FORM).includes(DOT), false);
  assert.match(FORM, /개인정보 수집과 이용에 동의합니다/);
});

test('7. 동의 안내, 입력 오류, 접수 거절 문장에 가운뎃점이 없다', () => {
  for (const k of Object.keys(CONSENT_NOTICE)) assert.equal(CONSENT_NOTICE[k].includes(DOT), false, k);
  const bad = validateInquiry({ name: '', tel: '', mail: '', consent: false });
  assert.equal(bad.ok, false);
  for (const [k, m] of Object.entries(bad.errors)) assert.equal(m.includes(DOT), false, k);
  for (const code of ['tel', 'mail', 'consent', 'rate']) {
    const m = rejectMessage(code);
    assert.ok(m.length > 0, code);
    assert.equal(m.includes(DOT), false, code);
  }
  assert.equal(rejectMessage('모르는 값'), '');
});

test('8. 첫 화면 본문(랜딩 템플릿)에 가운뎃점이 없다(CSS·HTML 주석 제외)', () => {
  const page = readFileSync(new URL('../app/page.jsx', import.meta.url), 'utf8');
  const start = page.indexOf('const LP = `');
  const end = page.indexOf('</footer>`;', start);
  assert.ok(start > 0 && end > start, '랜딩 템플릿 위치');
  assert.equal(stripComments(page.slice(start, end)).includes(DOT), false);
});

// D42 다시 봄: 처음 온 손님이 첫 화면 다음에 여는 요금, 로그인, 체험 화면과 그 화면이 그리는 자료에도 없다.
test('9. 요금, 로그인, 체험 화면과 그 자료 글에 가운뎃점이 없다(주석 제외)', () => {
  const files = [
    '../app/pricing/page.jsx', '../lib/plans.js', '../app/login/page.jsx',
    '../app/demo/page.jsx', '../app/demo/industries.js', '../app/demo/dates.js',
    '../app/demo/menuLabels.js', '../app/demo/speak.js', '../app/demo/DemoStats.jsx',
  ];
  for (const f of files) {
    const url = new URL(f, import.meta.url);
    assert.ok(existsSync(url), f);
    assert.equal(stripComments(readFileSync(url, 'utf8')).includes(DOT), false, f);
  }
});
