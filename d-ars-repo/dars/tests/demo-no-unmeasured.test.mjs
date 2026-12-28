// D26: 체험 화면(/demo)이 재지 않은 대기 시간을 보이지 않는다.
// 종전 상담사 연결 화면의 「예상 대기 약 40초」는 고정 글자였고 시연용 표시도 없었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stripSourceComments as stripComments } from '../lib/sourceLint.js';

const dir = new URL('../app/demo/', import.meta.url);
// 다시 봄(12-29): 하위 폴더(사용법 app/demo/guide/page.jsx 등)도 체험 화면이라 함께 훑는다.
function walk(rel = '') {
  const out = [];
  for (const e of readdirSync(new URL(rel, dir), { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...walk(`${rel}${e.name}/`));
    else if (/\.(jsx?|mjs)$/.test(e.name)) out.push(`${rel}${e.name}`);
  }
  return out;
}
const files = walk();
const read = (f) => readFileSync(new URL(f, dir), 'utf8');
// 주석은 화면에 나가지 않으므로 뺀다(JSX 주석 {/* */} 포함, 단일 출처 lib/sourceLint.js).

const TIME_RE = /\d[\d,.]*\s*(초|분|시간)(?![가-힣])|약\s*\d/;
const RATIO_RE = /\d[\d,.]*\s*%|\}\s*%/;

test('1. 상담사 연결 화면에 고정 대기 시간이 없고, 도입 시 값이 들어간다고 적는다', () => {
  const page = stripComments(read('page.jsx'));
  assert.doesNotMatch(page, /약 40초/);
  assert.match(page, /<span>예상 대기<\/span><b>도입 시 상담 시스템 값 표시<\/b>/);
});

test('2. 체험 화면 어디에도 시간 수치가 없다(주석 제외, 하위 폴더 포함)', () => {
  assert.ok(files.includes('page.jsx'));
  assert.ok(files.includes('guide/page.jsx'), '사용법 화면도 훑어야 함');
  for (const f of files) {
    const m = stripComments(read(f)).match(TIME_RE);
    assert.equal(m, null, `${f}: 「${m && m[0]}」`);
  }
});

test('3. 비율 수치는 「시연용」이라고 밝힌 칸(DemoStats 머리글)에만', () => {
  const withRatio = [];
  for (const f of files) {
    const src = stripComments(read(f));
    // 화면 모양 값(style 의 %, `${t * 100}%`)은 수치가 아니라 뺀다.
    const text = src.replace(/`[^`]*`/g, '').replace(/style=\{\{[^}]*\}\}/g, '');
    if (RATIO_RE.test(text)) withRatio.push(f);
  }
  assert.deepEqual(withRatio, ['DemoStats.jsx']);
  const stats = stripComments(read('DemoStats.jsx'));
  // 칸의 첫 문단이 시연용 수치라고 밝힌다(머리글 바로 아래, 비율보다 먼저 나옴).
  const intro = stats.indexOf('시연용으로 만든 수치입니다');
  assert.ok(intro > 0 && intro < stats.indexOf('<div className="vs-top">'));
});

test('4. 시험 규칙이 잡아야 할 것을 잡는다', () => {
  assert.match('예상 대기 약 40초', TIME_RE);
  assert.match('평균 3분', TIME_RE);
  assert.match('완료율 87%', RATIO_RE);
  assert.doesNotMatch('도입 시 상담 시스템 값 표시', TIME_RE);
  assert.doesNotMatch('초기 화면', TIME_RE);
});
