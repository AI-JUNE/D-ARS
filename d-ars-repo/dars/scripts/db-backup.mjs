// scripts/db-backup.mjs: DB 표를 파일로 내보내고, 빈 DB 에 되살려 대조한다.
//
//   node scripts/db-backup.mjs export  <파일>   DATABASE_URL 의 표를 파일로 (읽기만)
//   node scripts/db-backup.mjs restore <파일>   RESTORE_DATABASE_URL (빈 DB) 에 표를 만들고 넣은 뒤 대조
//   node scripts/db-backup.mjs verify  <파일>   RESTORE_DATABASE_URL 의 내용과 파일 대조 (읽기만)
//
// 접속 값은 실행할 때 환경에서만 받고, 화면과 파일에 남기지 않는다.
// 파일에는 고객 자료가 들어가므로 저장소 밖에만 만들며, 있는 파일은 덮어쓰지 않는다.
// 내보내는 동안 저장이 일어나면 표끼리 어긋날 수 있으니 쓰기를 멈추고 받는다.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exportDump, readDump, restoreDump, verifyDump, sameDatabase } from '../lib/dbBackup.js';

const app = fileURLToPath(new URL('..', import.meta.url));

// 저장소 맨 위(.git 이 있는 곳). 못 찾으면 앱 폴더.
function repoRoot(from = app) {
  for (let d = resolve(from); ; d = dirname(d)) {
    if (existsSync(join(d, '.git'))) return d;
    if (dirname(d) === d) return resolve(from);
  }
}

const inside = (root, file) => {
  const r = relative(root, resolve(file));
  return r !== '' && !r.startsWith('..') && !isAbsolute(r);
};

const neonQuery = async (url) => {
  const { neon } = await import('@neondatabase/serverless');
  let sql;
  try { sql = neon(url); } catch { throw new Error('접속 주소의 꼴이 올바르지 않습니다.'); }
  return (text, params) => sql(text, params);
};

// 종료코드: 0 성공, 1 실패나 대조 불일치, 2 쓰는 법 오류.
export async function run(argv, env, { connect = neonQuery, log = console.log, root = repoRoot() } = {}) {
  const [cmd, file] = argv;
  if (!['export', 'restore', 'verify'].includes(cmd) || !file) {
    log('쓰는 법: node scripts/db-backup.mjs export|restore|verify <파일>');
    return 2;
  }
  try {
    if (inside(root, file)) throw new Error('백업 파일은 저장소 밖에 두십시오.');
    if (cmd === 'export') {
      if (!env.DATABASE_URL) throw new Error('DATABASE_URL 이 필요합니다.');
      if (existsSync(file)) throw new Error('같은 이름의 파일이 있습니다. 덮어쓰지 않습니다.');
      const dump = await exportDump(await connect(env.DATABASE_URL));
      writeFileSync(file, JSON.stringify(dump), { flag: 'wx', mode: 0o600 });
      for (const [t, v] of Object.entries(dump.tables)) log(`  ${t}: ${v.rows.length}행`);
      if (dump.missing.length) log(`  원본에 없는 표: ${dump.missing.join(', ')}`);
      if (dump.unknown.length) log(`  [주의] 담지 않은 표: ${dump.unknown.join(', ')}`);
      log('내보냈습니다.');
      return 0;
    }
    const target = env.RESTORE_DATABASE_URL;
    if (!target) throw new Error('RESTORE_DATABASE_URL 이 필요합니다(되살릴 빈 DB).');
    if (sameDatabase(target, env.DATABASE_URL)) throw new Error('RESTORE_DATABASE_URL 이 원본(DATABASE_URL)과 같습니다.');
    const dump = readDump(readFileSync(file, 'utf8'));
    const query = await connect(target);
    if (cmd === 'restore') {
      await restoreDump(query, dump, { readSql: (name) => readFileSync(join(app, 'db', name), 'utf8') });
    }
    const report = await verifyDump(query, dump);
    for (const r of report) log(`  ${r.table}: 백업 ${r.expected}행, DB ${r.actual === null ? '표 없음' : r.actual + '행'}, ${r.ok ? '같음' : '다름'}`);
    const bad = report.filter((r) => !r.ok).length;
    log(bad ? `대조 실패: 표 ${bad}개가 다릅니다.` : '대조 결과: 모두 같습니다.');
    return bad ? 1 : 0;
  } catch (e) {
    log(`실패: ${String(e?.message || e).slice(0, 200)}`);
    if (cmd === 'restore') log('  되살리는 중에 멈췄다면 그 DB 는 일부만 들어갔을 수 있습니다. 새 빈 DB 에서 다시 하십시오.');
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await run(process.argv.slice(2), {
    DATABASE_URL: process.env.DATABASE_URL,
    RESTORE_DATABASE_URL: process.env.RESTORE_DATABASE_URL,
  }));
}
