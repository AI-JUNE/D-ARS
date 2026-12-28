// 운영 시간 분기(PolyFlow 보이는 ARS 줄: 업무시간, 공휴일, 시간 외 3출구). 순수 함수, 저장소와 네트워크를 쓰지 않는다.
// 공휴일 달력은 hub 공통 달력이 연결되기 전까지 호출 쪽이 날짜 목록('YYYY-MM-DD')을 넘긴다.
export const EXITS = ['업무시간', '공휴일', '시간 외'];

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseHHMM(s) {
  const m = HHMM.exec(String(s || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// 종료 시각 전용: '24:00'(자정까지 운영)을 1440 분으로 읽는다.
export function parseEndHHMM(s) {
  return s === '24:00' ? 1440 : parseHHMM(s);
}

// 임시 휴무 기간: [{from:'YYYY-MM-DD', to:'YYYY-MM-DD'}], 양끝 날짜 포함. 형식이 틀리거나 from > to 인 항목은 버린다.
export function sanitizeClosures(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((c) => c && typeof c === 'object' && isValidDate(c.from) && isValidDate(c.to) && c.from <= c.to)
    .map((c) => ({ from: c.from, to: c.to }))
    .slice(0, 100);
}

// 편집 화면의 임시 휴무 추가(D7). to 를 비우면 하루짜리. 반환 { closures, error }(오류면 목록은 그대로).
export function addClosure(list, from, to) {
  const cur = sanitizeClosures(list);
  const f = String(from || '').trim();
  const t = String(to || '').trim() || f;
  if (!isValidDate(f) || !isValidDate(t)) return { closures: cur, error: '휴무 날짜는 2026-12-25 형식으로 입력하세요.' };
  if (f > t) return { closures: cur, error: '휴무 끝 날짜가 시작 날짜보다 앞입니다.' };
  if (cur.some((c) => c.from === f && c.to === t)) return { closures: cur, error: '이미 등록된 휴무 기간입니다.' };
  if (cur.length >= 100) return { closures: cur, error: '임시 휴무는 100건까지 등록할 수 있습니다.' };
  return { closures: [...cur, { from: f, to: t }].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)), error: '' };
}

// 24시간 운영(00:00~24:00)인지. 편집 화면의 「24시간 운영」 선택 칸이 쓴다(저장 구조는 그대로 start, end).
export const ALL_DAY = Object.freeze({ start: '00:00', end: '24:00' });
export function isAllDay(hours) {
  return !!hours && hours.start === ALL_DAY.start && hours.end === ALL_DAY.end;
}

// 운영 시간 한 줄 설명(편집 화면 표시용). 야간 구간이면 「다음 날」을 붙인다.
export function describeHours(hours) {
  const h = hours || {};
  if (!isOvernight(h)) return `${h.start || ''}~${h.end || ''}`;
  return `${h.start}~다음 날 ${h.end}`;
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

// 야간 구간(D7): 시작이 종료보다 늦으면(예: 22:00~06:00) 다음 날 새벽까지 이어지는 운영으로 읽는다.
// 저장 구조는 그대로(start, end 두 값)다. 요일은 구간이 「시작하는 날」 기준이다
// (금요일에 체크하면 금 22:00 ~ 토 06:00).
export function isOvernight(hours) {
  const s = parseHHMM(hours && hours.start);
  const e = parseEndHHMM(hours && hours.end);
  return s !== null && e !== null && e !== 1440 && s > e;
}

// 설정 검증. hours: { weekdays:[0..6], start:'09:00', end:'18:00' }(0=일요일)
export function validateHours(hours) {
  const issues = [];
  const h = hours || {};
  const s = parseHHMM(h.start);
  const e = parseEndHHMM(h.end);
  if (s === null) issues.push('시작 시각 형식이 올바르지 않습니다.');
  if (e === null) issues.push('종료 시각 형식이 올바르지 않습니다.');
  // 다시 봄(12-28 밤): 편집 화면의 시각 칸은 24:00 을 입력할 수 없으므로 「00:00~24:00 으로 입력」 대신 선택 칸을 안내한다.
  if (s !== null && e !== null && s === e) issues.push('시작과 종료 시각이 같습니다. 하루 종일 운영하면 「24시간 운영」을 선택하세요.');
  const night = isOvernight(h);
  if (!Array.isArray(h.weekdays) || h.weekdays.length === 0) issues.push('운영 요일이 비어 있습니다.');
  else if (h.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) issues.push('운영 요일 값이 올바르지 않습니다.');
  // 점심시간(선택): 둘 다 비어 있거나 둘 다 운영 시간 안에서 시작 < 종료여야 한다.
  const bs = h.breakStart ? parseHHMM(h.breakStart) : undefined;
  const be = h.breakEnd ? parseEndHHMM(h.breakEnd) : undefined;
  if (!!h.breakStart !== !!h.breakEnd) issues.push('점심시간은 시작과 종료를 함께 입력해야 합니다.');
  else if (h.breakStart) {
    if (bs === null || be === null || h.breakStart === '24:00') issues.push('점심시간 형식이 올바르지 않습니다.');
    else if (bs >= be) issues.push('점심시간 종료는 시작보다 늦어야 합니다.');
    else if (s !== null && e !== null && s !== e) {
      // 야간 구간이면 자정 앞(시작~24:00) 또는 자정 뒤(00:00~종료) 한쪽 안에 있어야 한다(자정을 넘는 휴게는 받지 않음).
      const inside = night ? (bs >= s) || (be <= e) : (bs >= s && be <= e);
      if (!inside) issues.push('점심시간은 운영 시간 안에 있어야 합니다.');
    }
  }
  return { ok: issues.length === 0, issues };
}

// 한국 표준시 기준 날짜와 시각으로 분기 출구를 정한다. now 는 Date.
// 우선순위: 임시 휴무 > 공휴일 > 요일 > 점심시간 > 운영 시간. closures 는 4번째 인자(선택).
export function classify(now, hours, holidays = [], closures = []) {
  const v = validateHours(hours);
  if (!v.ok || !(now instanceof Date) || Number.isNaN(now.getTime())) return { exit: '시간 외', reason: 'invalid' };
  const kst = new Date(now.getTime() + 9 * 3600 * 1000);
  const ymd = kst.toISOString().slice(0, 10);
  if (sanitizeClosures(closures).some((c) => ymd >= c.from && ymd <= c.to)) return { exit: '시간 외', reason: 'closure', date: ymd };
  if (Array.isArray(holidays) && holidays.includes(ymd)) return { exit: '공휴일', reason: 'holiday', date: ymd };
  const minutes = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const s = parseHHMM(hours.start);
  const e = parseEndHHMM(hours.end);
  const dow = kst.getUTCDay();
  // 야간 구간: 자정 앞은 오늘 요일, 자정 뒤 새벽은 어제 요일로 본다. 공휴일과 임시 휴무는 그 순간의 날짜로 본다.
  const open = isOvernight(hours)
    ? (minutes >= s && hours.weekdays.includes(dow)) || (minutes < e && hours.weekdays.includes((dow + 6) % 7))
    : hours.weekdays.includes(dow) && minutes >= s && minutes < e;
  if (open && hours.breakStart && minutes >= parseHHMM(hours.breakStart) && minutes < parseEndHHMM(hours.breakEnd)) {
    return { exit: '시간 외', reason: 'break', date: ymd };
  }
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
      end: parseEndHHMM(h.end) === null ? base.hours.end : h.end,
    },
    holidays,
  };
  if (h.breakStart && h.breakEnd && parseHHMM(h.breakStart) !== null && parseEndHHMM(h.breakEnd) !== null) {
    out.hours.breakStart = h.breakStart;
    out.hours.breakEnd = h.breakEnd;
  }
  const closures = sanitizeClosures(c.closures);
  if (closures.length > 0) out.closures = closures;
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
// D28: 저장하면 sanitizeConfig 가 「다른 시각」으로 바꿔 버리는 입력을 저장 앞에서 찾는다.
// 종전에는 평일 22:00~(종료 빈칸)이 22:00~다음 날 18:00 으로 저장돼 화요일 오후 2시가 업무시간이 됐고,
// 점심 시작만 넣으면 점심시간이 말없이 사라졌다. 칸이 아예 없는(undefined) 설정의 기본값 채우기,
// 점심 두 칸 모두 비움, 24:00, 야간 구간은 바뀌는 것이 없으므로 막지 않는다.
// 반환: 문장 목록(비면 저장해도 됨). 시작과 끝이 같음 같은 배포 전 점검 항목은 여기서 보지 않는다(임시 저장 허용).
export function hoursSaveIssues(cfg) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const h = c.hours && typeof c.hours === 'object' ? c.hours : null;
  if (!h) return [];
  const issues = [];
  const given = (k) => h[k] !== undefined && h[k] !== null;
  if (given('start') && parseHHMM(h.start) === null) issues.push(String(h.start).trim() ? '시작 시각 형식이 올바르지 않습니다.' : '시작 시각이 비어 있습니다.');
  if (given('end') && parseEndHHMM(h.end) === null) issues.push(String(h.end).trim() ? '종료 시각 형식이 올바르지 않습니다.' : '종료 시각이 비어 있습니다.');
  const bs = given('breakStart') ? String(h.breakStart).trim() : '';
  const be = given('breakEnd') ? String(h.breakEnd).trim() : '';
  if (!!bs !== !!be) issues.push('점심시간은 시작과 종료를 함께 입력하거나 두 칸을 모두 비워야 합니다.');
  else if (bs && (parseHHMM(h.breakStart) === null || parseEndHHMM(h.breakEnd) === null)) issues.push('점심시간 형식이 올바르지 않습니다.');
  return issues;
}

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
  const r = classify(at, n.config.hours, n.config.holidays, n.config.closures);
  const b = describeBranches(nodes, index).find((x) => x.exit === r.exit);
  return { exit: r.exit, reason: r.reason, target: b || null };
}

// 노드 연결 점검: 출구 3개가 모두 다음 노드를 가리켜야 한다. exits: { '업무시간': id, '공휴일': id, '시간 외': id }
export function checkExits(exits) {
  const missing = EXITS.filter((x) => !exits || exits[x] === undefined || exits[x] === null || exits[x] === '');
  return { ok: missing.length === 0, missing };
}
