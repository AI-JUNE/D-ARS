// lib/dbBackup.js: 표를 파일 내용으로 내보내고, 빈 DB 에 되살린 뒤 대조한다.
//
// 접속은 하지 않는다. 부르는 쪽(scripts/db-backup.mjs)이 query(글, 값목록) → 행 목록 함수를 넘긴다.
// 값은 DB 가 만든 JSON 글자(to_jsonb)를 그대로 담아 시각의 자릿수, 날짜, jsonb 가 바뀌지 않는다.
// 지우거나 덮어쓰는 문장은 없다. 되살리기는 비어 있는 DB 에만 하고, 조건이 하나라도 다르면 넣기 전에 멈춘다.
import { COVERED_TABLES, stripSqlComments } from './backupCheck.js';

export const BACKUP_FORMAT = 'dars-backup-v1';
const PAGE = 500;

// 되살리는 순서: 다른 표가 가리키는 표를 먼저 넣는다. 복구 확인 대상(COVERED_TABLES)과 같은 표들이다.
export const RESTORE_ORDER = Object.freeze([
  'scenarios', 'docs', 'visual_sessions', 'ums_log', 'multimodal_log', 'daily_stats', 'audit_events',
  'partners', 'organizations', 'partner_attributions',
]);

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (name) => {
  if (!IDENT.test(String(name))) throw new Error(`표나 칸 이름이 올바르지 않습니다: ${String(name).slice(0, 40)}`);
  return `"${name}"`;
};
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

async function publicTables(query) {
  const rows = await query("select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'", []);
  return rows.map((r) => r.table_name);
}

async function columnsOf(query, table) {
  const rows = await query("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1", [table]);
  return rows.map((r) => r.column_name).sort();
}

async function countOf(query, table) {
  const rows = await query(`select count(*)::int as n from ${ident(table)}`, []);
  return Number(rows[0]?.n);
}

async function rowsOf(query, table) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await query(`select to_jsonb(r)::text as row from ${ident(table)} r order by ctid limit $1 offset $2`, [PAGE, offset]);
    for (const p of page) out.push(p.row);
    if (page.length < PAGE) return out;
  }
}

// 내보내기. missing: 원본에 없는 표(감사, 파트너 표를 쓰지 않는 설치). unknown: 목록에 없어 담지 않은 표.
export async function exportDump(query, { now = new Date() } = {}) {
  const present = await publicTables(query);
  const tables = {};
  for (const t of RESTORE_ORDER.filter((n) => present.includes(n))) {
    tables[t] = { columns: await columnsOf(query, t), rows: await rowsOf(query, t) };
  }
  return {
    format: BACKUP_FORMAT,
    createdAt: new Date(now).toISOString(),
    tables,
    missing: RESTORE_ORDER.filter((n) => !present.includes(n)),
    unknown: present.filter((n) => !RESTORE_ORDER.includes(n)).sort(),
  };
}

// 파일 내용 확인. 꼴이 다르면 이유를 말하고 멈춘다.
export function readDump(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('백업 파일이 JSON 이 아닙니다.'); }
  if (!d || d.format !== BACKUP_FORMAT || !d.tables || typeof d.tables !== 'object') throw new Error('이 도구가 만든 백업 파일이 아닙니다.');
  for (const [name, t] of Object.entries(d.tables)) {
    if (!RESTORE_ORDER.includes(name)) throw new Error(`모르는 표가 들어 있습니다: ${name.slice(0, 40)}`);
    if (!Array.isArray(t?.columns) || !Array.isArray(t?.rows) || t.rows.some((r) => typeof r !== 'string')) {
      throw new Error(`${name} 표의 내용이 올바르지 않습니다.`);
    }
  }
  return d;
}

// 표 만들기 파일을 문장 단위로 나눈다(주석은 먼저 지운다).
export function statements(sqlText) {
  return stripSqlComments(sqlText).split(/;[ \t\r]*(?:\n|$)/).map((s) => s.trim()).filter(Boolean);
}

