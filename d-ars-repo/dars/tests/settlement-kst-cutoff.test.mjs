// tests/settlement-kst-cutoff.test.mjs — D37: 1월 1일 새벽에 바꾼 협력사가 12월 정산을 가져가지 않기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attributionAsOf, attributionTime, buildSettlement } from '../lib/settlement.js';

const P1 = { id: 1, org_id: 'ORG-001', partner_id: 'P-001', channel: 'partner', created_at: '2026-11-01T00:00:00+09:00' };
const change = (created_at) => ({ id: 2, org_id: 'ORG-001', partner_id: 'P-002', channel: 'partner', created_at });

test('1. 재현 입력: 한국 1월 1일 05시에 P-002 로 바꿔도 12월 정산은 P-001', () => {
  const rows = [P1, change('2026-12-31T20:00:00Z')];   // = 한국 2027-01-01 05:00
  assert.equal(attributionAsOf(rows, '2026-12-31').partner_id, 'P-001');
  assert.equal(attributionAsOf(rows, '2027-01-31').partner_id, 'P-002', '1월 정산부터 P-002');
});

test('2. 경계: 한국 12월 31일 23:59 는 12월 귀속, 1월 1일 00:00 은 1월 귀속', () => {
  assert.equal(attributionAsOf([P1, change('2026-12-31T23:59:00+09:00')], '2026-12-31').partner_id, 'P-002');
  assert.equal(attributionAsOf([P1, change('2026-12-31T23:59:59.999+09:00')], '2026-12-31').partner_id, 'P-002');
  assert.equal(attributionAsOf([P1, change('2027-01-01T00:00:00+09:00')], '2026-12-31').partner_id, 'P-001');
  assert.equal(attributionAsOf([P1, change('2026-12-31T15:00:00Z')], '2026-12-31').partner_id, 'P-001', '= 한국 1월 1일 00:00');
  assert.equal(attributionAsOf([P1, change('2026-12-31T14:59:59Z')], '2026-12-31').partner_id, 'P-002', '= 한국 12월 31일 23:59:59');
});

test('3. 시각 꼴: Postgres(+00, 공백, 마이크로초), Date, 시간대 없는 시각·날짜만은 한국 시각', () => {
  const kst = Date.parse('2027-01-01T05:00:00+09:00');
  assert.equal(attributionTime('2026-12-31 20:00:00+00'), kst);
  assert.equal(attributionTime('2026-12-31 20:00:00.123456+00'), kst + 123);
  assert.equal(attributionTime('2026-12-31T20:00:00+0000'), kst);
  assert.equal(attributionTime(new Date(kst)), kst);
  assert.equal(attributionTime('2027-01-01 05:00:00'), kst, '시간대 없으면 한국 시각');
  assert.equal(attributionTime('2027-01-01'), Date.parse('2027-01-01T00:00:00+09:00'));
  for (const bad of ['garbage', '', null, undefined, 5, {}, '2026-02-31T00:00:00Z', '2026-13-01', new Date('x'), '2026-12-31T25:00:00Z']) {
    assert.ok(Number.isNaN(attributionTime(bad)), String(bad));
  }
});

test('4. 서버 시간대가 달라도 같다(시간대 없는 값도 한국 시각으로 읽음)', () => {
  const rows = [P1, change('2027-01-01 05:00:00')];
  const saved = process.env.TZ;
  try {
    for (const tz of ['UTC', 'Asia/Seoul', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      assert.equal(attributionAsOf(rows, '2026-12-31').partner_id, 'P-001', tz);
    }
  } finally { if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved; }
});

test('5. 정산 리포트 전체: 12월 정산의 줄이 P-001 아래, 금액 계산 그대로', () => {
  const r = buildSettlement({
    month: '2026-12',
    partners: [{ id: 'P-001', name: '갑 협력사', status: 'active' }, { id: 'P-002', name: '을 협력사', status: 'active' }],
    organizations: [{ id: 'ORG-001', name: '병 회사', contracted_at: '2026-11-01', status: 'active' }],
    attributions: [P1, change('2026-12-31T20:00:00Z')],
    usage: [{ org_id: 'ORG-001', month: '2026-12', sessions: 10, amount_krw: 100000 }],
    rates: { '*': 2000 },
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.partners.map((p) => p.partnerId), ['P-001'], 'P-002 에는 12월 줄이 없다');
  const line = r.partners[0].lines[0];
  assert.equal(line.orgId, 'ORG-001');
  assert.equal(line.basis.attributionId, 1);
  assert.equal(line.commissionKrw, 20000, '청구액 100,000원 × 20% = 20,000원');
});
