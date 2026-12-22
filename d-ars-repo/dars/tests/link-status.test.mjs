import test from 'node:test';
import assert from 'node:assert/strict';
import { linkStatus } from '../lib/linkStatus.js';

const h = (status) => ({ ok: true, deps: [{ name: 'cpaas', status: 'ok' }, { name: 'callbot', status }] });

test('설정 있음은 「설정됨」으로 적고 「정상」이라 단정하지 않는다', () => {
  const r = linkStatus(h('ok'));
  assert.equal(r.tone, 'ok');
  assert.ok(!r.label.includes('정상'));
});

test('설정 없음은 연동 안 됨과 샘플 데이터를 함께 알린다', () => {
  const r = linkStatus(h('not-configured'));
  assert.equal(r.tone, 'off');
  assert.match(r.label, /연동 안 됨/);
  assert.match(r.label, /샘플 데이터/);
});

test('오류와 성능 저하는 오류 표시', () => {
  assert.equal(linkStatus(h('error')).tone, 'bad');
  assert.equal(linkStatus(h('degraded')).tone, 'bad');
});

test('조회 전, 깨진 응답, 콜봇 항목 없음은 확인 중', () => {
  for (const v of [null, undefined, 'x', {}, { deps: 'x' }, { deps: [] }, { deps: [null, { name: 'cpaas', status: 'ok' }] }]) {
    assert.equal(linkStatus(v).tone, 'wait');
  }
  assert.equal(linkStatus(h('낯선값')).tone, 'wait');
});
