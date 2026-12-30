// tests/cacheHeader.test.mjs: 로그인을 켠 설치본의 업무 자료 응답은 앞단에 저장되지 않는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cacheControl } from '../lib/cacheHeader.js';
import { jsonCached } from '../lib/db.js';
import { listResponse } from '../lib/paginate.js';

function withEnforce(value, fn) {
  const before = process.env.AUTH_ENFORCE;
  if (value === undefined) delete process.env.AUTH_ENFORCE;
  else process.env.AUTH_ENFORCE = value;
  try { return fn(); } finally {
    if (before === undefined) delete process.env.AUTH_ENFORCE;
    else process.env.AUTH_ENFORCE = before;
  }
}
const params = { limit: 10, offset: 0, meta: false };

test('체험 상태는 지금처럼 함께 저장할 수 있게 나간다', () => {
  withEnforce(undefined, () => {
    assert.equal(cacheControl(60), 'public, s-maxage=60, stale-while-revalidate=300');
    assert.equal(cacheControl(20, 100), 'public, s-maxage=20, stale-while-revalidate=100');
    assert.match(listResponse([], 0, params, 60).headers.get('Cache-Control'), /^public, s-maxage=60/);
  });
});

test('로그인을 켜면 목록과 단건 응답 모두 저장 금지', () => {
  withEnforce('1', () => {
    assert.equal(jsonCached({ a: 1 }, 30).headers.get('Cache-Control'), 'private, no-store');
    assert.equal(listResponse([{ id: 'VS-1' }], 1, params, 3).headers.get('Cache-Control'), 'private, no-store');
  });
});

test('앞단 저장 표시(s-maxage)를 직접 적는 곳이 남아 있지 않다', () => {
  for (const file of ['lib/db.js', 'lib/paginate.js', 'app/api/multimodal/route.js']) {
    const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /s-maxage=/, file);
    assert.match(src, /cacheControl\(/, file);
  }
});
