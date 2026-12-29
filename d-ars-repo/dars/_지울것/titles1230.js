// 빌드된 HTML 의 탭 제목을 모두 적는다(D44 다시 봄).
import fs from 'node:fs';
import path from 'node:path';
const root = '.next/server/app';
const walk = (d) => fs.readdirSync(d).flatMap((n) => {
  const p = path.join(d, n);
  return fs.statSync(p).isDirectory() ? walk(p) : [p];
});
for (const p of walk(root).filter((x) => x.endsWith('.html'))) {
  const m = fs.readFileSync(p, 'utf8').match(/<title>([^<]*)<\/title>/);
  console.log(p.replace(/\\/g, '/'), '=>', m ? m[1] : '(제목 없음)');
}
console.log('BUILD_ID 시각', fs.statSync('.next/BUILD_ID').mtime.toISOString());
