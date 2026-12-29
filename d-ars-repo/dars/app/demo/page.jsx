'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { INDUSTRIES } from './industries';
import { datedTask } from './dates';
import DemoIcon from './DemoIcon';
import DemoStats from './DemoStats';
import { shownLabel, inputLabel, MENU_LABEL_MAX } from './menuLabels';
import { speakCaption, stopSpeaking } from './speak';

const CAPTIONS = {
  sms: '고객님, 화면으로 보면서 처리하실 수 있게 문자를 보내 드렸습니다.',
  menu: '원하시는 업무를 화면에서 눌러 주세요. 통화는 그대로 유지됩니다.',
  verify: '본인 확인을 위해 화면의 내용을 확인해 주세요.',
  choose: '화면에서 하나를 골라 주세요.',
  confirm: '맞으면 화면 아래 버튼을 눌러 주세요.',
  done: '처리가 끝났습니다. 접수번호를 문자로도 보내 드립니다.',
  info: '해당 안내를 화면에 띄웠습니다.',
  agent: '상담사에게 연결해 드리겠습니다. 지금까지 누르신 내용도 함께 전달됩니다.',
};
const FLOW = ['sms', 'menu', 'verify', 'choose', 'confirm', 'done'];

export default function DemoPage() {
  const [key, setKey] = useState('shop');
  const [screen, setScreen] = useState('sms');
  const [choice, setChoice] = useState('');
  const [topic, setTopic] = useState('');
  const [labels, setLabels] = useState({});
  const ind = INDUSTRIES.find((x) => x.key === key);
  // D33: 이름 칸을 비워도 휴대폰 메뉴 단추가 빈 단추가 되지 않게 보일 이름은 원래 이름으로 돌린다.
  const menu = ind.menu.map(([icon, label], i) => [icon, shownLabel(labels[`${key}-${i}`], label)]);
  // 날짜는 첫 그리기 뒤에 연 날 기준으로 채운다(미리 만든 정적 화면과 브라우저 화면이 어긋나지 않게).
  const [now, setNow] = useState(null);
  useEffect(() => { setNow(new Date()); }, []);
  const task = datedTask(ind, now);
  const at = FLOW.indexOf(screen);

  const pickIndustry = (k) => { setKey(k); setScreen('sms'); setChoice(''); setTopic(''); };
  const pickMenu = (i) => {
    setTopic(menu[i][1]);
    if (i === 0) setScreen('verify');
    else setScreen('info');
  };
  // 음성 합성이 없거나 읽지 못하면 까닭을 한 줄로 알린다(종전에는 눌러도 아무 반응이 없었다).
  const [speakNote, setSpeakNote] = useState('');
  useEffect(() => { setSpeakNote(''); stopSpeaking(window); }, [screen]);
  // 체험 화면을 떠나면(다른 주소로 이동) 읽던 안내도 멈춘다.
  useEffect(() => () => stopSpeaking(window), []);
  const speak = () => {
    setSpeakNote('');
    const note = speakCaption(window, CAPTIONS[screen], setSpeakNote);
    if (note) setSpeakNote(note);
  };

  return (
    <main className="vd-wrap">
      <div className="vd-top">
        <div>
          <h1>전화 중에 문자 링크를 누르면, 이 화면이 열립니다</h1>
          <p>업종을 고르고 아래 휴대폰을 직접 눌러 보세요. 앱 설치와 가입이 없습니다.</p>
        </div>
        {/* D43: 끝까지 눌러야만 문의 링크가 보여, 중간에 멈춘 손님은 문의로 갈 길이 없었다. 같은 모양의 링크를 옆에 둔다. */}
        <nav aria-label="체험 화면 바로 가기" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Link className="vd-link" href="/demo/guide">사용법</Link>
          <Link className="vd-link" href="/#lp-inquiry">도입 문의</Link>
        </nav>
      </div>
      <div className="vd-tabs" role="group" aria-label="업종">
        {INDUSTRIES.map((x) => (
          <button key={x.key} type="button" aria-pressed={x.key === key} onClick={() => pickIndustry(x.key)}>
            <DemoIcon name={x.icon} />{x.label}
          </button>
        ))}
      </div>
      <div className="vd-grid">
        <div className="vd-phone">
          <div className="vd-screen">
            <div className="vd-head">
              <b>{ind.name}</b>
              <span><i aria-hidden="true" />통화 중, 화면 안내</span>
            </div>
            <div className="vd-caption" role="status" aria-live="polite"><b>음성 안내</b>{CAPTIONS[screen]}</div>
            <div className="vd-body">
              {at >= 1 && screen !== 'done' ? (
                <div className="vd-steps" aria-hidden="true">
                  {FLOW.slice(1).map((s, i) => <i key={s} data-on={i < at ? '' : undefined} />)}
                </div>
              ) : null}
              {screen === 'sms' ? (
                <>
                  <p>방금 도착한 문자</p>
                  <div className="vd-sms">
                    [{ind.name}]<br />통화 중인 업무를 화면에서 바로 처리하실 수 있습니다.
                    <button type="button" onClick={() => setScreen('menu')}>화면 열기</button>
                  </div>
                </>
              ) : null}
              {screen === 'menu' ? (
                <>
                  <h2>무엇을 도와드릴까요?</h2>
                  <ul className="vd-menu">
                    {menu.map(([icon, label], i) => (
                      <li key={i}>
                        <button type="button" onClick={() => pickMenu(i)}>
                          <span className={`vd-ic vd-c${i}`} aria-hidden="true"><DemoIcon name={icon} size={20} /></span>{label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {screen === 'verify' ? (
                <>
                  <button type="button" className="vd-back" onClick={() => setScreen('menu')}>← 메뉴</button>
                  <h2>본인 확인</h2>
                  <div className="vd-card">
                    <div><span>이름</span><b>김*연</b></div>
                    <div><span>전화 중인 번호</span><b>010-****-5678</b></div>
                  </div>
                  <p>지금 통화 중인 번호로 확인했습니다. 주민등록번호를 말로 부를 필요가 없습니다.</p>
                  <button type="button" className="vd-main" onClick={() => setScreen('choose')}>본인이 맞습니다</button>
                </>
              ) : null}
              {screen === 'choose' ? (
                <>
                  <button type="button" className="vd-back" onClick={() => setScreen('verify')}>← 이전</button>
                  <h2>{task.ask}</h2>
                  <div className="vd-opts">
                    {task.options.map((o) => (
                      <button key={o} type="button" onClick={() => { setChoice(o); setScreen('confirm'); }}>{o}</button>
                    ))}
                  </div>
                </>
              ) : null}
              {screen === 'confirm' ? (
                <>
                  <button type="button" className="vd-back" onClick={() => setScreen('choose')}>← 이전</button>
                  <h2>이대로 처리할까요?</h2>
                  <div className="vd-card">
                    {task.rows.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
                    <div><span>{task.picked}</span><b>{choice}</b></div>
                  </div>
                  <button type="button" className="vd-main" onClick={() => setScreen('done')}>{task.title} 완료하기</button>
                </>
              ) : null}
              {screen === 'done' ? (
                <>
                  <div className="vd-done" aria-hidden="true"><DemoIcon name="check" size={36} /></div>
                  <h2 className="vd-center">{task.done}</h2>
                  <div className="vd-card">
                    <div><span>접수번호</span><b>{task.no}</b></div>
                    <div><span>{task.picked}</span><b>{choice}</b></div>
                  </div>
                  <p className="vd-center">상담사를 기다리지 않고 통화 안에서 끝났습니다.</p>
                  <button type="button" className="vd-main" onClick={() => setScreen('sms')}>처음부터 다시</button>
                  <p className="vd-center"><Link className="vd-link" href="/#lp-inquiry">우리 업무로 도입 문의하기</Link></p>
                </>
              ) : null}
              {screen === 'info' ? (
                <>
                  <button type="button" className="vd-back" onClick={() => setScreen('menu')}>← 메뉴</button>
                  <h2>{topic}</h2>
                  <p>도입할 때 이 자리에 고객사의 안내 내용이나 업무 화면이 들어갑니다. 끝까지 처리되는 흐름은 첫 번째 메뉴 「{menu[0][1]}」에서 볼 수 있습니다.</p>
                  <button type="button" className="vd-main" onClick={() => pickMenu(0)}>{menu[0][1]} 해 보기</button>
                </>
              ) : null}
              {screen === 'agent' ? (
                <>
                  <button type="button" className="vd-back" onClick={() => setScreen('menu')}>← 메뉴</button>
                  <h2>상담사에게 연결합니다</h2>
                  <div className="vd-card">
                    {/* D26: 재지 않은 고정 숫자(약 40초)를 빼고, 도입하면 무엇이 보이는지만 적는다. */}
                    <div><span>예상 대기</span><b>도입 시 상담 시스템 값 표시</b></div>
                    <div><span>함께 전달</span><b>본 메뉴와 입력 내용</b></div>
                  </div>
                  <p>상담사 화면에 고객이 누른 내용이 먼저 떠서 처음부터 다시 설명하지 않아도 됩니다.</p>
                </>
              ) : null}
            </div>
            <div className="vd-foot">
              <button type="button" onClick={speak}><DemoIcon name="sound" /> 음성으로 듣기</button>
              <button type="button" onClick={() => setScreen('agent')}><DemoIcon name="agent" /> 상담사 연결</button>
            </div>
            {speakNote ? <p className="vd-ai" role="alert">{speakNote}</p> : null}
            <div className="vd-ai">음성 안내는 인공지능이 응대할 수 있습니다.</div>
          </div>
        </div>
        <aside className="vd-side">
          <section className="vd-panel" aria-labelledby="vd-edit">
            <h2 id="vd-edit">메뉴 편집기</h2>
            <p>이름을 고치면 휴대폰 화면에 바로 반영됩니다. 시연 화면이라 저장되지 않습니다.</p>
            <div className="vd-edit">
              {ind.menu.map(([icon, original], i) => (
                <label key={`${key}-${i}`}>
                  <span><DemoIcon name={icon} size={16} /> 메뉴 {i + 1}</span>
                  <input type="text" value={inputLabel(labels[`${key}-${i}`], original)} maxLength={MENU_LABEL_MAX} placeholder={original} onChange={(e) => { setLabels({ ...labels, [`${key}-${i}`]: e.target.value }); setScreen('menu'); }} />
                </label>
              ))}
            </div>
          </section>
          <DemoStats industry={key} labels={menu.map(([, label]) => label)} />
        </aside>
      </div>
    </main>
  );
}
