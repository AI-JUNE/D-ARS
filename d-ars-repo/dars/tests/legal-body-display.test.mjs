// tests/legal-body-display.test.mjs — 약관·방침 본문에 사내 표기(「⚠️ [승인 필요]」)를 손님 화면에 그리지 않기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { displayBody } from '../lib/legalDisplay.js';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '../lib/legalContent.js';

const ALL = [...PRIVACY_SECTIONS, ...TERMS_SECTIONS];

test('1. 화면에 그리는 본문에는 [승인 필요]·경고 이모지가 없다(두 문서 모든 조항)', () => {
  for (const s of ALL) {
    const out = displayBody(s.body);
    assert.equal(out.includes('[승인 필요]'), false, s.h);
    assert.equal(/⚠/u.test(out), false, s.h);
    assert.equal(/\p{Extended_Pictographic}/u.test(out), false, s.h);
    assert.ok(out.length > 0, `${s.h} 본문이 비었다`);
  }
});

test('2. 표기 뒤의 사실 문장은 남는다(결제 비활성, 보관 기간 미확정)', () => {
  const pay = TERMS_SECTIONS.find((s) => s.h.includes('제5조'));
  assert.match(displayBody(pay.body), /④ 유료 결제 기능은 정식 승인·검수 전까지 활성화되지 않습니다\./);
  const keep = PRIVACY_SECTIONS.find((s) => s.h.startsWith('4.'));
  assert.match(displayBody(keep.body), /지체 없이 파기합니다\. 다만 .+ 보관합니다\. 구체적 보관기간은/);
});

test('3. 표기가 없는 본문은 그대로, 빈 값·글이 아닌 값은 빈 글', () => {
  const plain = TERMS_SECTIONS.find((s) => s.h.includes('제1조')).body;
  assert.equal(displayBody(plain), plain);
  assert.equal(displayBody('가 ⚠ [승인 필요] 나'), '가 나');
  assert.equal(displayBody('[승인 필요]'), '');
  for (const bad of [undefined, null, 3, {}]) assert.equal(displayBody(bad), '');
});

test('4. 자료의 표식은 그대로 남아 공개 전 차단 검사가 계속 잡는다', () => {
  assert.ok(ALL.some((s) => s.body.includes('[승인 필요]')));
});

test('5. 화면(LegalDoc)이 본문을 displayBody 로만 그린다', () => {
  const src = readFileSync(new URL('../app/legal/LegalDoc.jsx', import.meta.url), 'utf8');
  assert.match(src, /\{displayBody\(s\.body\)\}/);
  assert.equal(/\{s\.body\}/.test(src), false, '거르지 않은 본문을 그리는 곳이 남아 있다');
});
