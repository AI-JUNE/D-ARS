/**
 * 가입 없이 여는 시연 화면(/demo)의 자료. 메뉴에 상담사 연결을 두지 않고(아래 단추 하나만), 주소는 가상이어야 한다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDUSTRIES } from '../app/demo/industries.js';
import { demoStats, split } from '../app/demo/stats.js';

test('시연: 업종 셋이 메뉴 여섯 개씩이고 메뉴 안에 사람 연결 항목이 없다', () => {
  assert.equal(INDUSTRIES.length, 3);
  for (const x of INDUSTRIES) {
    assert.equal(x.menu.length, 6, x.key);
    for (const [, label] of x.menu) assert.doesNotMatch(label, /상담사|간호사|담당자/, x.key);
  }
  const page = readFileSync(new URL('../app/demo/page.jsx', import.meta.url), 'utf8');
  assert.equal(page.match(/setScreen\('agent'\)/g)?.length, 1);
});

test('시연: 자료에 실제 도로명 주소와 전화번호를 두지 않는다', () => {
  const src = readFileSync(new URL('../app/demo/industries.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /세종대로|월드컵로|효원로/);
  assert.doesNotMatch(src, /0\d{1,2}-\d{3,4}-\d{4}|1[5-6]\d{2}-\d{4}/);
});

test('시연: 그림문자 대신 선 아이콘을 쓰고, 자료의 아이콘 이름이 모두 있다', () => {
  const icons = readFileSync(new URL('../app/demo/DemoIcon.jsx', import.meta.url), 'utf8');
  for (const x of INDUSTRIES) for (const n of [x.icon, ...x.menu.map(([i]) => i)]) assert.match(icons, new RegExp(`^  ${n}: <`, 'm'), n);
  for (const f of ['page.jsx', 'industries.js', 'DemoStats.jsx']) assert.doesNotMatch(readFileSync(new URL(`../app/demo/${f}`, import.meta.url), 'utf8'), /\p{Extended_Pictographic}/u, f);
});

test('시연 통계: 업종마다 메뉴별, 결과별, 날짜별 합이 전체와 같고 음수가 없다', () => {
  const add = (xs) => xs.reduce((a, x) => a + x, 0);
  for (const x of INDUSTRIES) {
    const s = demoStats(x.key);
    assert.equal(s.menus.length, x.menu.length);
    assert.equal(s.days.length, 14);
    for (const parts of [s.counts, s.menus.map((m) => m.total), s.days.map((d) => d.total)]) assert.equal(add(parts), s.total, x.key);
    for (const row of [...s.menus, ...s.days]) { assert.equal(add(row.counts), row.total); assert.ok(row.counts.every((c) => c >= 0)); }
  }
  assert.deepEqual(split(10, [1, 1, 1]), [4, 3, 3]);
});
