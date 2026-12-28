// tests/demo-menu-label.test.mjs — D33: 체험 메뉴 편집기에서 이름을 비워도 빈 메뉴 단추가 생기지 않게
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shownLabel, inputLabel, MENU_LABEL_MAX } from '../app/demo/menuLabels.js';
import { INDUSTRIES } from '../app/demo/industries.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('1. 고친 이름은 그대로 보이고, 앞뒤 빈칸·겹친 빈칸은 정리', () => {
  assert.equal(shownLabel('배송 조회', '주문 조회'), '배송 조회');
  assert.equal(shownLabel('  배송   조회 ', '주문 조회'), '배송 조회');
  assert.equal(shownLabel('가', '주문 조회'), '가');
});

test('2. 비우거나 빈칸·줄바꿈만 남기면 원래 이름', () => {
  for (const v of ['', ' ', '   ', '\t', '\n', ' 　 ']) {
    assert.equal(shownLabel(v, '주문 조회'), '주문 조회', JSON.stringify(v));
  }
});

test('3. 고친 적 없거나 이상한 값이면 원래 이름', () => {
  for (const v of [undefined, null, 0, 12, {}, [], true]) {
    assert.equal(shownLabel(v, '주문 조회'), '주문 조회', String(v));
  }
});

test('4. 상한 14자를 넘는 값은 보일 때 14자', () => {
  assert.equal(MENU_LABEL_MAX, 14);
  const long = '가'.repeat(20);
  assert.equal(shownLabel(long, 'x').length, 14);
  assert.equal(shownLabel('가'.repeat(14), 'x').length, 14);
});

test('5. 입력칸은 친 그대로(빈 값도), 고친 적 없으면 원래 이름', () => {
  assert.equal(inputLabel('', '주문 조회'), '');
  assert.equal(inputLabel('  ', '주문 조회'), '  ');
  assert.equal(inputLabel(undefined, '주문 조회'), '주문 조회');
});

test('6. 모든 업종의 모든 메뉴를 비워도 보일 이름이 비지 않음', () => {
  for (const ind of INDUSTRIES) {
    for (const [, label] of ind.menu) {
      assert.ok(label.trim().length > 0, `${ind.key} 원래 이름이 비지 않음`);
      assert.equal(shownLabel('', label), label);
    }
  }
});

test('7. 화면 연결: 휴대폰 메뉴는 shownLabel, 입력칸은 inputLabel 과 상한 상수', () => {
  const src = read('../app/demo/page.jsx');
  assert.match(src, /shownLabel\(labels\[`\$\{key\}-\$\{i\}`\], label\)/);
  assert.match(src, /value=\{inputLabel\(labels\[`\$\{key\}-\$\{i\}`\], original\)\}/);
  assert.match(src, /maxLength=\{MENU_LABEL_MAX\}/);
  assert.doesNotMatch(src, /\?\? label\]/, '예전 식(빈 값이 그대로 보임)이 남지 않음');
});
