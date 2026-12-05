// lib/statsGroup.js — 일별 통계를 주별, 월별로 묶는 순수 함수(집계 단위 선택용)
// 합계만 계산하며 추정값은 만들지 않는다. day 가 날짜 형식이 아닌 행은 건너뛴다.

export const UNIT_PRESETS = [
  { key: 'day', label: '일별', suffix: '일' },
  { key: 'week', label: '주별', suffix: '주' },
  { key: 'month', label: '월별', suffix: '개월' },
];
export const DEFAULT_UNIT = 'day';

const SUM_KEYS = ['inbound', 'multimodal', 'completed', 'dropped'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function readUnit(v) {
  return UNIT_PRESETS.some((u) => u.key === v) ? v : DEFAULT_UNIT;
}

export function unitSuffix(unit) {
  return (UNIT_PRESETS.find((u) => u.key === unit) || UNIT_PRESETS[0]).suffix;
}

function dayOf(v) {
  const s = String(v ?? '').slice(0, 10);
  if (!DAY_RE.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

// 그 주 월요일(UTC) 날짜 키
function weekStart(key) {
  const d = new Date(key + 'T00:00:00Z');
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

// rows: [{ day, inbound, multimodal, completed, dropped }]. 반환 행의 day 는 묶음 시작일(월별은 1일).
export function groupDaily(rows, unit = DEFAULT_UNIT) {
  const list = Array.isArray(rows) ? rows : [];
  const u = readUnit(unit);
  const out = new Map();
  for (const r of list) {
    const k = dayOf(r?.day);
    if (!k) continue;
    const g = u === 'week' ? weekStart(k) : u === 'month' ? k.slice(0, 7) + '-01' : k;
    let acc = out.get(g);
    if (!acc) {
      acc = { day: g };
      for (const key of SUM_KEYS) acc[key] = 0;
      out.set(g, acc);
    }
    for (const key of SUM_KEYS) acc[key] += Number(r[key]) || 0;
  }
  return [...out.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}
