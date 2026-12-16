import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// DS 7단계 점검표: 화면마다 주 버튼은 1개 이하다.
const root = new URL('../app/(portal)/', import.meta.url);

function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...pages(p));
    else if (name === 'page.jsx') out.push(p);
  }
  return out;
}

const files = pages(fileURLToPath(root));

test('콘솔 화면을 찾는다', () => {
  assert.ok(files.length >= 8);
});

for (const f of files) {
  test(`주 버튼은 화면당 1개 이하: ${f.split(/[\\/]\(portal\)[\\/]/)[1]}`, () => {
    const src = readFileSync(f, 'utf8');
    const lines = src.split(/\r?\n/).filter((l) => !/^\s*(\/\/|\/\*|\*|\{\/\*)/.test(l));
    const hits = lines.join('\n').match(/className="btn primary[^"]*"/g) || [];
    assert.ok(hits.length <= 1, `주 버튼 ${hits.length}개`);
  });
}
