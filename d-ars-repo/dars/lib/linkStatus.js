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
