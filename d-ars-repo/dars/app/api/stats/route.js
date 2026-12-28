import { sql, load, dbUnavailable, jsonCached } from '@/lib/db';
import { demoDaily, demoMultimodal, demoUms } from '@/lib/demo';
import { aggregateServiceRows, foldServiceGroups, LAUNCH_NODE, SMS_CHANNEL, SMS_SENT_STATUS, RESULT_DROP, RESULT_DONE } from '@/lib/services';
import { foldNodeGroups, aggregateNodeRows } from '@/lib/nodeStats';
import { parseRangeParams, filterByDate, tailDays } from '@/lib/statsRange';
import { consume, ipKey } from '@/lib/apiLimits';

export const dynamic = 'force-dynamic';

// 통계 API(읽기 전용).
//  - daily    : daily_stats
//  - services : 실측 집계(multimodal_log `group by service` + ums_log(발송완료) `group by service` 병합)
//               DB 미설정·테이블 부재 시 데모 로그로 동일 의미의 집계 폴백 → 화면이 멈추지 않는다.
//
// **기간 파라미터(2026-07-13 야간 신규)**: `?days=N` 또는 `?from=&to=` 로 조회 구간을 좁힌다.
//   - 파라미터가 없으면 range=null → **기존 쿼리를 한 줄도 바꾸지 않고 전 기간 조회**(완전 하위호환).
//   - 지정 시 daily·services 가 **같은 구간**을 쓰므로 화면 라벨("최근 7일")과 숫자가 어긋나지 않는다.
//   - 날짜는 형식 검증(YYYY-MM-DD)을 통과한 값만 $n 바인딩으로 전달 → SQL 인젝션 무관.
// 전화번호(PII)는 집계·필터 대상 아님 · 인증/과금 로직 무관 → 저위험.
export async function GET(req) {
  // 읽기 과다요청 완화(정책: lib/apiLimits.read — 사무실 공유 IP 를 감안한 넉넉한 한도).
  // CDN 캐시를 우회하는 스크래핑만 걸리도록 정상 폴링 대비 수십 배로 잡았다.
  const overRead = consume('read', ipKey(req));
  if (overRead) return overRead;
  const range = parseRangeParams(req?.url);

  // D13: DB 가 설정된 채 세 조회 가운데 하나라도 실패하면 견본 통계로 덮지 않고 503(no-store).
  // (종전에는 실패를 견본 일별 값·서비스 집계로 바꿔 200 과 공유 캐시 헤더까지 붙였다.)
  const dq = await load(
    () => (range
      ? sql`select day,inbound,multimodal,completed,dropped from daily_stats
            where day >= ${range.from} and day <= ${range.to} order by day`
      : sql`select day,inbound,multimodal,completed,dropped from daily_stats order by day`)
  );
  if (!dq.ok) return dbUnavailable();
  const daily = dq.value;

  const sq = await load(async () => {
    const mm = range
      ? await sql`select service,
            count(*)::int as sent,
            count(*) filter (where node = ${LAUNCH_NODE})::int as launch,
            count(*) filter (where channel = ${SMS_CHANNEL})::int as sms,
            count(*) filter (where result = ${RESULT_DROP})::int as dropped,
            count(*) filter (where result = ${RESULT_DONE})::int as done
          from multimodal_log
          where ts::date >= ${range.from}::date and ts::date <= ${range.to}::date
          group by service`
      : await sql`select service,
            count(*)::int as sent,
            count(*) filter (where node = ${LAUNCH_NODE})::int as launch,
            count(*) filter (where channel = ${SMS_CHANNEL})::int as sms,
            count(*) filter (where result = ${RESULT_DROP})::int as dropped,
            count(*) filter (where result = ${RESULT_DONE})::int as done
          from multimodal_log
          group by service`;
    // 문자 건수 조회가 실패하면 0 으로 섞지 않고 통째로 실패(503)로 본다.
    const ums = await (range
      ? sql`select service, count(*)::int as sms from ums_log
            where status = ${SMS_SENT_STATUS}
              and sent_at::date >= ${range.from}::date and sent_at::date <= ${range.to}::date
            group by service`
      : sql`select service, count(*)::int as sms from ums_log where status = ${SMS_SENT_STATUS} group by service`);
    const rows = foldServiceGroups(mm, ums || []);
    return rows.length ? rows : null;
  });
  if (!sq.ok) return dbUnavailable();
  const services = sq.value;

  // 노드별 진입, 이탈, 평균 처리 시간(multimodal_log 의 node, result, duration). 없으면 데모 로그로 폴백.
  const nq = await load(async () => {
    const q = range
      ? await sql`select node, count(*)::int as entries,
            count(*) filter (where result = ${RESULT_DROP})::int as dropped,
            coalesce(sum(duration) filter (where duration > 0), 0)::int as dur_sum,
            count(*) filter (where duration > 0)::int as dur_n
          from multimodal_log
          where ts::date >= ${range.from}::date and ts::date <= ${range.to}::date
          group by node`
      : await sql`select node, count(*)::int as entries,
            count(*) filter (where result = ${RESULT_DROP})::int as dropped,
            coalesce(sum(duration) filter (where duration > 0), 0)::int as dur_sum,
            count(*) filter (where duration > 0)::int as dur_n
          from multimodal_log
          group by node`;
    const rows = foldNodeGroups(q);
    return rows.length ? rows : null;
  });
  if (!nq.ok) return dbUnavailable();
  const nodeGroups = nq.value;
  const nodesOut = nodeGroups && nodeGroups.length
    ? nodeGroups
    : aggregateNodeRows(filterByDate(demoMultimodal(48), range, 'ts'));

  // 데모 폴백: 서비스 로그는 최근 시각으로 생성되므로 캘린더 필터가 그대로 통한다.
  // daily 데모는 **고정된 과거 날짜**라 캘린더 필터 시 0건이 되므로 tailDays(마지막 N일 근사)를 쓴다.
  const dailyOut = daily && daily.length ? daily : tailDays(demoDaily, range);
  const servicesOut = services && services.length
    ? services
    : aggregateServiceRows(
        filterByDate(demoMultimodal(48), range, 'ts'),
        filterByDate(demoUms(40), range, 'sent_at')
      );

  return jsonCached(
    {
      daily: dailyOut,
      services: servicesOut,
      nodes: nodesOut,
      range: range ? { from: range.from, to: range.to, days: range.days } : null, // 화면 라벨용(신규 필드 · 하위호환)
    },
    120
  );
}
