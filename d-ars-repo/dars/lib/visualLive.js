// lib/visualLive.js — D10: 고객 화면이 하지 않은 일을 했다고 하지 않기
//
// 문자 링크로 연 실제 고객 화면(live, ?s=서명토큰)에서는 단추가 콜봇이나 접수 API 에 이어져 있지 않다.
// 그래서 live 일 때는
//   - 메뉴를 눌러도 견본 고객 말과 견본 이름이 든 안내 카드를 띄우지 않고 「전화로 말씀해 주세요」로 안내하고
//   - 「문자 발송」, 「연결」 단추가 글자만 「발송 완료」, 「연결 중」으로 바뀌지 않으며
//   - 견본 대화(자동 시연)를 틀지 않는다.
// 체험 상태(토큰 없음)는 지금처럼 견본으로 흐름을 보여 준다.
// 단추를 새로 콜봇이나 접수 API 에 잇지 않는다(통화와 화면을 묶는 새 기능은 특허 확인 전 금지).

export const LIVE_SPEAK_PROMPT = '전화로 말씀해 주세요.';

// 메뉴 이름(화면 표시와 같은 값) — 안내 문장에만 쓴다.
const MENU_LABEL = {
  SHOW_WELFARE_FORM: '복지 신청',
  SHOW_TRIO_MATCH: '3세대 매칭',
  SHOW_SAFETY_CHECK: 'AI 안부 확인',
  SHOW_CARD_POINTS: '상생카드와 봉사',
  TRANSFER_COORDINATOR: '코디네이터 연결',
};

// 체험 상태의 견본 대화(종전 화면과 같은 문장).
const DEMO_REPLY = {
  SHOW_WELFARE_FORM: { step: 2, cust: '복지 신청하고 싶어요', bot: '말씀하시는 내용으로 신청서를 작성합니다.' },
  SHOW_TRIO_MATCH: { step: 3, cust: '3세대 매칭 신청할래요', bot: '청년, 어르신, 아동 3세대로 매칭합니다.' },
  SHOW_SAFETY_CHECK: { step: 3, cust: '안전한지 걱정돼요', bot: '매칭 전에 4단계 안전검증을 진행합니다.' },
  SHOW_CARD_POINTS: { step: 2, cust: '내 봉사시간이랑 상생카드 얼마예요?', bot: '적립 내역입니다.' },
  TRANSFER_COORDINATOR: { step: 3, cust: '사람이랑 얘기하고 싶어요', bot: '지역 코디네이터로 연결합니다.' },
};

// 메뉴를 눌렀을 때 화면에 낼 말. 모르는 메뉴는 null.
//   체험: { step, cust, bot, node }  — 견본 고객 말과 견본 카드
//   live: { step:null, cust:null, bot, node:null } — 견본 없이 통화로 말해 달라는 안내만
export function menuReply(node, live) {
  const demo = DEMO_REPLY[node];
  if (!demo) return null;
  if (!live) return { ...demo, node };
  const label = MENU_LABEL[node];
  return { step: null, cust: null, node: null, bot: `${label}${topic(label)} 통화로 진행합니다. ${LIVE_SPEAK_PROMPT}` };
}

// 받침에 맞춘 「은/는」.
function topic(word) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return '은(는)';
  return (c - 0xac00) % 28 ? '은' : '는';
}

// 안내 카드 단추: 체험이면 눌렀을 때 바꿀 글자, live 면 단추 대신 보일 안내.
export function cardAction(kind, live) {
  const demo = kind === 'sms' ? { label: '문자 발송', done: '발송 완료' } : { label: '연결', done: '연결 중' };
  if (!live) return { button: true, ...demo };
  return { button: false, note: kind === 'sms' ? `서류 안내 문자가 필요하면 ${LIVE_SPEAK_PROMPT}` : `상담사 연결이 필요하면 ${LIVE_SPEAK_PROMPT}` };
}

// 화면 위 고지 띠. live 에는 「체험용, 실제 고객 데이터 아님」이 사실이 아니므로 빼고 AI 고지만 둔다.
export const AI_NOTICE = '본 상담은 생성형 AI가 함께 응대합니다(AI 기본법 제31조 고지).';
export function noticeText(live) {
  return live ? AI_NOTICE : `${AI_NOTICE} 본 화면은 체험용이며 실제 고객 데이터가 아닙니다.`;
}

