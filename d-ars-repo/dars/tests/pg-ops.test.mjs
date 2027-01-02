// tests/pg-ops.test.mjs: 보관 기간 정리와 백업 되살리기를 실제 PostgreSQL 엔진(PGlite)에서 확인한다. 자료는 모두 지어낸 값이다.
// 실행: PGLITE_DIR 을 주고 node --test --test-concurrency=1 tests/pg-ops.test.mjs (방법은 tests/pgliteDb.mjs)
// 운영 DB 나 Neon 에서의 리허설을 대신하지 않는다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SKIP, installation } from './pgliteDb.mjs';

const root = mkdtempSync(join(tmpdir(), 'dars-pgops-'));
after(() => rmSync(root, { recursive: true, force: true }));
const source = installation(root, 'source');
const target = installation(root, 'target');
const ok = (r) => assert.equal(r.status, 0, r.stderr || r.stdout);
const rows = async (db, q, p = []) => (await db.query(q, p)).rows;
const purge = (args = [], env = {}) => source.script('../scripts/retention-purge.mjs', args, env);

const OLD = "now() - interval '200 days'";
const NEW = "now() - interval '10 days'";
const personal = (db) => rows(db, `
  select 'session' as t, id, phone, call_id from visual_sessions
  union all select 'ums', doc, phone, null from ums_log
  union all select 'history', id, phone, null from multimodal_log order by 1, 2`);

test('보관 기간 정리: 미리보기는 그대로, 실행은 지난 것의 번호만 비운다', { skip: SKIP }, async () => {
  ok(source.script('../scripts/db-setup.mjs', ['--install']));
  await source.db(async (db) => {
    await db.exec(`
      insert into visual_sessions (id, call_id, phone, started_at) values ('VS-old', 'C-old', '010-****-0001', ${OLD}), ('VS-new', 'C-new', '010-****-0002', ${NEW});
      insert into ums_log (sent_at, phone, doc, status) values (${OLD}, '010-****-0001', 'old', '시험'), (${NEW}, '010-****-0002', 'new', '시험');
      insert into multimodal_log (id, ts, phone, result) values ('MM-old', ${OLD}, '010-****-0001', '완료'), ('MM-new', ${NEW}, '010-****-0002', '완료');`);
  });
  const before = await source.db(personal);

  const dry = purge();
  ok(dry);
  assert.doesNotMatch(dry.stdout + dry.stderr, /조회 실패/);
  assert.match(dry.stdout, /총 파기 대상 4건/);
  const blocked = purge(['--commit']); // RETENTION_ENABLE 없음
  ok(blocked);
  assert.deepEqual(await source.db(personal), before);

  const done = purge(['--commit'], { RETENTION_ENABLE: '1' });
  ok(done);
  assert.doesNotMatch(done.stdout + done.stderr, /실패/);
  const after_ = await source.db(personal);
  assert.equal(after_.length, before.length); // 행은 지우지 않는다
  for (const r of after_) {
    const old = /old/.test(r.id);
    assert.equal(r.phone === null, old, `${r.t} ${r.id} 번호`);
    if (r.t === 'session') assert.equal(r.call_id === null, old, `${r.id} 통화 식별자`);
  }
  assert.match(purge().stdout, /총 파기 대상 0건/);
});

test('보관 기간 정리: 조회가 실패하면 0건 성공으로 끝내지 않는다', { skip: SKIP }, async () => {
  const empty = installation(root, 'empty'); // 표가 없는 DB
  const r = empty.script('../scripts/retention-purge.mjs');
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout + r.stderr, /조회 실패/);
});

test('백업과 되살리기: 빈 DB 에 되살려 행까지 같고, 번호가 이어지고, 찬 DB 는 거절', { skip: SKIP }, async () => {
  await source.db(async (db) => {
    await db.exec(readFileSync(new URL('../db/partner.sql', import.meta.url), 'utf8'));
    await db.exec(`
      insert into scenarios (id, name, status, nodes, updated_by) values ('SC-BK', '백업 "시험" \\ 😀', '운영', '[{"id":1,"type":"END","label":"끝, {중괄호} \\"따옴표\\""}]', '시험 담당');
      insert into docs (id, biz, name, in_use) values ('D-BK', '시험', '가상 서류', false);
      insert into daily_stats (day, inbound) values ('2027-01-01', 5);
      insert into audit_events (event, detail) values ('ADMIN_ACCESS', '{"n":1}');
      insert into partners (id, name) values ('P-001', '가상 파트너');
      insert into organizations (id, name, partner_id, acquired_via, contracted_at) values ('ORG-001', '가상 고객사', 'P-001', 'partner', '2026-03-01');
      insert into partner_attributions (org_id, partner_id, channel) values ('ORG-001', 'P-001', 'partner');`);
  });
  const file = join(root, 'backup.json');
  const restoreEnv = { DATABASE_URL: source.url, RESTORE_DATABASE_URL: target.url, PGLITE_DBS: target.env.PGLITE_DBS };

  const out = source.script('../scripts/db-backup.mjs', ['export', file]);
  ok(out);
  assert.doesNotMatch(out.stdout, /담지 않은 표/);
  const back = target.script('../scripts/db-backup.mjs', ['restore', file], restoreEnv);
  ok(back);
  assert.match(back.stdout, /대조 결과: 모두 같습니다/);
  assert.doesNotMatch(back.stdout, /다름|표 없음/);

  // 파일 대조와 따로, 두 DB 를 직접 읽어 맞춘다.
  const everything = async (db) => {
    const got = {};
    const names = await rows(db, "select table_name as t from information_schema.tables where table_schema = 'public' order by 1");
    for (const { t } of names) got[t] = (await rows(db, `select to_jsonb(r)::text as row from ${t} r order by 1`)).map((x) => x.row);
    return got;
  };
  const [was, is] = [await source.db(everything), await target.db(everything)];
  assert.equal(Object.keys(was).length, 10);
  assert.ok(Object.values(was).every((list) => list.length > 0));
  assert.deepEqual(is, was);

  const again = target.script('../scripts/db-backup.mjs', ['restore', file], restoreEnv);
  assert.equal(again.status, 1, again.stdout);
  assert.match(again.stdout, /비어 있지 않습니다/);

  // 되살린 DB 에서 첫 저장이 번호 겹침으로 실패하지 않는다.
  const [sent] = target.app([{ route: 'ums', method: 'POST', body: { phone: '010-****-0000', doc: '되살린 뒤' } }]).results;
  assert.equal(sent.status, 201);
  await target.db(async (db) => {
    const ids = (await rows(db, 'select id from ums_log order by id')).map((r) => Number(r.id));
    assert.equal(new Set(ids).size, 3);
    await db.query("insert into audit_events (event) values ('WRITE_OK')");
    await db.query("insert into partner_attributions (org_id, channel) values ('ORG-001', 'direct')");
  });

  writeFileSync(file + '.changed', readFileSync(file, 'utf8').replace('가상 서류', '바뀐 서류'));
  const diff = source.script('../scripts/db-backup.mjs', ['verify', file + '.changed'],
    { DATABASE_URL: '', RESTORE_DATABASE_URL: source.url });
  assert.equal(diff.status, 1, diff.stdout);
  assert.match(diff.stdout, /docs: .*다름/);
});
