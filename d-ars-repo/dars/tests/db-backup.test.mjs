// tests/db-backup.test.mjs: 표를 파일로 내보내고 빈 DB 에 되살려 대조하는 도구(lib/dbBackup.js, scripts/db-backup.mjs)
// 가짜 DB(Node 에 든 SQLite, tests/fakeSqlite.mjs). 실제 DB 나 외부로는 아무것도 보내지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RESTORE_ORDER, coversAll, exportDump, readDump, restoreDump, verifyDump, statements, schemaFiles, sameDatabase,
} from '../lib/dbBackup.js';
import { run } from '../scripts/db-backup.mjs';
import { sqlite, fakeDb, readSql } from './fakeSqlite.mjs';

const NEEDS = { skip: sqlite ? false : '이 Node 에는 node:sqlite 가 없음' };
const FILES = ['schema.sql', 'audit.sql', 'partner.sql'];

async function withSchema() {
  const f = fakeDb();
  for (const file of FILES) for (const s of statements(readSql(file))) await f.query(s);
  return f;
}
async function seeded() {
  const f = await withSchema();
  const add = (sql, ...v) => f.db.prepare(sql).run(...v);
  add("insert into scenarios (id,name,type,status,version,nodes) values ('SC-1', ?, '인바운드', '운영', 3, ?)",
    '따옴표 \' " 와 줄\n바꿈', JSON.stringify([{ id: 1, type: 'SHOW_CARD', label: '<b>&amp; 서류 😀' }]));
  add("insert into docs (id,biz,name,req,sent,done,in_use) values ('D1','결제','거래 영수증',3,2,1,1)");
  add("insert into visual_sessions (id,phone,scenario,step,status) values ('VS-1','010-****-0000','SC-1',2,'완료')");
  add("insert into ums_log (id,phone,status) values (7,'010-****-0000','시험')");
  add("insert into multimodal_log (id,node,result,duration) values ('MM-1','SHOW_CARD','완료',0)");
  add("insert into daily_stats (day,inbound,multimodal,completed,dropped) values ('2027-01-02',10,3,2,1)");
  add("insert into audit_events (id,event,detail) values (3,'login', ?)", JSON.stringify({ a: 1 }));
  add("insert into partners (id,name) values ('P-1','가상 파트너')");
  add("insert into organizations (id,name,partner_id,acquired_via) values ('ORG-1','가상 고객사','P-1','partner')");
  add("insert into partner_attributions (id,org_id,partner_id,channel) values (5,'ORG-1','P-1','partner')");
  return f;
}
const dumpOf = async (f) => readDump(JSON.stringify(await exportDump(f.query)));

test('1. 다루는 표는 복구 확인 대상과 같고, 가리키는 표를 먼저 넣는다', () => {
  assert.equal(coversAll(), true);
  const all = FILES.flatMap((f) => statements(readSql(f)));
  for (const s of all) {
    const t = s.match(/^create table if not exists (\w+)/)?.[1];
    if (!t) continue;
    for (const [, parent] of s.matchAll(/references (\w+)/g)) assert.ok(RESTORE_ORDER.indexOf(parent) < RESTORE_ORDER.indexOf(t), `${parent} → ${t}`);
  }
});

