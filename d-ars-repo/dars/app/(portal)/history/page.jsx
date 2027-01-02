'use client';
import { useCallback, useEffect, useState } from 'react';
import { NODE_TYPES, fmt, fmtDur, pct, fmtTime, fmtExportTime } from '@/lib/ui';
import { downloadCSV, downloadExcel, printPDF } from '@/lib/export';
import { ProgressRow, StackBar } from '@/lib/charts';
import { getJSON } from '@/lib/fetchJson';
import ErrorBanner from '@/lib/ErrorBanner';
import { useList } from '@/lib/useList';
import ListMore from '@/lib/ListMore';
import SortTh from '@/lib/SortTh';
import { sortQuery } from '@/lib/sortParams';
import { aggUrl, readAgg, aggCount, emptyAgg } from '@/lib/aggregate';
import { useExportAll } from '@/lib/useExportAll';
import { truncationNote } from '@/lib/exportAll';
import RangeSeg from '@/lib/RangeSeg';
import { rangeQuery, rangeLabel, readRange } from '@/lib/statsRange';
import { useRangeParam } from '@/lib/useRangeParam';
import { useUrlState } from '@/lib/useUrlState';
import { useSortState } from '@/lib/useSortState';
import { MM_SORTS } from '@/lib/listSorts';
import SavedViews from '@/lib/SavedViews.jsx'; // 확장자 명시 — lib/savedViews.js 와 대소문자 충돌 회피(tests/importcase.test.mjs)
import EmptyRow from '@/lib/EmptyRows';
import { useRowSelection } from '@/lib/useRowSelection';
import { exportRunner } from '@/lib/selection';
import { SelectAllTh, SelectTd, SelectionNote } from '@/lib/RowSelect';
import { onSearchEnter } from '@/lib/searchEnter';

/* 멀티모달 이력 — 보이는 ARS 상호작용 로그(화면·음성·문자·RAG·전환)를
   한 화면에서 조회·필터·내보내기. 읽기 전용 · 모바일 우선 · 브랜드 #2563eb.

   서버 검색·"더 보기" 페이징 전환(2026-07-12):
   - 목록은 /api/multimodal?limit&offset&q&channel&meta=1 (50건씩 누적 로드)
   - KPI·결과 도넛·채널 분포는 **로드된 행이 아니라** /api/multimodal?agg=1 서버 총계 기반
     → 페이징해도 수치가 왜곡되지 않는다. 검색어(디바운스)·채널 필터는 목록과 동일 조건.

   정렬 헤더 도입 + 서버 전체 기준 정렬(2026-07-13):
   - 이 표에는 정렬 기능 자체가 없었다 → `SortTh`(키보드·aria-sort) 도입.
   - 정렬은 처음부터 **서버 전체 기준**(?sort=&dir=) — 로드된 50건만 정렬해 1위가 틀리는 문제를 애초에 만들지 않는다.
   - 목록·내보내기가 같은 정렬 조건을 쓰고, 정렬 변경 시 첫 페이지부터 재조회한다. */

const CH = ['전체', '화면 표출', '음성 안내', '메뉴 선택', '서류 안내', 'RAG 응답', '문자 발송', '채널 전환'];
const RESULT_TAG = { '완료': 't-ok', '이탈': 't-bad', '상담원 전환': 't-warn' };
const REFRESH_MS = 15000;

/* 검색어·채널 필터 URL 보존(2026-07-14): 기간(?range=)에 이어 검색어(?q=)·채널(?channel=)도 URL 에 남긴다
   → "'채널 전환' 이력만" 링크를 공유하면 상대도 같은 조건을 본다. 기본값이면 파라미터가 붙지 않는다(하위호환). */
const URL_SPEC = { q: { qs: 'q', def: '' }, channel: { qs: 'channel', def: '전체', values: CH }, result: { qs: 'result', def: '', values: ['', ...Object.keys(RESULT_TAG)] } };

