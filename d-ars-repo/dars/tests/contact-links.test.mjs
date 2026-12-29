// tests/contact-links.test.mjs — D45: 손님에게 보이는 대표 전화와 문의 메일은 휴대폰에서 눌러 쓸 수 있어야 한다
// 문의 양식 아래 대표 전화, 요금 화면과 약관 화면의 문의 메일이 글자로만 있어 누를 수 없었다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPANY } from '../lib/inquiry.js';
import { LEGAL_META } from '../lib/legalContent.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const TEL = '<a href={`tel:${COMPANY.phone.replace(/-/g, \'\')}`}>{COMPANY.phone}</a>';
const MAIL_LEGAL = '<MailLink address={LEGAL_META.contactEmail}';

// 링크 밖에 글자로만 놓인 값을 찾는다: `{값}` 이 바로 앞의 `>` 없이 나오면 글자다.
// 앞이 `$`(링크 주소 안)나 `=`(부품에 넘기는 값)이면 뺀다.
const bareUses = (src, expr) => src.split('\n').filter((line) => {
  if (line.trim().startsWith('//') || line.trim().startsWith('{/*')) return false;
  const re = new RegExp(`\\{${expr.replace(/\./g, '\\.')}\\}`, 'g');
  return [...line.matchAll(re)].some((m) => !['>', '$', '='].includes(line[m.index - 1]));
});

test('1. 문의 양식 아래 「양식을 쓰기 어려우면」 줄의 대표 전화가 tel 링크다', () => {
  const src = read('../app/InquiryForm.jsx');
  const tail = src.slice(src.indexOf('양식을 쓰기 어려우면'));
  assert.ok(tail.includes(TEL), '대표 전화 링크');
  assert.ok(tail.includes('<MailLink address={COMPANY.email} />'), '메일 링크 부품');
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
  assert.equal(bareUses('<MailLink address={COMPANY.email} />', 'COMPANY.email').length, 0);
});

test('5. 링크가 가리키는 값: tel 은 숫자만, 메일 두 출처는 같은 주소', () => {
  assert.match(COMPANY.phone.replace(/-/g, ''), /^\d{9,12}$/);
  assert.equal(LEGAL_META.contactEmail, COMPANY.email);
  assert.match(COMPANY.email, /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/);
});

// D46: 운영 앞단이 서버 글의 메일 주소를 바꿔 보내도 이어 붙일 글이 달라지지 않게, 서버 글에 메일 주소 꼴을 두지 않는다.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const MAIL_SHAPE = /[^<>\s@]+@[^<>\s@]+\.[a-z]{2,}/i;
const loadMail =async () => (await import('../app/MailLink.js')).default;

test('6. 메일 링크 부품: 서버 글에 메일 주소 꼴과 mailto 가 없고, 글자는 그대로 이어 읽힌다', async () => {
  const MailLink = await loadMail();
  const html = renderToStaticMarkup(h(MailLink, { address: COMPANY.email }));
  assert.ok(!MAIL_SHAPE.test(html), '메일 주소 꼴 없음: ' + html);
  // 실패 경로: 검사 식이 실제 메일 꼴을 잡는다(이름이 s 로 끝나도)
  assert.ok(MAIL_SHAPE.test('ecs@gowon.co.kr') && MAIL_SHAPE.test('a@b.kr'), '검사 식이 메일 꼴을 잡음');
  assert.ok(!html.includes('mailto:'), 'mailto 없음');
  assert.equal(html.replace(/<[^>]+>/g, ''), COMPANY.email, '글자는 주소 그대로');
});

test('7. 메일 링크 부품: 스타일 전달, 골뱅이 없는 값에도 깨지지 않음, 소스에 링크 주소는 화면이 붙은 뒤 채움', async () => {
  const MailLink = await loadMail();
  assert.ok(renderToStaticMarkup(h(MailLink, { address: 'a@b.kr', style: { color: 'red' } })).includes('color:red'));
  assert.equal(renderToStaticMarkup(h(MailLink, { address: 'abc' })), '<a>abc</a>');
  const src = read('../app/MailLink.js');
  assert.ok(src.includes("'use client'") && src.includes('useEffect'));
});

test('8. 손님 화면 네 곳은 메일 주소를 글자나 mailto 로 직접 쓰지 않고 부품만 쓴다(랜딩 템플릿은 서버 글 그대로라 제외)', () => {
  for (const f of ['../app/InquiryForm.jsx', '../app/pricing/page.jsx', '../app/legal/LegalDoc.jsx']) {
    const src = read(f);
    assert.ok(src.includes("import MailLink"), f);
    assert.ok(!src.includes('mailto:'), f + ' 직접 mailto 없음');
  }
});
