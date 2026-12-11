// 로그인 화면 문구: 환경 변수 이름 같은 개발 표현을 화면에 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/login/page.jsx', import.meta.url), 'utf8');
const visible = src.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');

test('로그인 화면 안내에 환경 변수 이름이 없다', () => {
  assert.ok(!visible.includes('AUTH_ENFORCE'));
});

test('접근 제한 미적용 안내는 표준 문장이다', () => {
  assert.ok(visible.includes('접근 제한이 적용되지 않은 체험 환경입니다'));
});