export default function History() {
  const [uq, setUq] = useUrlState(URL_SPEC);
  const ch = uq.channel;
  const setCh = (v) => setUq({ channel: v });
  // 기간은 URL 쿼리(?range=)에 보존 → 새로고침·링크 공유·뒤로가기에도 구간이 유지된다(2026-07-14).
  const [range, setRange] = useRangeParam(); // 7·30·90일/전체 — 목록·집계·내보내기 동일 구간
  // 정렬도 URL(?sort=&dir=)에 보존한다(19회차) → 주소 하나로 기간·검색·채널·정렬이 함께 재현된다.
  const [sort, setSort] = useSortState(MM_SORTS); // { key, dir } — 서버 정렬 파라미터로 전달
  const [agg, setAgg] = useState(emptyAgg());
  const [srvRange, setSrvRange] = useState(null); // 서버가 실제 적용한 구간(라벨-숫자 불일치 방지)
  const [aggErr, setAggErr] = useState(null);

  const rangeParams = rangeQuery(range); // 'all' 이면 {} → 기존 요청 URL 과 동일(하위호환)
  const picked = uq.result ? { result: uq.result } : {};
  const listParams = { channel: ch, ...picked, ...rangeParams, ...sortQuery(sort) };
  const L = useList('/api/multimodal', { pageSize: 20, params: listParams, refreshMs: REFRESH_MS, q: uq.q, setQ: (v) => setUq({ q: v }) });
  const rows = L.rows; // 서버가 이미 현재 정렬로 내려준다(페이지 누적 순서 = 전체 정렬 순서)
  const X = useExportAll('/api/multimodal', { q: L.dq, params: listParams });

  // 집계는 목록과 **같은 조건**(채널 + 디바운스된 검색어 + 기간)으로 요청한다.
  const aggParams = JSON.stringify({ channel: ch, ...picked, ...rangeParams });
  const loadAgg = useCallback(async () => {
    const { data, error } = await getJSON(aggUrl('/api/multimodal', { q: L.dq, params: JSON.parse(aggParams) }));
    setAggErr(error);
    if (!error) { setAgg(readAgg(data)); setSrvRange(readRange(data?.range)); }
  }, [aggParams, L.dq]);

  useEffect(() => {
    loadAgg();
    const t = setInterval(loadAgg, REFRESH_MS);
    return () => clearInterval(t);
  }, [loadAgg]);

  const retry = () => { L.reload(); loadAgg(); };

  const total = agg.total;
  const done = aggCount(agg, '완료');
  const drop = aggCount(agg, '이탈');
  const swap = aggCount(agg, '상담원 전환');
  const avg = agg.avgDuration;
  const chDist = agg.byChannel;

  const exportCols = [
    { label: 'ID', value: 'id' },
    { label: '시각', value: (r) => fmtExportTime(r.ts) }, // D23: 한국 시각 'YYYY-MM-DD HH:MM'(세계 표준시 원문이 나가던 것)
    { label: '고객', value: 'phone' },
    { label: '시나리오', value: 'scenario' },
    { label: '서비스', value: 'service' },
    { label: '채널', value: 'channel' },
    { label: '결과', value: 'result' },
    { label: '소요(초)', value: 'duration' },
  ];
  // 행 선택(25회차): 체크한 행이 있으면 내보내기는 **그 행만** 담는다(선택 0건이면 기존대로 서버 전체 수집).
  // 이 화면은 15초마다 자동 갱신되므로, 사라진 행의 선택은 훅이 정리한다(유령 선택 방지).
  const S = useRowSelection(rows, { scope: JSON.stringify({ q: L.dq, ...listParams }) });
  const R = exportRunner(S, X);

  // 내보내기: 선택이 없으면 현재 채널·검색·기간 조건의 **서버 전체 행**, 선택이 있으면 **선택 행만**.
  const exportCsv = () => R.run((rs, opts) => downloadCSV('multimodal-history.csv', rs, exportCols, opts));
  const exportXlsx = () => R.run((rs, opts) => downloadExcel('multimodal-history.xls', rs, exportCols, '화면이용이력', opts));
  const exportPdf = () => R.run((rs, opts) => printPDF('화면 이용 이력', rs, exportCols, opts));

  return (
    <>
      <div className="sectionhead">
        <h2>화면 이용 이력</h2>
        <span className="d">통화 중 고객이 이용한 화면 기록입니다. 15초마다 갱신하며 번호는 일부만 표시합니다.</span>
        <span className="sp" />
        <button type="button" className="btn sm" disabled={X.busy} onClick={exportCsv}>CSV 다운로드</button><button type="button" className="btn sm" disabled={X.busy} onClick={exportXlsx}>Excel 다운로드</button><button type="button" className="btn sm" disabled={X.busy} onClick={exportPdf}>PDF 다운로드</button>
      </div>

      <ErrorBanner message={L.error || aggErr || X.error} onRetry={retry} />
      {(X.busy || X.truncated) && <div className="muted noprint" style={{ fontSize: 13, margin: '0 0 8px', wordBreak: 'break-word' }}>{X.busy ? '전체 내보내기 준비 중…' : truncationNote(X.truncated, X.maxRows)}</div>}

      <div className="grid g4">
        <div className="card kpi"><div className="n">{total}건</div><div className="l">전체 이용</div></div>
        <div className="card kpi"><div className="n">{pct(done, total)}%</div><div className="l">완료율, {done}건</div></div>
        <div className="card kpi"><div className="n">{drop}건</div><div className="l">이탈</div></div>
        <div className="card kpi"><div className="n" title={fmtDur(avg)} aria-label={'평균 소요 ' + fmtDur(avg)}>{fmt(avg)}</div><div className="l">평균 소요</div></div>
      </div>

      <div className="grid g2" style={{ marginTop: 16, alignItems: 'start' }}>
        <div className="card reveal" style={{ animationDelay: '.1s' }}>
          <h3>처리 결과 분포</h3><div className="d">완료, 이탈, 상담사 전환 비율 (현재 조건 전체)</div>
          {/* 셋은 합이 전체인 비율이라 막대 하나로 잇는다. 누르면 그 결과만 아래 목록에 보이고, 다시 누르면 푼다 */}
          <div style={{ padding: '12px 0 2px' }}>
            <StackBar
              label="처리 결과"
              total={total}
              picked={uq.result}
              segs={[
                { key: '완료', label: '완료', value: done, color: 'var(--ok)' },
                { key: '이탈', label: '이탈', value: drop, color: 'var(--bad)' },
                { key: '상담원 전환', label: '상담사 전환', value: swap, color: 'var(--warn)' },
              ]}
              onPick={(v) => {
                setUq({ result: uq.result === v ? '' : v });
                document.getElementById('hist-list')?.scrollIntoView({ block: 'start' });
              }}
            />
          </div>
        </div>
        <div className="card reveal" style={{ animationDelay: '.16s' }}>
          <h3>채널별 이용</h3><div className="d">건수 비중, 상위 채널 (현재 조건 전체)</div>
          {chDist.length > 0
            ? chDist.map(c => <ProgressRow key={c.name} label={c.name} value={c.count} total={total} suffix="건" color="var(--brand)" />)
            : <div className="muted" style={{ padding: '16px 0', textAlign: 'center' }}>조건에 맞는 이력이 없습니다.</div>}
        </div>
      </div>

      <div className="card filters">
        <div className="frow"><span className="flab">기간</span>
          <RangeSeg value={range} onChange={setRange} label="조회 기간" />
        </div>
        <div className="frow"><span className="flab">채널</span>
          <div className="seg" role="group" aria-label="채널 필터">
            {CH.map(c => (
              <button key={c} type="button" className={ch === c ? 'on' : ''} aria-pressed={ch === c} onClick={() => setCh(c)}>{c}</button>
            ))}
          </div>
        </div>
        <div className="frow"><span className="flab">검색어</span>
          <input
            className="input"
            placeholder="시나리오, 서비스, 결과 검색"
            aria-label="시나리오, 서비스, 결과 검색"
            value={L.q}
            onChange={e => L.setQ(e.target.value)}
            enterKeyHint="search"
            onKeyDown={e => onSearchEnter(e, L.flush)}
          />
        </div>
        <SavedViews screen="history" />
      </div>

      <SelectionNote S={S} />

      <div className="card" id="hist-list" style={{ marginTop: 4, scrollMarginTop: 72 }}>
        <h3>이용 기록 <span className="muted" style={{ fontWeight: 600, fontSize: 13, wordBreak: 'break-word' }}>{total}건{srvRange ? `, ${rangeLabel(srvRange)}` : ''}</span>
          {swap > 0 && <span className="tag t-warn" style={{ marginLeft: 6 }}>상담사 전환 {swap}</span>}
        </h3>
        <table className="tbl" aria-label="화면 이용 이력 목록">
          <thead><tr>
            <SelectAllTh S={S} label="표시된 이력 전체 선택" />
            <SortTh sort={sort} onSort={setSort} k="id">ID</SortTh>
            <SortTh sort={sort} onSort={setSort} k="ts">시각</SortTh>
            <SortTh sort={sort} onSort={setSort} k="phone">고객</SortTh>
            <SortTh sort={sort} onSort={setSort} k="scenario">시나리오</SortTh>
            <SortTh sort={sort} onSort={setSort} k="channel">채널</SortTh>
            <SortTh sort={sort} onSort={setSort} k="result">결과</SortTh>
            <SortTh sort={sort} onSort={setSort} k="duration">소요</SortTh>
          </tr></thead>
          <tbody>
            {rows.map(r => {
              const nt = NODE_TYPES[r.node];
              return (
                <tr key={r.id}>
                  <SelectTd S={S} row={r} label={`이력 ${r.id} 선택`} />
                  <td><b>{r.id}</b></td>
                  <td className="muted">{fmtTime(r.ts)}</td>
                  <td>{r.phone || '-'}</td>
                  <td>{r.scenario}</td>
                  <td>{r.channel ? <span className="tag t-info">{r.channel}</span> : '-'}</td>
                  <td><span className={'tag ' + (RESULT_TAG[r.result] || 't-mut')}>{r.result === '상담원 전환' ? '상담사 전환' : r.result}</span></td>
                  <td title={r.duration ? fmtDur(r.duration) : '기록 없음'} aria-label={'소요 ' + (r.duration ? fmtDur(r.duration) : '기록 없음')}>{r.duration ? fmt(r.duration) : '-'}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <EmptyRow colSpan={8} loading={L.loading} error={L.error} empty="아직 이용 기록이 없습니다. 통화 이력 저장을 켜면 끝난 통화가 여기에 쌓입니다." filtered="조건에 맞는 이력이 없습니다" />
            )}
          </tbody>
        </table>
        <ListMore shown={rows.length} total={total} hasMore={L.hasMore} loading={L.loadingMore} onMore={L.loadMore} />
      </div>
    </>
  );
}
