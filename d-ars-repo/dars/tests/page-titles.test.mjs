// tests/page-titles.test.mjs — D44: 탭 제목에 「| D-ARS」가 두 번 붙거나 빠지지 않기
// 루트 레이아웃 템플릿이 '%s | D-ARS' 라 화면 제목에 접미를 또 적으면 두 번 붙는다(404 가 그랬다).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../app', import.meta.url));
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
const META_FILES = walk(APP).filter((p) => /[\\/](page|layout|not-found)\.jsx$/.test(p));

test('1. 루트 템플릿이 「%s | D-ARS」다(이 시험의 전제)', () => {
  assert.match(read('../app/layout.jsx'), /template: '%s \| D-ARS'/);
});

test('2. 404 제목은 접미 없이 적는다(템플릿이 한 번만 붙인다)', () => {
  const src = read('../app/not-found.jsx');
  assert.match(src, /export const metadata = \{ title: '페이지를 찾을 수 없습니다' \}/);
  assert.doesNotMatch(src, /title: '[^']*D-ARS'/);
});

test('3. 사용법 화면은 접미를 한 번 직접 적는다(체험 레이아웃이 템플릿을 끊는다)', () => {
  const src = read('../app/demo/guide/page.jsx');
  assert.match(src, /title: \{ absolute: '보이는 ARS 사용법 \| D-ARS' \}/);
});

test('4. 어느 화면도 템플릿이 붙는 글자 제목에 「D-ARS」 접미를 또 적지 않는다', () => {
  assert.ok(META_FILES.length > 5, '찾은 파일 수');
  const bad = [];
  for (const p of META_FILES) {
    const src = readFileSync(p, 'utf8');
    // absolute 는 템플릿을 거치지 않으므로 제외한다. 글자 제목(title: '…')만 본다.
    for (const m of src.matchAll(/(?<!absolute: )\btitle: '([^']*)'/g)) {
      if (/[|·]\s*D-ARS\s*$/.test(m[1])) bad.push(`${p}: ${m[1]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('5. 실패 경로: 접미를 또 적은 제목은 4 의 규칙이 잡는다', () => {
  const sample = "export const metadata = { title: '요금제 | D-ARS' };";
  const hits = [...sample.matchAll(/(?<!absolute: )\btitle: '([^']*)'/g)].filter((m) => /[|·]\s*D-ARS\s*$/.test(m[1]));
  assert.equal(hits.length, 1);
  const ok = "export const metadata = { title: { absolute: '요금제 | D-ARS' } };";
  assert.equal([...ok.matchAll(/(?<!absolute: )\btitle: '([^']*)'/g)].length, 0);
});

// 다시 봄(12-30): 4 는 겹침만 본다. 빠짐도 막는다. 글자 제목을 가진 레이아웃(체험 화면 같은) 밑에서는
// 루트 템플릿이 오지 않아(빌드된 demo/guide.html 이 그랬다) 아래 화면의 글자 제목에 「| D-ARS」가 빠진다.
// 그래서 그 밑 화면은 absolute 로 접미를 직접 적어야 한다.
const metaTitle = (src) => {
  const m = src.match(/export const metadata = \{\s*title:\s*(\{\s*absolute:\s*'([^']*)'|'([^']*)')/);
  if (!m) return null;
  return m[2] !== undefined ? { absolute: m[2] } : { plain: m[3] };
};
const subtreeIssue = (childSrc) => {
  const t = metaTitle(childSrc);
  if (!t) return null; // 제목이 없으면 레이아웃 제목을 물려받는다(체험 화면이 그렇다)
  if (t.plain !== undefined) return `글자 제목 「${t.plain}」에 접미가 붙지 않는다`;
  if (!/\| D-ARS$/.test(t.absolute)) return `absolute 제목 「${t.absolute}」에 「| D-ARS」가 없다`;
  return null;
};

test('6. 글자 제목 레이아웃 밑 화면은 「| D-ARS」를 직접 적는다(빠짐 막기)', () => {
  const plainLayouts = META_FILES
    .filter((p) => /[\\/]layout\.jsx$/.test(p) && join(p, '..') !== APP)
    .filter((p) => metaTitle(readFileSync(p, 'utf8'))?.plain !== undefined);
  assert.ok(plainLayouts.some((p) => /[\\/]demo[\\/]layout\.jsx$/.test(p)), '체험 레이아웃을 찾음(전제)');
  const bad = [];
  for (const L of plainLayouts) {
    const dir = join(L, '..');
    for (const p of META_FILES) {
      if (p === L || !p.startsWith(dir + sep)) continue;
      const issue = subtreeIssue(readFileSync(p, 'utf8'));
      if (issue) bad.push(`${p}: ${issue}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('7. 실패 경로: 6 의 규칙이 접미 빠진 제목을 잡고 바른 제목은 통과시킨다', () => {
  assert.match(subtreeIssue("export const metadata = { title: '보이는 ARS 사용법' };"), /접미가 붙지 않는다/);
  assert.match(subtreeIssue("export const metadata = { title: { absolute: '보이는 ARS 사용법' } };"), /없다/);
  assert.equal(subtreeIssue("export const metadata = { title: { absolute: '보이는 ARS 사용법 | D-ARS' } };"), null);
  assert.equal(subtreeIssue('export default function Page() {}'), null, '제목 없음은 레이아웃 제목을 물려받음');
  assert.deepEqual(metaTitle("export const metadata = {\n  title: '보이는 ARS 시연',\n};"), { plain: '보이는 ARS 시연' });
});
