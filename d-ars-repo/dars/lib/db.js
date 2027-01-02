import { neon, types } from '@neondatabase/serverless';
import { cacheControl } from './cacheHeader.js';
export const hasDB = !!process.env.DATABASE_URL;
// date 칸(1082)은 'YYYY-MM-DD' 글자 그대로 받는다. 드라이버 기본값은 서버 시간대의 0시 Date 라, 한국 시간대 서버에서는
// 응답에 전날 15:00Z 로 실려 통계의 월별 묶음이 하루 밀리고 정산의 계약일이 비었다.
types.setTypeParser(1082, (v) => v);
// cache: 'no-store' 를 빼지 않는다(12-31). Neon 드라이버는 조회를 fetch 로 보내는데, Next.js 가 같은 조회문의 답을
// 디스크(.next/cache/fetch-cache)에 두고 다시 써서, 콜봇이 단계를 넘겨도 고객 화면이 첫 단계에 머물고 DB 가 죽어도 상태 확인이 정상으로 나왔다.
export const DB_OPTIONS = { fetchOptions: { cache: 'no-store' } };
export const sql = hasDB ? neon(process.env.DATABASE_URL, DB_OPTIONS) : null;

// 읽기 API 공통 JSON 응답: CDN 엣지 캐시로 반복 조회를 즉시 응답
export function jsonCached(data, seconds = 60) {
  return Response.json(data, {
    headers: { 'Cache-Control': cacheControl(seconds) },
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
  try { return { ok: true, value: await run() }; } catch (e) {
    console.error('DB error:', e?.message);
    // code: Postgres 오류 번호(23505 = 같은 번호가 이미 있음). 내부 상세는 응답에 싣지 않는다.
    return { ok: false, code: typeof e?.code === 'string' ? e.code : null };
  }
}
// 조회용(D13): DB 가 없는 체험 상태면 { ok:true, value:null } → 부르는 쪽이 지금처럼 견본 자료를 쓴다.
// DB 가 설정된 채 오류면 { ok:false } → 부르는 쪽이 dbUnavailable()(503, no-store)을 준다.
// 종전 safe() 는 오류를 견본 자료로 덮어 DB 가 죽어도 200 과 지어낸 숫자가 나갔다.
export async function load(run) {
  if (!hasDB) return { ok: true, value: null };
  return attempt(run);
}
// 다시 봄(D9): 같은 번호로 만들기는 잠시 뒤 다시 해도 안 되므로 503 이 아니라 409 로 가른다.
export const isDuplicate = (r) => !!r && r.ok === false && r.code === '23505';
export function dbConflict() {
  return Response.json({ ok: false, error: 'duplicate id', code: 'DUPLICATE_ID' },
    { status: 409, headers: { 'Cache-Control': 'no-store' } });
}
// 만들기 공통(시나리오, 문서): 사용자가 번호를 주지 않았을 때 자동 번호가 겹치면 새 번호로 두 번까지 다시 넣는다.
// 사용자가 준 번호가 겹치면 바로 409. DB 오류는 503. 성공한 행이 없으면(드묾) 503.
export async function insertWithId({ givenId, makeId, run }) {
  let id = givenId || makeId(0);
  for (let i = 0; ; i++) {
    const r = await attempt(() => run(id));
    if (r.ok) return r.value ? { row: r.value } : { res: dbUnavailable() };
    if (!isDuplicate(r)) return { res: dbUnavailable() };
    if (givenId || i >= 2) return { res: dbConflict() };
    id = makeId(i + 1);
  }
}
// DB 오류 응답(내부 상세는 싣지 않는다). no-store 로 캐시되지 않게 한다.
export function dbUnavailable() {
  return Response.json({ ok: false, error: 'db unavailable', code: 'DB_UNAVAILABLE' },
    { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } });
}
