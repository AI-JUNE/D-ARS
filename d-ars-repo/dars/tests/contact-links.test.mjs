// tests/contact-links.test.mjs — D45: 손님에게 보이는 대표 전화와 문의 메일은 휴대폰에서 눌러 쓸 수 있어야 한다
// 문의 양식 아래 대표 전화, 요금 화면과 약관 화면의 문의 메일이 글자로만 있어 누를 수 없었다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPANY } from '../lib/inquiry.js';
import { LEGAL_META } from '../lib/legalContent.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const TEL = '<a href={`tel:${COMPANY.phone.replace(/-/g, \'\')}`}>{COMPANY.phone}</a>';
const MAIL_LEGAL = '<a href={`mailto:${LEGAL_META.contactEmail}`}';

// 링크 밖에 글자로만 놓인 값을 찾는다: `{값}` 이 바로 앞의 `>` 없이 나오면 글자다.
// 앞이 `$` 면 링크 주소(`mailto:${값}`) 안이라 뺀다.
const bareUses = (src, expr) => src.split('\n').filter((line) => {
  if (line.trim().startsWith('//') || line.trim().startsWith('{/*')) return false;
  const re = new RegExp(`\\{${expr.replace(/\./g, '\\.')}\\}`, 'g');
  return [...line.matchAll(re)].some((m) => !['>', '$'].includes(line[m.index - 1]));
});

test('1. 문의 양식 아래 「양식을 쓰기 어려우면」 줄의 대표 전화가 tel 링크다', () => {
  const src = read('../app/InquiryForm.jsx');
  const tail = src.slice(src.indexOf('양식을 쓰기 어려우면'));
  assert.ok(tail.includes(TEL), '대표 전화 링크');
  assert.ok(tail.includes('<a href={`mailto:${COMPANY.email}`}>'), '메일 링크는 그대로');
  // 실패 안내 상자의 링크도 그대로 남는다
  const box = src.slice(src.indexOf("state === 'rejected' || state === 'unknown'"), src.indexOf('<button type="submit"'));
  assert.ok(box.includes(TEL));
});

test('2. 요금 화면과 약관 화면의 문의 메일이 mailto 링크다', () => {
  for (const f of ['../app/pricing/page.jsx', '../app/legal/LegalDoc.jsx']) {
    const src = read(f);
    assert.ok(src.includes(`문의: ${MAIL_LEGAL}`), f);
  }
});

test('3. 손님 화면 어디에도 대표 전화나 문의 메일이 링크 밖 글자로만 남지 않는다', () => {
  for (const f of ['../app/InquiryForm.jsx', '../app/pricing/page.jsx', '../app/legal/LegalDoc.jsx']) {
    const src = read(f);
    assert.deepEqual(bareUses(src, 'COMPANY.phone'), [], `${f} 전화`);
    assert.deepEqual(bareUses(src, 'COMPANY.email'), [], `${f} 메일`);
    assert.deepEqual(bareUses(src, 'LEGAL_META.contactEmail'), [], `${f} 메일`);
  }
});

test('4. 실패 경로: 3 의 검사가 글자로만 놓인 번호를 잡고, 링크 안의 번호는 통과시킨다', () => {
  assert.equal(bareUses('또는 대표 전화 {COMPANY.phone} 로 문의', 'COMPANY.phone').length, 1);
  assert.equal(bareUses(`또는 ${TEL} 로`, 'COMPANY.phone').length, 0);
  assert.equal(bareUses('// 주석 {COMPANY.phone}', 'COMPANY.phone').length, 0);
  assert.equal(bareUses('문의: {LEGAL_META.contactEmail}', 'LEGAL_META.contactEmail').length, 1, '고치기 전 요금 화면 꼴');
  assert.equal(bareUses('<a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>', 'COMPANY.email').length, 0);
});

test('5. 링크가 가리키는 값: tel 은 숫자만, 메일 두 출처는 같은 주소', () => {
  assert.match(COMPANY.phone.replace(/-/g, ''), /^\d{9,12}$/);
  assert.equal(LEGAL_META.contactEmail, COMPANY.email);
  assert.match(COMPANY.email, /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/);
});
