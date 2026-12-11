// 샘플 시나리오 노드 이름에 비표준 용어(상담원)가 없고 표준 용어(상담사 전환)를 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const demo = readFileSync(new URL('../lib/demo.js', import.meta.url), 'utf8');
const seed = readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8');

test('샘플 시나리오 노드 이름은 상담사 전환 표기를 쓴다', () => {
  assert.match(demo, /label:'상담사 전환\(미해결\)'/);
  assert.equal(/label:'상담원/.test(demo), false);
});

test('시드 SQL 의 노드 이름도 같은 표기다', () => {
  assert.match(seed, /"label":"상담사 전환\(미해결\)"/);
  assert.equal(/"label":"상담원/.test(seed), false);
});
