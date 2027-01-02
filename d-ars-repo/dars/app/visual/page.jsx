'use client';
import { useState, useRef, useEffect } from 'react';
import { pollInitial, pollNext, SCREEN_LOST_MESSAGE, SCREEN_POLL_INTERVAL_MS, SCREEN_POLL_TIMEOUT_MS } from '@/lib/ivrFallback';
import { fetchOnce } from '@/lib/fetchJson';
import { menuReply, cardAction, noticeText, idleHint, introText, pollStopMessage, genFromServer, saveGenPick, loadGenPick } from '@/lib/visualLive';
import { readFlow } from '@/lib/visualFlow';

// 보이는 ARS 고객 화면 데모 — 통화 중 화면 동반 안내 시연
// 통화의 시나리오가 저장된 「운영」 시나리오면 6단계 대신 그 단계 목록을 보인다(lib/visualFlow).
// 콜봇 events node 키(합의안): SHOW_WELFARE_FORM · SHOW_TRIO_MATCH · SHOW_SAFETY_CHECK
//                              · SHOW_CARD_POINTS · TRANSFER_COORDINATOR · SHOW_DOCS
const journey = ['연결', '본인확인', '신청과 상담', '매칭과 안내', '완료'];
const GENS = [
  { k: 'senior', label: '어르신', scale: 1.16 },
  { k: 'youth', label: '청년', scale: 1.0 },
  { k: 'family', label: '양육가정', scale: 1.07 },
];
const MENU = [
  ['SHOW_WELFARE_FORM', '복지 신청'],
  ['SHOW_TRIO_MATCH', '3세대 매칭'],
  ['SHOW_SAFETY_CHECK', 'AI 안부 확인'],
  ['SHOW_CARD_POINTS', '상생카드와 봉사'],
  ['TRANSFER_COORDINATOR', '코디네이터 연결'],
];
// 노드→스텝 인디케이터 매핑(정적 상수 — 컴포넌트 밖 모듈 스코프로 올려 렌더마다 재생성되지 않게 하고
// 폴링 useEffect 의 exhaustive-deps 경고 원인을 제거. journey·GENS·MENU 형제 상수와 동일 위치.)
const NODE_STEP = { SHOW_WELFARE_FORM: 2, SHOW_TRIO_MATCH: 2, SHOW_SAFETY_CHECK: 3, SHOW_CARD_POINTS: 3, TRANSFER_COORDINATOR: 3, SHOW_DOCS: 4 };

