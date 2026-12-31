import { hasDB, sql, load, dbUnavailable, jsonCached } from '@/lib/db';
import { demoDocs, demoUms, demoSessions, demoDaily } from '@/lib/demo';
import { deriveNotifications } from '@/lib/notify';
import { parseThresholdParams } from '@/lib/notifyRules';
import { consume, ipKey } from '@/lib/apiLimits';
import { UMS_TEST_STATUS } from '@/lib/services';

export const dynamic = 'force-dynamic';

// 알림 센터: 운영 데이터(서류 완료율·UMS 실패·장기 세션·이탈률)에서 알림을 자동 도출.
// 별도 테이블 없이 기존 지표를 규칙 기반으로 요약 → 운영자가 한 화면에서 이상 징후를 확인.
// 도출 로직은 순수 함수 lib/notify.js(deriveNotifications)로 분리 → 회귀 테스트 가능(tests/notify.test.mjs).
//
// 임계값 설정화(2026-07-13 야간): 규칙 임계값(서류 완료율·UMS 실패/대기·장기 세션·이탈률)을 쿼리 파라미터로 받는다.
// 값은 lib/notifyRules 의 화이트리스트 키만 읽어 정수화·범위 클램핑하고, **SQL 에는 들어가지 않는다**(집계 쿼리 불변).
// 파라미터가 없으면 기존 상수와 동일한 기본값 → 완전 하위호환(기존 클라이언트 무영향).
export async function GET(req) {
  // 읽기 과다요청 완화(정책: lib/apiLimits.read — 사무실 공유 IP 를 감안한 넉넉한 한도).
  // CDN 캐시를 우회하는 스크래핑만 걸리도록 정상 폴링 대비 수십 배로 잡았다.
  const overRead = consume('read', ipKey(req));
  if (overRead) return overRead;
  const thresholds = parseThresholdParams(req?.url || 'http://local/api/notifications');

  // D13: DB 가 설정된 채 하나라도 실패하면 견본 자료로 알림을 만들지 않고 503(no-store).
  // 종전에는 DB 가 죽어도 견본으로 채운 뒤 「데이터베이스 연결이 정상입니다. 진행 세션 6건」이라고 알렸다.
  const read = await load(async () => ({
    docs: await sql`select id,biz,name,req,sent,done,in_use from docs order by req desc`,
    // D15 다시 봄: 「최근 발송 100건」에 문자를 보내지 않은 시험 기록이 섞이지 않게 뺀다
    ums: await sql`select id,sent_at,phone,service,doc,status from ums_log where status is distinct from ${UMS_TEST_STATUS} order by sent_at desc limit 100`,
    sessions: await sql`select id,phone,scenario,step,node,elapsed,status from visual_sessions where status='진행' order by started_at desc limit 20`,
    daily: await sql`select day,inbound,multimodal,completed,dropped from daily_stats order by day`,
  }));
  if (!read.ok) return dbUnavailable();
  const got = read.value || {};
  const { docs, ums, sessions, daily } = got;

  const { notes, summary, thresholds: applied } = deriveNotifications({
    docs: docs && docs.length ? docs : demoDocs,
    ums: ums && ums.length ? ums : demoUms(30),
    // D14: 진행 세션은 지금 상태라 DB 가 있으면 0건이면 0건(종전: 「진행 세션 6건」이 견본으로 나옴).
    sessions: hasDB ? (sessions || []) : demoSessions(6),
    daily: daily && daily.length ? daily : demoDaily(),
    demo: !hasDB, // DB 가 없는 체험 상태면 「연결 정상」 대신 체험 자료라고 알린다
  }, Date.now(), thresholds);

  return jsonCached({ notes, summary, thresholds: applied }, 20);
}
