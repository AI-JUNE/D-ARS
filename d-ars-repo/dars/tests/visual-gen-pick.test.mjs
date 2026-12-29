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
  assert.match(src, /genFromServer\(\{ current: genRef\.current, server: d\.gen, lastServer: lastServerGen\.current, picked: pickedGen\.current \}\)/);
  assert.match(src, /onClick=\{\(\) => pickGen\(g\.k\)\}/);
  assert.match(src, /pickedGen\.current = true/);
  assert.doesNotMatch(src, /setGen\(\(cur\) => \(cur === d\.gen/, '종전처럼 조회마다 덮지 않음');
  assert.match(src, /lastServerGen\.current = GK\.includes\(g0\) \? g0 : null/);
});

// ── 다시 봄(12-29): 새로 고침하면 고른 값이 사라져 주소의 gen 으로 되돌아가던 것 ──
const { saveGenPick, loadGenPick, genPickKey, GEN_PICK_KEY_PREFIX } = await import('../lib/visualLive.js');
function memStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, m };
}
// 화면을 닫았다 다시 여는 것까지 흉내: 같은 저장소를 넘긴다.
function openScreen(store, token, urlGen) {
  let gen = GEN_KEYS.includes(urlGen) ? urlGen : 'senior';
  let last = GEN_KEYS.includes(urlGen) ? urlGen : null;
  let picked = false;
  const saved = loadGenPick(store, token);
  if (saved) { picked = true; gen = saved.gen; last = saved.lastServer; }
  return {
    poll(server) { const n = genFromServer({ current: gen, server, lastServer: last, picked }); last = n.lastServer; if (n.apply) gen = n.gen; return gen; },
    pick(k) { picked = true; gen = k; saveGenPick(store, token, k, last); return gen; },
    get gen() { return gen; },
  };
}

test('7. 재현: youth 통화에서 「어르신」을 고른 뒤 새로 고침해도 어르신, 조회가 이어져도 어르신', () => {
  const store = memStore();
  const a = openScreen(store, 'TOKEN-A', 'youth');
  a.poll('youth'); a.pick('senior');
  const b = openScreen(store, 'TOKEN-A', 'youth');          // 새로 고침
  assert.equal(b.gen, 'senior', '다시 열자마자');
  for (let i = 0; i < 3; i++) assert.equal(b.poll('youth'), 'senior');
});

test('8. 새로 고침 사이에 콜봇이 값을 바꿨으면 새 값으로 전환(고른 뒤 규칙 그대로)', () => {
  const store = memStore();
  const a = openScreen(store, 'TOKEN-B', 'youth');
  a.pick('senior');
  const b = openScreen(store, 'TOKEN-B', 'youth');
  assert.equal(b.poll('family'), 'family');
});

test('9. 다른 통화 주소, 고르지 않은 화면, 체험 화면(토큰 없음)에는 이어 쓰지 않음', () => {
  const store = memStore();
  openScreen(store, 'TOKEN-C', 'youth').pick('senior');
  assert.equal(openScreen(store, 'TOKEN-D', 'youth').gen, 'youth', '다른 통화');
  const fresh = memStore();
  assert.equal(openScreen(fresh, 'TOKEN-E', 'youth').gen, 'youth', '고른 적 없음');
  assert.equal(saveGenPick(store, '', 'senior', null), false);
  assert.equal(saveGenPick(store, null, 'senior', null), false);
  assert.equal(genPickKey(undefined), null);
  assert.equal(genPickKey('t'), `${GEN_PICK_KEY_PREFIX}t`);
});

test('10. 저장소가 없거나 막히거나 값이 망가져도 throw 하지 않고 종전처럼', () => {
  const blocked = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('QuotaExceeded'); } };
  assert.equal(saveGenPick(blocked, 'T', 'senior', 'youth'), false);
  assert.equal(loadGenPick(blocked, 'T'), null);
  assert.equal(saveGenPick(null, 'T', 'senior', null), false);
  assert.equal(loadGenPick(null, 'T'), null);
  assert.equal(saveGenPick(memStore(), 'T', 'adult', null), false, '모르는 세대는 남기지 않음');
  const s = memStore();
  for (const bad of ['{', '"senior"', '[]', '{"gen":"SENIOR"}', '{"gen":3}', 'null']) {
    s.m.set(`${GEN_PICK_KEY_PREFIX}T`, bad);
    assert.equal(loadGenPick(s, 'T'), null, bad);
  }
  s.m.set(`${GEN_PICK_KEY_PREFIX}T`, '{"gen":"family","lastServer":"zzz"}');
  assert.deepEqual(loadGenPick(s, 'T'), { gen: 'family', lastServer: null }, '모르는 서버 값은 없는 것으로');
  assert.ok(saveGenPick(s, 'T', 'youth', 'weird'));
  assert.deepEqual(loadGenPick(s, 'T'), { gen: 'youth', lastServer: null });
});

test('11. 소스: /visual 이 토큰이 있을 때만 남기고, 다시 열 때 읽어 고른 표시를 되살림', () => {
  const src = readFileSync(new URL('../app/visual/page.jsx', import.meta.url), 'utf8');
  assert.match(src, /if \(liveToken\.current\) saveGenPick\(tabStore\(\), liveToken\.current, k, lastServerGen\.current\)/);
  assert.match(src, /const savedPick = loadGenPick\(tabStore\(\), s\)/);
  assert.match(src, /if \(savedPick\) \{ pickedGen\.current = true; setGen\(savedPick\.gen\); lastServerGen\.current = savedPick\.lastServer; \}/);
  // 저장소 읽기는 토큰 확인(if (!s) return) 뒤에만
  assert.ok(src.indexOf('if (!s) return;') < src.indexOf('loadGenPick(tabStore(), s)'));
  assert.match(src, /try \{ return window\.sessionStorage; \} catch \{ return null; \}/);
});
