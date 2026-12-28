import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { csvCell, servicesCsv, servicesCsvName } from '../lib/statsCsv.js';

test('csvCell: 쉼표와 따옴표를 감싸고 수식 시작 문자를 무력화한다', () => {
  assert.equal(csvCell('가,나'), '"가,나"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(12), '12');
});

test('servicesCsv: 머리줄, 서비스 행, 합계 행과 완료율', () => {
  const csv = servicesCsv([
    { name: '배송 안내', sent: 8, launch: 6, sms: 2, drop: 1, done: 6 },
    { name: '예약', sent: 2, launch: 1, sms: 0, drop: 0, done: 1 },
  ]);
  const lines = csv.replace('﻿', '').trim().split('\r\n');
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(lines[0], '서비스,발송,화면 전환,문자 발송,이탈,완료,완료율(%)');
  assert.equal(lines[1], '배송 안내,8,6,2,1,6,75');
  assert.equal(lines[3], '합계,10,7,2,1,7,70');
});

test('servicesCsv: 빈 입력과 발송 0건은 0으로 나눈 값 없이 합계 0', () => {
  for (const x of [[], null, undefined]) {
    const lines = servicesCsv(x).replace('﻿', '').trim().split('\r\n');
    assert.equal(lines.length, 2);
    assert.equal(lines[1], '합계,0,0,0,0,0,0');
  }
});

test('servicesCsvName: 기간 키를 안전한 문자만 남기고 날짜를 붙인다', () => {
  assert.equal(servicesCsvName('30d', new Date('2026-12-05T01:00:00Z')), 'd-ars-service-stats-30d-2026-12-05.csv');
  assert.equal(servicesCsvName('../x', new Date('2026-12-05T01:00:00Z')), 'd-ars-service-stats-x-2026-12-05.csv');
  assert.equal(servicesCsvName(undefined, new Date('2026-12-05T01:00:00Z')), 'd-ars-service-stats-all-2026-12-05.csv');
});

test('통계 화면: 리포트 다운로드 단추는 이력이 없으면 비활성', () => {
  const src = readFileSync(new URL('../app/(portal)/stats/page.jsx', import.meta.url), 'utf8');
  // D24: canDownload 에 이력 있음(services.length > 0)이 들어 있고 단추가 그것으로 막힌다.
  assert.match(src, /const canDownload = [^;]*services\.length > 0;/);
  assert.match(src, /disabled=\{!canDownload\}[\s\S]*리포트 다운로드/);
});