test('2. 내보내서 빈 DB 에 되살리면 모든 표의 행 내용이 같다', NEEDS, async () => {
  const src = await seeded();
  const dump = await dumpOf(src);
  assert.deepEqual(Object.keys(dump.tables), [...RESTORE_ORDER]);
  assert.deepEqual([dump.missing, dump.unknown], [[], []]);
  const dst = fakeDb();
  const inserted = await restoreDump(dst.query, dump, { readSql });
  assert.ok(RESTORE_ORDER.every((t) => inserted[t] === 1));
  assert.ok((await verifyDump(dst.query, dump)).every((r) => r.ok && r.expected === 1 && r.actual === 1));
  assert.equal(dst.db.prepare('select name from scenarios').get().name, '따옴표 \' " 와 줄\n바꿈');
  assert.equal(dst.db.prepare('select phone from multimodal_log').get().phone, null);
  // 자동 번호 칸이 있는 표만 다음 번호를 맞춘다
  assert.equal(dst.log.filter((q) => /setval\(/.test(q)).length, 3);
});

test('3. 감사, 파트너 표가 없는 설치는 없는 표로 적고 그 표 만들기 파일은 쓰지 않는다', NEEDS, async () => {
  const src = fakeDb();
  for (const s of statements(readSql('schema.sql'))) await src.query(s);
  src.db.exec('create table extra_table (id int)');
  const dump = await dumpOf(src);
  assert.deepEqual(dump.missing, ['audit_events', 'partners', 'organizations', 'partner_attributions']);
  assert.deepEqual(dump.unknown, ['extra_table']);
  assert.deepEqual(schemaFiles(dump), ['schema.sql']);
});

test('4. 500행이 넘어도 빠지지 않는다', NEEDS, async () => {
  const src = await withSchema();
  const ins = src.db.prepare("insert into ums_log (id,status) values (?, '시험')");
  for (let i = 1; i <= 1201; i++) ins.run(i);
  const dump = await dumpOf(src);
  assert.equal(dump.tables.ums_log.rows.length, 1201);
  const dst = fakeDb();
  await restoreDump(dst.query, dump, { readSql });
  assert.ok((await verifyDump(dst.query, dump)).every((r) => r.ok));
});

test('5. 자료가 있는 DB 에는 표 만들기 문장도 보내지 않고 멈춘다', NEEDS, async () => {
  const src = await seeded();
  const dump = await dumpOf(src);
  src.log.length = 0;
  await assert.rejects(() => restoreDump(src.query, dump, { readSql }), /비어 있지 않습니다/);
  assert.ok(src.log.every((q) => /^select/.test(q)), src.log.find((q) => !/^select/.test(q)));
});

test('6. 칸이 다르면 한 행도 넣지 않고 멈춘다', NEEDS, async () => {
  const dump = await dumpOf(await seeded());
  dump.tables.docs.columns.push('new_col');
  const dst = fakeDb();
  await assert.rejects(() => restoreDump(dst.query, dump, { readSql }), /docs 표의 칸이 백업과 다릅니다/);
  assert.equal(dst.db.prepare('select count(*) as n from scenarios').get().n, 0);
});

test('7. 대조는 바뀐 값과 빠진 행, 없는 표를 잡는다', NEEDS, async () => {
  const dump = await dumpOf(await seeded());
  const dst = fakeDb();
  await restoreDump(dst.query, dump, { readSql });
  dst.db.exec("update scenarios set version = 4; delete from ums_log; drop table daily_stats");
  const bad = (await verifyDump(dst.query, dump)).filter((r) => !r.ok).map((r) => [r.table, r.actual]);
  assert.deepEqual(bad, [['scenarios', 1], ['ums_log', 0], ['daily_stats', null]]);
});

test('8. 파일 꼴이 다르거나 모르는 표, 이상한 이름이면 멈춘다', async () => {
  assert.throws(() => readDump('x'), /JSON/);
  assert.throws(() => readDump('{}'), /이 도구가 만든/);
  assert.throws(() => readDump(JSON.stringify({ format: 'dars-backup-v1', tables: { 'a"; drop table b': {} } })), /모르는 표/);
  assert.throws(() => readDump(JSON.stringify({ format: 'dars-backup-v1', tables: { docs: { columns: [], rows: [{}] } } })), /올바르지/);
});

test('9. 같은 데이터베이스 판정: 연결 풀 주소와 직접 주소는 같은 곳', () => {
  assert.equal(sameDatabase('postgres://u:1@ep-a.example.test/db', 'postgres://v:2@ep-a-pooler.example.test/db?sslmode=require'), true);
  assert.equal(sameDatabase('postgres://u:1@ep-a.example.test/db', 'postgres://u:1@ep-b.example.test/db'), false);
  assert.equal(sameDatabase('postgres://u:1@ep-a.example.test/db', undefined), false);
});

test('10. 명령: 저장소 안 파일, 빠진 환경 값, 있는 파일, 원본에 되살리기를 막고 접속 값을 화면에 내지 않는다', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dars-backup-'));
  const out = [];
  const connect = async () => { throw new Error('접속하면 안 된다'); };
  const go = (argv, env) => run(argv, env, { connect, log: (s) => out.push(s) });
  const url = 'postgres://user:not-a-real-pass@ep-a.example.test/db';
  try {
    assert.equal(await go([], {}), 2);
    assert.equal(await go(['drop', 'x'], {}), 2);
    assert.equal(await go(['export', fileURLToPath(new URL('../x.json', import.meta.url))], { DATABASE_URL: url }), 1);
    assert.equal(await go(['export', join(dir, 'a.json')], {}), 1);
    writeFileSync(join(dir, 'old.json'), 'keep');
    assert.equal(await go(['export', join(dir, 'old.json')], { DATABASE_URL: url }), 1);
    assert.equal(readFileSync(join(dir, 'old.json'), 'utf8'), 'keep');
    assert.equal(await go(['restore', join(dir, 'old.json')], { DATABASE_URL: url }), 1);
    assert.equal(await go(['restore', join(dir, 'old.json')], { DATABASE_URL: url, RESTORE_DATABASE_URL: url }), 1);
    const text = out.join('\n');
    assert.doesNotMatch(text, /접속하면 안 된다|not-a-real-pass|ep-a\.example/);
    assert.match(text, /저장소 밖[\s\S]*DATABASE_URL 이 필요[\s\S]*덮어쓰지[\s\S]*RESTORE_DATABASE_URL 이 필요[\s\S]*원본/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('11. 명령: 내보내기, 되살리기, 대조를 이어서 한다', NEEDS, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dars-backup-'));
  const src = await seeded();
  const dst = fakeDb();
  const env = { DATABASE_URL: 'postgres://u:p@ep-src.example.test/db', RESTORE_DATABASE_URL: 'postgres://u:p@ep-dst.example.test/db' };
  const connect = async (url) => (url === env.DATABASE_URL ? src.query : dst.query);
  const out = [];
  const file = join(dir, 'dars.json');
  try {
    assert.equal(await run(['export', file], env, { connect, log: (s) => out.push(s) }), 0);
    assert.ok(existsSync(file));
    assert.equal(await run(['restore', file], env, { connect, log: (s) => out.push(s) }), 0);
    assert.equal(await run(['verify', file], env, { connect, log: (s) => out.push(s) }), 0);
    dst.db.exec('delete from docs');
    assert.equal(await run(['verify', file], env, { connect, log: (s) => out.push(s) }), 1);
    assert.match(out.join('\n'), /docs: 백업 1행, DB 0행, 다름/);
    assert.doesNotMatch(out.join('\n'), /010-|ep-src|ep-dst/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
