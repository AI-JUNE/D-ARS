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

import { safeNext } from '../lib/safeNext.js';

test('4. 로그인 뒤 돌아갈 주소: 사이트 안 경로는 그대로(검색어·조각 포함)', () => {
  assert.equal(safeNext('/scenarios'), '/scenarios');
  assert.equal(safeNext('/stats?from=2026-12-01&to=2026-12-28#top'), '/stats?from=2026-12-01&to=2026-12-28#top');
  assert.equal(safeNext('/'), '/');
});

test('5. 로그인 뒤 돌아갈 주소: 바깥 사이트·이상한 값은 기본 화면으로', () => {
  for (const bad of [
    '//evil.example', '//evil.example/login', '/\\evil.example', '/\\/evil.example',
    '/\t/evil.example', '/\n/evil.example', 'https://evil.example', 'javascript:alert(1)',
    'dashboard', '', null, undefined, 123, '/' + 'a'.repeat(2001),
  ]) {
    assert.equal(safeNext(bad), '/dashboard', String(bad));
  }
});

test('6. 로그인 화면이 돌아갈 주소를 safeNext 로만 고른다(startsWith 만 보던 예전 꼴 없음)', () => {
  assert.match(PAGE, /window\.location\.href = safeNext\(params\.get\('next'\)\)/);
  assert.doesNotMatch(PAGE, /next\.startsWith\('\/'\)/);
});

test('3. 관리 화면(/dashboard)으로 바로 보내는 링크를 처음 손님 안내에 두지 않는다', () => {
  const hint = PAGE.slice(PAGE.indexOf('계정이 없으면'), PAGE.indexOf('서비스 홈으로 이동'));
  assert.doesNotMatch(hint, /\/dashboard/);
});
