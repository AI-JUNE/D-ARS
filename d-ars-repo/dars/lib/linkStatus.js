// 왼쪽 아래 데이터베이스 표시(12-31). 종전에는 DB 가 없는 체험 상태에서도 「데이터베이스 연결됨」이 고정 글자로 보였다.
export function dbStatus(health) {
  const db = health && typeof health === 'object' ? health.db : null;
  if (db === 'connected') return { tone: 'ok', label: '데이터베이스 연결됨' };
  if (db === 'demo-fallback') return { tone: 'off', label: '체험용 샘플 데이터' };
  if (db === 'error') return { tone: 'bad', label: '데이터베이스 연결 오류' };
  return { tone: 'wait', label: '연결 상태 확인 중' };
}

// 도움말 위 네 칸. 설정 유무와 DB 조회 결과만 적는다(실제 발송과 통화는 확인하지 않으므로 「정상」이라 쓰지 않는다).
export function helpStatus(health) {
  const wait = !health || typeof health !== 'object';
  const dep = (name) => (Array.isArray(health?.deps) ? health.deps.find((x) => x && x.name === name)?.status : null);
  const set = (s) => (s === 'ok' ? '설정됨' : s === 'not-configured' ? '미설정' : s ? '점검' : '확인 중');
  const db = { connected: '연결됨', 'demo-fallback': '샘플', error: '오류' };
  return [
    ['시스템 상태', wait ? '확인 중' : health.ok === true ? '정상' : '점검'],
    ['콜봇 연동', set(dep('callbot'))],
    ['문자발송 연동', set(dep('sms-gateway'))],
    ['데이터베이스', db[health?.db] || '확인 중'],
  ];
}

// 페이지 머리 연동 상태 표시(PolyFlow 9). 측정하지 않은 「정상」을 쓰지 않는다.
// /api/health 응답의 콜봇 항목만 읽는다. 설정 유무만 알 수 있으므로 「연동 정상」은
// 설정이 있고 조회가 성공했을 때에 한해 「연동 설정됨」으로 적는다(실호출 확인 전).
//   settled: 설정 있음 → { tone: 'ok',   label: '콜봇 연동 설정됨' }
//   unset  : 설정 없음 → { tone: 'off',  label: '콜봇 연동 안 됨(샘플 데이터)' }
//   error  : 오류 상태 → { tone: 'bad',  label: '콜봇 연동 오류' }
//   unknown: 조회 전·실패 → { tone: 'wait', label: '연동 상태 확인 중' }
export function linkStatus(health) {
  if (!health || typeof health !== 'object' || !Array.isArray(health.deps)) {
    return { tone: 'wait', label: '연동 상태 확인 중' };
  }
  const d = health.deps.find((x) => x && x.name === 'callbot');
  if (!d) return { tone: 'wait', label: '연동 상태 확인 중' };
  if (d.status === 'ok') return { tone: 'ok', label: '콜봇 연동 설정됨' };
  if (d.status === 'not-configured') return { tone: 'off', label: '콜봇 연동 안 됨(샘플 데이터)' };
  if (d.status === 'error' || d.status === 'degraded') return { tone: 'bad', label: '콜봇 연동 오류' };
  return { tone: 'wait', label: '연동 상태 확인 중' };
}
