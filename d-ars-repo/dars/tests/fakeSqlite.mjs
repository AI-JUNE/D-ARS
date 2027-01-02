// tests/fakeSqlite.mjs: 시험용 가짜 DB(헬퍼, 시험 파일 아님). Node 에 든 SQLite 위에서 백업 도구가 보내는 조회를 흉내 낸다.
// 실제 db/*.sql 로 표를 만들어, 표나 칸이 늘면 시험도 따라간다. node:sqlite 가 없는 Node 에서는 sqlite 가 null 이다.
import { readFileSync } from 'node:fs';

export const sqlite = await import('node:sqlite').catch(() => null);

export const readSql = (name) => readFileSync(new URL('../db/' + name, import.meta.url), 'utf8');

// 표 만들기 파일의 Postgres 전용 표기를 SQLite 표기로 바꾼다. 실행하지 않을 문장은 null.
const toSqlite = (stmt) => (/^alter table/i.test(stmt) ? null : stmt
  .replace(/::jsonb/g, '')
  .replace(/default now\(\)/gi, 'default current_timestamp')
  .replace(/bigserial\s+primary key/gi, 'integer primary key autoincrement'));

export function fakeDb() {
  const db = new sqlite.DatabaseSync(':memory:');
  const log = [];
  const json = new Set(['nodes', 'detail']);
  const columns = (t) => db.prepare(`pragma table_info("${t}")`).all().map((c) => c.name);
  const name = (text) => text.match(/(?:from|into) "([a-z_]+)"/)[1];

  const query = async (text, params = []) => {
    log.push(text);
    if (/information_schema\.tables/.test(text)) {
      return db.prepare("select name as table_name from sqlite_master where type = 'table' and name not like 'sqlite_%'").all();
    }
    if (/like 'nextval\(%'/.test(text)) {
      const row = db.prepare('select sql from sqlite_master where name = ?').get(params[0]);
      return /autoincrement/i.test(row?.sql || '') ? [{ column_name: 'id' }] : [];
    }
    if (/information_schema\.columns/.test(text)) return columns(params[0]).map((column_name) => ({ column_name }));
    if (/^select count/.test(text)) return [{ n: db.prepare(`select count(*) as n from "${name(text)}"`).get().n }];
    if (/^select to_jsonb/.test(text)) {
      const t = name(text);
      const pairs = columns(t).map((c) => `'${c}', ${json.has(c) ? `json("${c}")` : `"${c}"`}`).join(', ');
      return db.prepare(`select json_object(${pairs}) as row from "${t}" order by rowid limit ? offset ?`).all(params[0], params[1]);
    }
    if (/jsonb_populate_recordset/.test(text)) {
      const t = name(text);
      const cols = columns(t);
      db.prepare(`insert into "${t}" (${cols.map((c) => `"${c}"`).join(', ')})
        select ${cols.map((c) => `json_extract(value, '$.${c}')`).join(', ')} from json_each(?)`).run(params[0]);
      return [];
    }
    if (/setval\(/.test(text)) return [];
    const s = toSqlite(text);
    if (s) db.exec(s);
    return [];
  };
  return { db, query, log };
}
