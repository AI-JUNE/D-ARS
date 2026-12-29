// tests/demo-speak.test.mjs — 체험 화면 「음성으로 듣기」가 음성 합성이 없는 브라우저에서 아무 반응이 없던 것
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { speakCaption, stopSpeaking, SPEAK_UNSUPPORTED, SPEAK_FAILED } from '../app/demo/speak.js';

function fakeWin({ speakThrows = false } = {}) {
  const calls = [];
  const spoken = [];
  class Utter { constructor(t) { this.text = t; } }
  return {
    calls, spoken,
    SpeechSynthesisUtterance: Utter,
    speechSynthesis: {
      cancel() { calls.push('cancel'); },
      speak(u) { if (speakThrows) throw new Error('x'); calls.push('speak'); spoken.push(u); },
    },
  };
}

test('1. 정상: 한국어로 읽기 시작하고 앞 안내를 먼저 멈춤, 화면에 띄울 문장 없음', () => {
  const w = fakeWin();
  assert.equal(speakCaption(w, '화면에서 하나를 골라 주세요.'), null);
  assert.deepEqual(w.calls, ['cancel', 'speak']);
  assert.equal(w.spoken[0].lang, 'ko-KR');
  assert.equal(w.spoken[0].text, '화면에서 하나를 골라 주세요.');
});

test('2. 음성 합성이 없거나 반쪽만 있으면 「지원하지 않습니다」', () => {
  const cases = [
    undefined, null, {},
    { speechSynthesis: { speak() {}, cancel() {} } },
    { SpeechSynthesisUtterance: class {} },
    { speechSynthesis: {}, SpeechSynthesisUtterance: class {} },
    { speechSynthesis: { speak: 1 }, SpeechSynthesisUtterance: class {} },
  ];
  for (const w of cases) assert.equal(speakCaption(w, '안내'), SPEAK_UNSUPPORTED);
  const throwing = {};
  Object.defineProperty(throwing, 'speechSynthesis', { get() { throw new Error('blocked'); } });
  assert.equal(speakCaption(throwing, '안내'), SPEAK_UNSUPPORTED, '읽기만 해도 오류가 나는 브라우저');
});

test('3. 읽기 요청이 바로 실패하면 「읽지 못했습니다」', () => {
  assert.equal(speakCaption(fakeWin({ speakThrows: true }), '안내'), SPEAK_FAILED);
  const w = fakeWin();
  w.SpeechSynthesisUtterance = class { constructor() { throw new Error('no'); } };
  assert.equal(speakCaption(w, '안내'), SPEAK_FAILED);
});

test('4. 시작 뒤 브라우저 오류는 알리고, 화면을 넘겨 끊은 것은 알리지 않음', () => {
  const w = fakeWin();
  const got = [];
  const errorOnce = (ev) => { speakCaption(w, '안내', (m) => got.push(m)); w.spoken.at(-1).onerror(ev); };
  errorOnce({ error: 'interrupted' });
  errorOnce({ error: 'canceled' });
  assert.deepEqual(got, []);
  errorOnce({ error: 'synthesis-failed' });
  errorOnce({ error: 'not-allowed' });
  errorOnce(undefined);
  assert.deepEqual(got, [SPEAK_FAILED, SPEAK_FAILED, SPEAK_FAILED]);
  const w2 = fakeWin();
  speakCaption(w2, '안내');
  assert.doesNotThrow(() => w2.spoken[0].onerror({ error: 'synthesis-failed' }), 'onFail 없이도 깨지지 않음');
});

test('5. 빈 안내는 읽지 않고 알리지도 않음', () => {
  for (const t of ['', '   ', undefined, null, 3]) {
    const w = fakeWin();
    assert.equal(speakCaption(w, t), null, String(t));
    assert.deepEqual(w.calls, []);
  }
});

test('6. stopSpeaking: 있으면 멈추고, 없거나 오류여도 깨지지 않음', () => {
  const w = fakeWin();
  stopSpeaking(w);
  assert.deepEqual(w.calls, ['cancel']);
  for (const x of [undefined, null, {}]) assert.doesNotThrow(() => stopSpeaking(x));
  const bad = fakeWin();
  bad.speechSynthesis.cancel = () => { throw new Error('x'); };
  assert.doesNotThrow(() => stopSpeaking(bad));
});

test('7. 화면 연결: 단추가 speakCaption 을 쓰고, 까닭 줄은 있을 때만 알림으로, 화면이 바뀌면 멈춤', () => {
  const src = readFileSync(new URL('../app/demo/page.jsx', import.meta.url), 'utf8');
  assert.match(src, /speakCaption\(window, CAPTIONS\[screen\], setSpeakNote\)/);
  assert.match(src, /\{speakNote \? <p className="vd-ai" role="alert">\{speakNote\}<\/p> : null\}/);
  assert.match(src, /useEffect\(\(\) => \{ setSpeakNote\(''\); stopSpeaking\(window\); \}, \[screen\]\)/);
  assert.match(src, /useEffect\(\(\) => \(\) => stopSpeaking\(window\), \[\]\)/, '체험 화면을 떠나면 멈춤');
  assert.doesNotMatch(src, /new SpeechSynthesisUtterance/, '예전처럼 오류를 조용히 삼키는 식이 남지 않음');
});

// 다시 봄(12-29 저녁): 앞 안내의 오류가 늦게 와도 지금 화면에 엉뚱한 알림을 띄우지 않는다.
test('8. 다른 안내로 바꾼 뒤 앞 안내의 늦은 오류는 알리지 않고, 지금 안내의 오류만 알림', () => {
  const w = fakeWin();
  const got = [];
  speakCaption(w, '앞 화면 안내', (m) => got.push(`앞:${m}`));
  const old = w.spoken[0];
  speakCaption(w, '새 화면 안내', (m) => got.push(`새:${m}`));
  const now = w.spoken[1];
  old.onerror({ error: 'synthesis-failed' });
  assert.deepEqual(got, [], '앞 안내 오류는 무시');
  now.onerror({ error: 'synthesis-failed' });
  assert.deepEqual(got, [`새:${SPEAK_FAILED}`]);
  now.onerror({ error: 'synthesis-failed' });
  assert.equal(got.length, 1, '같은 안내의 오류는 한 번만 알림');
});

test('9. 멈춘 뒤(화면 바뀜, 떠남) 오는 오류와 끝까지 읽은 뒤의 오류는 알리지 않음', () => {
  const w = fakeWin();
  const got = [];
  speakCaption(w, '안내', (m) => got.push(m));
  stopSpeaking(w);
  w.spoken[0].onerror({ error: 'synthesis-failed' });
  assert.deepEqual(got, []);
  speakCaption(w, '안내', (m) => got.push(m));
  w.spoken[1].onend();
  w.spoken[1].onerror({ error: 'synthesis-failed' });
  assert.deepEqual(got, []);
  assert.equal(speakCaption(fakeWin({ speakThrows: true }), '안내'), SPEAK_FAILED, '바로 실패는 그대로 알림');
});
