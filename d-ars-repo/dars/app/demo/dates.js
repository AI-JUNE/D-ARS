// 시연 자료의 날짜(D8): 언제 열어도 앞날이고 요일이 맞게, 여는 날 기준으로 만든다.
// 기준은 한국 시각의 「오늘」이다. 브라우저가 다른 나라 시간대여도 같은 날짜가 나오고,
// 화면은 첫 그리기 뒤(useEffect)에 이 값을 써서 미리 만든 정적 화면과 어긋나지 않는다.
import { FIXED_HOLIDAY_MD } from '../../lib/hoursBranch.js';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

// 한국 시각 기준 오늘 0시를 UTC 날짜 값으로(연, 월, 일만 쓴다).
export function seoulDay(now = new Date()) {
  const t = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(t)) return seoulDay(new Date());
  const k = new Date(t + 9 * 3600 * 1000);   // 한국은 서머타임이 없어 +9시간 고정
  return Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate());
}

const DAY = 24 * 3600 * 1000;

// from(UTC 날짜 값)에서 적어도 minDays 뒤, 요일이 dow(0=일)인 첫 날.
export function nextDow(from, dow, minDays = 1) {
  let d = from + minDays * DAY;
  while (new Date(d).getUTCDay() !== dow) d += DAY;
  return d;
}

export function fmtDay(d) {
  const x = new Date(d);
  return `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일 ${DOW[x.getUTCDay()]}요일`;
}

// 양력 고정 공휴일(신정, 삼일절, 어린이날 등)이면 true. 운영 시간 판정과 같은 표를 쓴다.
// 설날·추석처럼 해마다 바뀌는 날은 표에 없어 거르지 못한다.
export function isFixedHoliday(d) {
  const x = new Date(d);
  const md = `${String(x.getUTCMonth() + 1).padStart(2, '0')}-${String(x.getUTCDate()).padStart(2, '0')}`;
  return FIXED_HOLIDAY_MD.includes(md);
}
// nextDow 와 같되 고정 공휴일이면 한 주 뒤 같은 요일로(다시 봄 12-28 밤: 12월 30일에 열면 예약이 1월 1일 신정이었다).
export function nextOpenDow(from, dow, minDays = 1) {
  let d = nextDow(from, dow, minDays);
  while (isFixedHoliday(d)) d += 7 * DAY;
  return d;
}

// 병원 체험의 지금 예약(다가오는 금요일, 적어도 이틀 뒤)과 옮길 시간 셋(그 뒤 화요일 둘, 목요일 하나). 공휴일은 건너뛴다.
export function clinicDates(now = new Date()) {
  const today = seoulDay(now);
  const current = nextOpenDow(today, 5, 2);
  const tue = nextOpenDow(current, 2, 1);
  const thu = nextOpenDow(tue, 4, 1);
  return {
    current: `${fmtDay(current)} 10:00`,
    options: [`${fmtDay(tue)} 오전 10:00`, `${fmtDay(tue)} 오후 3:00`, `${fmtDay(thu)} 오전 11:30`],
    days: { today, current, tue, thu },
  };
}

// 업종의 업무에 날짜를 넣는다. 날짜가 없는 업종(쇼핑몰, 공공 민원)은 그대로 돌려준다.
export function datedTask(ind, now) {
  if (!ind || ind.key !== 'clinic' || now == null) return ind?.task;
  const c = clinicDates(now);
  return {
    ...ind.task,
    options: c.options,
    rows: ind.task.rows.map(([k, v]) => (k === '지금 예약' ? [k, c.current] : [k, v])),
  };
}
