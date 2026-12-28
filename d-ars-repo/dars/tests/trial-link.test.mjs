import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { PLANS } from '../lib/plans.js';

// 12-28: 관리 콘솔(/dashboard)은 운영에서 관리자만 열린다. 「무료로 체험」이 거기로 가서 손님이 막혔다.
test('무료로 체험은 누구나 열리는 데모 화면으로 간다', () => {
  const pilot = PLANS.find((p) => p.id === 'pilot');
  assert.equal(pilot.href, '/demo');
  assert.ok(existsSync(new URL('../app/demo/page.jsx', import.meta.url)));
  for (const p of PLANS) assert.doesNotMatch(p.href, /dashboard|login|admin/, p.id);
});
