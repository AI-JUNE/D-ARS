import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deployNotice, nextVersion } from '../lib/deployNotice.js';

test('다음 버전 번호를 계산한다', () => {
  assert.equal(nextVersion(11), 12);
  assert.equal(nextVersion('3'), 4);
  assert.equal(nextVersion(0), 1);
});

test('버전이 숫자가 아니거나 음수, 소수면 안내를 만들지 않는다', () => {
  for (const v of [null, undefined, 'abc', -1, 1.5, NaN]) {
    assert.equal(deployNotice(v), null);
  }
});

test('안내 문구에 진행 중 통화와 신규 인입 기준 버전이 들어간다', () => {
  const d = deployNotice(11);
  assert.equal(d.label, 'v12');
  assert.match(d.text, /진행 중인 통화는 이전 버전으로 끝나고/);
  assert.match(d.text, /신규 인입부터 v12가 적용될 예정/);
});

test('측정하지 않은 단정 표현을 쓰지 않고 연동 필요를 밝힌다', () => {
  const d = deployNotice(1);
  assert.doesNotMatch(d.text + d.note, /무중단|즉시|1초|100%/);
  assert.match(d.note, /연동 후/);
});

test('시나리오 화면이 안내를 표시한다', () => {
  const src = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');
  assert.match(src, /deployNotice\(cur\.version\)/);
  assert.match(src, /from '@\/lib\/deployNotice'/);
});
