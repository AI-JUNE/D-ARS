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

// 공휴일 여러 건 한 번에 추가. 쉼표, 공백, 줄바꿈으로 구분한 텍스트를 읽는다.
// 반환: { added: 새로 추가된 날짜(정렬 목록 전체), invalid: 형식 오류 입력, duplicates: 이미 있거나 중복된 날짜 }
export function parseHolidayBulk(text, existing = []) {
  const tokens = String(text || '').split(/[\s,;]+/).filter(Boolean);
  const set = new Set(existing);
  const invalid = [];
  const duplicates = [];
  let count = 0;
  for (const t of tokens) {
    if (!isValidDate(t)) { invalid.push(t); continue; }
    if (set.has(t)) { duplicates.push(t); continue; }
    set.add(t);
    count += 1;
  }
  return { holidays: [...set].sort(), count, invalid, duplicates };
}

// 양력 고정일 공휴일(신정, 삼일절, 어린이날, 현충일, 광복절, 개천절, 한글날, 성탄절)을 연도별 날짜 문자열로 돌려준다.
// 설날, 추석, 부처님오신날, 대체공휴일, 임시공휴일은 해마다 달라 포함하지 않으므로 사용자가 직접 추가해야 한다.
export const FIXED_HOLIDAY_MD = ['01-01', '03-01', '05-05', '06-06', '08-15', '10-03', '10-09', '12-25'];
export function fixedHolidays(year) {
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) return [];
  return FIXED_HOLIDAY_MD.map((md) => `${y}-${md}`);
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
  const out = {
    hours: {
      weekdays,
      start: parseHHMM(h.start) === null ? base.hours.start : h.start,
      end: parseHHMM(h.end) === null ? base.hours.end : h.end,
    },
    holidays,
  };
  // 출구별 연결 노드 id. 지정하지 않은 출구는 노드 순서상 다음 노드로 이어진다.
  if (c.exits && typeof c.exits === 'object') {
    const exits = {};
    for (const x of EXITS) {
      const t = c.exits[x];
      if (Number.isInteger(t) && t >= 0) exits[x] = t;
    }
    if (Object.keys(exits).length > 0) out.exits = exits;
  }
  return out;
}

// 출구가 가리키는 노드 id. 지정이 없으면 순서상 다음 노드, 다음 노드가 없으면 null.
export function resolveExit(nodes, index, exitName) {
  const list = Array.isArray(nodes) ? nodes : [];
  const n = list[index];
  const t = n && n.config && n.config.exits ? n.config.exits[exitName] : undefined;
  if (t !== undefined && t !== null) return t;
  const next = list[index + 1];
  return next ? next.id : null;
}

// 출구 연결 대상 점검: 없는 노드, 자기 자신, 앞쪽 노드(되돌아가는 연결)를 찾아 문구로 돌려준다.
export function checkExitTargets(nodes, index) {
  const list = Array.isArray(nodes) ? nodes : [];
  const issues = [];
  EXITS.forEach((x) => {
    const target = resolveExit(list, index, x);
    if (target === null) { issues.push(`${x} 출구가 이어질 노드가 없습니다.`); return; }
    const pos = list.findIndex((m) => m && m.id === target);
    if (pos < 0) issues.push(`${x} 출구가 없는 노드를 가리킵니다.`);
    else if (pos === index) issues.push(`${x} 출구가 자기 자신을 가리킵니다.`);
    else if (pos < index) issues.push(`${x} 출구가 앞쪽 노드(#${pos + 1})로 되돌아갑니다.`);
  });
  return issues;
}

// 분기 요약: 출구마다 연결 대상(순번, 이름)을 돌려준다. 화면의 분기 목록과 미리 보기에 쓴다.
export function describeBranches(nodes, index) {
  const list = Array.isArray(nodes) ? nodes : [];
  return EXITS.map((x) => {
    const id = resolveExit(list, index, x);
    const pos = id === null ? -1 : list.findIndex((m) => m && m.id === id);
    return { exit: x, id, pos, label: pos >= 0 ? String(list[pos].label || '') : '', explicit: !!(list[index] && list[index].config && list[index].config.exits && list[index].config.exits[x] !== undefined) };
  });
}

// 미리 보기: 'YYYY-MM-DDTHH:mm'(한국 시간으로 해석)에 해당하는 출구와 연결 대상. 형식이 틀리면 null.
export function previewAt(nodes, index, localKst) {
  const m = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(String(localKst || ''));
  if (!m || !isValidDate(m[1])) return null;
  const n = (nodes || [])[index];
  if (!n || !n.config) return null;
  const at = new Date(`${m[1]}T${m[2]}:${m[3]}:00+09:00`);
  const r = classify(at, n.config.hours, n.config.holidays);
  const b = describeBranches(nodes, index).find((x) => x.exit === r.exit);
  return { exit: r.exit, reason: r.reason, target: b || null };
}

// 노드 연결 점검: 출구 3개가 모두 다음 노드를 가리켜야 한다. exits: { '업무시간': id, '공휴일': id, '시간 외': id }
export function checkExits(exits) {
  const missing = EXITS.filter((x) => !exits || exits[x] === undefined || exits[x] === null || exits[x] === '');
  return { ok: missing.length === 0, missing };
}
