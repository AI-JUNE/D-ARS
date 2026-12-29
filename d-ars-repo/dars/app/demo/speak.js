// 체험 화면의 「음성으로 듣기」. 음성 합성이 없는 브라우저(일부 앱 안 브라우저 등)에서 단추를 눌러도
// 아무 일이 없어 고장으로 보이던 것을, 못 읽는 까닭을 화면에 한 줄로 알린다.
// 사용자가 다음 화면으로 넘어가 앞 안내를 끊은 경우(interrupted, canceled)는 실패로 보지 않는다.
export const SPEAK_UNSUPPORTED = '이 브라우저는 소리 내어 읽기를 지원하지 않습니다. 위 음성 안내 글로 보십시오.';
export const SPEAK_FAILED = '소리 내어 읽지 못했습니다. 위 음성 안내 글로 보십시오.';

const IGNORED_ERRORS = new Set(['interrupted', 'canceled']);

// 다시 봄(D41): 지금 읽는 안내 하나. 멈췄거나 다른 안내로 바뀐 뒤 앞 안내의 오류가 늦게 와도
// 새 화면에 「읽지 못했습니다」를 띄우지 않게, 오류는 지금 읽는 안내의 것만 알린다.
let current = null;

function synthOf(win) {
  try {
    const synth = win && win.speechSynthesis;
    const Utter = win && win.SpeechSynthesisUtterance;
    if (!synth || typeof synth.speak !== 'function' || typeof Utter !== 'function') return null;
    return { synth, Utter };
  } catch {
    return null;
  }
}

// 읽기를 시작하면 null, 시작하지 못하면 화면에 띄울 문장을 돌려준다.
// 시작한 뒤 브라우저가 오류를 알리면 onFail(SPEAK_FAILED) 을 부른다.
export function speakCaption(win, text, onFail) {
  const s = synthOf(win);
  if (!s) return SPEAK_UNSUPPORTED;
  if (typeof text !== 'string' || !text.trim()) return null;
  try {
    const u = new s.Utter(text);
    u.lang = 'ko-KR';
    u.onerror = (e) => {
      if (current !== u) return;
      current = null;
      const code = e && e.error;
      if (IGNORED_ERRORS.has(code)) return;
      if (typeof onFail === 'function') onFail(SPEAK_FAILED);
    };
    u.onend = () => { if (current === u) current = null; };
    current = u;
    if (typeof s.synth.cancel === 'function') s.synth.cancel();
    s.synth.speak(u);
    return null;
  } catch {
    current = null;
    return SPEAK_FAILED;
  }
}

// 화면이 바뀌면 앞 화면의 안내를 끝까지 읽지 않게 멈춘다. 음성 합성이 없으면 아무것도 하지 않는다.
export function stopSpeaking(win) {
  current = null;
  const s = synthOf(win);
  if (!s || typeof s.synth.cancel !== 'function') return;
  try { s.synth.cancel(); } catch { /* 멈추지 못해도 화면은 그대로 쓴다 */ }
}
