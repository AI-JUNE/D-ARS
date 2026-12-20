// 운영 시간 분기(PolyFlow 보이는 ARS 줄: 업무시간, 공휴일, 시간 외 3출구). 순수 함수, 저장소와 네트워크를 쓰지 않는다.
// 공휴일 달력은 hub 공통 달력이 연결되기 전까지 호출 쪽이 날짜 목록('YYYY-MM-DD')을 넘긴다.
export const EXITS = ['업무시간', '공휴일', '시간 외'];

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseHHMM(s) {
  const m = HHMM.exec(String(s || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function isValidDate(s) {
  const m = YMD.exec(String(s || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// 설정 검증. hours: { weekdays:[0..6], start:'09:00', end:'18:00' }(0=일요일)
export function validateHours(hours) {
  const issues = [];
  const h = hours || {};
  const s = parseHHMM(h.start);
  const e = parseHHMM(h.end);
  if (s === null) issues.push('시작 시각 형식이 올바르지 않습니다.');
  if (e === null) issues.push('종료 시각 형식이 올바르지 않습니다.');
  if (s !== null && e !== null && s >= e) issues.push('종료 시각은 시작 시각보다 늦어야 합니다.');
  if (!Array.isArray(h.weekdays) || h.weekdays.length === 0) issues.push('운영 요일이 비어 있습니다.');
  else if (h.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) issues.push('운영 요일 값이 올바르지 않습니다.');
  return { ok: issues.length === 0, issues };
}

// 한국 표준시 기준 날짜와 시각으로 분기 출구를 정한다. now 는 Date.
export function classify(now, hours, holidays = []) {
  const v = validateHours(hours);
  if (!v.ok || !(now instanceof Date) || Number.isNaN(now.getTime())) return { exit: '시간 외', reason: 'invalid' };
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const ymd = kst.toISOString().slice(0, 10);
  if (Array.isArray(holidays) && holidays.includes(ymd)) return { exit: '공휴일', reason: 'holiday', date: ymd };
  const minutes = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const open = hours.weekdays.includes(kst.getUTCDay())
    && minutes >= parseHHMM(hours.start) && minutes < parseHHMM(hours.end);
  return open ? { exit: '업무시간', reason: 'open', date: ymd } : { exit: '시간 외', reason: 'closed', date: ymd };
}

// 새 노드의 기본 설정(평일 09:00~18:00, 공휴일 없음).
export function defaultConfig() {
  return { hours: { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }, holidays: [] };
}

// 저장 전 설정 정리. 알 수 없는 값은 버리고, 날짜 형식이 틀린 공휴일은 제외하며 최대 400건으로 자른다.
export function sanitizeConfig(cfg) {
  const base = defaultConfig();
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const h = c.hours && typeof c.hours === 'object' ? c.hours : {};
  const weekdays = Array.isArray(h.weekdays)
    ? [...new Set(h.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
    : base.hours.weekdays;
  const holidays = Array.isArray(c.holidays)
    ? [...new Set(c.holidays.map((d) => String(d).trim()).filter(isValidDate))].sort().slice(0, 400)
    : [];
  return {
    hours: {
      weekdays,
      start: parseHHMM(h.start) === null ? base.hours.start : h.start,
      end: parseHHMM(h.end) === null ? base.hours.end : h.end,
    },
    holidays,
  };
}

// 노드 연결 점검: 출구 3개가 모두 다음 노드를 가리켜야 한다. exits: { '업무시간': id, '공휴일': id, '시간 외': id }
export function checkExits(exits) {
  const missing = EXITS.filter((x) => !exits || exits[x] === undefined || exits[x] === null || exits[x] === '');
  return { ok: missing.length === 0, missing };
}
