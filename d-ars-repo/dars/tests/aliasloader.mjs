// tests/aliasloader.mjs — 시험에서 라우트 파일을 그대로 불러오기 위한 경로 해석기(헬퍼, 시험 파일 아님)
// 라우트는 `@/lib/db` 처럼 별칭과 확장자 없는 경로를 쓴다. Node 는 이를 몰라서 지금까지 라우트를 직접 부르는 시험이 없었다.
import { register } from 'node:module';

const hooks = `
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = ${JSON.stringify(new URL('../', import.meta.url).href)};
const EXT = ['', '.js', '.mjs', '.jsx', '/index.js'];
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('@/')) {
    for (const e of EXT) {
      const url = new URL(specifier.slice(2) + e, ROOT);
      const p = fileURLToPath(url);
      if (existsSync(p) && !p.endsWith('/') && !p.endsWith('\\\\') && /\\.\\w+$/.test(p)) return next(url.href, context);
    }
  }
  return next(specifier, context);
}
`;
register('data:text/javascript,' + encodeURIComponent(hooks), import.meta.url);
