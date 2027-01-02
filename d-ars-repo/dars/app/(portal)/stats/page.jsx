'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { exportGate, latestGuard } from '@/lib/loadGate';
import { pct, fmtMD } from '@/lib/ui';
import { AreaChart, GroupedBars, ProgressRow, KpiCard } from '@/lib/charts';
import { getJSON } from '@/lib/fetchJson';
import ErrorBanner from '@/lib/ErrorBanner';
import { sumBy, fmtNum } from '@/lib/kpi';
import { dayDelta } from '@/lib/kpiDelta';
import { readServices, servicesTotal } from '@/lib/services';
import { servicesCsv, servicesCsvName, servicesXlsx, servicesXlsxName } from '@/lib/statsCsv';
import { XLSX_MIME } from '@/lib/xlsx';
import { readNodes, topDropNodes, nodesTotal } from '@/lib/nodeStats';
import { statsUrl, rangeLabel, readRange } from '@/lib/statsRange';
import RangeSeg from '@/lib/RangeSeg';
import { useRangeParam } from '@/lib/useRangeParam';
import { UNIT_PRESETS, DEFAULT_UNIT, groupDaily, unitSuffix } from '@/lib/statsGroup';

const BAR_SERIES = [
  { key: 'multimodal', label: '화면 전환', color: 'var(--brand)' },
  { key: 'completed', label: '완료', color: '#0f6b37' },
  { key: 'dropped', label: '이탈', color: '#9f1239' },
];

/* 기간 선택(2026-07-13 야간): 이전에는 API가 전 기간을 통째로 내려주는데 화면 문구만 "최근 7일"이라
   **라벨과 숫자가 어긋났다**. 이제 7·30·90일/전체를 서버로 보내고(daily·서비스 집계가 같은 구간),
   라벨은 서버가 돌려준 실제 구간(range)에서 만든다. 기본값 '전체' = 기존 동작(하위호환). */

