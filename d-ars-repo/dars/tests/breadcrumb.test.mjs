import test from 'node:test';
import assert from 'node:assert/strict';
import { breadcrumbItems } from '../lib/breadcrumb.js';

test('묶음이 있는 화면은 서비스, 묶음, 화면 순서다', () => {
  assert.deepEqual(breadcrumbItems('/stats', '이용 통계'), ['D-ARS', '운영', '이용 통계']);
  assert.deepEqual(breadcrumbItems('/scenarios', '시나리오 관리'), ['D-ARS', '콘텐츠', '시나리오 관리']);
  assert.deepEqual(breadcrumbItems('/admin/audit', '접근/감사 로그'), ['D-ARS', '관리', '접근/감사 로그']);
});

test('등록되지 않은 경로는 묶음 없이 화면만 잇는다', () => {
  assert.deepEqual(breadcrumbItems('/unknown', '임시'), ['D-ARS', '임시']);
});

test('제목이 없으면 서비스 이름만 남는다', () => {
  assert.deepEqual(breadcrumbItems('/unknown', ''), ['D-ARS']);
});

test('가운뎃점, 화살표, 줄표를 항목에 쓰지 않는다', () => {
  for (const p of ['/dashboard', '/ums', '/help', '/admin/audit']) {
    for (const it of breadcrumbItems(p, '제목')) assert.doesNotMatch(it, /[·→—]/);
  }
});
