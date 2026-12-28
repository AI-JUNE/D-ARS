'use client';
import { useState } from 'react';
import { EXITS, fixedHolidays, parseHolidayBulk, validateHours, resolveExit, describeBranches, previewAt, addClosure, isOvernight, describeHours, isAllDay, ALL_DAY } from '@/lib/hoursBranch';

const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 운영 시간 분기 노드의 설정 편집(요일, 시작과 종료 시각, 공휴일 날짜 목록).
// 출구 3개(업무시간, 공휴일, 시간 외)는 노드 순서상 다음 노드로 이어진다. hub 공통 달력 연결 전까지 공휴일은 직접 입력한다.
export default function HoursBranchEditor({ node, nodes = [], onChange }) {
  const cfg = node.config;
  const [day, setDay] = useState('');
  const [err, setErr] = useState('');
  const [pv, setPv] = useState('');
  const [year, setYear] = useState(String(new Date(Date.now() + 9 * 3600 * 1000).getUTCFullYear()));
  const [note, setNote] = useState('');
  const [cFrom, setCFrom] = useState('');
  const [cTo, setCTo] = useState('');
  const [cErr, setCErr] = useState('');
  if (!cfg) return null;
  const closures = Array.isArray(cfg.closures) ? cfg.closures : [];
  // 점심시간(D7): 두 칸을 모두 비우면 점심시간 없음으로 저장한다(빈 값을 키로 남기지 않는다).
  const setBreak = (patch) => {
    const next = { ...cfg.hours, ...patch };
    if (!next.breakStart && !next.breakEnd) { delete next.breakStart; delete next.breakEnd; }
    set({ hours: next });
  };
  const addOff = () => {
    const r = addClosure(closures, cFrom, cTo);
    setCErr(r.error);
    if (r.error) return;
    set({ closures: r.closures });
    setCFrom(''); setCTo('');
  };
  const removeOff = (c) => {
    const rest = closures.filter((x) => !(x.from === c.from && x.to === c.to));
    const next = { ...cfg, closures: rest };
    if (rest.length === 0) delete next.closures;
    setCErr('');   // 지운 뒤에 지난 오류 문구가 남지 않게
    onChange(next);
  };
  const v = validateHours(cfg.hours);
  const set = (patch) => onChange({ ...cfg, ...patch });
  const setHours = (patch) => set({ hours: { ...cfg.hours, ...patch } });
  const toggleDay = (d) => {
    const cur = cfg.hours.weekdays;
    setHours({ weekdays: (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]).sort() });
  };
  const addHoliday = () => {
    const r = parseHolidayBulk(day, cfg.holidays);
    if (r.invalid.length) { setErr(`날짜는 2026-12-25 형식으로 입력하세요. 읽지 못한 값: ${r.invalid.join(', ')}`); return; }
    if (r.count === 0) { setErr(r.duplicates.length ? '이미 등록된 날짜입니다.' : '날짜는 2026-12-25 형식으로 입력하세요.'); return; }
    setErr('');
    set({ holidays: r.holidays });
    setDay('');
  };
  const addFixed = () => {
    const list = fixedHolidays(year);
    if (list.length === 0) { setErr('연도는 2000~2100 사이 숫자로 입력하세요.'); return; }
    const r = parseHolidayBulk(list.join(' '), cfg.holidays);
    setErr('');
    set({ holidays: r.holidays });
    setNote(r.count === 0 ? `${year}년 고정 공휴일은 이미 모두 등록되어 있습니다.` : `${year}년 고정 공휴일 ${r.count}건을 추가했습니다. 설날, 추석, 부처님오신날, 대체공휴일은 직접 추가하세요.`);
  };
  const setExit = (x, val) => {
    const exits = { ...(cfg.exits || {}) };
    if (val === '') delete exits[x]; else exits[x] = Number(val);
    const next = { ...cfg, exits };
    if (Object.keys(exits).length === 0) delete next.exits;
    onChange(next);
  };
  const id = `hb-${node.id}`;
  const pr = pv ? previewAt(nodes, nodes.findIndex((m) => m.id === node.id), pv) : null;
  return (
    <div style={{ margin: '4px 0 12px 46px', fontSize: 12, wordBreak: 'break-word' }}>
      <div className="d" style={{ margin: '0 0 6px' }}>출구 3개의 연결 노드(한국 시간 기준). 지정하지 않으면 다음 노드로 이어집니다.</div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        {EXITS.map((x) => {
          const cur = cfg.exits && cfg.exits[x] !== undefined ? String(cfg.exits[x]) : '';
          const idx = nodes.findIndex((m) => m.id === node.id);
          const auto = resolveExit(nodes, idx, x);
          const autoNode = nodes.find((m) => m.id === auto);
          return (
            <div key={x}>
              <label className="d" htmlFor={`${id}-x-${x}`} style={{ display: 'block' }}>{x}</label>
              <select id={`${id}-x-${x}`} className="input" value={cur} onChange={(e) => setExit(x, e.target.value)}>
                <option value="">{autoNode ? `다음 노드(${autoNode.label})` : '다음 노드 없음'}</option>
                {nodes.filter((m) => m.id !== node.id).map((m) => (
                  <option key={m.id} value={m.id}>{`#${nodes.indexOf(m) + 1} ${m.label}`}</option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: '0 0 6px' }}>
        <legend className="d">운영 요일</legend>
        {DAYS.map((name, d) => (
          <label key={d} style={{ marginRight: 10, whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={cfg.hours.weekdays.includes(d)} onChange={() => toggleDay(d)} /> {name}
          </label>
        ))}
      </fieldset>
      {/* 다시 봄(D7): 시각 칸(type=time)은 24:00 을 입력하거나 보일 수 없다 → 24시간 운영은 선택 칸으로 두고,
          켜져 있으면 시각 칸 대신 「00:00~24:00」 글을 보인다(빈 칸으로 보여 헷갈리지 않게). */}
      <label style={{ display: 'inline-block', marginBottom: 6, whiteSpace: 'nowrap' }}>
        <input type="checkbox" checked={isAllDay(cfg.hours)} onChange={(e) => setHours(e.target.checked ? { ...ALL_DAY } : { start: '09:00', end: '18:00' })} /> 24시간 운영
      </label>
      {isAllDay(cfg.hours) ? (
        <div className="d" style={{ margin: '0 0 6px' }}>운영 시간: 00:00~24:00(하루 종일). 끄면 09:00~18:00 으로 바뀝니다.</div>
      ) : (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
          <label htmlFor={id + '-s'}>시작</label>
          <input id={id + '-s'} className="input" type="time" value={cfg.hours.start} onChange={(e) => setHours({ start: e.target.value })} />
          <label htmlFor={id + '-e'}>종료</label>
          <input id={id + '-e'} className="input" type="time" value={cfg.hours.end === '24:00' ? '' : cfg.hours.end} onChange={(e) => setHours({ end: e.target.value })} aria-describedby={cfg.hours.end === '24:00' ? id + '-e24' : undefined} />
          {cfg.hours.end === '24:00' && <span id={id + '-e24'} className="d">종료 24:00(자정까지)</span>}
        </div>
      )}
      {isOvernight(cfg.hours) && (
        <div role="status" className="d" style={{ margin: '0 0 6px' }}>야간 운영: {describeHours(cfg.hours)}. 요일은 시작하는 날 기준입니다.</div>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
        <label htmlFor={id + '-bs'}>점심 시작</label>
        <input id={id + '-bs'} className="input" type="time" value={cfg.hours.breakStart || ''} onChange={(e) => setBreak({ breakStart: e.target.value })} aria-describedby={id + '-bh'} />
        <label htmlFor={id + '-be'}>점심 종료</label>
        <input id={id + '-be'} className="input" type="time" value={cfg.hours.breakEnd || ''} onChange={(e) => setBreak({ breakEnd: e.target.value })} aria-describedby={id + '-bh'} />
      </div>
      <div id={id + '-bh'} className="d" style={{ margin: '0 0 6px' }}>점심시간에는 시간 외 출구로 나갑니다. 없으면 두 칸을 비웁니다.</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
        <label htmlFor={id + '-cf'}>임시 휴무</label>
        <input id={id + '-cf'} className="input" type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} aria-label="임시 휴무 시작 날짜" />
        <span>부터</span>
        <input id={id + '-ct'} className="input" type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} aria-label="임시 휴무 끝 날짜(하루면 비움)" />
        <span>까지</span>
        <button type="button" className="btn sm" onClick={addOff}>휴무 추가</button>
      </div>
      {cErr && <div role="alert" className="d" style={{ color: 'var(--danger, #b42318)', margin: '0 0 4px' }}>{cErr}</div>}
      {closures.length === 0 ? <div className="d" style={{ margin: '0 0 6px' }}>등록된 임시 휴무가 없습니다. 휴무 기간에는 공휴일보다 먼저 시간 외 출구로 나갑니다.</div> : (
        <ul style={{ margin: '0 0 6px', padding: 0, listStyle: 'none', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {closures.map((c) => {
            const t = c.from === c.to ? c.from : `${c.from}~${c.to}`;
            return (
              <li key={`${c.from}-${c.to}`}><span className="tag t-mut">{t}</span>{' '}
                <button type="button" className="btn sm" aria-label={`임시 휴무 ${t} 삭제`} onClick={() => removeOff(c)}>삭제</button>
              </li>
            );
          })}
        </ul>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label htmlFor={id + '-h'}>공휴일 추가</label>
        <input id={id + '-h'} className="input" placeholder="2026-12-25, 2027-01-01" value={day} onChange={(e) => setDay(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addHoliday(); } }} style={{ maxWidth: 240 }} aria-describedby={id + '-hh'} />
        <button type="button" className="btn sm" onClick={addHoliday}>추가</button>
      </div>
      <div id={id + '-hh'} className="d" style={{ margin: '4px 0 0' }}>여러 날짜는 쉼표나 공백으로 구분해 한 번에 추가합니다.</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
        <label htmlFor={id + '-y'}>고정 공휴일 연도</label>
        <input id={id + '-y'} className="input" type="number" min="2000" max="2100" value={year} onChange={(e) => setYear(e.target.value)} style={{ maxWidth: 100 }} />
        <button type="button" className="btn sm" onClick={addFixed}>양력 고정 공휴일 추가</button>
      </div>
      {note && <div role="status" className="d" style={{ margin: '4px 0 0' }}>{note}</div>}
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
      <div style={{ margin: '10px 0 0' }}>
        <div className="d" style={{ margin: '0 0 4px' }}>분기 요약</div>
        <ul style={{ margin: 0, paddingLeft: 16 }}>
          {describeBranches(nodes, nodes.findIndex((m) => m.id === node.id)).map((b) => (
            <li key={b.exit}>{b.exit}: {b.pos >= 0 ? `#${b.pos + 1} ${b.label}${b.explicit ? '' : '(다음 노드)'}` : '연결 없음'}</li>
          ))}
        </ul>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
          <label htmlFor={id + '-p'}>미리 보기 일시(한국 시간)</label>
          <input id={id + '-p'} className="input" type="datetime-local" value={pv} onChange={(e) => setPv(e.target.value)} />
        </div>
        {pv && (pr ? (
          <div role="status" className="d" style={{ margin: '4px 0 0' }}>
            {pr.exit} 출구로 나가 {pr.target && pr.target.pos >= 0 ? `#${pr.target.pos + 1} ${pr.target.label}` : '연결 없음'}(으)로 이어집니다.
          </div>
        ) : <div role="status" className="d" style={{ margin: '4px 0 0' }}>일시 형식이 올바르지 않거나 설정에 오류가 있습니다.</div>)}
      </div>
      {!v.ok && <ul role="status" style={{ margin: '6px 0 0', paddingLeft: 16 }}>{v.issues.map((t) => <li key={t}>{t}</li>)}</ul>}
    </div>
  );
}