// 첫 안내 말풍선. live 에서는 메뉴로 시작할 수 없으므로 「메뉴에서 바로 시작」을 말하지 않는다(다시 봄 12-28 밤).
export const DEMO_INTRO = '통화가 연결되면 음성 안내와 함께 이 화면에 안내 내용이 표시됩니다. 아래 메뉴에서 바로 시작할 수도 있습니다.';
export function introText(live) {
  return live ? `통화 안내에 맞춰 이 화면에 안내 내용이 표시됩니다. 궁금한 것은 ${LIVE_SPEAK_PROMPT}` : DEMO_INTRO;
}

// 상태 조회가 다시 해도 나아지지 않는 답(주소 만료 410, 주소 위조·손상 401)이면 조회를 멈추고 까닭을 알린다.
// 종전에는 2.5초마다 끝없이 다시 물으며 「화면 연결이 끊겼습니다」만 보였다(만료인지 모름, 헛요청이 쌓임).
// 그 밖의 실패(503, 429, 네트워크)는 null → 지금처럼 연속 실패를 세어 끊김 안내.
export function pollStopMessage(status) {
  if (status === 410) return '이 화면 주소는 사용 시간이 지났습니다. 전화 음성 안내로 계속 진행해 주세요.';
  if (status === 401) return '화면 주소가 올바르지 않습니다. 받은 문자의 주소를 다시 눌러 주세요. 통화 중이면 음성 안내로 계속 진행해 주세요.';
  return null;
}

// D39: 상태 조회가 실어 온 세대 톤(gen)을 화면에 적용할지 정한다.
// 종전에는 조회 때마다 서버 값으로 덮어 손님이 「어르신」(큰 글자)을 눌러도 2.5초 뒤 작은 글자로 돌아갔다.
// 규칙: 손님이 고르기 전이면 서버 값을 따른다. 고른 뒤에는 서버 값이 지난번과 같으면 고른 화면을 그대로 두고,
// 콜봇이 통화 중 다른 값으로 바꿨을 때만 바꾼다. lastServer 는 지난번에 본 서버 값(첫 값은 주소의 gen).
export const GEN_KEYS = Object.freeze(['senior', 'youth', 'family']);
export function genFromServer({ current, server, lastServer = null, picked = false } = {}) {
  const last = GEN_KEYS.includes(lastServer) ? lastServer : null;
  if (!GEN_KEYS.includes(server)) return { apply: false, gen: current, lastServer: last };
  if (picked && server === last) return { apply: false, gen: current, lastServer: last };
  return { apply: server !== current, gen: server, lastServer: server };
}

// D39 다시 봄(12-29): 새로 고침하면 「고른 표시」가 사라져 주소의 gen(작은 글자)으로 돌아갔다.
// 고른 값과 그때 본 서버 값을 이 탭의 sessionStorage 에 통화 주소(토큰)별로 남겨, 다시 열면 이어 쓴다.
// 탭을 닫으면 지워지고, 다른 통화 주소에는 쓰지 않는다. 저장이 막힌 브라우저(사생활 보호 모드 등)는
// 종전처럼 동작한다(throw 하지 않음). 체험 화면(토큰 없음)은 남기지 않는다.
export const GEN_PICK_KEY_PREFIX = 'dars.genPick.';
export function genPickKey(token) {
  return typeof token === 'string' && token ? GEN_PICK_KEY_PREFIX + token : null;
}
export function saveGenPick(storage, token, gen, lastServer) {
  const key = genPickKey(token);
  if (!key || !storage || !GEN_KEYS.includes(gen)) return false;
  try {
    storage.setItem(key, JSON.stringify({ gen, lastServer: GEN_KEYS.includes(lastServer) ? lastServer : null }));
    return true;
  } catch { return false; }
}
export function loadGenPick(storage, token) {
  const key = genPickKey(token);
  if (!key || !storage) return null;
  try {
    const v = JSON.parse(storage.getItem(key) || 'null');
    if (!v || typeof v !== 'object' || !GEN_KEYS.includes(v.gen)) return null;
    return { gen: v.gen, lastServer: GEN_KEYS.includes(v.lastServer) ? v.lastServer : null };
  } catch { return null; }
}

// 아래 안내 줄(듣는 중, 준비 중이 아닐 때).
export function idleHint(live) {
  return live ? `통화 안내에 맞춰 화면이 바뀝니다. ${LIVE_SPEAK_PROMPT}` : '메뉴를 누르거나 통화를 시작하세요';
}
