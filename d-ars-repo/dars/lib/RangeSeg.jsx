'use client';
// lib/RangeSeg.jsx — 기간 선택 세그먼트 컨트롤(7·30·90일/전체) 공통 컴포넌트.
//
// 배경: dashboard·stats·report 는 기간 선택이 있는데 **목록 화면(/history·/ums)에는 없었다** →
//       "지난달 발송 내역만" 같은 감사·정산 조회가 불가능했고, 화면은 항상 전 기간을 훑었다.
//       세 화면이 각자 인라인 세그를 갖고 있어 프리셋이 흩어지는 것도 막는다(RANGE_PRESETS 단일 출처).
//
// 레이아웃: `.seg` 는 flex-wrap 이라 초소형(320px)에서도 줄바꿈으로 흡수된다(무붕괴·무오버랩).
// 접근성: 세그먼트는 라디오 그룹 의미 → role="group" + aria-pressed 로 현재 선택을 읽어 준다.

import { useEffect, useState } from 'react';
import { RANGE_PRESETS, customKey, readCustomKey, seoulToday, shiftDay } from '@/lib/statsRange';

// 화면에서는 「전체」를 앞에 둔다(프리셋 값과 키는 그대로).
const ORDERED = [...RANGE_PRESETS].sort((a, b) => a.days - b.days);

export default function RangeSeg({ value, onChange, label = '기간' }) {
  const picked = readCustomKey(value);
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // 주소에 직접 고른 기간이 있으면 날짜 칸을 열고 그 값을 채운다.
  useEffect(() => {
    const now = readCustomKey(value);
    if (now) { setFrom(now.from); setTo(now.to); setOpen(true); } else setOpen(false);
  }, [value]);

  const show = () => {
    if (!from || !to) {
      const today = seoulToday();
      setTo(today);
      setFrom(shiftDay(today, -6));
    }
    setOpen(true);
  };
  const next = customKey(from, to);

  return (
    <div className="range-pick">
    <div className="seg" role="group" aria-label={label}>
      {ORDERED.map((p) => (
        <button
          key={p.key}
          type="button"
          className={value === p.key && !open ? 'on' : ''}
          aria-pressed={value === p.key && !open}
          onClick={() => { setOpen(false); onChange(p.key); }}
        >
          {p.label}
        </button>
      ))}
      <button type="button" className={picked || open ? 'on' : ''} aria-pressed={Boolean(picked || open)} aria-expanded={open} onClick={show}>
        직접 고르기
      </button>
    </div>
    {open ? (
      <div className="range-dates">
        <input className="input" type="date" aria-label="시작일" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        <span aria-hidden="true">~</span>
        <input className="input" type="date" aria-label="종료일" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        <button type="button" className="btn sm" disabled={!next || next === value} onClick={() => onChange(next)}>조회</button>
      </div>
    ) : null}
    </div>
  );
}
