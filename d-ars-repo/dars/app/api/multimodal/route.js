import { sql, load, dbUnavailable } from '@/lib/db';
import { demoMultimodal } from '@/lib/demo';
import { parseListParams, likeParam, filterRows, sliceRows, listResponse } from '@/lib/paginate';
import { aggregateRows, foldGroups } from '@/lib/aggregate';
import { parseSortParams, orderBySql, sortRowsBy } from '@/lib/sortParams';
import { MM_SORTS } from '@/lib/listSorts';
import { parseRangeParams, rangeBounds, filterByDate } from '@/lib/statsRange';
import { consume, ipKey } from '@/lib/apiLimits';
import { cacheControl } from '@/lib/cacheHeader';
import { callLogOn } from '@/lib/callLog';

export const dynamic = 'force-dynamic';

// 검색 대상: 시나리오·서비스·노드·결과. 전화번호(PII)는 서버 검색 대상에서 제외.
const MM_SEARCH_FIELDS = ['scenario', 'service', 'node', 'result'];

// 서버 사이드 정렬 화이트리스트는 lib/listSorts.js(MM_SORTS) — 사용자는 키 이름만 보낼 수 있다(SQL 인젝션 무관).
// 정렬 미지정 시에는 기존 기본 정렬(order by ts desc) 경로가 한 줄도 바뀌지 않는다.

