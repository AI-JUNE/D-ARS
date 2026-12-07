// 증감 표시와 정렬 방향 표시가 ▲, ▼ 문자 대신 선 아이콘을 쓰는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const strip = (s) => s.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const read = (p) => strip(readFileSync(new URL(p, import.meta.url), 'utf8'));

test('DirIcon 은 장식용 SVG 이고 위, 아래 경로가 다르다', () => {
  const src = read('../lib/DirIcon.jsx');
  assert.match(src, /<svg aria-hidden="true"/);
  assert.match(src, /dir === 'down'/);
});

for (const [name, path] of [
  ['대시보드 증감', '../app/(portal)/dashboard/page.jsx'],
  ['공통 KPI 카드 증감', '../lib/charts.jsx'],
  ['정렬 머리글', '../lib/SortTh.jsx'],
]) {
  test(`${name} 표시에 삼각형 문자가 없고 DirIcon 을 쓴다`, () => {
    const src = read(path);
    assert.equal(/[▲▼]/.test(src), false);
    assert.match(src, /DirIcon/);
  });
}

test('증감 방향은 스크린리더용 글자로도 전달된다', () => {
  assert.match(read('../lib/charts.jsx'), /sr-only[^>]*>\{deltaDir === 'down' \? '감소 ' : '증가 '\}/);
});
