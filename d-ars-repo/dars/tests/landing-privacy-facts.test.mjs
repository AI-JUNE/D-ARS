// tests/landing-privacy-facts.test.mjs — D22: 첫 화면이 개인정보처리방침에 없는 것을 있다고 하지 않기
// 예전 문구 「수집 항목과 보관 기간을 개인정보처리방침에 명시」는 방침 4조가 「구체적 보관기간은 … 확정합니다」라 사실과 달랐고,
// 「고객 화면에서도 사전에 고지」는 /visual 화면에 개인정보 고지가 없어 사실과 달랐다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEGAL_META, PRIVACY_SECTIONS } from '../lib/legalContent.js';
import { CONSENT_NOTICE } from '../lib/inquiry.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const home = read('../app/page.jsx');

test('1. 방침에 보관 기간이 확정되지 않았으면 첫 화면이 「보관 기간을 방침에 명시」라고 하지 않는다', () => {
  const keep = PRIVACY_SECTIONS.find((s) => s.h.startsWith('4.'));
  const fixed = !!LEGAL_META.retentionNotice || !/확정합니다/.test(keep.body);
  if (!fixed) {
    assert.doesNotMatch(home, /보관 기간을 개인정보처리방침에 명시/);
    assert.doesNotMatch(home, /수집 항목과 보관 기간을/);
  }
  assert.match(home, /보관 기간은 이용기관과의 위탁 계약에 맞춰 정합니다/);
});

test('2. 고객 화면(/visual)에 개인정보 고지가 없으면 「고객 화면에서도 사전에 고지」라고 하지 않는다', () => {
  const visual = read('../app/visual/page.jsx');
  if (!/개인정보/.test(visual)) assert.doesNotMatch(home, /고객 화면에서도 사전에 고지/);
});

test('3. 자주 묻는 질문의 문의 보관 기간이 문의 양식의 동의 안내와 같다(6개월)', () => {
  assert.match(CONSENT_NOTICE.retention, /6개월/);
  assert.match(home, /도입 문의로 남긴 정보는 접수 후 6개월이 지나면 지웁니다/);
});

test('4. 방침 링크와 고친 두 자리가 그대로 있다(배치 그대로)', () => {
  assert.match(home, /<h3>개인정보 보호<\/h3><p>[^<]+<\/p><a class="more" href="\/legal\/privacy">/);
  assert.match(home, /<summary>고객 정보는 어떻게 다루나요\?<\/summary><p>[^<]+<\/p>/);
});
