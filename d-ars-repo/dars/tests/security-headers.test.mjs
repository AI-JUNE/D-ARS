// tests/security-headers.test.mjs: 모든 응답의 보안 머리(next.config.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import config from '../next.config.mjs';
import { LEAD_ENDPOINT } from '../lib/inquiry.js';

const entries = await config.headers();
const all = Object.fromEntries(entries.find((e) => e.source === '/:path*').headers.map((h) => [h.key, h.value]));
const csp = Object.fromEntries(all['Content-Security-Policy'].split('; ').map((d) => { const [k, ...v] = d.split(' '); return [k, v]; }));

test('nosniff, Referrer-Policy, frame-ancestors 를 모든 경로에 넣는다', () => {
  assert.equal(all['X-Content-Type-Options'], 'nosniff');
  assert.equal(all['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.deepEqual(csp['frame-ancestors'], ["'self'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'self'"]);
});

test('HSTS 는 넣지 않는다(결정 대기)', () => {
  const keys = entries.flatMap((e) => e.headers.map((h) => h.key.toLowerCase()));
  assert.equal(keys.includes('strict-transport-security'), false);
});

test('코드가 쓰는 바깥 주소(문의, 글꼴)를 허용하고 그 밖은 열지 않는다', () => {
  assert.ok(csp['connect-src'].includes(new URL(LEAD_ENDPOINT).origin));
  const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const font = new URL(css.match(/@import url\('([^']+)'\)/)[1]).origin;
  assert.ok(csp['style-src'].includes(font));
  assert.ok(csp['font-src'].includes(font));
  const hosts = Object.values(csp).flat().filter((v) => v.startsWith('http'));
  assert.deepEqual([...new Set(hosts)].sort(), [font, new URL(LEAD_ENDPOINT).origin].sort());
});

test('운영 빌드 값에는 unsafe-eval 과 ws: 가 없다', () => {
  assert.doesNotMatch(all['Content-Security-Policy'], /unsafe-eval|ws:|\*/);
});