export default function Stats() {
  const [s, setS] = useState(null);
  const [range, setRange] = useRangeParam(); // URL 쿼리(?range=)에 보존 — 새로고침·공유·뒤로가기 유지(2026-07-14)
  const [unit, setUnit] = useState(DEFAULT_UNIT);
  const [err, setErr] = useState(null); // 통계 로드 실패 안내(배너 + 다시 시도)

  // 에러처리 하드닝: 실패 시 차트가 영구 스켈레톤으로 남지 않도록 원인을 안내한다.
  // D24: 지금 보이는 숫자의 기간(loadedFor)과 조회 중인지를 든다. 늦게 온 옛 답은 버린다.
  const [loadedFor, setLoadedFor] = useState(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(null);
  if (!seq.current) seq.current = latestGuard();
  const load = useCallback(async () => {
    const id = seq.current.next();
    setLoading(true);
    const { data, error } = await getJSON(statsUrl('/api/stats', range));
    if (!seq.current.isLatest(id)) return;
    setErr(error);
    if (!error) { setS(data); setLoadedFor(range); }
    setLoading(false);
  }, [range]);
  const gate = exportGate({ want: range, loadedFor, loading, error: err });
  useEffect(() => { load(); }, [load]);

  const daily = s?.daily || [];
  const grouped = groupDaily(daily, unit); // 집계 단위(일, 주, 월)는 차트에만 적용, 상단 요약 숫자는 일별 기준
  const col = (k) => daily.map(d => Number(d[k]) || 0);
  const gcol = (k) => grouped.map(d => Number(d[k]) || 0);
  const labels = grouped.map(d => fmtMD(d.day));
  // 서비스별 집계는 이제 서버 실측(멀티모달·UMS group by service). 응답이 어긋나도 화면이 깨지지 않도록 정규화.
  const services = readServices(s?.services);
  const svcSum = servicesTotal(services);

  const downloadReport = () => {
    if (!gate.ok) return;
    const blob = new Blob([servicesCsv(services)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = servicesCsvName(range);
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const downloadXlsx = () => {
    if (!gate.ok) return;
    const blob = new Blob([servicesXlsx(services)], { type: XLSX_MIME });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = servicesXlsxName(range);
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };

  const nodes = readNodes(s?.nodes);
  const topDrop = topDropNodes(nodes);
  const nodeSum = nodesTotal(nodes);

  // KPI는 하드코딩 상수가 아니라 **일별 통계 전체 합계**에서 파생(증감률도 마지막 날 vs 직전 날 실측).
  // D36: 끝나지 않은 오늘(한국 날짜)은 어제 하루와 견주지 않는다(끝난 하루 둘끼리).
  const K = (key) => ({ n: fmtNum(sumBy(daily, key)), d: dayDelta(daily, key) });
  const kIn = K('inbound'), kMm = K('multimodal'), kDone = K('completed'), kDrop = K('dropped');
  const srv = readRange(s?.range);                        // 서버가 실제로 적용한 구간
  const period = rangeLabel(srv, daily.length) || (daily.length ? `전체 ${daily.length}일 합계` : '');
  const days = grouped.length ? `${grouped.length}${unitSuffix(unit)}` : '기간';
  const canDownload = gate.ok && services.length > 0;
  const downloadTitle = !gate.ok ? gate.reason : (services.length === 0 ? '조회 기간에 다운로드할 서비스 이력이 없습니다' : undefined);

  return (
    <>
      <div className="sectionhead"><h2>이용 통계</h2><span className="d">{period ? `조회 기간 ${period}` : '보이는 ARS 이용 현황'}</span>
        <span className="sp" />
        <div className="seg" role="group" aria-label="집계 단위">
          {UNIT_PRESETS.map(u => (
            <button type="button" key={u.key} className={unit === u.key ? 'on' : ''} aria-pressed={unit === u.key}
              onClick={() => setUnit(u.key)}>{u.label}</button>
          ))}
        </div>
        <RangeSeg value={range} onChange={setRange} label="조회 기간" />
        <button type="button" className="btn primary" disabled={!canDownload} onClick={downloadReport}
          aria-describedby={gate.ok ? undefined : 'st-gate'} title={downloadTitle}>리포트 다운로드</button>
        <button type="button" className="btn" disabled={!canDownload} onClick={downloadXlsx}
          aria-describedby={gate.ok ? undefined : 'st-gate'} title={downloadTitle}>XLSX 다운로드</button>
      </div>
      {!gate.ok && <p className="d" id="st-gate" role="status" style={{ margin: '0 0 8px' }}>{gate.reason}</p>}

      <ErrorBanner message={err} onRetry={load} />

      <div className="grid g4">
        <KpiCard n={kIn.n} l="총 인입" delta={kIn.d?.text} deltaDir={kIn.d?.dir} spark={col('inbound')} color="var(--brand-d)" delay={0} />
        <KpiCard n={kMm.n} l="화면 전환" delta={kMm.d?.text} deltaDir={kMm.d?.dir} spark={col('multimodal')} color="var(--brand)" delay={0.06} />
        <KpiCard n={kDone.n} l="완료" delta={kDone.d?.text} deltaDir={kDone.d?.dir} spark={col('completed')} color="#0f6b37" delay={0.12} />
        <KpiCard n={kDrop.n} l="이탈" delta={kDrop.d?.text} deltaDir={kDrop.d?.dir} spark={col('dropped')} color="#9f1239" delay={0.18} />
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card reveal" style={{ animationDelay: '.1s' }}>
          <h3>{UNIT_PRESETS.find(u => u.key === unit)?.label} 화면 전환</h3><div className="d">{days} 기준, 단위 건</div>
          {grouped.length > 0 ? <AreaChart data={gcol('multimodal')} labels={labels} unit="건" color="var(--brand)" /> : loading ? <div className="skl" style={{ height: 176 }} /> : <div className="muted" style={{ padding: '12px 0' }}>조회 기간에 자료가 없습니다.</div>}
        </div>
        <div className="card reveal" style={{ animationDelay: '.16s' }}>
          <h3>{UNIT_PRESETS.find(u => u.key === unit)?.label} 전환, 완료, 이탈</h3><div className="d">{days}</div>
          {grouped.length > 0 ? <GroupedBars data={grouped} series={BAR_SERIES} height={188} /> : loading ? <div className="skl" style={{ height: 188 }} /> : <div className="muted" style={{ padding: '12px 0' }}>조회 기간에 자료가 없습니다.</div>}
        </div>
      </div>

      <div className="card reveal" style={{ marginTop: 16, animationDelay: '.12s' }}>
        <h3>서비스별 완료율</h3><div className="d">발송 대비 사용 완료</div>
        {services.length > 0
          ? services.map(r => <ProgressRow key={r.name} label={r.name} value={r.done} total={r.sent}
              color={pct(r.done, r.sent) >= 75 ? '#0f6b37' : pct(r.done, r.sent) >= 60 ? '#92400e' : '#9f1239'} />)
          : loading ? [0, 1, 2].map(i => <div key={i} className="skl" style={{ height: 34, margin: '8px 0' }} />)
          : <div className="muted" style={{ padding: '12px 0' }}>조회 기간에 자료가 없습니다.</div>}
      </div>

      <div className="card reveal" style={{ marginTop: 16, animationDelay: '.18s' }}>
        <h3>서비스별 상세</h3>
        {services.length === 0 ? <div className="muted" style={{ padding: '12px 0' }}>조회 기간에 기록된 서비스 이력이 없습니다.</div> : (
        <table className="tbl" aria-label="서비스별 상세 통계"><thead><tr><th scope="col">서비스</th><th scope="col" style={{ textAlign: 'right' }}>발송</th><th scope="col" style={{ textAlign: 'right' }}>화면 전환</th><th scope="col" style={{ textAlign: 'right' }}>문자 발송</th><th scope="col" style={{ textAlign: 'right' }}>이탈</th><th scope="col" style={{ textAlign: 'right' }}>완료</th><th scope="col">완료율</th></tr></thead>
          <tbody>{services.map(r => { const p = pct(r.done, r.sent); return (<tr key={r.name}>
            <td><b>{r.name}</b></td><td style={{ textAlign: 'right' }}>{r.sent}</td><td style={{ textAlign: 'right' }}>{r.launch}</td><td style={{ textAlign: 'right' }}>{r.sms}</td><td style={{ textAlign: 'right' }}>{r.drop}</td><td style={{ textAlign: 'right' }}><b>{r.done}</b></td>
            <td style={{ minWidth: 120 }}><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="bar2" style={{ flex: 1 }}><i style={{ width: p + '%', background: 'linear-gradient(90deg,var(--brand),color-mix(in srgb,var(--brand) 80%,transparent))' }} /></div><span className="muted" style={{ fontSize: 13, fontWeight: 700 }}>{p}%</span></div></td></tr>); })}</tbody>
          <tfoot>
            <tr><th scope="row">합계</th><td style={{ textAlign: 'right' }}><b>{svcSum.sent}</b></td><td style={{ textAlign: 'right' }}><b>{svcSum.launch}</b></td><td style={{ textAlign: 'right' }}><b>{svcSum.sms}</b></td><td style={{ textAlign: 'right' }}><b>{svcSum.drop}</b></td><td style={{ textAlign: 'right' }}><b>{svcSum.done}</b></td><td><b>{pct(svcSum.done, svcSum.sent)}%</b></td></tr>
          </tfoot></table>
        )}
      </div>

      <div className="card reveal" style={{ marginTop: 16, animationDelay: '.24s' }}>
        <h3>메뉴 노드별 진입과 이탈</h3>
        <div className="d">진입 수는 노드별 상호작용 건수, 평균 처리 시간은 시간이 기록된 건만 평균한 값입니다.</div>
        {topDrop.length > 0 && (
          <p className="d" style={{ margin: '8px 0' }}>이탈률 상위 노드: {topDrop.map(r => `${r.label} ${r.dropRate}%`).join(', ')}</p>
        )}
        {nodes.length === 0 ? <div className="muted" style={{ padding: '12px 0' }}>조회 기간에 기록된 노드 이력이 없습니다.</div> : (
          <table className="tbl" aria-label="메뉴 노드별 진입과 이탈">
            <thead><tr><th scope="col">노드</th><th scope="col" style={{ textAlign: 'right' }}>진입 수</th><th scope="col" style={{ textAlign: 'right' }}>평균 처리 시간</th><th scope="col" style={{ textAlign: 'right' }}>이탈 수</th><th scope="col">이탈률</th></tr></thead>
            <tbody>
              {nodes.map(r => (
                <tr key={r.node}>
                  <td><b>{r.label}</b></td>
                  <td style={{ textAlign: 'right' }}>{r.entries}</td>
                  <td style={{ textAlign: 'right' }}>{r.avgSec == null ? '-' : `${r.avgSec}초`}</td>
                  <td style={{ textAlign: 'right' }}>{r.drop}</td>
                  <td style={{ minWidth: 120 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="bar2" style={{ flex: 1 }}><i style={{ width: (r.dropRate || 0) + '%', background: '#9f1239' }} /></div>
                      <span className="muted" style={{ fontSize: 13, fontWeight: 700 }}>{r.dropRate == null ? '-' : `${r.dropRate}%`}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><th scope="row">합계</th><td style={{ textAlign: 'right' }}><b>{nodeSum.entries}</b></td><td style={{ textAlign: 'right' }}>-</td><td style={{ textAlign: 'right' }}><b>{nodeSum.drop}</b></td><td><b>{nodeSum.dropRate == null ? '-' : `${nodeSum.dropRate}%`}</b></td></tr>
            </tfoot>
          </table>
        )}
      </div>
    </>
  );
}
