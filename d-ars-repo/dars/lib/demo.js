// DATABASE_URL 미설정 시 사용하는 데모 데이터(폴백).
// Neon 연결 후에는 DB 값이 우선합니다.
//
// 견본의 규칙(12-31): 시연 중 눈에 띄던 세 가지를 막는다.
//  1) 날짜는 여는 날 기준. 고정 날짜(6월 말)면 「최근 7일」 라벨과 그래프 날짜가 어긋난다.
//  2) 숫자는 앞뒤가 맞게. 멀티모달 = 완료 + 이탈 + 상담사 전환이라 완료율이 100%를 넘지 않는다.
//  3) 같은 줄은 다시 읽어도 같게. 무작위로 만들면 몇 초마다 고객 번호와 결과가 바뀐다.
import { seoulToday, shiftDay } from './statsRange.js';

// 글자에서 0 이상 1 미만의 고정된 수를 만든다(FNV-1a). 같은 글자면 늘 같은 값.
function hash01(s) {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
const phoneOf = (id) => '010-****-' + String(1000 + Math.floor(hash01('p' + id) * 9000));
const daysAgo = (n) => shiftDay(seoulToday(), -n);
export const demoScenarios = [
  { id:'SC-01', name:'반품·교환·환불', type:'인바운드', status:'운영', version:7, updated_by:'김운영', get updated_at(){ return daysAgo(3); },
    nodes:[{id:1,type:'VISUAL_LAUNCH',label:'상담 시작 화면 런칭'},{id:2,type:'SHOW_CARD',label:'주문 상세 카드'},{id:3,type:'REQUEST_DOC',label:'반품 접수서 안내+문자'},{id:4,type:'CHANNEL_SWITCH',label:'상담사 전환(미해결)'},{id:5,type:'END',label:'만족도 조사'}] },
  { id:'SC-02', name:'주문/배송 조회', type:'인바운드', status:'운영', version:4, updated_by:'김운영', get updated_at(){ return daysAgo(11); },
    nodes:[{id:1,type:'VISUAL_LAUNCH',label:'조회 화면 런칭'},{id:2,type:'SHOW_CARD',label:'배송 추적 카드'},{id:3,type:'RAG_ANSWER',label:'배송 FAQ'},{id:4,type:'END',label:'종료'}] },
  { id:'SC-03', name:'영수증·증빙 발급', type:'인바운드', status:'운영', version:2, updated_by:'박환불', get updated_at(){ return daysAgo(6); },
    nodes:[{id:1,type:'VISUAL_LAUNCH',label:'발급 화면 런칭'},{id:2,type:'SHOW_CARD',label:'전자 영수증 카드'},{id:3,type:'REQUEST_DOC',label:'거래 영수증 UMS'},{id:4,type:'END',label:'종료'}] },
  { id:'SC-04', name:'이탈고객 재안내(OB)', type:'아웃바운드', status:'미운영', version:1, updated_by:'박환불', get updated_at(){ return daysAgo(2); },
    nodes:[{id:1,type:'VISUAL_LAUNCH',label:'재안내 화면'},{id:2,type:'SHOW_MENU',label:'재예약 메뉴'},{id:3,type:'END',label:'종료'}] },
];
export const demoDocs = [
  { id:'D1', biz:'반품·교환', name:'반품 접수서', req:540, sent:512, done:430, in_use:true },
  { id:'D2', biz:'결제', name:'거래 영수증', req:420, sent:400, done:352, in_use:true },
  { id:'D3', biz:'배송', name:'배송 확인서', req:260, sent:248, done:201, in_use:true },
  { id:'D4', biz:'멤버십', name:'등급 안내문', req:180, sent:170, done:120, in_use:true },
  { id:'D5', biz:'결제', name:'세금계산서', req:96, sent:88, done:70, in_use:false },
];
// 오늘(한국 날짜)까지 n일. 주말은 인입이 적다.
export function demoDaily(n = 30, now = new Date()) {
  const today = seoulToday(now);
  return Array.from({ length: n }, (_, i) => {
    const day = shiftDay(today, i - (n - 1));
    const w = new Date(day + 'T00:00:00Z').getUTCDay();
    const inbound = Math.round((w === 0 || w === 6 ? 2450 : 4050) * (0.95 + hash01('i' + day) * 0.1));
    const multimodal = Math.round(inbound * (0.122 + hash01('m' + day) * 0.016));
    const completed = Math.round(multimodal * (0.74 + hash01('c' + day) * 0.05));
    const dropped = Math.round(multimodal * (0.07 + hash01('d' + day) * 0.03));
    return { day, inbound, multimodal, completed, dropped };
  });
}
const svc=['주문상세 안내','배송추적 안내','영수증 발급','반품 접수 안내'];
const dcs=['등급 안내문','배송 확인서','거래 영수증','반품 접수서']; // svc 와 같은 순서로 짝을 맞춘다
// 문자는 7분, 이력은 4분에 한 건씩 생긴다. 번호를 시각 칸에서 만들어, 다시 읽어도 지난 줄은 그대로이고 새 줄만 앞에 붙는다.
const BASE_MS = Date.UTC(2026, 0, 1);
const slotOf = (now, minutes) => Math.floor((now - BASE_MS) / (minutes * 60000));
export function demoUms(n=24, now=Date.now()){ const out=[]; const top=slotOf(now, 7);
  for(let i=0;i<n;i++){ const id=top-i; const r=hash01('u'+id);
    out.push({ id, sent_at:new Date(BASE_MS+id*7*60000).toISOString(), phone:phoneOf('U'+id), service:svc[id%4], doc:dcs[id%4],
      status: i===0?'대기':(r<0.96?'발송완료':'실패') }); }
  return out; }
const journey=['런칭','본인확인','상담','안내·발송','완료'];
const nodeByStep=['VISUAL_LAUNCH','SHOW_CARD','SHOW_MENU','REQUEST_DOC','END'];
// 세션은 자리마다 정해진 길이로 이어진다. 시간이 흐르면 경과와 단계가 앞으로 가고, 끝나면 다음 번호의 새 통화가 된다.
export function demoSessions(n=6, now=Date.now()){ const out=[]; const sec=Math.floor((now-BASE_MS)/1000);
  for(let i=0;i<n;i++){ const len=150+(i*47)%120; const at=sec+i*53;
    const turn=Math.floor(at/len); const elapsed=at%len; const id='VS-'+(4000+(turn%450)*n+i);
    const step=Math.min(3, Math.floor(elapsed/len*4));
    out.push({ id, phone:phoneOf(id), scenario:demoScenarios[(turn+i)%3].name, step, node:nodeByStep[step], elapsed, status:'진행' }); }
  return out; }
export { journey, nodeByStep };

// 멀티모달 이력(보이는 ARS 상호작용 로그) 데모 — DATABASE_URL 미설정 시 폴백.
const mmChannels = [
  ['화면 표출', 'SHOW_CARD'], ['음성 안내', 'VISUAL_LAUNCH'], ['메뉴 선택', 'SHOW_MENU'],
  ['서류 안내', 'REQUEST_DOC'], ['RAG 응답', 'RAG_ANSWER'], ['문자 발송', 'REQUEST_DOC'],
  ['채널 전환', 'CHANNEL_SWITCH'],
];
// 이어진 25건마다 완료 19, 상담사 전환 4, 이탈 2. 여는 시각에 따라 완료율이 흔들리면
// 같은 화면의 「전체 평균」과 어긋나 보인다(12-31: 67% 와 77%).
const mmResultOf = (no) => { const r = (no * 7) % 25; return r < 19 ? '완료' : r < 23 ? '상담원 전환' : '이탈'; };
export function demoMultimodal(n = 40, now = Date.now()) {
  const top = slotOf(now, 4);
  const out = [];
  for (let i = 0; i < n; i++) {
    const no = top - i;
    const [channel, node] = mmChannels[no % mmChannels.length];
    const id = 'MM-' + no;
    out.push({
      id,
      ts: new Date(BASE_MS + no * 4 * 60000).toISOString(),
      phone: phoneOf(id),
      scenario: demoScenarios[no % demoScenarios.length].name,
      service: svc[no % svc.length],
      channel,
      node,
      result: mmResultOf(no),
      duration: 8 + Math.floor(hash01('t' + id) * 150),
    });
  }
  return out;
}
