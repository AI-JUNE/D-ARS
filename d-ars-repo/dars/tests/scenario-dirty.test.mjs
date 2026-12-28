// tests/scenario-dirty.test.mjs — D16: 시나리오 편집 내용이 말없이 사라지지 않기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { snapshot, makeBase, isDirty, nextSelection, okToLeave, isLeavingClick, LEAVE_MESSAGE } from '../lib/scenarioDirty.js';

const A = { id: 'SC-1', name: '배송 문의', type: '인바운드', status: '운영', version: 3, nodes: [{ id: 1, type: 'VISUAL_LAUNCH', label: '시작' }] };
const B = { id: 'SC-2', name: '환불', type: '인바운드', status: '미운영', version: 1, nodes: [] };
const edited = (s) => ({ ...s, nodes: [...s.nodes, { id: 9, type: 'END', label: '종료' }] });
const PAGE = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');

test('1. 고친 것 판정: 노드·이름·상태가 바뀌면 고친 것, 그대로면 아님', () => {
  const base = makeBase(A);
  assert.equal(isDirty(A, base), false);
  assert.equal(isDirty(edited(A), base), true);
  assert.equal(isDirty({ ...A, name: '새 이름' }, base), true);
  assert.equal(isDirty({ ...A, status: '미운영' }, base), true);
  // 운영 시간 설정(노드 config)만 바꿔도 고친 것
  const hours = { ...A, nodes: [{ id: 1, type: 'HOURS_BRANCH', label: '운영 시간', config: { open: '09:00' } }] };
  assert.equal(isDirty({ ...hours, nodes: [{ ...hours.nodes[0], config: { open: '10:00' } }] }, makeBase(hours)), true);
  // 버전·수정자처럼 저장 때 서버가 바꾸는 칸은 비교하지 않는다
  assert.equal(isDirty({ ...A, version: 4, updated_by: 'x' }, base), false);
});

test('2. 빈 값: 선택 없음, 안내 행(-), 기준 없음, 다른 시나리오의 기준이면 고친 것 아님', () => {
  assert.equal(isDirty(null, makeBase(A)), false);
  assert.equal(isDirty({ id: '-', nodes: [{}] }, makeBase(A)), false);
  assert.equal(isDirty(edited(A), null), false);
  assert.equal(isDirty(edited(A), makeBase(B)), false);
  assert.equal(makeBase(null), null);
  assert.equal(snapshot(undefined), '');
  assert.equal(snapshot({ id: 'x' }), snapshot({ id: 'y', nodes: [] }));
});

test('3. 검색·기간으로 목록에서 빠져도 고친 것이 있으면 편집본을 그대로 둔다', () => {
  const cur = edited(A);
  assert.equal(nextSelection(cur, [B], { keep: true }), cur);
  assert.equal(nextSelection(cur, [], { keep: true }), cur);           // 검색 결과 0건
  assert.equal(nextSelection(cur, [], { keep: true, error: 'x' }), cur); // 목록 오류
  // 고친 것이 없으면 종전대로 첫 행
  assert.equal(nextSelection(A, [B], { keep: false }).id, 'SC-2');
  assert.equal(nextSelection(A, [], { keep: false }).id, '-');
  assert.equal(nextSelection(A, [], { keep: false, loading: true }), A);
  // 목록에 있으면 그대로
  assert.equal(nextSelection(cur, [A, B], { keep: false }), cur);
});

test('4. 묻기: 안 고쳤으면 묻지 않고, 고쳤으면 묻고 취소하면 그대로', () => {
  let asked = 0;
  assert.equal(okToLeave(false, () => { asked++; return false; }), true);
  assert.equal(asked, 0);
  assert.equal(okToLeave(true, (m) => { asked++; assert.equal(m, LEAVE_MESSAGE); return false; }), false);
  assert.equal(okToLeave(true, () => true), true);
  assert.equal(asked, 1);
  // 물을 수 없으면(창 없음, 오류) 버리지 않는다
  assert.equal(okToLeave(true, undefined), false);
  assert.equal(okToLeave(true, () => { throw new Error('x'); }), false);
});

test('5. 메뉴 링크 누르기만 가로챈다(새 창·수정 키·바깥 주소·# 이동은 제외)', () => {
  const here = 'https://dars.gowon.co.kr/scenarios?view=table';
  const link = (href, attrs = {}) => ({ tagName: 'A', getAttribute: (k) => (k === 'href' ? href : attrs[k] ?? null), hasAttribute: (k) => k in attrs, parentElement: null });
  const span = (parent) => ({ tagName: 'SPAN', parentElement: parent });
  const click = (target, extra = {}) => ({ target, button: 0, defaultPrevented: false, ...extra });
  assert.equal(isLeavingClick(click(link('/dashboard')), here), true);
  assert.equal(isLeavingClick(click(span(link('/ums'))), here), true);           // 링크 안 글자를 누름
  assert.equal(isLeavingClick(click(link('/scenarios?view=board')), here), false); // 같은 화면
  assert.equal(isLeavingClick(click(link('#top')), here), false);
  assert.equal(isLeavingClick(click(link('https://www.gowon.co.kr/')), here), false);
  assert.equal(isLeavingClick(click(link('/help', { target: '_blank' })), here), false);
  assert.equal(isLeavingClick(click(link('/a.csv', { download: '' })), here), false);
  assert.equal(isLeavingClick(click(link('/dashboard'), { ctrlKey: true }), here), false);
  assert.equal(isLeavingClick(click(link('/dashboard'), { button: 1 }), here), false);
  assert.equal(isLeavingClick(click({ tagName: 'BUTTON', parentElement: null }), here), false);
  assert.equal(isLeavingClick(null, here), false);
});

test('6. 화면: 자동 선택·열기·추가·나가기가 판정을 쓰고, 저장 성공만 기준을 새로 잡는다', () => {
  assert.match(PAGE, /nextSelection\(prev, L\.rows, \{ loading: L\.loading, error: L\.error, keep: dirtyRef\.current \}\)/);
  assert.match(PAGE, /s\.id !== cur\.id && !okToLeave\(dirty/);
  assert.match(PAGE, /const create = async \(\) => \{\r?\n\s+if \(!okToLeave\(dirty/);
  assert.match(PAGE, /addEventListener\('beforeunload'/);
  assert.match(PAGE, /document\.addEventListener\('click', onClick, true\)/);
  // 저장 실패는 기준을 바꾸지 않는다(return 이 setSavedTick 보다 앞)
  const save = PAGE.slice(PAGE.indexOf('const save = async'), PAGE.indexOf('const create = async'));
  assert.ok(save.indexOf("if (error) { setSaveErr(error); return; }") < save.indexOf('setSavedTick'));
  // 저장 직후 목록은 주소를 바꿔 캐시를 타지 않는다
  assert.match(save, /setFresh\(Date\.now\(\)\)/);
  assert.match(PAGE, /params: fresh \? \{ \.\.\.listParams, fresh \} : listParams/);
  // 목록 행과 비교하던 예전 판정은 없다(목록에서 빠지면 고친 것이 없는 것으로 보였다)
  assert.doesNotMatch(PAGE, /savedRow/);
  // 보드·표의 열기는 취소하면 빌더로 넘어가지 않는다
  assert.equal((PAGE.match(/if\(select\(s\)\)setView\('builder'\)/g) || []).length, 2);
});

test('7. 페이지 파일은 기본 내보내기 말고 다른 이름을 내보내지 않는다(빌드 깨짐 방지)', () => {
  assert.equal((PAGE.match(/^export (const|function|let|class) /gm) || []).length, 0);
});