// 되살릴 곳에 필요한 표 만들기 파일. 감사, 파트너 표는 백업에 들어 있을 때만 만든다.
export function schemaFiles(dump) {
  const has = (...names) => names.some((n) => dump.tables[n]);
  return ['schema.sql', ...(has('audit_events') ? ['audit.sql'] : []), ...(has('partners', 'organizations', 'partner_attributions') ? ['partner.sql'] : [])];
}

// 비어 있지 않은 표 이름들.
async function filledTables(query) {
  const filled = [];
  for (const t of await publicTables(query)) if ((await countOf(query, t)) > 0) filled.push(t);
  return filled.sort();
}

// 빈 DB 에 되살린다. readSql(파일명) → 표 만들기 파일 내용.
export async function restoreDump(query, dump, { readSql }) {
  // 1) 자료가 있는 DB 는 표 만들기도 하기 전에 멈춘다(원본이나 운영을 잘못 고른 경우).
  const filled = await filledTables(query);
  if (filled.length) throw new Error(`되살릴 곳이 비어 있지 않습니다: ${filled.join(', ')}`);

  for (const file of schemaFiles(dump)) {
    for (const stmt of statements(readSql(file))) await query(stmt, []);
  }

  // 2) 넣기 전에 모든 표의 칸을 맞춰 본다. 칸이 다르면 값이 조용히 빠지므로 멈춘다.
  const names = RESTORE_ORDER.filter((t) => dump.tables[t]);
  for (const t of names) {
    const target = await columnsOf(query, t);
    if (!same(target, [...dump.tables[t].columns].sort())) {
      throw new Error(`${t} 표의 칸이 백업과 다릅니다. 백업을 만든 판의 표 만들기 파일로 되살리십시오.`);
    }
  }

  const inserted = {};
  for (const t of names) {
    const { rows } = dump.tables[t];
    for (let i = 0; i < rows.length; i += PAGE) {
      await query(
        `insert into ${ident(t)} select * from jsonb_populate_recordset(null::${ident(t)}, $1::jsonb)`,
        [`[${rows.slice(i, i + PAGE).join(',')}]`],
      );
    }
    inserted[t] = rows.length;
    await resetSequences(query, t);
  }
  return inserted;
}

// 자동 번호 칸은 넣은 값의 다음부터 이어지게 한다(안 하면 되살린 뒤 첫 저장이 번호 겹침으로 실패한다).
async function resetSequences(query, table) {
  const cols = await query(
    "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and column_default like 'nextval(%'",
    [table],
  );
  for (const { column_name: col } of cols) {
    await query(
      `select setval(pg_get_serial_sequence($1, $2), coalesce(max(${ident(col)}), 1), max(${ident(col)}) is not null) from ${ident(table)}`,
      [table, col],
    );
  }
}

// 백업 파일과 DB 를 행 내용까지 대조한다. 행 순서는 보지 않는다.
export async function verifyDump(query, dump) {
  const present = await publicTables(query);
  const report = [];
  for (const t of RESTORE_ORDER.filter((n) => dump.tables[n])) {
    const want = [...dump.tables[t].rows].sort();
    const got = present.includes(t) ? (await rowsOf(query, t)).sort() : null;
    report.push({ table: t, expected: want.length, actual: got ? got.length : null, ok: !!got && same(want, got) });
  }
  return report;
}

// 같은 데이터베이스를 가리키는지(연결 풀 주소와 직접 주소는 같은 곳이다).
export function sameDatabase(a, b) {
  const key = (v) => {
    try {
      const u = new URL(v);
      return `${u.hostname.toLowerCase().replace('-pooler.', '.')}:${u.port || '5432'}${u.pathname}`;
    } catch { return String(v); }
  };
  return !!a && !!b && key(a) === key(b);
}

// 이 도구가 다루는 표와 복구 확인 대상이 어긋나지 않았는지.
export const coversAll = () => same([...RESTORE_ORDER].sort(), [...COVERED_TABLES].sort());