// 멀티모달 이력 조회(읽기 전용). 테이블 미존재/오류 시 데모로 폴백 → 화면이 멈추지 않음.
// 채널 필터는 기존대로, 추가로 limit/offset/q/meta 지원(파라미터 없으면 기존과 동일 배열 200건).
// agg=1 : 현재 조건(채널·검색어·기간) **전체**에 대한 집계만 반환 → 화면 KPI/도넛/채널분포가
//         "로드된 행"이 아니라 서버 총계를 쓰므로 "더 보기" 페이징에도 수치가 왜곡되지 않는다.
//
// **기간 파라미터(2026-07-13 야간)**: `?days=N` 또는 `?from=&to=` (lib/statsRange).
//   - 목록·총계·집계가 **모두 같은 구간**을 쓴다 → 화면 KPI·도넛·표·내보내기가 서로 어긋나지 않는다.
//   - 날짜는 `strictDay` 를 통과한 `YYYY-MM-DD` 만 사용하고 **항상 $n 바인딩**(문자열 보간 없음) → 인젝션 무관.
//   - 파라미터가 없으면 from/to = null → 기존 where 절이 그대로 통과(**완전 하위호환**).
//   - D17: 날짜 경계는 한국 자정(`날짜::timestamp at time zone 'Asia/Seoul'`) — DB 시간대 설정(UTC)과 무관.
export async function GET(req) {
  // 읽기 과다요청 완화(정책: lib/apiLimits.read — 사무실 공유 IP 를 감안한 넉넉한 한도).
  // CDN 캐시를 우회하는 스크래핑만 걸리도록 정상 폴링 대비 수십 배로 잡았다.
  const overRead = consume('read', ipKey(req));
  if (overRead) return overRead;
  const url = new URL(req.url);
  const channel = url.searchParams.get('channel');
  const hasCh = !!(channel && channel !== '전체');
  // 결과 거르기(?result=): 결과 값이 똑같은 행만. 검색어(q)는 시나리오 이름까지 부분일치라 「이탈」이 「이탈고객 재안내」도 잡는다.
  const result = url.searchParams.get('result') || null;
  const p = parseListParams(url, { limit: 200 });
  const like = likeParam(p.q);
  const isAgg = url.searchParams.get('agg') === '1' || url.searchParams.get('agg') === 'true';
  const range = parseRangeParams(url);
  const { from: rf, to: rt } = rangeBounds(range);
  const chVal = hasCh ? channel : null;

  if (isAgg) {
    const g = await load(async () => {
      const rows = await sql`select result, channel, count(*)::int as n, coalesce(sum(duration), 0)::int as dur
        from multimodal_log
        where (${chVal}::text is null or channel = ${chVal})
          and (${like}::text is null or scenario ilike ${like} or service ilike ${like} or node ilike ${like} or result ilike ${like})
          and (${result}::text is null or result = ${result})
          and (${rf}::text is null or ts >= (${rf}::date::timestamp at time zone 'Asia/Seoul'))
          and (${rt}::text is null or ts < ((${rt}::date + 1)::timestamp at time zone 'Asia/Seoul'))
        group by result, channel`;
      return rows || [];
    });
    if (!g.ok) return dbUnavailable(); // D13: DB 오류를 견본 집계 48건으로 덮지 않는다
    const groups = g.value;
    // D14: 목록과 같은 규칙 — 조건(채널·검색어·기간)이 있으면 0건도 0 으로(종전: 집계는 견본 48건, 목록은 0건으로 어긋남).
    // 통화 이력을 남기는 설치(CALL_LOG=1)는 아직 한 건도 없어도 견본을 섞지 않는다.
    if (groups && (groups.length || hasCh || p.q || result || range || callLogOn())) return aggResponse(foldGroups(groups), range);
    const demo = filterRows(
      filterByDate(demoMultimodal(48).filter((r) => (!hasCh || r.channel === channel) && (!result || r.result === result)), range, 'ts'),
      p.q,
      MM_SEARCH_FIELDS
    );
    return aggResponse(aggregateRows(demo), range);
  }

  const sort = parseSortParams(url, MM_SORTS);
  const order = orderBySql(sort, MM_SORTS, 'id asc');

  const q = await load(async () => {
    let rows;
    if (order) {
      // 정렬이 지정된 경우에만 함수 호출 형태(sql(text, params)) — 태그드 템플릿은 컬럼명을 바인딩할 수 없다.
      // ORDER BY 조각은 화이트리스트에서 나온 서버 상수이고, 값은 여전히 $1.. 바인딩이다.
      rows = await sql(
        `select id, ts, phone, scenario, service, channel, node, result, duration
         from multimodal_log
         where ($1::text is null or channel = $1)
           and ($2::text is null or scenario ilike $2 or service ilike $2 or node ilike $2 or result ilike $2)
           and ($7::text is null or result = $7)
           and ($3::text is null or ts >= ($3::date::timestamp at time zone 'Asia/Seoul'))
           and ($4::text is null or ts < (($4::date + 1)::timestamp at time zone 'Asia/Seoul'))
         order by ${order} limit $5 offset $6`,
        [chVal, like, rf, rt, p.limit, p.offset, result]
      );
    } else {
      rows = await sql`select id, ts, phone, scenario, service, channel, node, result, duration
        from multimodal_log
        where (${chVal}::text is null or channel = ${chVal})
          and (${like}::text is null or scenario ilike ${like} or service ilike ${like} or node ilike ${like} or result ilike ${like})
          and (${result}::text is null or result = ${result})
          and (${rf}::text is null or ts >= (${rf}::date::timestamp at time zone 'Asia/Seoul'))
          and (${rt}::text is null or ts < ((${rt}::date + 1)::timestamp at time zone 'Asia/Seoul'))
        order by ts desc limit ${p.limit} offset ${p.offset}`;
    }
    const cnt = await sql`select count(*)::int as n from multimodal_log
      where (${chVal}::text is null or channel = ${chVal})
        and (${like}::text is null or scenario ilike ${like} or service ilike ${like} or node ilike ${like} or result ilike ${like})
        and (${result}::text is null or result = ${result})
        and (${rf}::text is null or ts >= (${rf}::date::timestamp at time zone 'Asia/Seoul'))
        and (${rt}::text is null or ts < ((${rt}::date + 1)::timestamp at time zone 'Asia/Seoul'))`;
    return { rows: rows || [], total: cnt?.[0]?.n ?? (rows?.length || 0) };
  });
  if (!q.ok) return dbUnavailable();
  const hit = q.value;
  // 기간을 좁혀 결과가 0건인 것은 **정상 응답**이다 → 데모로 폴백하면 없는 이력이 있는 것처럼 보인다(range 조건 추가).
  // D14: 채널 조건의 0건도 정상 응답(hasCh 추가) — 집계 쪽과 같은 규칙이라 두 총계가 같다.
  if (hit && (hit.rows.length || p.q || result || p.offset || range || hasCh || callLogOn())) return listResponse(hit.rows, hit.total, p, 20);
  let all = demoMultimodal(48).filter((r) => (!hasCh || r.channel === channel) && (!result || r.result === result));
  all = filterByDate(all, range, 'ts');
  all = filterRows(all, p.q, MM_SEARCH_FIELDS);
  all = sortRowsBy(all, sort, MM_SORTS);
  return listResponse(sliceRows(all, p), all.length, p, 20);
}

function aggResponse(agg, range = null) {
  // range 는 **서버가 실제 적용한 구간** — 화면이 라벨을 서버 응답에서 만들 수 있게 함께 내린다(라벨-숫자 불일치 방지).
  return Response.json({ ...agg, range }, {
    headers: { 'Cache-Control': cacheControl(20, 100) },
  });
}
