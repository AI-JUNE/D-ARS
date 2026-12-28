// tests/ums-test-honest.test.mjs — 처음 온 손님이 막히는 곳(12-28 밤 작업자가 더함)
// 발송 이력 화면의 단추는 문자를 보내지 않고 시험 기록만 남긴다. 「테스트 발송」이라 부르면
// 처음 쓰는 손님은 문자를 기다린다 → 이름과 결과 안내를 사실대로.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PAGE = readFileSync(new URL('../app/(portal)/ums/page.jsx', import.meta.url), 'utf8');

test('1. 단추 이름은 「시험 기록 추가」이고 「테스트 발송」 단추는 없다', () => {
  assert.match(PAGE, /onClick=\{test\} title=\{UMS_TEST_NOTE\}>시험 기록 추가<\/button>/);
  assert.doesNotMatch(PAGE, />테스트 발송</);
});

test('2. 성공하면 실제 문자는 보내지 않았다고 알리고, 실패하면 그 안내를 지우고 오류를 보인다', () => {
  assert.match(PAGE, /const UMS_TEST_DONE = '[^']*실제 문자는 보내지 않았습니다/);
  assert.match(PAGE, /const UMS_TEST_NOTE = '실제 문자는 보내지 않고/);
  assert.match(PAGE, /if \(error\) \{ setTestNote\(''\); setSendErr\(error\); return; \}/);
  assert.match(PAGE, /setTestNote\(UMS_TEST_DONE\)/);
  assert.match(PAGE, /\{testNote && <div role="status"/);
});

test('3. 페이지 파일은 기본 내보내기 말고 다른 이름을 내보내지 않는다(빌드 깨짐 방지)', () => {
  const named = PAGE.match(/^export (const|function|let|class) /gm) || [];
  assert.equal(named.length, 0);
});
