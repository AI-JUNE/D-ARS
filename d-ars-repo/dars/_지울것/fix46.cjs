const fs=require('fs');const p='tests/contact-links.test.mjs';let s=fs.readFileSync(p,'utf8');
s=s.replace("const MAIL_LEGAL = '<a href={`mailto:${LEGAL_META.contactEmail}`}';","const MAIL_LEGAL = '<MailLink address={LEGAL_META.contactEmail}';");
s=s.replace("tail.includes('<a href={`mailto:${COMPANY.email}`}>'), '메일 링크는 그대로'","tail.includes('<MailLink address={COMPANY.email} />'), '메일 링크 부품'");
s=s.replace("assert.equal(bareUses('<a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>', 'COMPANY.email').length, 0);","assert.equal(bareUses('<MailLink address={COMPANY.email} />', 'COMPANY.email').length, 0);");
s+=`
// D46: 운영 앞단이 서버 글의 메일 주소를 바꿔 보내도 이어 붙일 글이 달라지지 않게, 서버 글에 메일 주소 꼴을 두지 않는다.
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const loadMail = async () => (await import('../app/MailLink.js')).default;

test('6. 메일 링크 부품: 서버 글에 메일 주소 꼴과 mailto 가 없고, 글자는 그대로 이어 읽힌다', async () => {
  const MailLink = await loadMail();
  const html = renderToStaticMarkup(h(MailLink, { address: COMPANY.email }));
  assert.ok(!/[^<>\s@]+@[^<>\s@]+\.[a-z]{2,}/i.test(html), '메일 주소 꼴 없음: ' + html);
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
`;
fs.writeFileSync(p,s);
