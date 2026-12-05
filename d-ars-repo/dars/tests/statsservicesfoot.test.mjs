import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { servicesTotal, readServices } from '../lib/services.js';

const src = readFileSync(new URL('../app/(portal)/stats/page.jsx', import.meta.url), 'utf8');

test('통계 화면: 서비스별 상세 표에 합계 행과 빈 상태가 있다', () => {
  assert.match(src, /servicesTotal\(services\)/);
  assert.match(src, /aria-label="서비스별 상세 통계"[\s\S]*<tfoot>[\s\S]*합계/);
  assert.match(src, /조회 기간에 기록된 서비스 이력이 없습니다/);
});

test('합계 행 값: 정규화된 응답의 합과 같고 잘못된 입력은 0', () => {
  const rows = readServices([{ name: 'A', sent: 5, done: 3, drop: 1 }, { name: 'B', sent: '4', done: 4 }, { sent: 9 }]);
  assert.deepEqual(servicesTotal(rows), { sent: 9, launch: 0, sms: 0, drop: 1, done: 7 });
  assert.deepEqual(servicesTotal(readServices(undefined)), { sent: 0, launch: 0, sms: 0, drop: 0, done: 0 });
});
