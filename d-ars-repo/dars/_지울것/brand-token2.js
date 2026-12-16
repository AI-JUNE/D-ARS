// DS 6단계: 남은 화면의 하드코딩 브랜드색을 토큰으로 바꾼다 (일회용)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  'app/(portal)/templates/page.jsx',
  'app/(portal)/launcher/page.jsx',
  'app/visual/page.jsx',
  'app/pricing/page.jsx',
  'app/legal/LegalDoc.jsx',
];
for (const f of files) {
  const p = path.join(root, f);
  let s = fs.readFileSync(p, 'utf8');
  const before = s;
  s = s.split('linear-gradient(135deg,#2563eb,#1d4ed8)').join('linear-gradient(135deg,var(--brand),var(--brand-d))');
  s = s.split("'#2563eb'").join("'var(--brand)'");
  s = s.split("'#1d4ed8'").join("'var(--brand-d)'");
  fs.writeFileSync(p, s, 'utf8');
  console.log(f, before === s ? '변경 없음' : '변경');
}
const css = path.join(root, 'app/globals.css');
let c = fs.readFileSync(css, 'utf8');
const key = 'linear-gradient(135deg,#2563eb,#3b82f6)';
const n = c.split(key).length - 1;
c = c.split(key).join('linear-gradient(135deg,var(--brand),var(--brand-d))');
fs.writeFileSync(css, c, 'utf8');
console.log('globals.css 아바타 그라데이션', n, '곳');
