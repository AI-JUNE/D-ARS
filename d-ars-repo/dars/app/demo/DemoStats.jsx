'use client';
import { useEffect, useRef, useState } from 'react';
import { OUTCOMES, demoStats } from './stats';

const n = (v) => v.toLocaleString('ko-KR');
const pct = (v, all) => ((v / all) * 100).toFixed(1);

/** 운영 통계: 결과 비중 고리, 두 주치 쌓은 막대, 메뉴별 결과. 화면 밖에 있으면 보일 때 자란다. */
export default function DemoStats({ industry, labels }) {
  const s = demoStats(industry);
  const ref = useRef(null);
  const [on, setOn] = useState(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined' || el.getBoundingClientRect().top < window.innerHeight * 0.8) return undefined;
    el.dataset.wait = '';
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { delete el.dataset.wait; io.disconnect(); } }, { threshold: 0.2 });
    io.observe(el);
    return () => { io.disconnect(); delete el.dataset.wait; };
  }, []);
  const top = Math.ceil(Math.max(...s.days.map((d) => d.total)) / 50) * 50;
  const tip = on === null ? null : s.days[on];
  let at = 0;
  return (
    <section ref={ref} className="vd-panel vs" aria-labelledby="vd-stat">
      <h2 id="vd-stat">운영자가 보는 최근 2주</h2>
      <p>화면이 {n(s.total)}번 열렸고, 그 가운데 {pct(s.counts[0], s.total)}%가 상담사 없이 끝났습니다. 시연용으로 만든 수치입니다.</p>
      <div key={industry}>
        <div className="vs-top">
          <div className="vs-ring">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              {s.counts.map((c, k) => {
                const v = (c / s.total) * 100;
                const start = at;
                at += v;
                return <circle key={k} className={`vs-a${k}`} cx="60" cy="60" r="48" pathLength={100} style={{ '--v': v - 0.9, '--s': -start }} />;
              })}
            </svg>
            <p><b>{pct(s.counts[0], s.total)}<small>%</small></b><span>화면에서 완료</span></p>
          </div>
          <ul className="vs-list">
            {OUTCOMES.map((o, k) => <li key={o}><i className={`vs-c${k}`} aria-hidden="true" /><span>{o}</span><b>{n(s.counts[k])}건</b><em>{pct(s.counts[k], s.total)}%</em></li>)}
          </ul>
        </div>
        <h3>날짜별 이용</h3>
        <div className="vs-plot" onPointerLeave={() => setOn(null)}>
          <div className="vs-axis" aria-hidden="true">{[0, 0.5, 1].map((t) => <span key={t} style={{ bottom: `${t * 100}%` }}>{top * t}</span>)}</div>
          <ol aria-label="날짜별 화면 이용 결과">
            {s.days.map((d, i) => (
              <li key={i} tabIndex={0} data-on={on === i ? '' : undefined} aria-label={`${d.week} ${d.weekday}요일 ${d.total}건. ${OUTCOMES.map((o, k) => `${o} ${d.counts[k]}건`).join(', ')}`}
                onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
                <span className="vs-col" style={{ '--v': d.total / top, '--i': i }}>
                  <b>{d.total}</b>
                  {[2, 1, 0].map((k) => (d.counts[k] > 0 ? <i key={k} className={`vs-c${k}`} style={{ flexGrow: d.counts[k] }} /> : null))}
                </span>
                <span className="vs-x">{d.weekday}</span>
              </li>
            ))}
          </ol>
          <div className="vs-weeks" aria-hidden="true"><span>지난주</span><span>이번 주</span></div>
          {tip ? (
            <div className="vs-tip" data-side={on > 7 ? 'l' : 'r'} style={{ '--x': (on + 0.5) / 14 }} aria-hidden="true">
              <strong>{tip.week} {tip.weekday}요일 {tip.total}건</strong>
              {OUTCOMES.map((o, k) => <p key={o}><i className={`vs-c${k}`} /><b>{tip.counts[k]}건</b> {o}</p>)}
            </div>
          ) : null}
        </div>
        <h3>메뉴별 완료율</h3>
        <ul className="vs-menus">
          {s.menus.map((m, i) => (
            <li key={i} style={{ '--i': i }}>
              <span><span>{labels[i]}</span><em>{n(m.total)}건</em><b>{pct(m.counts[0], m.total)}%</b></span>
              <span className="vs-row" aria-hidden="true">{m.counts.map((c, k) => (c > 0 ? <i key={k} className={`vs-c${k}`} style={{ flexGrow: c }} /> : null))}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
