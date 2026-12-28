// tests/visual-gen-pick.test.mjs — D39: 손님이 고른 글자 크기(세대 톤)를 2.5초 뒤 되돌리지 않기
// 화면(/visual)의 폴링이 쓰는 판단을 순수 함수로 돌리고, 화면 소스가 그 함수를 쓰는지 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

await import('./aliasloader.mjs');
const { genFromServer, GEN_KEYS } = await import('../lib/visualLive.js');

// 화면 한 장을 흉내: 주소 gen → 폴링마다 서버 값 → 손님 단추.
function screen(urlGen) {
  let gen = GEN_KEYS.includes(urlGen) ? urlGen : 'senior';
  let last = GEN_KEYS.includes(urlGen) ? urlGen : null;
  let picked = false;
  return {
    poll(server) { const n = genFromServer({ current: gen, server, lastServer: last, picked }); last = n.lastServer; if (n.apply) gen = n.gen; return gen; },
    pick(k) { picked = true; gen = k; return gen; },
    get gen() { return gen; },
  };
}

test('1. 재현: 회선 세대 youth 인 통화에서 「어르신」을 누르면 다음 조회 뒤에도 어르신', () => {
  const s = screen('youth');
  assert.equal(s.poll('youth'), 'youth');
  s.pick('senior');
  for (let i = 0; i < 5; i++) assert.equal(s.poll('youth'), 'senior', `${i + 1}번째 조회`);
});

test('2. 고르기 전에는 서버 값을 따름(주소 gen 없음, 서버 값 있음)', () => {
  const s = screen(null);
  assert.equal(s.gen, 'senior');
  assert.equal(s.poll('youth'), 'youth');
  assert.equal(s.poll('family'), 'family', '고르기 전 통화 중 전환');
});

test('3. 고른 뒤라도 콜봇이 통화 중 새 값으로 바꾸면 전환, 그 뒤 다시 고르면 유지', () => {
  const s = screen('youth');
  s.pick('senior');
  assert.equal(s.poll('youth'), 'senior');
  assert.equal(s.poll('family'), 'family', '서버 값이 바뀜');
  assert.equal(s.poll('family'), 'family');
  s.pick('youth');
  assert.equal(s.poll('family'), 'youth');
});

test('4. 주소 gen 없이 손님이 첫 조회보다 먼저 고르면, 첫 서버 값은 새 값이라 따름(안전 쪽, 이후 유지)', () => {
  const s = screen(null);
  s.pick('family');
  assert.equal(s.poll('youth'), 'youth');
  s.pick('senior');
  assert.equal(s.poll('youth'), 'senior');
});

test('5. 서버 값이 없거나 모르는 값이면 아무것도 바꾸지 않음', () => {
  for (const bad of [undefined, null, '', 'adult', 'SENIOR', 3, {}]) {
    const r = genFromServer({ current: 'family', server: bad, lastServer: 'youth', picked: false });
    assert.deepEqual(r, { apply: false, gen: 'family', lastServer: 'youth' }, String(bad));
  }
  assert.deepEqual(genFromServer(), { apply: false, gen: undefined, lastServer: null });
  // 모르는 lastServer 는 없는 것으로
  assert.equal(genFromServer({ current: 'senior', server: 'youth', lastServer: 'zzz', picked: true }).gen, 'youth');
  // 같은 값이면 apply 없음
  assert.equal(genFromServer({ current: 'youth', server: 'youth', lastServer: null }).apply, false);
});

test('6. 소스: /visual 이 판단 함수를 쓰고, 단추가 고른 표시를 남기고, 서버 값으로 바로 덮지 않음', () => {
  const src = readFileSync(new URL('../app/visual/page.jsx', import.meta.url), 'utf8');
  assert.match(src, /genFromServer\(\{ current: genRef\.current, server: d\.gen, lastServer: lastServerGen, picked: pickedGen\.current \}\)/);
  assert.match(src, /onClick=\{\(\) => pickGen\(g\.k\)\}/);
  assert.match(src, /pickedGen\.current = true/);
  assert.doesNotMatch(src, /setGen\(\(cur\) => \(cur === d\.gen/, '종전처럼 조회마다 덮지 않음');
  assert.match(src, /let lastServerGen = GK\.includes\(g0\) \? g0 : null/);
});
