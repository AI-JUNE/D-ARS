import { neon } from '@neondatabase/serverless';
export const hasDB = !!process.env.DATABASE_URL;
export const sql = hasDB ? neon(process.env.DATABASE_URL) : null;

// 읽기 API 공통 JSON 응답: CDN 엣지 캐시로 반복 조회를 즉시 응답
export function jsonCached(data, seconds = 60) {
  return Response.json(data, {
    headers: { 'Cache-Control': `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 5}` },
  });
}
// DB 쿼리를 안전하게 실행: 오류(테이블 없음/지연 등) 시 폴백 반환 → 화면이 멈추지 않음
export async function safe(run, fallback) {
  if (!hasDB) return fallback;
  try { return await run(); } catch (e) { console.error('DB fallback:', e?.message); return fallback; }
}
// 저장과 꼭 필요한 조회용(D9): 폴백 값을 성공처럼 돌려주지 않는다.
// DB 가 설정된 채 오류가 나면 { ok:false } → 라우트가 503 을 준다(새로 고침하면 사라지는 「저장했습니다」 방지).
// DB 가 없는 체험 상태는 부르는 쪽이 hasDB 로 먼저 갈라 지금처럼 둔다.
export async function attempt(run) {
  try { return { ok: true, value: await run() }; } catch (e) { console.error('DB error:', e?.message); return { ok: false }; }
}
// DB 오류 응답(내부 상세는 싣지 않는다). no-store 로 캐시되지 않게 한다.
export function dbUnavailable() {
  return Response.json({ ok: false, error: 'db unavailable', code: 'DB_UNAVAILABLE' },
    { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } });
}
