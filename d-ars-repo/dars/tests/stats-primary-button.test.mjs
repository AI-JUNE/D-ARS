import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../app/(portal)/stats/page.jsx', import.meta.url), 'utf8');

test('이용 통계 페이지 머리: 주 버튼은 리포트 다운로드 하나뿐이다', () => {
  const primaries = src.match(/className="btn primary"/g) || [];
  assert.equal(primaries.length, 1);
  // D24: 비활성 조건은 canDownload(고른 기간 숫자가 다 왔고 + 서비스 이력이 있음)
  assert.match(src, /const canDownload = gate\.ok && services\.length > 0;/);
  assert.match(src, /className="btn primary"[^>]*disabled=\{!canDownload\}[^>]*onClick=\{downloadReport\}/);
});

test('이용 통계 페이지 머리: XLSX 다운로드는 보조 버튼이다', () => {
  assert.match(src, /className="btn" disabled=\{!canDownload\} onClick=\{downloadXlsx\}/);
});
