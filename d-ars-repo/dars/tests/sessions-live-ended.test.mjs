// D31: 실시간 세션 보드에서 끝난 통화가 「진행」으로 남지 않는다.
// 종전: 모두 끝나 서버가 0건을 주어도 셋 다 「진행」, 한 건씩 200통이 오고 끝나면 203줄.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyLive, needsResync, resyncDue, LIVE_CAP, RESYNC_MS } from '../lib/liveMerge.js';

const S = (id, extra = {}) => ({ id, step: 1, node: 'SHOW_CARD', elapsed: 5, scenario: '복지', phone: '010-****-1234', status: '진행', ...extra });

test('1. 모두 끝나 0건이면 빈 표, 일부만 남으면 그 줄만', () => {
  const prev = [S('A'), S('B'), S('C')];
  assert.deepEqual(applyLive(prev, []), []);
  const next = applyLive(prev, [S('B', { elapsed: 9 })]);
  assert.deepEqual(next.map((r) => r.id), ['B']);
  assert.equal(next[0].elapsed, 9);
});

test('2. 한 건씩 200통이 오고 끝나도 줄이 쌓이지 않음', () => {
  let rows = [S('X1'), S('X2'), S('X3')];
  rows = applyLive(rows, []); // 처음 셋이 끝남
  for (let i = 0; i < 200; i++) {
    rows = applyLive(rows, [S(`C${i}`)]); // 새 통화 하나
    assert.equal(rows.length, 1);
    rows = applyLive(rows, []); // 그 통화가 끝남
    assert.equal(rows.length, 0);
  }
});

test('3. 꽉 찬 스냅샷(20건)이면 지우지 않고 다시 부르라고 알림', () => {
  const snap = Array.from({ length: LIVE_CAP }, (_, i) => S(`L${i}`));
  const prev = [...snap, S('OLDER1'), S('OLDER2')]; // 더 보기로 불러온 더 오래된 진행 세션
  const next = applyLive(prev, snap);
  assert.equal(next.length, 22, '더 보기로 부른 줄 유지');
  assert.equal(needsResync(snap), true);
  assert.equal(needsResync(snap.slice(1)), false);
  assert.equal(needsResync(null), false);
});

test('4. 검색·정렬 중(insert=false)에도 끝난 줄은 빠지고 새 줄은 안 들어감', () => {
  const prev = [S('A', { scenario: '카드' }), S('B', { scenario: '카드' })];
  const next = applyLive(prev, [S('B', { scenario: '카드' }), S('NEW', { scenario: '대출' })], { insert: false });
  assert.deepEqual(next.map((r) => r.id), ['B']);
});

test('5. 깨진 응답(배열 아님, 번호 없는 줄, 겹친 번호)은 앞 목록 유지', () => {
  const prev = [S('A'), S('B')];
  for (const bad of [null, undefined, 'x', { rows: [] }, 42]) assert.equal(applyLive(prev, bad), prev, String(bad));
  assert.equal(applyLive(prev, [{ step: 1 }]).length, 2, '번호 없는 줄이 섞이면 지우지 않음');
  assert.equal(applyLive(prev, [S('A'), S('A')]).length, 2, '겹친 번호면 전부라고 믿지 않음');
  // 「진행」이 아닌 줄은 지우지 않음(이 보드는 진행 세션만 보이지만 다른 상태가 섞여도 사라지지 않게)
  assert.deepEqual(applyLive([S('Z', { status: '완료' }), S('A')], []).map((r) => r.id), ['Z']);
});

test('6. 다시 부르기 판정: 꽉 찼을 때만, 30초에 한 번, 더 보기로 첫 페이지를 넘겼으면 안 부름', () => {
  const t0 = 1_000_000;
  assert.equal(resyncDue({ full: false, now: t0 + RESYNC_MS, last: t0, loaded: 20, pageSize: 50 }), false);
  assert.equal(resyncDue({ full: true, now: t0 + RESYNC_MS - 1, last: t0, loaded: 20, pageSize: 50 }), false);
  assert.equal(resyncDue({ full: true, now: t0 + RESYNC_MS, last: t0, loaded: 50, pageSize: 50 }), true);
  assert.equal(resyncDue({ full: true, now: t0 + RESYNC_MS, last: t0, loaded: 51, pageSize: 50 }), false);
  assert.equal(resyncDue({ full: true, now: NaN, last: t0, loaded: 1, pageSize: 50 }), false);
  assert.equal(resyncDue(), false);
});

test('7. 화면: 폴링의 깨진 응답을 빈 목록으로 바꾸지 않고, 꽉 차면 목록을 다시 부름', () => {
  const src = readFileSync(new URL('../app/(portal)/sessions/page.jsx', import.meta.url), 'utf8');
  assert.match(src, /merge\(Array\.isArray\(data\) \? data : null\)/);
  assert.doesNotMatch(src, /merge\(asArray\(data\)\)/);
  assert.match(src, /resyncDue\(\{ full: needsResync\(snap\)/);
  assert.match(src, /reload\(\);/);
  const stream = readFileSync(new URL('../app/api/sessions/stream/route.js', import.meta.url), 'utf8');
  assert.match(stream, new RegExp(`limit ${LIVE_CAP}`), '스트림 상한과 LIVE_CAP 이 같아야 함');
});
