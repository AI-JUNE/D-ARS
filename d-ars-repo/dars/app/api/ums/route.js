import { hasDB, sql, load, attempt, dbUnavailable } from '@/lib/db';
import { demoUms } from '@/lib/demo';
import { readJson, badRequest, clampStr } from '@/lib/validate';
import { guardWrite } from '@/lib/auth';
import { parseListParams, likeParam, filterRows, sliceRows, listResponse } from '@/lib/paginate';
import { parseSortParams, orderBySql, sortRowsBy } from '@/lib/sortParams';
// 정렬 화이트리스트·검색 필드는 lib/listSorts.js 로 단일화(중복 스펙 제거).
// 검색 대상은 서비스·서류·상태 — 전화번호(PII)는 정렬 대상이지만 서버 검색 대상이 아니다(기존 정책 유지).
import { UMS_SORTS, UMS_SEARCH_FIELDS } from '@/lib/listSorts';
import { parseRangeParams, rangeBounds, filterByDate } from '@/lib/statsRange';
import { consume, ipKey } from '@/lib/apiLimits';
import { UMS_TEST_STATUS } from '@/lib/services';
export const dynamic = 'force-dynamic';

// **기간 파라미터(2026-07-13 야간)**: `?days=N` 또는 `?from=&to=` (lib/statsRange).
//   - 발송 로그는 감사·정산 대상이라 "지난 30일 발송분만" 같은 구간 조회가 필요했다(기존엔 전 기간 고정).
//   - 목록·총계(KPI)·내보내기가 **모두 같은 구간**을 참조하므로 화면 숫자와 파일 내용이 어긋나지 않는다.
//   - 날짜는 `strictDay` 검증을 통과한 `YYYY-MM-DD` 만 **$n 바인딩**으로 전달(문자열 보간 없음) → 인젝션 무관.
//   - 파라미터가 없으면 from/to = null → 기존 쿼리 결과와 동일(**완전 하위호환**). 전화번호(PII) 처리 불변.
export async function GET(req) {
  // 읽기 과다요청 완화(정책: lib/apiLimits.read — 사무실 공유 IP 를 감안한 넉넉한 한도).
  // CDN 캐시를 우회하는 스크래핑만 걸리도록 정상 폴링 대비 수십 배로 잡았다.
  const overRead = consume('read', ipKey(req));
  if (overRead) return overRead;
  const status = new URL(req.url).searchParams.get('status');
  const hasStatus = !!(status && status !== '전체');
  const p = parseListParams(req.url, { limit: 100 });
  const like = likeParam(p.q);
  const sort = parseSortParams(req.url, UMS_SORTS);
  const order = orderBySql(sort, UMS_SORTS, 'id asc'); // 데모 폴백(sortRowsBy)과 동일한 2차 정렬
  const range = parseRangeParams(req.url);
  const { from: rf, to: rt } = rangeBounds(range);
  // D15: real=1 이면 「시험」 기록을 뺀다(발송 실적 KPI·대시보드용). 목록은 real 없이 불러 시험 기록도 「시험」으로 보인다.
  const realOnly = new URL(req.url).searchParams.get('real') === '1';
  const exVal = realOnly && status !== UMS_TEST_STATUS ? UMS_TEST_STATUS : null;
  const q = await load(async () => {
    let rows;
    if (order) {
      // 정렬 지정 시에만 함수 호출 형태(값은 $1.. 바인딩, ORDER BY 는 화이트리스트 상수).
      const cond = [];
      const args = [];
      if (hasStatus) { args.push(status); cond.push(`status=$${args.length}`); }
      if (exVal) { args.push(exVal); cond.push(`status is distinct from $${args.length}`); }
      if (like) {
        args.push(like);
        const i = args.length;
        cond.push(hasStatus
          ? `(service ilike $${i} or doc ilike $${i})`
          : `(service ilike $${i} or doc ilike $${i} or status ilike $${i})`);
      }
      if (rf && rt) {
        args.push(rf, rt);
        const i = args.length - 1;
        // D17: 날짜 경계는 한국 자정(DB 시간대 설정과 무관)
        cond.push(`sent_at >= ($${i}::date::timestamp at time zone 'Asia/Seoul') and sent_at < (($${i + 1}::date + 1)::timestamp at time zone 'Asia/Seoul')`);
      }
      const where = cond.length ? `where ${cond.join(' and ')}` : '';
      args.push(p.limit, p.offset);
      const n = args.length - 1;
      rows = await sql(
        `select id,sent_at,phone,service,doc,status from ums_log ${where} order by ${order} limit $${n} offset $${n + 1}`,
        args
      );
    } else {
      // 태그드 템플릿 경로: 조건을 늘리지 않고 null 통과 패턴으로 표현한다(파라미터 없으면 기존 결과와 동일).
      const stVal = hasStatus ? status : null;
      rows = await sql`select id,sent_at,phone,service,doc,status from ums_log
        where (${stVal}::text is null or status = ${stVal})
          and (${exVal}::text is null or status is distinct from ${exVal})
          and (${like}::text is null or service ilike ${like} or doc ilike ${like} or (${stVal}::text is null and status ilike ${like}))
          and (${rf}::text is null or sent_at >= (${rf}::date::timestamp at time zone 'Asia/Seoul'))
          and (${rt}::text is null or sent_at < ((${rt}::date + 1)::timestamp at time zone 'Asia/Seoul'))
        order by sent_at desc limit ${p.limit} offset ${p.offset}`;
    }
    const cnt = await sql`select count(*)::int as n from ums_log
      where (${hasStatus ? status : null}::text is null or status = ${hasStatus ? status : null})
        and (${exVal}::text is null or status is distinct from ${exVal})
        and (${like}::text is null or service ilike ${like} or doc ilike ${like} or (${hasStatus ? status : null}::text is null and status ilike ${like}))
        and (${rf}::text is null or sent_at >= (${rf}::date::timestamp at time zone 'Asia/Seoul'))
        and (${rt}::text is null or sent_at < ((${rt}::date + 1)::timestamp at time zone 'Asia/Seoul'))`;
    const total = cnt?.[0]?.n ?? (rows?.length || 0);
    // D15: 시험 기록만 있는 표는 「비어 있는 표」가 아니다 → 견본으로 바꾸지 않고 실제 발송 0건으로 둔다.
    let onlyTests = false;
    if (exVal && !total) {
      const any = await sql`select count(*)::int as n from ums_log`;
      onlyTests = (any?.[0]?.n ?? 0) > 0;
    }
    return { rows: rows || [], total, onlyTests };
  });
  // D13: DB 가 설정된 채 오류면 견본 발송 기록으로 덮지 않고 503(no-store).
  if (!q.ok) return dbUnavailable();
  const hit = q.value;
  // 기간을 좁혀 0건인 것은 정상 응답 → 데모로 폴백하면 없는 발송이 있는 것처럼 보인다(range 조건 추가).
  // D14: 상태 조건(예: 실패만)의 0건도 정상 응답이다 → 견본 실패 건수로 바꾸지 않는다(hasStatus 조건 추가).
  if (hit && (hit.rows.length || p.q || p.offset || range || hasStatus || hit.onlyTests)) return listResponse(hit.rows, hit.total, p, 15);
  let all = demoUms(30);
  if (hasStatus) all = all.filter((x) => x.status === status);
  if (exVal) all = all.filter((x) => x.status !== exVal);
  all = filterByDate(all, range, 'sent_at');
  all = sortRowsBy(filterRows(all, p.q, UMS_SEARCH_FIELDS), sort, UMS_SORTS);
  return listResponse(sliceRows(all, p), all.length, p, 15);
}
export async function POST(req) {
  const over = consume('send', ipKey(req));
  if (over) return over;
  const denied = await guardWrite(req, 'operator');
  if (denied) return denied;
  const b = await readJson(req);
  if (!b) return badRequest('invalid json');
  // 전화번호(개인정보)는 기존 처리 로직을 그대로 유지 — 비PII 필드만 안전화(길이 클램핑).
  const phone = b.phone || '010-****-0000';
  const service = clampStr(b.service, 80) || '영수증 발급';
  const doc = clampStr(b.doc, 120) || '거래 영수증';
  // D15: 이 단추는 문자를 보내지 않으므로 상태를 「발송완료」가 아니라 「시험」으로 남긴다(발송 실적에 섞이지 않게).
  if (!hasDB) return Response.json({ id: Date.now(), sent_at:new Date().toISOString(), status: UMS_TEST_STATUS, phone, service, doc, demo: true, isNew: true }, { status:201 });
  // D9 다시 봄: DB 오류에 가짜 행과 201 을 주면 화면은 성공으로 알고 목록을 다시 읽어 그 행이 없다 → 503.
  const r = await attempt(async () => (await sql`insert into ums_log (phone,service,doc,status)
    values (${phone}, ${service}, ${doc}, ${UMS_TEST_STATUS}) returning *`)[0]);
  if (!r.ok || !r.value) return dbUnavailable();
  return Response.json(r.value, { status:201 });
}
