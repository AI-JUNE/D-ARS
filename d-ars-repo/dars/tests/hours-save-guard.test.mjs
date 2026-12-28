// D28: 운영 시각 칸이 비었는데 다른 시각으로 바꿔 저장하지 않는다.
// 종전: 평일 22:00~(종료 빈칸)이 sanitizeConfig 에서 22:00~다음 날 18:00 으로 저장돼 화요일 오후 2시가 업무시간,
// 점심 시작만 넣으면 점심시간이 말없이 사라졌다. 저장 앞단(화면)에서 막고, API(PUT, POST)도 400.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

delete process.env.DATABASE_URL;
delete process.env.AUTH_ENFORCE;
await import('./aliasloader.mjs');
const { hoursSaveIssues, sanitizeConfig, classify } = await import('../lib/hoursBranch.js');
const { scenarioSaveIssues, saveBlockMessage } = await import('../lib/scenarioSave.js');
const list = await import('../app/api/scenarios/route.js');
const one = await import('../app/api/scenarios/[id]/route.js');

const base = { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' };
const hb = (hours, extra = {}) => ({ id: 2, type: 'HOURS_BRANCH', label: '운영 시간', config: { hours, holidays: [], ...extra } });
const flow = (n) => [{ id: 1, type: 'VISUAL_LAUNCH', label: '화면' }, n, { id: 3, type: 'END', label: '종료' }];

test('1. 재현: 정리 단계는 빈 종료 시각을 18:00 으로 바꿔 화요일 오후 2시가 업무시간이 된다(그래서 저장 앞에서 막음)', () => {
  const night = { ...base, start: '22:00', end: '' };
  const saved = sanitizeConfig({ hours: night });
  assert.equal(saved.hours.end, '18:00', '정리 동작(기존 시험이 고정)은 그대로');
  const tue14 = new Date('2026-12-29T05:00:00Z'); // 한국 화요일 14:00
  assert.equal(classify(tue14, saved.hours).exit, '업무시간');
  assert.deepEqual(hoursSaveIssues({ hours: night }), ['종료 시각이 비어 있습니다.']);
});

test('2. 막는 것: 빈 시작·종료, 틀린 형식, 점심 한 칸만, 틀린 점심 형식', () => {
  assert.deepEqual(hoursSaveIssues({ hours: { ...base, start: '' } }), ['시작 시각이 비어 있습니다.']);
  assert.deepEqual(hoursSaveIssues({ hours: { ...base, start: '  ' } }), ['시작 시각이 비어 있습니다.']);
  assert.deepEqual(hoursSaveIssues({ hours: { ...base, start: '25:00' } }), ['시작 시각 형식이 올바르지 않습니다.']);
  assert.deepEqual(hoursSaveIssues({ hours: { ...base, start: '24:00' } }), ['시작 시각 형식이 올바르지 않습니다.'], '시작 24:00 은 없음');
  assert.deepEqual(hoursSaveIssues({ hours: { ...base, end: '9:5' } }), ['종료 시각 형식이 올바르지 않습니다.']);
  assert.equal(hoursSaveIssues({ hours: { ...base, start: '', end: '' } }).length, 2);
  for (const b of [{ breakStart: '12:00' }, { breakEnd: '13:00' }, { breakStart: '12:00', breakEnd: '' }, { breakStart: '', breakEnd: '13:00' }]) {
    assert.deepEqual(hoursSaveIssues({ hours: { ...base, ...b } }), ['점심시간은 시작과 종료를 함께 입력하거나 두 칸을 모두 비워야 합니다.'], JSON.stringify(b));
    // 재현: 정리하면 점심시간이 사라진다
    assert.equal('breakStart' in sanitizeConfig({ hours: { ...base, ...b } }).hours, false);
  }
  assert.deepEqual(hoursSaveIssues({ hours: { ...base, breakStart: '24:00', breakEnd: '13:00' } }), ['점심시간 형식이 올바르지 않습니다.']);
});

test('3. 그대로 두는 것: 칸 자체가 없는 기본값 채우기, 24:00, 야간 구간, 점심 두 칸 모두 비움, 시작=종료(배포 전 점검 몫)', () => {
  for (const cfg of [
    undefined, null, {}, { hours: null }, { hours: {} }, { hours: { weekdays: [1] } },
    { hours: { ...base, end: '24:00' } }, { hours: { ...base, start: '00:00', end: '24:00' } },
    { hours: { ...base, start: '22:00', end: '06:00' } },
    { hours: { ...base, breakStart: '', breakEnd: '' } }, { hours: { ...base, breakStart: '12:00', breakEnd: '13:00' } },
    { hours: { ...base, start: '09:00', end: '09:00' } },
  ]) assert.deepEqual(hoursSaveIssues(cfg), [], JSON.stringify(cfg));
});

test('4. 시나리오 판정: 운영 시간 분기 노드만 보고 번호를 붙인다, 종료 노드 없는 임시 저장은 통과', () => {
  assert.deepEqual(scenarioSaveIssues(flow(hb({ ...base, end: '' }))), ['#2 운영 시간 분기: 종료 시각이 비어 있습니다.']);
  assert.deepEqual(scenarioSaveIssues([{ id: 1, type: 'VISUAL_LAUNCH', label: '화면' }]), []);
  assert.deepEqual(scenarioSaveIssues([{ id: 1, type: 'SHOW_MENU', label: '메뉴', config: { hours: { start: '' } } }]), [], '다른 유형의 설정은 서버가 버린다');
  for (const v of [null, undefined, 'x', {}, [null, 1, 'a']]) assert.deepEqual(scenarioSaveIssues(v), []);
  assert.equal(saveBlockMessage([]), '');
  assert.equal(saveBlockMessage(['#2 운영 시간 분기: 종료 시각이 비어 있습니다.']), '저장하지 않았습니다. #2 운영 시간 분기: 종료 시각이 비어 있습니다.');
});

const req = (url, method, body) => new Request(url, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.28.0.1' }, body: JSON.stringify(body) });

test('5. API: PUT 과 POST 가 같은 입력에 400 과 까닭, 정상 입력은 종전대로', async () => {
  const bad = flow(hb({ ...base, start: '22:00', end: '' }));
  const p = await one.PUT(req('http://x/api/scenarios/SC-1', 'PUT', { nodes: bad }), { params: { id: 'SC-1' } });
  assert.equal(p.status, 400);
  assert.match((await p.json()).error, /#2 운영 시간 분기: 종료 시각이 비어 있습니다/);
  const c = await list.POST(req('http://x/api/scenarios', 'POST', { name: '야간', nodes: bad }));
  assert.equal(c.status, 400);
  const lunch = flow(hb({ ...base, breakStart: '12:00' }));
  assert.equal((await one.PUT(req('http://x/api/scenarios/SC-1', 'PUT', { nodes: lunch }), { params: { id: 'SC-1' } })).status, 400);
  // 정상: 야간 구간, 24:00, 노드 없이 이름만 바꾸기
  const ok1 = await one.PUT(req('http://x/api/scenarios/SC-1', 'PUT', { nodes: flow(hb({ ...base, start: '22:00', end: '06:00' })) }), { params: { id: 'SC-1' } });
  assert.equal(ok1.status, 200);
  assert.equal((await one.PUT(req('http://x/api/scenarios/SC-1', 'PUT', { name: '새 이름' }), { params: { id: 'SC-1' } })).status, 200);
  const ok2 = await list.POST(req('http://x/api/scenarios', 'POST', { name: '종일', nodes: flow(hb({ ...base, start: '00:00', end: '24:00' })) }));
  assert.equal(ok2.status, 201);
  assert.equal((await ok2.json()).nodes[1].config.hours.end, '24:00');
});

test('6. 화면: 저장 함수가 요청 전에 판정하고, 막으면 오류만 띄우고 돌아감(편집본 setCur 없음)', () => {
  const src = readFileSync(new URL('../app/(portal)/scenarios/page.jsx', import.meta.url), 'utf8');
  const save = src.slice(src.indexOf('const save = async'), src.indexOf('const create = async'));
  const guard = save.indexOf('saveBlockMessage(scenarioSaveIssues(cur.nodes))');
  assert.ok(guard > 0, '저장 앞단 판정이 없다');
  assert.ok(guard < save.indexOf('putJSON('), '요청보다 먼저 판정해야 요청 0회');
  assert.match(save, /if \(blocked\) \{ setSaveErr\(blocked\); return; \}/);
  assert.match(src, /<ErrorBanner message=\{saveErr/);
});
