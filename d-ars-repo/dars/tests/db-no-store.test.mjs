// tests/db-no-store.test.mjs — DB 를 붙인 상태의 흐름이 끊기던 것 두 가지를 고정(12-31)
//  1) 같은 조회문의 답을 Next.js 가 저장해 두고 다시 써서 고객 화면이 첫 단계에 머물렀다 → 조회는 늘 no-store
//  2) 코드가 읽는 표가 표 만들기 파일에 없어 /history, /stats 가 늘 503 이었다 → 읽는 표는 모두 db/*.sql 에 있어야 한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tablesInSql } from '../lib/backupCheck.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (d) => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : /\.jsx?$/.test(e.name) ? [d + '/' + e.name] : []));
const read = (p) => readFileSync(join(root, p), 'utf8');

test('DB 조회는 저장된 답을 다시 쓰지 않는다: 실제로 보내는 요청에 no-store 가 붙는다', async () => {
  const { neon } = await import('@neondatabase/serverless');
  const { DB_OPTIONS } = await import('../lib/db.js');
  const seen = []; const old = globalThis.fetch;
  globalThis.fetch = async (_url, init) => { seen.push(init); return new Response(JSON.stringify({ fields: [], rows: [], command: 'SELECT', rowCount: 0 }), { status: 200 }); };
  try { await neon('postgresql://u:p@example.test/db', DB_OPTIONS)`select 1`; } finally { globalThis.fetch = old; }
  assert.equal(seen.length, 1);
  assert.equal(seen[0].cache, 'no-store');
});

test('앱에서 DB 연결은 lib/db.js 한 곳에서만 만들고, 그 설정을 쓴다', () => {
  const makers = [...walk('app'), ...walk('lib')].filter((f) => /\bneon\(/.test(read(f)));
  assert.deepEqual(makers, ['lib/db.js']);
  assert.match(read('lib/db.js'), /neon\(process\.env\.DATABASE_URL, DB_OPTIONS\)/);
});

test('코드가 읽고 쓰는 표는 모두 db/*.sql 에 만드는 문장이 있다', () => {
  const made = new Set(readdirSync(join(root, 'db')).flatMap((f) => tablesInSql(read('db/' + f))));
  const used = new Map();
  for (const f of [...walk('app'), ...walk('lib')]) {
    for (const m of read(f).matchAll(/sql\(?\s*`([^`]*)`/g)) {
      for (const t of m[1].replace(/extract\([^)]*\)/g, '').matchAll(/\b(?:from|into|update|join)\s+([a-z_]+)\b/g)) if (!['set', 'select'].includes(t[1])) used.set(t[1], f);
    }
  }
  assert.ok(used.has('multimodal_log') && used.has('visual_sessions'));
  for (const [t, f] of used) assert.ok(made.has(t), `${f} 가 읽는 표 ${t} 를 만드는 문장이 없다`);
});

test('고객 화면: 보여 줄 카드가 없는 단계에서는 같은 말을 되풀이하지 않는다', () => {
  const src = read('app/visual/page.jsx');
  assert.match(src, /if \(NODE_STEP\[d\.node\] != null\) \{\s*setStep\(NODE_STEP\[d\.node\]\);\s*push\(/);
});

test('콜봇 신호: 경과 시간을 재서 남기고, 끝난 통화의 값은 바꾸지 않는다', () => {
  const src = read('app/api/cpaas/events/route.js');
  assert.match(src, /elapsed\s*= case when status in \('완료', '이탈'\) then elapsed else greatest\(elapsed, floor\(extract\(epoch from now\(\) - started_at\)\)::int\) end/);
});
