'use client';
import { useState } from 'react';
import { pct } from '@/lib/ui';
import { fmtNum } from '@/lib/kpi';
import { sortQuery } from '@/lib/sortParams';
import { downloadCSV, downloadExcel, printPDF } from '@/lib/export';
import { postJSON, putJSON } from '@/lib/fetchJson';
import ErrorBanner from '@/lib/ErrorBanner';
import { useList } from '@/lib/useList';
import { DEMO_KEEP_NOTE } from '@/lib/demoKeep';
import ListMore from '@/lib/ListMore';
import SortTh from '@/lib/SortTh';
import { useExportAll } from '@/lib/useExportAll';
import { truncationNote } from '@/lib/exportAll';
import { useUrlState } from '@/lib/useUrlState';
import { useSortState } from '@/lib/useSortState';
import { DOC_SORTS } from '@/lib/listSorts';
import SavedViews from '@/lib/SavedViews.jsx'; // 확장자 명시 — lib/savedViews.js 와 대소문자 충돌 회피(tests/importcase.test.mjs)
import EmptyRow from '@/lib/EmptyRows';
import { useRowSelection } from '@/lib/useRowSelection';
import { exportRunner } from '@/lib/selection';
import { SelectAllTh, SelectTd, SelectionNote } from '@/lib/RowSelect';
import { onSearchEnter } from '@/lib/searchEnter';

/* 검색어 URL 보존(2026-07-14): 검색 조건을 URL(?q=)에 남겨 새로고침·링크 공유·뒤로가기에도 유지된다. */
const URL_SPEC = { q: { qs: 'q', def: '' } };

/* 서버 사이드 검색 + "더 보기" 페이징(2026-07-12).
   기존: /api/docs 전체를 받아 클라이언트에서 검색 → 데이터가 쌓이면 100건 이후가 화면에서 사라짐.
   현재: 검색어를 서버로 보내고(디바운스 300ms) 50건씩 누적 로드.
   **정렬도 서버 전체 기준으로 전환(2026-07-13)** — 기존엔 "로드된 행"만 정렬해 50건만 본 상태에서
   '요청 많은 순'을 누르면 51번째 이후의 더 큰 값이 빠져 1위가 틀리게 보였다.
   이제 sort·dir 를 서버로 보내고(정렬 변경 시 첫 페이지부터 재조회) 목록·내보내기가 같은 순서를 쓴다. */

