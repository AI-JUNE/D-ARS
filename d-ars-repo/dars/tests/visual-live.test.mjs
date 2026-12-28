// tests/visual-live.test.mjs — D10: 고객 화면이 하지 않은 일을 했다고 하지 않기
// 실제 연결(live)과 체험 두 상태를 본다. 단추를 콜봇이나 접수 API 에 새로 잇지 않았는지도 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { menuReply, cardAction, noticeText, idleHint, LIVE_SPEAK_PROMPT, introText, DEMO_INTRO, pollStopMessage } from '../lib/visualLive.js';

const MENU = ['SHOW_WELFARE_FORM', 'SHOW_TRIO_MATCH', 'SHOW_SAFETY_CHECK', 'SHOW_CARD_POINTS', 'TRANSFER_COORDINATOR'];
const PAGE = readFileSync(new URL('../app/visual/page.jsx', import.meta.url), 'utf8');
const SAMPLE_NAMES = /김순자|이도윤|박서아|12,400|32시간/;

test('1. 체험: 메뉴마다 종전 견본 대화와 안내 카드를 그대로 보인다', () => {
  for (const n of MENU) {
    const r = menuReply(n, false);
    assert.ok(r.cust && r.bot, n);
    assert.equal(r.node, n);
    assert.ok(r.step === 2 || r.step === 3);
  }
  assert.equal(menuReply('SHOW_WELFARE_FORM', false).cust, '복지 신청하고 싶어요');
});

test('2. live: 메뉴를 눌러도 견본 고객 말과 카드가 없고 전화로 말해 달라고 안내한다', () => {
  for (const n of MENU) {
    const r = menuReply(n, true);
    assert.equal(r.cust, null, n);
    assert.equal(r.node, null, n);
    assert.equal(r.step, null, '진행 단계를 멋대로 옮기지 않는다');
    assert.ok(r.bot.endsWith(LIVE_SPEAK_PROMPT), r.bot);
    assert.doesNotMatch(r.bot, SAMPLE_NAMES);
    assert.doesNotMatch(r.bot, /연결합니다|작성합니다|적립 내역|진행합니다\.$/, '하지 않은 처리를 했다고 하지 않는다');
  }
});

test('3. 모르는 메뉴는 두 상태 모두 아무것도 내지 않는다', () => {
  assert.equal(menuReply('NOPE', false), null);
  assert.equal(menuReply('NOPE', true), null);
  assert.equal(menuReply(undefined, true), null);
});

test('4. 카드 단추: 체험은 종전 글자 바뀜, live 는 단추 없이 안내만(「발송 완료」·「연결 중」 없음)', () => {
  assert.deepEqual(cardAction('sms', false), { button: true, label: '문자 발송', done: '발송 완료' });
  assert.deepEqual(cardAction('agent', false), { button: true, label: '연결', done: '연결 중' });
  for (const k of ['sms', 'agent']) {
    const a = cardAction(k, true);
    assert.equal(a.button, false);
    assert.equal(a.done, undefined);
    assert.doesNotMatch(a.note, /완료|연결 중/);
    assert.ok(a.note.endsWith(LIVE_SPEAK_PROMPT));
  }
});

test('5. 고지 띠와 안내 줄: live 에 「체험용」이라 쓰지 않되 AI 고지는 두 상태 모두 남는다', () => {
  assert.match(noticeText(false), /AI 기본법 제31조/);
  assert.match(noticeText(false), /체험용/);
  assert.match(noticeText(true), /AI 기본법 제31조/);
  assert.doesNotMatch(noticeText(true), /체험용/);
  assert.equal(idleHint(false), '메뉴를 누르거나 통화를 시작하세요');
  assert.ok(idleHint(true).endsWith(LIVE_SPEAK_PROMPT));
});

