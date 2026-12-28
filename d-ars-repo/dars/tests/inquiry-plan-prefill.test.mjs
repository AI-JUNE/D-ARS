// tests/inquiry-plan-prefill.test.mjs — D20: 요금 카드에서 누른 요금제를 문의 양식에 미리 넣기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planNameFromId, inquiryHref } from '../lib/inquiry.js';
import { PLANS } from '../lib/plans.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('1. 요금제 id 를 양식의 선택 값(요금제 이름)으로 바꾼다', () => {
  for (const p of PLANS) assert.equal(planNameFromId(p.id, PLANS), p.name);
  assert.equal(planNameFromId(' standard ', PLANS), PLANS.find((p) => p.id === 'standard').name);
});

test('2. 모르는 값·빈 값·이상한 값은 「선택하지 않음」(빈 값)', () => {
  for (const bad of ['', 'gold', '표준', '<script>', null, undefined, 3, {}]) {
    assert.equal(planNameFromId(bad, PLANS), '', String(bad));
  }
  assert.equal(planNameFromId('standard', null), '');
});

test('3. 요금 화면의 문의 주소: id 가 있으면 ?plan=, 이상하면 그냥 양식', () => {
  assert.equal(inquiryHref('standard'), '/?plan=standard#lp-inquiry');
  assert.equal(inquiryHref('org'), '/?plan=org#lp-inquiry');
  for (const bad of ['', 'a&b=1', '"x', null, undefined]) assert.equal(inquiryHref(bad), '/#lp-inquiry', String(bad));
});

test('4. 요금 화면의 문의 단추가 그 요금제 주소를 쓴다', () => {
  const page = read('../app/pricing/page.jsx');
  assert.match(page, /href=\{inquiryHref\(plan\.id\)\}/);
  // 문의로 가는 요금제가 실제로 있어야 이 연결이 뜻이 있다
  assert.ok(PLANS.some((p) => p.href === 'contact'));
});

test('5. 첫 화면 요금 카드: 문의 단추에만 data-plan, 체험 단추에는 없음', () => {
  const home = read('../app/page.jsx');
  assert.match(home, /p\.href === 'contact' \? ` data-plan="\$\{p\.id\}"` : ''/);
});

test('6. 양식: 주소의 plan 과 data-plan 누르기를 읽고, 이미 고른 값은 주소로 덮지 않는다', () => {
  const form = read('../app/InquiryForm.jsx');
  assert.match(form, /get\('plan'\)/);
  assert.match(form, /closest\('a\[data-plan\]'\)/);
  assert.match(form, /p\.plan \? p :/);
  assert.match(form, /removeEventListener\('click', onClick\)/);
});