export default function Visual() {
  const [msgs, setMsgs] = useState([{ who: 'bot', text: introText(false) }]);
  const [step, setStep] = useState(0);
  const [listening, setListening] = useState(false);
  const [typing, setTyping] = useState(false);
  const [gen, setGen] = useState('senior');
  const [playing, setPlaying] = useState(false);
  const [live, setLive] = useState(false);
  // 저장한 시나리오의 단계(없으면 null = 종전 6단계 화면)와 통화 종료 여부.
  const [flow, setFlow] = useState(null);
  const [ended, setEnded] = useState(false);
  // 실시간 연동 중 서버 상태 조회가 연속 실패하면 true — 화면이 조용히 멈추는 대신
  // "음성 안내로 계속" 을 알린다(장애 폴백 계약 · lib/ivrFallback). 성공 1회로 즉시 복구.
  const [lost, setLost] = useState(false);
  // 주소 만료(410)·위조(401)면 조회를 멈추고 이 문구를 띄운다(lib/visualLive.pollStopMessage).
  const [stopMsg, setStopMsg] = useState(null);
  const runId = useRef(0);
  const boxRef = useRef(null);
  // D39: 손님이 세대 단추를 눌렀는지, 지금 화면의 세대(폴링 클로저가 최신 값을 읽게).
  const pickedGen = useRef(false);
  const genRef = useRef(gen);
  genRef.current = gen;
  // 지난번에 본 서버 세대 값과 통화 주소 토큰. 고른 값은 새로 고침해도 이어지게 탭 저장소에 남긴다(D39 다시 봄).
  const lastServerGen = useRef(null);
  const liveToken = useRef(null);
  const tabStore = () => { try { return window.sessionStorage; } catch { return null; } };
  const pickGen = (k) => {
    pickedGen.current = true; setGen(k);
    if (liveToken.current) saveGenPick(tabStore(), liveToken.current, k, lastServerGen.current);
  };
  const scale = (GENS.find((g) => g.k === gen) || GENS[0]).scale;
  const S = (n) => Math.round(n * scale * 10) / 10;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const scrollDown = () => setTimeout(() => { if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight; }, 30);
  const push = (m) => setMsgs((prev) => { const n = [...prev, m]; scrollDown(); return n; });

  // 봇 발화: "입력 중" 잠깐 → 말풍선. 사람이 읽을 수 있게 천천히.
  async function bot(text, node, id) {
    setListening(false); setTyping(true); scrollDown();
    await wait(1100); if (id !== runId.current) return;
    setTyping(false); push({ who: 'bot', text, node });
    await wait(node ? 1900 : 1300);
  }
  // 고객 발화(STT): 듣는 중 표시 후 말풍선
  async function cust(text, id) {
    setTyping(false); setListening(true); scrollDown();
    await wait(1300); if (id !== runId.current) return;
    setListening(false); push({ who: 'cust', text });
    await wait(700);
  }

  useEffect(() => {
    let alive = true;
    let params;
    try { params = new URLSearchParams(window.location.search); } catch { return; }
    const GK = ['senior', 'youth', 'family'];
    const g0 = params.get('gen');
    if (GK.includes(g0)) setGen(g0);                 // 회선 고정 초기 톤
    const node = params.get('node');
    if (node && MENU.some((m) => m[0] === node)) { setStep(2); push({ who: 'bot', text: '요청하신 안내 화면입니다.', node }); return; }
    const s = params.get('s');
    if (!s) return;               // 세션 토큰 없으면 데모 모드
    setLive(true);
    setMsgs([{ who: 'bot', text: introText(true) }]);   // live 첫 안내는 「메뉴에서 바로 시작」을 말하지 않는다
    let lastNode = null;
    let lastFlowStep = null;
    liveToken.current = s;
    lastServerGen.current = GK.includes(g0) ? g0 : null;   // 주소의 gen 은 서버가 링크에 실은 값이다
    const savedPick = loadGenPick(tabStore(), s);          // 새로 고침 전에 손님이 고른 값
    if (savedPick) { pickedGen.current = true; setGen(savedPick.gen); lastServerGen.current = savedPick.lastServer; }
    let timer = null;
    let health = pollInitial();
    const mark = (ok) => { health = pollNext(health, ok); if (alive) setLost(health.lost); };
    const poll = async () => {
      try {
        // 시간 상한 필수: 응답 없는 폴링은 성공도 실패도 보고하지 않아 아래 연속 실패
        // 카운터를 멈춰 세우고, 장애 폴백(SCREEN_LOST_MESSAGE)이 영영 켜지지 않게 만든다.
        //
        // 고친 결함: 그 상한이 응답 **머리까지만** 덮었다. 본문 읽기(`await r.json()`)는
        // 상한 밖이라, 서버가 헤더만 보내고 본문을 흘리지 않으면 이 한 바퀴가 `mark()` 를
        // **한 번도 부르지 않는다** — 연속 실패가 쌓이지 않아 끊김 안내가 영영 뜨지 않고,
        // 매 주기마다 끝나지 않는 요청이 하나씩 쌓인다. 즉 lib/ivrFallback 이 적어 둔
        // 「상한 < 주기 → 멈춌 요청은 다음 폴링 전에 반드시 실패로 확정되고 겹겹이 쌓이지
        // 않는다」가 참이 아니었다. 지금은 본문도 같은 상한 안에서 받아 온다(`json: true`).
        const { res: r, failure, data: d } = await fetchOnce(`/api/visual/state?s=${encodeURIComponent(s)}`, {
          cache: 'no-store', json: true, timeout: SCREEN_POLL_TIMEOUT_MS,
        });
        const stop = !failure && r ? pollStopMessage(r.status) : null;
        if (stop) { clearInterval(timer); if (alive) { setLost(false); setStopMsg(stop); } return; }
        if (failure || !r.ok) { mark(false); return; }
        if (!alive) return;
        // 본문을 못 받은 것도(상한·JSON 아님) **실패로 센다** — 노드를 알 수 없으면 화면은
        // 통화를 따라가지 못하므로, 그 상태가 이어지면 음성 안내로 넘겨야 한다.
        if (!d || !d.ok) { mark(false); return; }
        mark(true);
        // 저장한 시나리오 단계. 조회가 잠깐 실패한 답(flowStale)은 앞서 받은 것을 그대로 둔다.
        if (!d.flowStale) {
          const f = readFlow(d.flow);
          setFlow(f);
          const now = f && f.current != null ? f.steps[f.current].label : null;
          const key = now ? `${f.current}:${now}` : null;
          if (key && key !== lastFlowStep) push({ who: 'bot', text: '통화 진행에 맞춰 화면을 안내합니다.', stepLabel: now });
          lastFlowStep = key;
        }
        if (d.node && d.node !== lastNode) {   // 콜봇이 새 노드를 push하면 화면 전환
          lastNode = d.node;
          // 보여 줄 카드가 있는 단계만 말풍선을 낸다. 없는 단계(VISUAL_LAUNCH, SHOW_MENU 등)까지 내면 바뀐 것 없이 같은 말만 쌓였다.
          if (NODE_STEP[d.node] != null) {
            setStep(NODE_STEP[d.node]);
            push({ who: 'bot', text: '통화 진행에 맞춰 화면을 안내합니다.', node: d.node });
          }
        }
        // 통화 중 톤 전환. D39: 손님이 고른 뒤에는 서버 값이 바뀔 때만 따른다(lib/visualLive.genFromServer).
        if (d.gen) {
          const n = genFromServer({ current: genRef.current, server: d.gen, lastServer: lastServerGen.current, picked: pickedGen.current });
          lastServerGen.current = n.lastServer;
          if (n.apply) setGen(n.gen);
        }
        if (d.status === '완료') { setStep(4); setEnded(true); }
      } catch { mark(false); /* 네트워크 오류 — 연속 실패만 누적, 다음 폴링에서 재시도 */ }
    };
    timer = setInterval(poll, SCREEN_POLL_INTERVAL_MS);
    poll();
    return () => { alive = false; clearInterval(timer); };
    // 최초 마운트 시 1회만 폴링 셋업(언마운트에서 clearInterval). push 는 의도적으로 최신 클로저를
    // 다시 구독하지 않는 run-once 이펙트 → deps 를 비워둔다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const play = async () => {
    const id = ++runId.current;
    setPlaying(true); setMsgs([]); setStep(0); setTyping(false); setListening(false);
    await wait(400);
    await bot('안녕하세요, 고객센터입니다. 무엇을 도와드릴까요? 화면으로도 함께 안내합니다.', null, id);
    if (id !== runId.current) return;
    setStep(1); await cust('김순자입니다. 기초연금을 신청하고 싶어요', id);
    await bot('본인 확인이 완료되었습니다. 말씀하신 내용으로 신청서를 작성합니다.', 'SHOW_WELFARE_FORM', id);
    if (id !== runId.current) return;
    setStep(2); await bot('기초연금부터 접수합니다. 노인맞춤돌봄도 함께 신청할 수 있습니다.', null, id);
    await cust('가끔 손주도 봐주고 말동무해줄 사람이 있으면 좋겠어', id);
    await bot('그러시군요. 가까운 청년, 아동과 3세대 매칭이 가능합니다.', 'SHOW_TRIO_MATCH', id);
    if (id !== runId.current) return;
    setStep(3); await bot('매칭 전에 4단계 안전검증을 진행합니다.', 'SHOW_SAFETY_CHECK', id);
    await bot('누적 봉사시간과 상생카드 내역입니다.', 'SHOW_CARD_POINTS', id);
    if (id !== runId.current) return;
    await bot('접수에 필요한 서류입니다. 문자로도 발송합니다.', 'SHOW_DOCS', id);
    setStep(4); await bot('신청이 접수되었습니다. 담당 코디네이터가 연락합니다.', null, id);
    if (id === runId.current) setPlaying(false);
  };

  const pick = async (node) => {
    const id = ++runId.current; setPlaying(false);
    // D10: 실제 연결(live)에서는 견본 고객 말과 견본 카드 없이 「전화로 말씀해 주세요」만 안내한다(lib/visualLive).
    const r = menuReply(node, live);
    if (!r) return;
    if (r.step != null) setStep(r.step);
    if (r.cust) await cust(r.cust, id);
    await bot(r.bot, r.node, id);
  };

  // 109회차: 루트 div → main 랜드마크(WCAG 1.3.1). 인라인 스타일 그대로 — 표시 불변
  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'radial-gradient(1200px 600px at 50% -10%, #eef4ff, #dbe5f7)', padding: '20px 12px' }}>
      {/* 시각적으로는 휴대폰 목업이 곧 화면 전부라 보이는 제목이 없지만, 문서 구조상 h1 부재는
          전 라우트 중 이 페이지가 유일(WCAG 1.3.1 · 스크린리더 헤딩 탐색 H키 랜드마크).
          .sr-only(globals.css)로 화면 표시 0 변경 — 103회차 메타 title(보이는 ARS 데모)과 동일 명칭. */}
      <h1 className="sr-only">보이는 ARS 샘플 화면</h1>
      <style>{`@keyframes eumdot{0%,60%,100%{opacity:.25}30%{opacity:1}}@keyframes eumpulse{0%,100%{opacity:.5}50%{opacity:1}}`}</style>
      <div style={{ width: 'min(390px,100%)', background: '#0f172a', borderRadius: 44, padding: 12, boxShadow: '0 8px 30px rgba(15,23,42,.2)' }}>
        <div style={{ background: '#f8fafc', borderRadius: 8, overflow: 'hidden', height: 'min(760px,84vh)', minHeight: 540, display: 'flex', flexDirection: 'column' }}>
          <div style={{ background: 'linear-gradient(135deg,var(--brand),var(--brand-d))', color: '#fff', padding: '20px 16px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 16 }}>D-ARS 보이는 ARS</b>
              <span style={{ fontSize: 13, background: 'rgba(255,255,255,.08)', padding: '4px 8px', borderRadius: 999 }}>{live ? '실시간 연동' : '통화 연결'}</span>
            </div>
            <div style={{ fontSize: 13, opacity: .92, marginTop: 4 }}>{live ? '통화 중 화면 안내' : '통화 중 화면 안내, 체험 화면'}</div>
          </div>
          <div style={{ background: '#eef4ff', borderBottom: '1px solid #e2e8f0', color: 'var(--brand-d)', fontSize: 13, padding: '8px 16px' }}>
            {noticeText(live)}</div>
          {/* 장애 폴백 안내: 항상 DOM 에 두고(display:none 이면 aria-live 낭독이 누락된다) 끊겼을 때만 내용·높이를 채운다.
              색 대비: #9f1239 on #fbe2e7 ≈ 6.5:1 (어르신 배율에도 S() 로 확대). */}
          <div role="status" aria-live="assertive" style={{ background: '#fbe2e7', borderBottom: (lost || stopMsg) ? '1px solid #f3cbd5' : 0, color: '#9f1239', fontSize: S(13), fontWeight: 700, padding: (lost || stopMsg) ? '9px 16px' : 0, lineHeight: 1.45 }}>
            {stopMsg || (lost ? SCREEN_LOST_MESSAGE : '')}</div>
          <div style={{ display: 'flex', gap: 6, padding: '8px 12px 4px', alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: '#64748b', fontWeight: 700 }}>세대별 화면</span>
            {GENS.map((g) => (
              <button key={g.k} type="button" aria-pressed={gen === g.k} onClick={() => pickGen(g.k)} style={{
                fontSize: 13, fontWeight: 700, padding: '4px 12px', minHeight: 44, borderRadius: 999, cursor: 'pointer', fontFamily: 'inherit',
                border: gen === g.k ? '0' : '1px solid #e2e8f0', background: gen === g.k ? 'var(--brand)' : '#fff', color: gen === g.k ? '#fff' : '#64748b',
              }}>{g.label}</button>
            ))}
          </div>
          {flow ? <FlowSteps flow={flow} ended={ended} S={S} /> : <div role="group" aria-label={`진행 단계 ${journey.length}단계 중 ${step + 1}단계, ${journey[step]}`} style={{ display: 'flex', padding: '6px 12px 4px' }}>
            {journey.map((j, i) => (
              <div key={i} aria-current={i === step ? 'step' : undefined} style={{ flex: 1, textAlign: 'center', fontSize: 13, color: i <= step ? 'var(--brand-d)' : '#64748b', fontWeight: 600 }}>
                <div aria-hidden="true" style={{ width: 16, height: 16, borderRadius: '50%', margin: '0 auto 4px', background: i <= step ? 'var(--brand)' : '#e2e8f0', transition: 'background .4s' }} />{j}</div>))}
          </div>}
          <div ref={boxRef} role="log" aria-live="polite" aria-label="통화 안내 내용" style={{ flex: 1, overflowY: 'auto', padding: '12px 12px', display: 'flex', flexDirection: 'column', gap: 8, scrollBehavior: 'smooth' }}>
            {msgs.map((m, i) => (<Bubble key={i} m={m} S={S} live={live} />))}
            {typing && <Typing S={S} />}
          </div>
          <div style={{ padding: '8px 12px', minHeight: 34, fontSize: S(12), color: listening ? 'var(--brand-d)' : '#64748b', fontWeight: 600 }}>
            {listening ? '음성을 인식하는 중입니다' : (typing ? '안내를 준비하는 중입니다' : idleHint(live))}</div>
          <div style={{ padding: '6px 12px 8px', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {/* 고정 메뉴는 6단계 화면의 것이라 저장한 시나리오를 보일 때는 두지 않는다. */}
            {!flow && MENU.map(([node, label]) => (
              <button type="button" key={node} onClick={() => pick(node)} style={{ ...btnStyle, fontSize: S(12.5) }}>{label}</button>))}
            {/* 자동 시연(견본 대화)은 체험에서만 — 실제 통화 화면에 견본 이름과 접수 완료 문장이 섞이지 않게 */}
            {!live && <button type="button" onClick={play} disabled={playing} style={{ ...btnStyle, background: playing ? '#93b4f5' : 'var(--brand)', color: '#fff', flex: '1 1 100%', fontSize: S(13), cursor: playing ? 'default' : 'pointer' }}>
              {playing ? '시연 진행 중' : '자동 시연'}</button>}
          </div>
        </div>
      </div>
    </main>
  );
}

const btnStyle = { flex: '1 1 30%', minHeight: 44, border: '1px solid #e2e8f0', background: '#fff', borderRadius: 8, padding: '12px 6px', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', color: '#0f172a' };

function Typing({ S }) {
  return (
    <div style={{ maxWidth: '60%', alignSelf: 'flex-start', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '12px 12px', display: 'flex', gap: 4, alignItems: 'center' }}>
      {[0, 1, 2].map((i) => (<span key={i} style={{ width: S(7), height: S(7), borderRadius: '50%', background: 'var(--brand)', display: 'inline-block', animation: `eumdot 1.2s ${i * 0.2}s infinite` }} />))}
    </div>
  );
}

function Bubble({ m, S, live }) {
  const bot = m.who === 'bot';
  return (
    <div style={{
      maxWidth: '88%', alignSelf: bot ? 'flex-start' : 'flex-end', background: bot ? '#fff' : '#eef4ff', border: bot ? '1px solid #e2e8f0' : '0',
      borderRadius: 8, padding: '8px 12px', fontSize: S(13.5), lineHeight: 1.55, color: bot ? '#0f172a' : '#1e3a6e',
    }}>
      {/* 말한 쪽 표시: 브랜드색은 봇에만 쓰고 고객 쪽은 중립 회색으로 둔다 — 블루 한 색으로
          옮기면서 종전(테라코타/브라운)이 갖고 있던 두 화자의 구분이 사라지지 않게. */}
      <div style={{ fontSize: S(12), fontWeight: 800, marginBottom: 4, color: bot ? 'var(--brand)' : '#64748b' }}>{bot ? '보이는 ARS AI' : '고객 발화 (STT)'}</div>
      {m.text}
      {m.stepLabel && <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginTop: 8, fontSize: S(13), fontWeight: 700, color: 'var(--brand-d)', wordBreak: 'break-word' }}>{m.stepLabel}</div>}
      {m.node && <NodeCard node={m.node} S={S} live={live} />}
    </div>
  );
}

// 저장한 시나리오의 단계 목록. 글은 React 가 글자 그대로 그린다.
function FlowSteps({ flow, ended, S }) {
  return (
    <div style={{ margin: '8px 12px 0', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 12px', maxHeight: '30%', overflowY: 'auto', flexShrink: 0 }}
      tabIndex={0} role="group" aria-label="안내 순서">
      <b style={{ fontSize: S(13), color: 'var(--brand-d)' }}>{ended ? '안내 순서(통화 종료)' : '안내 순서'}</b>
      <ol style={{ margin: '4px 0 0', paddingLeft: 24, fontSize: S(13), lineHeight: 1.6 }}>
        {flow.steps.map((s, i) => {
          const on = !ended && i === flow.current;
          return (
            <li key={i} aria-current={on ? 'step' : undefined} style={{ wordBreak: 'break-word', fontWeight: on ? 800 : 400, color: on ? 'var(--brand-d)' : '#0f172a' }}>
              {s.label}{on ? ' (지금)' : ''}
            </li>);
        })}
      </ol>
    </div>
  );
}

const CARD_TITLE = {
  SHOW_WELFARE_FORM: '복지 신청(음성 신청)', SHOW_TRIO_MATCH: '3세대 매칭', SHOW_SAFETY_CHECK: '4단계 안전검증',
  SHOW_CARD_POINTS: '상생카드와 봉사시간', TRANSFER_COORDINATOR: '코디네이터 연결', SHOW_DOCS: '필요 서류와 접수',
};

function NodeCard({ node, S, live }) {
  const box = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginTop: 8, fontSize: S(12.5) };
  const title = (t) => <b style={{ fontSize: S(13), color: 'var(--brand-d)' }}>{t}</b>;
  // D10: 실제 연결(live)에서 콜봇이 보낸 노드는 제목만 보이고, 견본 이름·값과 글자만 바뀌는 단추는 두지 않는다.
  if (live) {
    if (!CARD_TITLE[node]) return null;
    const act = node === 'SHOW_DOCS' ? cardAction('sms', true) : node === 'TRANSFER_COORDINATOR' ? cardAction('agent', true) : null;
    return (
      <div style={box}>{title(CARD_TITLE[node])}
        <div style={{ marginTop: 8, color: '#64748b', fontSize: S(12) }}>{act ? act.note : '자세한 내용은 통화로 안내합니다.'}</div>
      </div>);
  }
  const sms = cardAction('sms', false);
  const agent = cardAction('agent', false);
  const kv = (k, v) => (<div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px dashed #eee' }}><span style={{ color: '#64748b' }}>{k}</span><b>{v}</b></div>);
  const chip = (t, done) => (<span style={{ fontSize: S(12), fontWeight: 700, padding: '4px 8px', borderRadius: 999, marginRight: 4, marginTop: 4, display: 'inline-block', background: done ? '#e7f7ee' : '#eef4ff', color: done ? '#0f6b37' : 'var(--brand-d)' }}>{done ? '완료 ' : ''}{t}</span>);

  if (node === 'SHOW_WELFARE_FORM') return (
    <div style={box}>{title('복지 신청(음성 신청)')}
      <div style={{ margin: '8px 0 4px' }}>{chip('기초연금')}{chip('노인맞춤돌봄')}{chip('에너지바우처')}</div>
      {kv('신청자', '김순자 어르신')}{kv('대상 확인', '자동 조회, 적격')}
      <div style={{ marginTop: 8, color: 'var(--brand-d)', fontSize: S(12) }}>말씀하신 내용이 신청서에 자동 입력됩니다. 금액과 자격은 코디네이터가 확인합니다.</div>
    </div>);
  if (node === 'SHOW_TRIO_MATCH') return (
    <div style={box}>{title('3세대 매칭')}
      <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
        {[['어르신', '김순자'], ['청년', '이도윤'], ['아동', '박서아']].map(([r, n]) => (
          <div key={r} style={{ flex: 1, textAlign: 'center', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 4px' }}>
            <div style={{ fontSize: S(12), color: 'var(--brand-d)', fontWeight: 700 }}>{r}</div><b style={{ fontSize: S(12) }}>{n}</b></div>))}
      </div>
      {kv('근접', '도보 800m, 같은 동')}{kv('활동', '주 2회, 말동무와 돌봄')}
    </div>);
  if (node === 'SHOW_SAFETY_CHECK') return (
    <div style={box}>{title('4단계 안전검증')}
      <div style={{ marginTop: 6 }}>{chip('본인 면접', 1)}{chip('범죄경력 조회', 1)}{chip('아동학대 전력', 1)}{chip('추천인 확인')}</div>
      <div style={{ marginTop: 8, color: 'var(--brand-d)', fontSize: S(12) }}>검증을 통과한 이웃만 매칭됩니다.</div>
    </div>);
  if (node === 'SHOW_CARD_POINTS') return (
    <div style={box}>{title('상생카드와 봉사시간')}
      {kv('누적 봉사시간', '32시간')}{kv('상생카드 포인트', '12,400 P')}{kv('이번 달 활동', '4회')}
    </div>);
  if (node === 'TRANSFER_COORDINATOR') return (
    <div style={box}>{title('코디네이터 연결')}
      <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
        <span style={{ flex: 1, color: '#64748b' }}>담당 상담사 연결, 예상 대기 30초</span>
        <button type="button" onClick={(e) => { e.currentTarget.textContent = agent.done; e.currentTarget.style.background = '#0f6b37'; }}
          style={{ border: 0, background: 'var(--brand)', color: '#fff', fontWeight: 800, fontSize: S(12), padding: '8px 12px', minHeight: 44, borderRadius: 8, cursor: 'pointer' }}>{agent.label}</button>
      </div>
    </div>);
  if (node === 'SHOW_DOCS') return (
    <div style={box}>{title('필요 서류와 접수')}
      <div style={{ margin: '6px 0' }}>{chip('신분증')}{chip('통장 사본')}{chip('주민등록등본')}</div>
      <div style={{ display: 'flex', gap: 8, marginTop: 4, alignItems: 'center' }}>
        <span style={{ flex: 1, color: '#64748b' }}>서류 안내를 문자로 받기</span>
        <button type="button" onClick={(e) => { e.currentTarget.textContent = sms.done; e.currentTarget.style.background = '#0f6b37'; }}
          style={{ border: 0, background: 'var(--brand)', color: '#fff', fontWeight: 800, fontSize: S(12), padding: '8px 12px', minHeight: 44, borderRadius: 8, cursor: 'pointer' }}>{sms.label}</button>
      </div>
    </div>);
  return null;
}
