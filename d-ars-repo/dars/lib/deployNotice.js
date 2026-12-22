// 시나리오 저장(배포) 전 안내 문구(PolyFlow 7번 항목). 순수 함수라 화면과 테스트가 같이 쓴다.
// 실제 런타임 버전 전환은 콜 서버 연동이 필요하므로 「적용 예정」으로만 적고 완료로 단정하지 않는다.

function toVersion(v) {
  if (typeof v !== 'number' && !(typeof v === 'string' && v.trim() !== '')) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export function nextVersion(current) {
  const n = toVersion(current);
  return n === null ? null : n + 1;
}

export function deployNotice(current) {
  const next = nextVersion(current);
  if (next === null) return null;
  return {
    next,
    label: `v${next}`,
    text: `저장하면 v${next}로 올라갑니다. 진행 중인 통화는 이전 버전으로 끝나고, 신규 인입부터 v${next}가 적용될 예정입니다.`,
    note: '실제 운영 서버의 버전 전환은 콜 서버 연동 후에 동작합니다. 현재는 저장과 버전 기록만 처리합니다.',
  };
}
