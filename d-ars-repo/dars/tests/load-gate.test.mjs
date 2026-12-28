// D24: 기간을 바꾼 조회가 실패하거나 아직 오지 않았으면 옛 숫자를 새 기간 이름으로 내려받거나 인쇄하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exportGate, latestGuard, GATE_REASONS } from '../lib/loadGate.js';

test('1. 고른 기간의 숫자가 다 왔으면 내보낼 수 있다(정상 0건도)', () => {
  assert.deepEqual(exportGate({ want: '7d', loadedFor: '7d', loading: false, error: null }), { ok: true, reason: '' });
  assert.equal(exportGate({ want: 'all', loadedFor: 'all', loading: false, error: '' }).ok, true);
});

test('2. 조회 중, 실패, 기간 어긋남은 막고 까닭을 준다', () => {
  assert.deepEqual(exportGate({ want: '7d', loadedFor: '7d', loading: true }), { ok: false, reason: GATE_REASONS.loading });
  assert.deepEqual(exportGate({ want: '7d', loadedFor: 'all', loading: false, error: '서버 오류' }), { ok: false, reason: GATE_REASONS.error });
  // 실패했어도 같은 기간 숫자가 남아 있을 수 있으나(다시 시도 실패), 실패를 알리지 않고 내보내지 않는다.
  assert.equal(exportGate({ want: '7d', loadedFor: '7d', loading: false, error: '끊김' }).ok, false);
  assert.deepEqual(exportGate({ want: '7d', loadedFor: 'all', loading: false, error: null }), { ok: false, reason: GATE_REASONS.stale });
  assert.equal(exportGate({ want: '7d', loadedFor: null, loading: false }).ok, false);
  assert.equal(exportGate().ok, false);
  assert.equal(exportGate({}).ok, false);
  for (const r of Object.values(GATE_REASONS)) assert.ok(r.length > 10);
});

test('3. 늦게 온 옛 답은 버린다(번호표)', async () => {
  const g = latestGuard();
  const seen = [];
  const fake = (range, ms) => new Promise((r) => setTimeout(() => r(range), ms));
  const load = async (range, ms) => {
    const id = g.next();
    const data = await fake(range, ms);
    if (g.isLatest(id)) seen.push(data);
  };
  await Promise.all([load('all', 30), load('7d', 5)]); // 전체(느림) → 7일(빠름) 순으로 눌렀다
  assert.deepEqual(seen, ['7d']);
  const g2 = latestGuard();
  const a = g2.next();
  assert.equal(g2.isLatest(a), true);
  g2.next();
  assert.equal(g2.isLatest(a), false);
});

const src = (p) => readFileSync(new URL(`../app/(portal)/${p}/page.jsx`, import.meta.url), 'utf8');

test('4. 운영 리포트: 인쇄 단추를 막고, 까닭을 인쇄 영역 안에 둔다', () => {
  const t = src('report');
  assert.match(t, /exportGate\(\{ want: range, loadedFor, loading, error: err \}\)/);
  assert.match(t, /if \(!seq\.current\.isLatest\(id\)\) return;/);
  assert.match(t, /setLoadedFor\(range\)/);
  assert.match(t, /disabled=\{!gate\.ok\}/);
  assert.match(t, /if \(gate\.ok\) window\.print\(\)/);
  // 까닭은 noprint 가 아닌 .report 카드 안(브라우저 메뉴로 인쇄해도 종이에 보임)
  const card = t.slice(t.indexOf('<div className="report card">'));
  assert.match(card, /\{!gate\.ok && <div className="rp-meta" id="rp-gate"/);
  assert.ok(t.indexOf('id="rp-gate"') > t.indexOf('<div className="report card">'));
});

test('5. 이용 통계: CSV·XLSX 내려받기를 막고 까닭을 보인다', () => {
  const t = src('stats');
  assert.match(t, /exportGate\(\{ want: range, loadedFor, loading, error: err \}\)/);
  assert.match(t, /if \(!seq\.current\.isLatest\(id\)\) return;/);
  assert.match(t, /const canDownload = gate\.ok && services\.length > 0;/);
  assert.equal((t.match(/disabled=\{!canDownload\}/g) || []).length, 2);
  assert.equal((t.match(/if \(!gate\.ok\) return;/g) || []).length, 2); // downloadReport, downloadXlsx
  assert.match(t, /\{!gate\.ok && <p className="d" id="st-gate" role="status"/);
});
