// 접근 감사 로그 화면 문구: 이모지, 줄표, 가운뎃점, 사내 표기를 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/(portal)/admin/audit/page.jsx', import.meta.url), 'utf8');
// 주석 줄은 제외하고 화면에 나가는 줄만 본다.
const visible = src.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');

test('감사 로그 화면에 이모지와 사내 표기가 없다', () => {
  assert.ok(!/[\u{1F300}-\u{1FAFF}ℹ️]/u.test(visible));
  assert.ok(!visible.includes('[승인 필요]'));
});

test('감사 로그 화면에 줄표와 가운뎃점이 없다', () => {
  assert.ok(!visible.includes('—'));
  assert.ok(!visible.includes('·'));
});
