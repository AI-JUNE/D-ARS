'use client';
import { useState } from 'react';
import { EXITS, isValidDate, validateHours } from '@/lib/hoursBranch';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 운영 시간 분기 노드의 설정 편집(요일, 시작과 종료 시각, 공휴일 날짜 목록).
// 출구 3개(업무시간, 공휴일, 시간 외)는 노드 순서상 다음 노드로 이어진다. hub 공통 달력 연결 전까지 공휴일은 직접 입력한다.
export default function HoursBranchEditor({ node, onChange }) {
  const cfg = node.config;
  const [day, setDay] = useState('');
  const [err, setErr] = useState('');
  if (!cfg) return null;
  const v = validateHours(cfg.hours);
  const set = (patch) => onChange({ ...cfg, ...patch });
  const setHours = (patch) => set({ hours: { ...cfg.hours, ...patch } });
  const toggleDay = (d) => {
    const cur = cfg.hours.weekdays;
    setHours({ weekdays: (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]).sort() });
  };
  const addHoliday = () => {
    const s = day.trim();
    if (!isValidDate(s)) { setErr('날짜는 2026-12-25 형식으로 입력하세요.'); return; }
    if (cfg.holidays.includes(s)) { setErr('이미 등록된 날짜입니다.'); return; }
    setErr('');
    set({ holidays: [...cfg.holidays, s].sort() });
    setDay('');
  };
  const id = `hb-${node.id}`;
  return (
    <div style={{ margin: '4px 0 12px 46px', fontSize: 12, wordBreak: 'break-word' }}>
      <div className="d" style={{ margin: '0 0 6px' }}>출구: {EXITS.join(', ')} (한국 시간 기준)</div>
      <fieldset style={{ border: 0, padding: 0, margin: '0 0 6px' }}>
        <legend className="d">운영 요일</legend>
        {DAYS.map((name, d) => (
          <label key={d} style={{ marginRight: 10, whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={cfg.hours.weekdays.includes(d)} onChange={() => toggleDay(d)} /> {name}
          </label>
        ))}
      </fieldset>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
        <label htmlFor={id + '-s'}>시작</label>
        <input id={id + '-s'} className="input" type="time" value={cfg.hours.start} onChange={(e) => setHours({ start: e.target.value })} />
        <label htmlFor={id + '-e'}>종료</label>
        <input id={id + '-e'} className="input" type="time" value={cfg.hours.end} onChange={(e) => setHours({ end: e.target.value })} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label htmlFor={id + '-h'}>공휴일 추가</label>
        <input id={id + '-h'} className="input" placeholder="2026-12-25" value={day} onChange={(e) => setDay(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addHoliday(); } }} style={{ maxWidth: 140 }} />
        <button type="button" className="btn sm" onClick={addHoliday}>추가</button>
      </div>
      {err && <div role="alert" className="d" style={{ color: 'var(--danger, #b42318)', margin: '4px 0 0' }}>{err}</div>}
      {cfg.holidays.length === 0 ? <div className="d" style={{ margin: '4px 0 0' }}>등록된 공휴일이 없습니다.</div> : (
        <ul style={{ margin: '6px 0 0', padding: 0, listStyle: 'none', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {cfg.holidays.map((h) => (
            <li key={h}><span className="tag t-mut">{h}</span>{' '}
              <button type="button" className="btn sm" aria-label={`공휴일 ${h} 삭제`} onClick={() => set({ holidays: cfg.holidays.filter((x) => x !== h) })}>삭제</button>
            </li>
          ))}
        </ul>
      )}
      {!v.ok && <ul role="status" style={{ margin: '6px 0 0', paddingLeft: 16 }}>{v.issues.map((t) => <li key={t}>{t}</li>)}</ul>}
    </div>
  );
}