test('6. 화면은 위 판정을 쓰고, live 에서 견본 카드·자동 시연·글자만 바뀌는 단추를 막는다', () => {
  assert.match(PAGE, /from '@\/lib\/visualLive'/);
  assert.match(PAGE, /menuReply\(node, live\)/);
  // live 카드는 안내 글만(cardAction(..., true)), 체험 카드 단추 글자는 cardAction(..., false) 에서 가져온다.
  for (const k of ['sms', 'agent']) {
    assert.match(PAGE, new RegExp(`cardAction\\('${k}', true\\)`));
    assert.match(PAGE, new RegExp(`cardAction\\('${k}', false\\)`));
  }
  assert.match(PAGE, /if \(live\) \{\s*if \(!CARD_TITLE\[node\]\) return null;/, 'live 카드는 견본 값 앞에서 먼저 돌아선다');
  assert.match(PAGE, /noticeText\(live\)/);
  assert.match(PAGE, /!live && \(?\s*<button[^>]*onClick=\{play\}/s, '자동 시연은 체험에서만');
  assert.doesNotMatch(PAGE, /textContent = '발송 완료'|textContent = '연결 중'/, '단추 글자를 직접 바꾸지 않는다');
});

test('7. live 에서 콜봇에서 온 노드 카드는 견본 이름·값을 숨긴다', () => {
  assert.match(PAGE, /<NodeCard node=\{m\.node\} S=\{S\} live=\{live\} \/>/);
  assert.match(PAGE, /function NodeCard\(\{ node, S, live \}\)/);
});

// ── 다시 봄(12-28 밤) ──
test('9. 첫 안내: 체험은 종전 문장, live 는 「메뉴에서 바로 시작」을 말하지 않는다', () => {
  assert.equal(introText(false), DEMO_INTRO);
  assert.match(DEMO_INTRO, /메뉴에서 바로 시작/);
  assert.doesNotMatch(introText(true), /메뉴에서 바로 시작|체험/);
  assert.ok(introText(true).endsWith(LIVE_SPEAK_PROMPT));
  assert.match(PAGE, /useState\(\[\{ who: 'bot', text: introText\(false\) \}\]\)/);
  assert.match(PAGE, /setLive\(true\);\s*setMsgs\(\[\{ who: 'bot', text: introText\(true\) \}\]\)/);
});

test('10. 주소 만료(410)·위조(401)는 끝없이 다시 묻지 않고 까닭을 알린다, 그 밖의 실패는 종전대로', () => {
  assert.match(pollStopMessage(410), /사용 시간이 지났습니다/);
  assert.match(pollStopMessage(401), /올바르지 않습니다/);
  for (const s of [410, 401]) assert.match(pollStopMessage(s), /음성 안내로 계속/);
  for (const s of [200, 404, 429, 500, 503, 0, undefined, null]) assert.equal(pollStopMessage(s), null, String(s));
  // 화면: 멈춤 판정이 연속 실패 세기보다 먼저, 멈추면 타이머를 끄고 문구를 띄운다
  const i = PAGE.indexOf('pollStopMessage(r.status)');
  assert.ok(i > 0 && i < PAGE.indexOf('if (failure || !r.ok) { mark(false); return; }'));
  assert.match(PAGE, /if \(stop\) \{ clearInterval\(timer\);/);
  assert.match(PAGE, /\{stopMsg \|\| \(lost \? SCREEN_LOST_MESSAGE : ''\)\}/);
  // 타이머를 첫 조회보다 먼저 잡아, 첫 조회가 410 이어도 끌 타이머가 있다
  assert.ok(PAGE.indexOf('timer = setInterval(poll') < PAGE.indexOf('    poll();'));
});

test('8. 단추를 콜봇이나 접수 API 에 새로 잇지 않았다', () => {
  assert.doesNotMatch(PAGE, /\/api\/visual\/action|CALLBOT|postJSON|method:\s*'POST'/);
  const lib = readFileSync(new URL('../lib/visualLive.js', import.meta.url), 'utf8');
  assert.doesNotMatch(lib, /fetch\s*\(|import /);
});