export default function Docs() {
  // 정렬도 URL(?sort=&dir=)에 보존한다(2026-07-14 · 19회차) → 링크 공유·새로고침·뒤로가기에 순서가 유지된다.
  const [sort, setSort] = useSortState(DOC_SORTS); // { key, dir } — 서버 정렬 파라미터로 전달
  const [saveErr, setSaveErr] = useState(null);
  const [note, setNote] = useState(''); // 체험 상태에서 고쳤을 때의 안내
  const [uq, setUq] = useUrlState(URL_SPEC); // 검색어를 URL 에 보존
  const L = useList('/api/docs', { pageSize: 50, params: sortQuery(sort), q: uq.q, setQ: (v) => setUq({ q: v }) });
  const X = useExportAll('/api/docs', { q: L.dq, params: sortQuery(sort) });

  const add = async () => {
    const biz = prompt('업무(대분류)', '반품 교환'); if (biz===null) return;
    const name = prompt('서류명', '새 서류'); if (name===null) return;
    const { data, error } = await postJSON('/api/docs', { biz, name });
    if (error) { setSaveErr(error); return; }
    setSaveErr(null); setNote(L.keepDemo(data) ? `서류를 추가했습니다. ${DEMO_KEEP_NOTE}` : ''); L.reload();
  };
  const toggle = async (d) => {
    const { data, error } = await putJSON('/api/docs/'+d.id, { in_use: !d.in_use });
    if (error) { setSaveErr(error); return; }
    setSaveErr(null); setNote(L.keepDemo(data) ? `사용 여부를 바꿨습니다. ${DEMO_KEEP_NOTE}` : ''); L.reload();
  };

  const view = L.rows; // 서버가 이미 현재 정렬로 내려준다(페이지 누적 순서 = 전체 정렬 순서)

  // 행 선택(25회차): 체크한 행이 있으면 내보내기는 **그 행만** 담는다(선택 0건이면 기존대로 서버 전체 수집).
  const S = useRowSelection(view, { scope: JSON.stringify({ q: L.dq, ...sortQuery(sort) }) });
  const R = exportRunner(S, X);

  const exportCols = [
    {label:'업무',value:'biz'},{label:'서류명',value:'name'},{label:'요청',value:'req'},
    {label:'발송',value:'sent'},{label:'완료',value:'done'},{label:'완료율%',value:d=>pct(d.done,d.req)},{label:'사용',value:d=>d.in_use?'Y':'N'}];
  // 내보내기: 선택이 없으면 현재 검색·정렬 조건의 **서버 전체 행**, 선택이 있으면 **선택 행만**(문서·파일명에 표기).
  const exportCsv = () => R.run((rows, opts) => downloadCSV('docs.csv', rows, exportCols, opts));
  const exportXlsx = () => R.run((rows, opts) => downloadExcel('docs.xls', rows, exportCols, '서류', opts));
  const exportPdf = () => R.run((rows, opts) => printPDF('필요서류 현황', rows, exportCols, opts));
  return (
    <>
      <div className="sectionhead"><h2>필요 서류 관리</h2><span className="d">통화 화면과 문자로 안내하는 서류를 관리합니다.</span>
        <span className="sp" /><button type="button" className="btn sm" disabled={X.busy} onClick={exportCsv}>CSV 다운로드</button><button type="button" className="btn sm" disabled={X.busy} onClick={exportXlsx}>Excel 다운로드</button><button type="button" className="btn sm" disabled={X.busy} onClick={exportPdf}>PDF 다운로드</button><button type="button" className="btn primary sm" onClick={add}>서류 추가</button></div>
      <ErrorBanner message={saveErr || X.error || L.error} onRetry={L.reload} />
      {(X.busy || X.truncated) && <div className="muted noprint" style={{fontSize:13, margin:'0 0 8px', wordBreak:'break-word'}}>{X.busy ? '전체 내보내기 준비 중…' : truncationNote(X.truncated, X.maxRows)}</div>}
      <div className="toolbar">
        <input className="input" placeholder="업무 또는 서류명 검색" aria-label="업무 또는 서류명 검색" value={L.q} onChange={e=>L.setQ(e.target.value)} enterKeyHint="search" onKeyDown={e=>onSearchEnter(e, L.flush)} style={{flex:'1 1 200px'}} />
        <span className="muted" role="status" style={{fontSize:13}}>{L.searching || L.loading ? '검색 중…' : `${fmtNum(L.total)}건`}</span>
      </div>
      {note && <div role="status" className="d" style={{ margin: '0 0 6px' }}>{note}</div>}
      <SavedViews screen="docs" />
      <SelectionNote S={S} />
      <div className="card"><table className="tbl" aria-label="서류 자동화 목록">
        <thead><tr>
          <SelectAllTh S={S} label="표시된 서류 전체 선택" />
          <th scope="col">순위</th>
          <SortTh sort={sort} onSort={setSort} k="biz">업무</SortTh>
          <SortTh sort={sort} onSort={setSort} k="name">서류명</SortTh>
          <SortTh sort={sort} onSort={setSort} k="req">요청</SortTh>
          <SortTh sort={sort} onSort={setSort} k="sent">발송</SortTh>
          <SortTh sort={sort} onSort={setSort} k="done">완료</SortTh>
          <SortTh sort={sort} onSort={setSort} k="rate">완료율</SortTh>
          <th scope="col">상태</th><th scope="col">사용 변경</th>
        </tr></thead>
        <tbody>{view.map((d,i)=>{const p=pct(d.done,d.req);return (<tr key={d.id}>
          <SelectTd S={S} row={d} label={`${d.name} 선택`} />
          <td>{i+1}</td><td>{d.biz}</td><td><b>{d.name}</b></td><td>{d.req}건</td><td>{d.sent}건</td><td><b>{d.done}건</b></td>
          <td style={{minWidth:120}}><div className="bar"><i style={{width:p+'%'}}/></div><span className="muted" style={{fontSize:13}}>{p}%</span></td>
          <td><span className={'tag '+(d.in_use?'t-ok':'t-mut')}>{d.in_use?'사용':'미사용'}</span></td>
          <td><button type="button" className="btn sm" onClick={()=>toggle(d)}>{d.in_use?'사용 중지':'사용 시작'}</button></td>
        </tr>);})}
        {view.length===0 && <EmptyRow colSpan={10} loading={L.loading} error={L.error} empty="등록된 서류가 없습니다. 「서류 추가」를 눌러 등록해 주세요." />}</tbody></table>
        <ListMore shown={view.length} total={L.total} hasMore={L.hasMore} loading={L.loadingMore} onMore={L.loadMore} />
      </div>
    </>
  );
}
