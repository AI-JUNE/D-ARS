// 직접 고른 기간(custom:시작일:종료일)이 주소, 요청, 조건 글에 같은 뜻으로 실리는지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { customKey, readCustomKey, rangeQuery, statsUrl, tailDays, parseRangeParams } from '../lib/statsRange.js';
import { isRangeKey, parseRangeKey, withRangeParam } from '../lib/rangeParam.js';
import { conditionText, conditionSlug } from '../lib/conditionSummary.js';

const KEY = 'custom:2026-12-01:2026-12-31';

test('직접 고른 기간: 날짜 순서를 바로잡고 없는 날짜는 받지 않는다', () => {
  assert.equal(customKey('2026-12-01', '2026-12-31'), KEY);
  assert.equal(customKey('2026-12-31', '2026-12-01'), KEY);
  assert.equal(customKey('2026-02-31', '2026-03-01'), null);
  assert.equal(customKey('', '2026-03-01'), null);
  assert.equal(readCustomKey('custom:2026-12-31:2026-12-01'), null);
  assert.equal(readCustomKey("custom:2026-12-01:2026-12-31' or 1=1"), null);
});

test('직접 고른 기간: 주소에 남고 요청에는 from, to 로 실린다', () => {
  assert.equal(isRangeKey(KEY), true);
  assert.equal(parseRangeKey(`?${withRangeParam('?q=a', KEY)}`), KEY);
  assert.deepEqual(rangeQuery(KEY), { from: '2026-12-01', to: '2026-12-31' });
  const url = statsUrl('/api/stats', KEY);
  assert.deepEqual(parseRangeParams(`http://local${url}`), { from: '2026-12-01', to: '2026-12-31', days: 0 });
});

test('직접 고른 기간: 자료가 없으면 다른 날짜의 자료를 대신 보이지 않는다', () => {
  const rows = [{ day: '2026-05-01' }, { day: '2026-05-02' }];
  assert.deepEqual(tailDays(rows, { from: '2026-12-01', to: '2026-12-31', days: 0 }), []);
});

test('직접 고른 기간: 내보내기 머리말과 파일명은 날짜로 적는다', () => {
  assert.equal(conditionText(`?range=${KEY}`), '기간: 2026-12-01 ~ 2026-12-31');
  assert.equal(conditionSlug(`?range=${KEY}`), '20261201-20261231');
});
