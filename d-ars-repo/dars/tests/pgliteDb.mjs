// tests/pgliteDb.mjs: 실제 PostgreSQL 엔진(PGlite)을 앱의 DB 접속 층에 끼우는 시험 도우미(헬퍼, 시험 파일 아님)
//
// PGlite 는 저장소에 넣지 않고 package.json 에도 더하지 않는다. 환경 값 PGLITE_DIR 에
// `node_modules/@electric-sql/pglite` 를 둔 폴더를 주면 돌고, 없으면 pg-*.test.mjs 는 건너뛴다.
//
// 앱 코드는 바꿔 끼우지 않는다. Neon 드라이버가 보내는 HTTP 요청만 PGlite 가 받아 실행하고, 값은 DB 가 만든
// 글자 그대로 돌려줘 시각, 날짜, jsonb, 자동 번호의 해석이 운영과 같은 길(드라이버)을 지난다.
//
// 이 파일을 `node --import` 로 먼저 불러오면(PGLITE_DBS = { 호스트: 자료 폴더 }) scripts/*.mjs 도
// 같은 길로 돈다.
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { neonConfig } from '@neondatabase/serverless';

export const PGLITE_DIR = process.env.PGLITE_DIR || '';
export const SKIP = PGLITE_DIR ? false : 'PGLITE_DIR 이 없어 건너뜀(실제 PostgreSQL 시험)';

export async function openDb(dataDir) {
  const entry = join(PGLITE_DIR, 'node_modules', '@electric-sql', 'pglite', 'dist', 'index.js');
  const { PGlite } = await import(pathToFileURL(entry).href);
  const db = new PGlite(dataDir);
  await db.waitReady;
  await db.exec("set time zone 'UTC'"); // Neon 의 기본 시간대
  return db;
}

// 한 번 열어 일을 하고 닫는다. 앱 프로세스가 같은 자료 폴더를 열기 전에 반드시 닫혀야 한다.
export async function withDb(dataDir, run) {
  const db = await openDb(dataDir);
  try { return await run(db); } finally { await db.close(); }
}

const AS_IS = new Proxy({}, { get: () => (v) => v }); // 모든 형: 글자 그대로

const dirs = JSON.parse(process.env.PGLITE_DBS || 'null');
if (dirs) {
  const open = new Map();
  neonConfig.fetchFunction = async (_url, init) => {
    const host = new URL(init.headers['Neon-Connection-String']).hostname;
    if (!dirs[host]) throw new Error(`시험에 없는 DB: ${host}`);
    if (!open.has(host)) open.set(host, openDb(dirs[host]));
    const db = await open.get(host);
    const { query, params } = JSON.parse(init.body);
    try {
      const r = await db.query(query, params, { rowMode: 'array', parsers: AS_IS, serializers: AS_IS });
      return Response.json({ command: 'SELECT', rowCount: r.rows.length, rowAsArray: true, fields: r.fields, rows: r.rows });
    } catch (e) {
      return Response.json({ message: e.message, code: e.code }, { status: 400 });
    }
  };
  const close = async () => {
    const all = [...open.values()];
    open.clear();
    for (const p of all) await (await p).close();
  };
  process.once('beforeExit', close);
  const exit = process.exit.bind(process);
  process.exit = (code) => { close().finally(() => exit(code)); };
}

// 설치본 한 벌: 자료 폴더, 접속 주소, 서명 키. 앱과 스크립트는 따로 된 프로세스로 돌아 끝날 때마다 메모리가 사라진다.
export function installation(root, name) {
  const dir = join(root, name);
  const url = `postgres://u:p@db-${name}.invalid/dars`;
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP,
    PGLITE_DIR, PGLITE_DBS: JSON.stringify({ [`db-${name}.invalid`]: dir }),
    DATABASE_URL: url, CPAAS_SECRET: `test-only-install-${name}-link-key-000001`, CPAAS_PROVIDER: 'mock',
  };
  const preload = pathToFileURL(fileURLToPath(import.meta.url)).href;
  const script = (path, args = [], extra = {}) => spawnSync(process.execPath,
    ['--import', preload, fileURLToPath(new URL(path, import.meta.url)), ...args],
    { encoding: 'utf8', env: { ...env, ...extra }, timeout: 120000 });

  // 라우트를 차례로 부른다. calls: [{ route, method, url, body, id, headers }]
  const app = (calls, extra = {}) => {
    const r = script('./pgliteInstall.mjs', [JSON.stringify(calls)], extra);
    if (r.status !== 0) throw new Error(`앱 프로세스 실패(${r.status}): ${r.stderr.slice(-3000)}`);
    return { results: JSON.parse(r.stdout.trim().split('\n').at(-1)), log: r.stdout + r.stderr };
  };
  return { name, dir, url, env, script, app, db: (run) => withDb(dir, run) };
}
