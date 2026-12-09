import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/(portal)/stats/page.jsx', import.meta.url), 'utf8');

test('이용 통계 페이지 머리: 주 버튼은 리포트 다운로드 하나뿐이다', () => {
  const primaries = src.match(/className="btn primary"/g) || [];
  assert.equal(primaries.length, 1);
  assert.match(src, /className="btn primary"[^>]*disabled=\{services\.length === 0\}[^>]*onClick=\{downloadReport\}/);
});

test('이용 통계 페이지 머리: XLSX 다운로드는 보조 버튼이다', () => {
  assert.match(src, /className="btn" disabled=\{services\.length === 0\} onClick=\{downloadXlsx\}/);
});
