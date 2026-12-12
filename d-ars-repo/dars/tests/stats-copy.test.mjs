// 이용 통계 화면 문구: 비표준 용어 「내려받기」 대신 「다운로드」를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/(portal)/stats/page.jsx', import.meta.url), 'utf8');
const visible = src.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');

test('이용 통계 화면에 「내려받」이 없다', () => {
  assert.ok(!visible.includes('내려받'));
});

test('빈 상태 안내는 「다운로드할 서비스 이력」 문장이다', () => {
  assert.ok(visible.includes('조회 기간에 다운로드할 서비스 이력이 없습니다'));
});
