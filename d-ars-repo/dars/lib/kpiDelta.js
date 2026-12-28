// lib/kpiDelta.js — 대시보드·통계 증감 배지를 부르는 쪽의 규칙(D36, 순수 함수)
//
// 고친 결함(재현함): 어제 200건 중 180건 완료, 오늘 아침 20건 중 19건 완료면 대시보드 「사용 완료율」 카드에
// 「89.4% 하락」이 떴다. 완료 건수(180 → 19)의 증감률을 비율 카드에 붙였고, 끝나지 않은 오늘을 어제 하루와 견줬다.
// 기록이 0건이어도 완료율이 「0%」였다.
//  · 비율 카드는 비율끼리 견준다(%p). 하루의 완료율 = 완료 / 멀티모달 전환.
//  · 마지막 줄이 한국 날짜로 오늘(또는 그 뒤)이면 빼고, 끝난 하루끼리만 견준다(건수 배지도 같음).
//  · 기록 0건은 「기록 없음」.
// lastDelta(lib/kpi.js)의 셈은 기존 시험이 고정하므로 그대로 쓴다.
import { lastDelta, completionRate } from './kpi.js';
import { dayKey, seoulToday } from './statsRange.js';

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** 끝난 하루만 남긴다: 한국 날짜로 오늘 이후인 줄을 뺀다. 날짜를 읽을 수 없는 줄은 그대로 둔다(견본 자료 등). */
export function completeDays(rows, now = new Date()) {
  const list = Array.isArray(rows) ? rows : [];
  const today = seoulToday(now);
  if (!today) return list;
  return list.filter((r) => {
    const k = r && r.day != null ? dayKey(r.day) : null;
    return !k || k < today;
  });
}

/** 건수 배지: 끝난 하루 둘(마지막 둘)의 증감률. */
export function dayDelta(rows, key, now = new Date()) {
  return lastDelta(completeDays(rows, now), key);
}

/** 하루의 비율(%). 분모가 0 이면 null. */
export function rateOf(row, numKey, denKey) {
  const den = num(row && row[denKey]);
  if (den <= 0) return null;
  return (num(row && row[numKey]) / den) * 100;
}

/** 비율 배지: 끝난 하루 둘의 비율 차이(%p, 소수 1자리). 표본 부족·분모 0·변화 없음이면 null. */
export function rateDelta(rows, numKey, denKey, now = new Date()) {
  const list = completeDays(rows, now);
  if (list.length < 2) return null;
  const cur = rateOf(list[list.length - 1], numKey, denKey);
  const prev = rateOf(list[list.length - 2], numKey, denKey);
  if (cur === null || prev === null) return null;
  const diff = cur - prev;
  const r = Math.round(Math.abs(diff) * 10) / 10;
  if (r === 0) return null;
  return { text: `${r}%p`, dir: diff > 0 ? 'up' : 'down' };
}

export const NO_RECORDS = '기록 없음';
/** 완료율 카드 글: 집계 기록이 0건이면 「기록 없음」, 아니면 「n%」. 아직 못 받았으면(null) 「-」. */
export function completionText(agg) {
  if (!agg || typeof agg !== 'object') return '-';
  if (num(agg.total) <= 0) return NO_RECORDS;
  return `${completionRate(agg)}%`;
}
