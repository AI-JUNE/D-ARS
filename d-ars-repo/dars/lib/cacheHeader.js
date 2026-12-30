// lib/cacheHeader.js: 조회 응답의 저장(캐시) 표시 한 곳
//
// 체험 상태(로그인 없음)의 견본 자료는 앞단이 함께 저장해도 된다(public, s-maxage).
// 로그인을 켠 설치본(AUTH_ENFORCE=1)의 응답은 로그인한 사람의 업무 자료라, 앞단에 저장되면
// 로그인하지 않은 요청에 그대로 나갈 수 있다. 그때는 어디에도 저장하지 않게 한다.
export function cacheControl(seconds, staleSeconds = seconds * 5) {
  if (process.env.AUTH_ENFORCE === '1') return 'private, no-store';
  return `public, s-maxage=${seconds}, stale-while-revalidate=${staleSeconds}`;
}
