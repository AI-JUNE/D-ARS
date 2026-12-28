// 시연 화면의 운영 통계 자료(만들어 낸 값). 메뉴별 건수 한 벌에서 전체, 날짜별, 비율을 모두 센다.
// 메뉴마다 [화면 열림, 완료 비율, 상담사 연결 비율]
const BASE = {
  shop: [[412, 0.82, 0.12], [506, 0.88, 0.07], [298, 0.58, 0.31], [151, 0.86, 0.06], [204, 0.63, 0.25], [118, 0.71, 0.19]],
  clinic: [[486, 0.84, 0.11], [341, 0.72, 0.2], [173, 0.89, 0.07], [264, 0.93, 0.03], [228, 0.94, 0.02], [97, 0.61, 0.28]],
  civic: [[367, 0.76, 0.16], [421, 0.85, 0.09], [289, 0.91, 0.05], [186, 0.57, 0.34], [158, 0.93, 0.03], [122, 0.68, 0.21]],
};
// 두 주치 날짜별 몫(월요일부터)
const DAY_SHARE = [
  [9.4, 8.6, 7.9, 8.2, 9.1, 4.3, 2.9, 9.9, 8.1, 8.8, 7.6, 8.7, 3.9, 2.6],
  [10.8, 8.9, 8.1, 7.7, 9.3, 3.6, 0.9, 11.2, 9.2, 7.8, 8.4, 9.6, 3.7, 0.8],
  [10.1, 9.3, 8.8, 8.5, 9.4, 1.6, 1.2, 10.6, 9, 9.5, 8.1, 9.8, 2.2, 1.9],
];
export const OUTCOMES = ['화면에서 완료', '상담사 연결', '도중 종료'];
export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** 합을 지키며 몫대로 나눈다(소수가 큰 자리부터 하나씩 더한다). */
export function split(total, shares) {
  const sum = shares.reduce((a, x) => a + x, 0);
  const raw = shares.map((x) => (total * x) / sum);
  const out = raw.map(Math.floor);
  const left = total - out.reduce((a, x) => a + x, 0);
  raw.map((x, i) => [x - out[i], i]).sort((a, z) => z[0] - a[0]).slice(0, left).forEach(([, i]) => { out[i] += 1; });
  return out;
}

export function demoStats(key) {
  const menus = BASE[key].map(([total, done, agent]) => {
    const d = Math.round(total * done);
    const a = Math.round(total * agent);
    return { total, counts: [d, a, total - d - a] };
  });
  const counts = [0, 1, 2].map((k) => menus.reduce((a, m) => a + m.counts[k], 0));
  const shares = DAY_SHARE[Object.keys(BASE).indexOf(key)];
  // 결과마다 날짜 몫을 조금씩 달리해 날마다 비율이 똑같아 보이지 않게 한다.
  const lines = counts.map((c, k) => split(c, shares.map((x, i) => x * (1 + (((i * 5 + k * 3) % 7) - 3) * 0.05 * k))));
  const days = shares.map((_, i) => {
    const c = lines.map((l) => l[i]);
    return { week: i < 7 ? '지난주' : '이번 주', weekday: WEEKDAYS[i % 7], counts: c, total: c.reduce((a, x) => a + x, 0) };
  });
  return { total: counts.reduce((a, x) => a + x, 0), counts, menus, days };
}
