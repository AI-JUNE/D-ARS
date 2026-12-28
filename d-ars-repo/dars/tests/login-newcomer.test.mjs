// tests/login-newcomer.test.mjs — D18: 계정이 없는 처음 손님이 로그인 화면에서 막히지 않기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const PAGE = readFileSync(new URL('../app/login/page.jsx', import.meta.url), 'utf8');

test('1. 로그인 화면에 가입 없이 쓰는 체험 화면과 도입 문의 링크가 있다', () => {
  assert.match(PAGE, /계정이 없으면/);
  assert.match(PAGE, /<Link href="\/demo">체험 화면<\/Link>/);
  assert.match(PAGE, /<Link href="\/#lp-inquiry">도입 문의<\/Link>/);
  assert.match(PAGE, /<Link href="\/">서비스 홈으로 이동<\/Link>/);
});

test('2. 링크가 가리키는 곳이 실제로 있다(체험 화면, 첫 화면 문의 양식)', () => {
  assert.ok(existsSync(new URL('../app/demo/page.jsx', import.meta.url)));
  const form = readFileSync(new URL('../app/InquiryForm.jsx', import.meta.url), 'utf8');
  assert.match(form, /id="lp-inquiry"/);
  const home = readFileSync(new URL('../app/page.jsx', import.meta.url), 'utf8');
  assert.match(home, /<InquiryForm \/>/);
});

test('3. 관리 화면(/dashboard)으로 바로 보내는 링크를 처음 손님 안내에 두지 않는다', () => {
  const hint = PAGE.slice(PAGE.indexOf('계정이 없으면'), PAGE.indexOf('서비스 홈으로 이동'));
  assert.doesNotMatch(hint, /\/dashboard/);
});
