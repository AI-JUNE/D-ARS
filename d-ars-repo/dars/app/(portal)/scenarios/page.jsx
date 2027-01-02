'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NODE_TYPES, fmtDay, fmtExportTime } from '@/lib/ui';
import NodeIcon from '@/lib/NodeIcon';
import { fmtNum } from '@/lib/kpi';
import { downloadCSV, downloadExcel, printPDF } from '@/lib/export';
import { getJSON, postJSON, putJSON } from '@/lib/fetchJson';
import ErrorBanner from '@/lib/ErrorBanner';
import { useList } from '@/lib/useList';
import { DEMO_KEEP_NOTE } from '@/lib/demoKeep';
import ListMore from '@/lib/ListMore';
import { buildListUrl, readPage } from '@/lib/listUrl';
import { useExportAll } from '@/lib/useExportAll';
import { truncationNote } from '@/lib/exportAll';
import SortTh from '@/lib/SortTh';
import { sortQuery } from '@/lib/sortParams';
import RangeSeg from '@/lib/RangeSeg';
import { rangeQuery } from '@/lib/statsRange';
import { useRangeParam } from '@/lib/useRangeParam';
import { useUrlState } from '@/lib/useUrlState';
import { useSortState } from '@/lib/useSortState';
import { SCENARIO_SORTS } from '@/lib/listSorts';
import SavedViews from '@/lib/SavedViews.jsx';
import EmptyRow, { EmptyBox } from '@/lib/EmptyRows';
import { useRowSelection } from '@/lib/useRowSelection';
import { exportRunner } from '@/lib/selection';
import { SelectAllTh, SelectTd, SelectionNote } from '@/lib/RowSelect';
import { onSearchEnter } from '@/lib/searchEnter';
import { pressableProps } from '@/lib/keyActivate';
// 확장자 명시: lib/ 에 Toast.jsx(컴포넌트)·toast.js(순수 로직)가 대소문자만 다르게 공존한다.
// 확장자 없는 '@/lib/Toast' 는 webpack 이 .js 를 먼저 찾으므로 대소문자 무시 FS(Windows)에서
// toast.js 로 떨어져 useToast 가 undefined → /scenarios 프리렌더 실패. SavedViews 도 같은 꼴.
// (회귀 방지: tests/importcase.test.mjs)
import Toast, { useToast } from '@/lib/Toast.jsx';
import { preflight } from '@/lib/scenarioPreflight';
import { scenarioSaveIssues, saveBlockMessage, baseVersionOf, CONFLICT_MESSAGE } from '@/lib/scenarioSave';
import { appendNode, removeNode } from '@/lib/scenarioNodes';
import { deployNotice } from '@/lib/deployNotice';
import { defaultConfig } from '@/lib/hoursBranch';
import HoursBranchEditor from '@/lib/HoursBranchEditor.jsx';
import { diffNodes, summarizeDiff, pushVersion, loadVersions, saveVersions } from '@/lib/scenarioVersions';
import { makeBase, isDirty, nextSelection, okToLeave, isLeavingClick, LEAVE_MESSAGE } from '@/lib/scenarioDirty';

/* 표 뷰 + 서버 전체 기준 정렬(2026-07-13 야간 · 14회차).
   기존: 시나리오는 빌더 사이드 목록·보드 뷰뿐이라 **정렬이 불가능**했고(다른 4개 목록 화면은 정렬 헤더 보유),
         "최근 수정 순"·"노드 많은 순"으로 훑을 방법이 없었다. /api/scenarios 는 이미 sort·dir 를 지원한다
         (SCENARIO_SORTS 화이트리스트) → 표 뷰를 추가하고 그 스펙을 그대로 쓴다.
   정렬은 **서버 전체 기준**(로드된 50건이 아니라) → '노드 많은 순' 1위가 페이지 로드량에 따라 달라지지 않는다.
   내보내기도 같은 정렬을 서버에 넘겨 목록·파일 순서가 일치한다. */

/* 서버 사이드 검색 + "더 보기" 페이징(2026-07-13 야간).
   기존: /api/scenarios 전체를 **무제한**으로 받아 화면에서 다 그렸다 → 시나리오가 쌓이면 첫 로드가 무거워지고
         목록·보드가 길어져 선택이 어려워진다(다른 4개 목록 화면은 이미 서버 기준으로 전환됨).
   현재: 검색어(시나리오명·ID·유형·상태·수정자)를 서버로 보내고(디바운스 300ms) 50건씩 누적 로드.
   보드 뷰의 그룹 건수는 **로드된 행이 아니라 서버 총계**(status 별 meta=1 → total, 현재 검색어 반영)라
   페이징과 무관하게 정확하다. 내보내기(CSV·Excel·PDF)도 현재 검색 조건의 **서버 전체 행**을 수집한다.
   개인정보(전화번호)·인증·과금 로직 무관 → 저위험. */

const GROUPS = [['운영', 't-ok'], ['미운영', 't-mut']];
const VIEWS = ['builder', 'board', 'table'];

/* 검색어·뷰 URL 보존(2026-07-14): 기간(?range=)에 이어 검색어(?q=)·뷰(?view=board|table)도 URL 에 남긴다
   → "표 뷰로 이 검색 결과 보세요" 링크 공유·새로고침·뒤로가기에도 조건이 유지된다. 기본값이면 파라미터 없음. */
const URL_SPEC = { q: { qs: 'q', def: '' }, view: { qs: 'view', def: 'builder', values: VIEWS } };

/* 빈 결과의 인라인 '조건 지우기'가 보존할 파라미터(21회차) — 뷰는 조회 '조건'이 아니라 표시 방식이므로
   지우면 사용자가 보고 있던 표/보드에서 튕겨 나간다. 모듈 상수로 두어 참조 아이덴티티를 안정시킨다. */
const SCN_KEEP = ['view'];

/* 표 뷰 기본 정렬(22회차 · 백로그 (m)) — 수정일 내림차순 = '최근 수정 순'.
   모듈 상수로 두어 참조 아이덴티티를 안정시킨다(훅 의존성 안정). URL 에는 쓰지 않는다(하위호환). */
const DEFAULT_SORT = { key: 'updated_at', dir: 'desc' };

/* 표 뷰가 아닐 때 선택 훅에 넘길 빈 목록 — 모듈 상수로 두어 렌더마다 새 배열이 생기지 않게 한다(참조 안정). */
const NO_ROWS = [];

export default function Scenarios() {
  const [cur, setCur] = useState(null);
  // 버전 이력(PolyFlow 22): 저장한 시점의 노드 목록을 이 브라우저에 남기고 현재 편집본과 비교한다.
  const [versions, setVersions] = useState([]);
  const [cmpIdx, setCmpIdx] = useState(0);
  const [pre, setPre] = useState(null); // 배포 전 점검 결과(PolyFlow 23)
  const curId = cur ? cur.id : null;
  const curVer = cur ? cur.version : null;
  // D16: 고친 것이 있는지는 열었을 때(또는 저장에 성공했을 때)의 모습과 비교한다(목록 행과 비교하지 않는다).
  const [base, setBase] = useState(null);
  const [savedTick, setSavedTick] = useState(0); // 저장 성공마다 기준을 새로 잡는다(체험 상태는 버전이 안 올라감)
  useEffect(() => {
    setBase(makeBase(cur));
    // 편집할 때마다(cur 이 바뀔 때마다) 기준을 다시 잡으면 고친 것을 알 수 없다 → 열기·버전·저장 성공 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curId, curVer, savedTick]);
  const dirty = isDirty(cur, base);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  // 새로 고침, 창 닫기: 브라우저 확인 창
  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = LEAVE_MESSAGE; return LEAVE_MESSAGE; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);
  // 왼쪽 메뉴 같은 화면 안 링크 이동: 브라우저 확인 창이 뜨지 않으므로 누르기를 먼저 받아 묻는다
  useEffect(() => {
    if (!dirty) return undefined;
    const onClick = (e) => {
      if (!isLeavingClick(e, window.location.href)) return;
      if (okToLeave(true, (m) => window.confirm(m))) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty]);
  // 저장 직후 목록은 공유 캐시(s-maxage)의 예전 응답을 타지 않게 주소를 바꿔 부른다
  const [fresh, setFresh] = useState(0);
  useEffect(() => {
    if (!curId || curId === '-') { setVersions([]); return; }
    const next = pushVersion(loadVersions(curId), { version: curVer, at: cur.updated_at || '', by: cur.updated_by || '', nodes: cur.nodes || [] });
    saveVersions(curId, next);
    setVersions(next);
    setCmpIdx(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curId, curVer]);
  const cmpDiff = useMemo(() => {
    const v = versions[cmpIdx];
    return v && cur ? diffNodes(v.nodes, cur.nodes) : null;
  }, [versions, cmpIdx, cur]);
  // 비차단 토스트(108회차) — 저장 성공·검증 결과의 window.alert() 대체:
  // alert 는 UI 전체를 차단하고 포커스를 강탈한다(키보드 사용자 흐름 단절 · 모바일 시스템 다이얼로그).
  const T = useToast();
  const [uq, setUq] = useUrlState(URL_SPEC);
  const view = uq.view;                        // builder | board | table
  const setView = (v) => setUq({ view: v });
  // 정렬도 URL(?sort=&dir=)에 보존한다(19회차) → 표 뷰의 '노드 많은 순' 링크를 그대로 공유할 수 있다.
  // 기본 정렬 = **수정일 내림차순(최근 수정 순)**(22회차 · 백로그 (m)): 시나리오는 변경 이력 감사 대상이라
  // "방금 누가 무엇을 고쳤나"가 첫 화면에 보여야 한다(이전 기본은 id 순 → 최근 변경분이 맨 아래에 묻혔다).
  // 기본 정렬은 URL 에 쓰지 않으므로 주소·공유 링크는 그대로다(하위호환). API 기본 동작도 불변.
  const [sort, setSort] = useSortState(SCENARIO_SORTS, DEFAULT_SORT); // { key, dir } — 서버 정렬 파라미터로 전달
  const [saveErr, setSaveErr] = useState(null); // 저장·생성 실패(목록 오류는 L.error)
  const [counts, setCounts] = useState({ 운영: 0, 미운영: 0 });
  // 기간 필터(2026-07-14): 시나리오 **수정일(updated_at)** 기준 7·30·90일/전체.
  // "이번 주에 손댄 시나리오만" 같은 변경 이력 감사 조회를 위해 추가. URL 쿼리(?range=)에 보존.
  const [range, setRange] = useRangeParam();

  const rangeParams = rangeQuery(range); // 'all' 이면 {} → 기존 요청 URL 과 동일(하위호환)
  const listParams = { ...rangeParams, ...sortQuery(sort) };
  const L = useList('/api/scenarios', { pageSize: 50, params: fresh ? { ...listParams, fresh } : listParams, q: uq.q, setQ: (v) => setUq({ q: v }) });
  const X = useExportAll('/api/scenarios', { q: L.dq, params: listParams });

  // 상태별 총계: 목록과 **같은 검색어·기간**으로 count 만 가져온다(limit=1 → 응답 최소).
  // → 보드 그룹 건수가 표·목록과 어긋나지 않는다.
  const countParams = JSON.stringify(fresh ? { ...rangeParams, fresh } : rangeParams);
  const loadCounts = useCallback(async () => {
    const rq = JSON.parse(countParams);
    const one = async (status) => {
      const { data, error } = await getJSON(
        buildListUrl('/api/scenarios', { q: L.dq, limit: 1, offset: 0, params: { status, ...rq } })
      );
      if (error) return null;
      return readPage(data, { limit: 1, offset: 0 }).total;
    };
    const [on, off] = await Promise.all([one('운영'), one('미운영')]);
    setCounts((c) => ({ 운영: on ?? c.운영, 미운영: off ?? c.미운영 }));
  }, [L.dq, countParams]);
  useEffect(() => { loadCounts(); }, [loadCounts]);

  // 선택 유지: 로드된 행에 현재 선택이 있으면 그대로 둔다(편집 중인 노드가 날아가지 않게).
  // 선택이 없거나 목록에서 사라졌으면 첫 행을 선택한다.
  // D16: 고친 것이 있으면 검색·기간 변경으로 목록에서 빠져도 첫 행으로 바꾸지 않는다(lib/scenarioDirty).
  useEffect(() => {
    setCur((prev) => nextSelection(prev, L.rows, { loading: L.loading, error: L.error, keep: dirtyRef.current }));
  }, [L.rows, L.loading, L.error]);

  // 다른 시나리오 열기: 고친 것이 있으면 먼저 묻는다(취소하면 그대로). 같은 시나리오를 다시 누르면 묻지 않는다.
  const select = (s) => {
    if (cur && s && s.id !== cur.id && !okToLeave(dirty, (m) => window.confirm(m))) return false;
    if (cur && s && s.id === cur.id && dirty) return true; // 편집본 그대로(다시 누르기로 지우지 않는다)
    setCur({ ...s, nodes: [...(s.nodes || [])] });
    return true;
  };
  const reload = () => { L.reload(); loadCounts(); };

  const grouped = useMemo(() => {
    const m = { 운영: [], 미운영: [] };
    for (const s of L.rows) (m[s.status] || (m[s.status] = [])).push(s);
    return m;
  }, [L.rows]);

  // 행 선택(26회차 · 25회차에서 위험 최소화를 위해 분리해 둔 항목): 표 뷰에서 체크한 행이 있으면
  // 내보내기는 **그 행만** 담는다(선택 0건이면 기존대로 서버 전체 → 하위호환 100%).
  // 뷰(builder·board·table)를 **scope 에 포함**한 이유: 내보내기 버튼은 세 뷰 모두에서 보이는데
  // 표에서 3건을 고른 뒤 보드로 넘어가면 체크박스도 안내줄도 보이지 않는다 → 그 상태로 내보내면
  // 사용자는 자신이 무엇을 내보내는지 알 수 없다(가장 위험한 종류의 침묵). 뷰를 바꾸면 선택을 비운다.
  // 검색어·기간·정렬이 바뀔 때 비우는 것은 훅의 기본 동작이다.
  const S = useRowSelection(view === 'table' ? L.rows : NO_ROWS, { scope: JSON.stringify({ q: L.dq, view, ...listParams }) });
  const R = exportRunner(S, X);

  const exportCols = [
    {label:'ID',value:'id'},{label:'시나리오',value:'name'},{label:'유형',value:'type'},
    {label:'상태',value:'status'},{label:'버전',value:'version'},{label:'노드수',value:s=>(s.nodes||[]).length},{label:'수정일',value:s=>fmtExportTime(s.updated_at)}]; // D23: 한국 시각(날짜만 있는 값은 그대로)
  // 내보내기: 선택 0건이면 현재 검색 조건의 **서버 전체 행**(로드된 50건이 아니라)을 수집한다.
  const exportCsv = () => R.run((rows, opts) => downloadCSV('scenarios.csv', rows, exportCols, opts));
  const exportXlsx = () => R.run((rows, opts) => downloadExcel('scenarios.xls', rows, exportCols, '시나리오', opts));
  const exportPdf = () => R.run((rows, opts) => printPDF('시나리오 목록', rows, exportCols, opts));

  if (!cur) return <div className="card">불러오는 중…</div>;

  // D29: 새 번호는 노드 번호와 출구가 가리키는 번호보다 크게(지운 노드의 번호를 물려받아 출구가 엉뚱한 곳으로 가지 않게).
  const addNode = (type) => setCur({ ...cur, nodes: appendNode(cur.nodes, type, NODE_TYPES[type].name, type==='HOURS_BRANCH' ? { config: defaultConfig() } : {}) });
  const setConfig = (id, config) => setCur({ ...cur, nodes: cur.nodes.map(x=>x.id===id?{...x,config}:x) });
  const delNode = (id) => setCur({ ...cur, nodes: removeNode(cur.nodes, id) });
  const move = (id, dir) => { const ns=[...cur.nodes]; const i=ns.findIndex(n=>n.id===id); const j=i+dir; if(j<0||j>=ns.length)return; [ns[i],ns[j]]=[ns[j],ns[i]]; setCur({...cur,nodes:ns}); };
  const editLabel = (id) => { const n=cur.nodes.find(x=>x.id===id); const v=prompt('라벨', n.label); if(v===null)return; setCur({...cur,nodes:cur.nodes.map(x=>x.id===id?{...x,label:v}:x)}); };
  const save = async () => {
    if (cur.id === '-') return;
    // D28: 서버 정리가 다른 시각으로 바꿔 저장할 입력이면 요청을 보내지 않고 까닭을 보인다(편집 내용은 그대로).
    const blocked = saveBlockMessage(scenarioSaveIssues(cur.nodes));
    if (blocked) { setSaveErr(blocked); return; }
    // D35: 연 판 번호를 함께 보내 그 사이 다른 사람이 저장했으면 409(덮어쓰지 않음, 편집 내용은 그대로).
    const { data, error, status } = await putJSON('/api/scenarios/'+cur.id, { nodes: cur.nodes, name: cur.name, type: cur.type, status: cur.status, base_version: baseVersionOf(cur) });
    if (error) { setSaveErr(status === 409 ? CONFLICT_MESSAGE : error); return; } // 실패를 성공처럼 알리지 않는다
    setSaveErr(null);
    const demo = L.keepDemo(data); // 체험 상태: 이 창에서만 겹쳐 보인다
    if (data && data.id) setCur({ ...data, nodes: [...(data.nodes || cur.nodes)] }); // 상향된 버전 즉시 반영
    setSavedTick((n) => n + 1); // D16: 저장에 성공했을 때만 기준을 새로 잡는다(실패하면 고친 것으로 남는다)
    setFresh(Date.now());        // D16: 저장 직후 목록은 캐시를 타지 않게(주소가 바뀌어 목록과 총계를 새로 부른다)
    T.show(demo ? `버전을 올렸습니다. ${DEMO_KEEP_NOTE}` : '저장했습니다. 버전을 올렸습니다.'); // 비차단 — SSE·폴링을 멈추지 않고 포커스를 옮기지 않는다
  };
  const create = async () => {
    if (!okToLeave(dirty, (m) => window.confirm(m))) return; // D16: 고친 것을 버리기 전에 묻는다
    const name = prompt('시나리오명','새 시나리오'); if (name===null) return;
    const { data, error } = await postJSON('/api/scenarios', { name });
    if (error) { setSaveErr(error); return; }
    setSaveErr(null);
    if (L.keepDemo(data)) T.show(`시나리오를 추가했습니다. ${DEMO_KEEP_NOTE}`);
    if (data && data.id) setCur({ ...data, nodes: [...(data.nodes || [])] }); // 위에서 이미 물었다
    setFresh(Date.now());
  };
  // 배포 전 점검(PolyFlow 23): 미저장 변경 여부는 위의 dirty(D16, 열었을 때의 모습과 비교)를 쓴다.
  const validate = () => {
    const r = preflight(cur.nodes, { dirty });
    setPre(r);
    T.show(r.ok ? '배포 전 점검을 통과했습니다.' : `배포 전 점검에서 ${r.issues.length}건이 확인되었습니다.`, r.ok ? 'ok' : 'warn');
  };

  return (
    <>
      <div className="sectionhead"><h2>시나리오 관리</h2><span className="d">통화 중 고객에게 보여 줄 화면 순서를 만듭니다.</span>
        <span className="sp" />
        <div className="seg" role="group" aria-label="뷰 전환"><button type="button" className={view==='builder'?'on':''} aria-pressed={view==='builder'} onClick={()=>setView('builder')}>빌더</button>
          <button type="button" className={view==='board'?'on':''} aria-pressed={view==='board'} onClick={()=>setView('board')}>보드</button>
          <button type="button" className={view==='table'?'on':''} aria-pressed={view==='table'} onClick={()=>setView('table')}>표</button></div>
        <button type="button" className="btn sm" disabled={X.busy} onClick={exportCsv}>CSV 다운로드</button>
        <button type="button" className="btn sm" disabled={X.busy} onClick={exportXlsx}>Excel 다운로드</button>
        <button type="button" className="btn sm" disabled={X.busy} onClick={exportPdf}>PDF 다운로드</button>
        <button type="button" className="btn primary sm" onClick={create}>시나리오 추가</button>
      </div>

      <ErrorBanner message={saveErr || X.error || L.error} onRetry={reload} />
      {(X.busy || X.truncated) && <div className="muted noprint" style={{fontSize:13, margin:'0 0 8px', wordBreak:'break-word'}}>{X.busy ? '전체 내보내기 준비 중…' : truncationNote(X.truncated, X.maxRows)}</div>}

      <div className="toolbar">
        <RangeSeg value={range} onChange={setRange} label="수정일 기간" />
        <input className="input" placeholder="시나리오명, ID, 유형, 상태 검색" aria-label="시나리오명, ID, 유형, 상태 검색" value={L.q} onChange={e=>L.setQ(e.target.value)} enterKeyHint="search" onKeyDown={e=>onSearchEnter(e, L.flush)} style={{flex:'1 1 200px'}} />
        <span className="muted" role="status" style={{fontSize:13}}>{L.searching || L.loading ? '검색 중…' : `${fmtNum(L.total)}건`}</span>
      </div>

      <SavedViews screen="scenarios" />

      {view==='board' ? (
        <>
          <div className="grid g2">
            {GROUPS.map(([g,tag])=>(
              <div className="card" key={g}>
                <h3><span className={'tag '+tag}>{g}</span> <span className="muted" style={{fontSize:13,fontWeight:600}}>{fmtNum(counts[g])}건</span></h3>
                {(grouped[g]||[]).map(s=>(
                  /* 키보드 조작(110회차): div onClick 뿐이라 Tab 도달·Enter/Space 실행이 불가하던 것을
                     pressableProps(role="button"·tabIndex·keydown)로 마감 — 표시·레이아웃 불변(WCAG 2.1.1) */
                  <div key={s.id} className="node" style={{cursor:'pointer'}}
                    {...pressableProps(()=>{if(select(s))setView('builder');}, `${s.name} 시나리오 빌더에서 열기`)}>
                    <div className="ic" style={{background:'var(--brand)',fontSize:13}}>{s.type==='아웃바운드'?'OB':'IB'}</div>
                    <div className="body"><b>{s.name}</b><span>v{s.version}, {(s.nodes||[]).length}노드, {s.updated_by||''}</span>
                      <div style={{display:'flex',gap:4,marginTop:4,flexWrap:'wrap'}}>
                        {(s.nodes||[]).map(n=>{const t=NODE_TYPES[n.type];return <span key={n.id} title={t?.name} style={{display:'inline-flex'}}><NodeIcon type={n.type} size={14} /></span>;})}
                      </div>
                    </div>
                  </div>
                ))}
                {(grouped[g]||[]).length===0 && <div className="d">{L.loading ? '불러오는 중…' : (L.error ? '불러오지 못했습니다' : '항목 없음')}</div>}
              </div>
            ))}
          </div>
          <ListMore shown={L.rows.length} total={L.total} hasMore={L.hasMore} loading={L.loadingMore} onMore={L.loadMore} />
        </>
      ) : view==='table' ? (
        /* 표 뷰: 서버 전체 기준 정렬(SCENARIO_SORTS 화이트리스트) · 행 클릭 시 빌더로 이동.
           모바일에서는 card 안에서 가로 스크롤(디자인 원칙: 표는 카드 내 스크롤 — 무붕괴·무오버랩). */
        <div className="card">
          <SelectionNote S={S} />
          <div style={{overflowX:'auto'}}>
            <table className="tbl" aria-label="시나리오 목록">
              <thead><tr>
                <SelectAllTh S={S} label="표시된 시나리오 전체 선택" />
                <SortTh sort={sort} onSort={setSort} k="id">ID</SortTh>
                <SortTh sort={sort} onSort={setSort} k="name">시나리오</SortTh>
                <SortTh sort={sort} onSort={setSort} k="type">유형</SortTh>
                <SortTh sort={sort} onSort={setSort} k="status">상태</SortTh>
                <SortTh sort={sort} onSort={setSort} k="version">버전</SortTh>
                <SortTh sort={sort} onSort={setSort} k="nodes">노드수</SortTh>
                <SortTh sort={sort} onSort={setSort} k="updated_at">수정일</SortTh>
                <th scope="col">수정자</th><th scope="col">조치</th>
              </tr></thead>
              <tbody>{L.rows.map(s=>(
                <tr key={s.id}>
                  <SelectTd S={S} row={s} label={`${s.name} 선택`} />
                  <td>{s.id}</td>
                  <td><b style={{wordBreak:'break-word'}}>{s.name}</b></td>
                  <td>{s.type}</td>
                  <td><span className={'tag '+(s.status==='운영'?'t-ok':'t-mut')}>{s.status}</span></td>
                  <td>v{s.version}</td>
                  <td>{(s.nodes||[]).length}</td>
                  <td>{fmtDay(s.updated_at)}</td>
                  <td>{s.updated_by||''}</td>
                  <td><button type="button" className="btn sm" onClick={()=>{if(select(s))setView('builder');}}>열기</button></td>
                </tr>))}
                {/* keep=['view']: 표 뷰에서 조건을 지울 때 뷰(`?view=table`)까지 지우면 보드로 튕겨 나간다 → 뷰는 보존한다 */}
                {/* colSpan 9 → 10: 선택 열이 앞에 붙었다(빈 상태 안내가 표 너비를 다 채워야 붕괴가 없다) */}
                {L.rows.length===0 && <EmptyRow colSpan={10} loading={L.loading} error={L.error} keep={SCN_KEEP} empty="등록된 시나리오가 없습니다. 「시나리오 추가」를 눌러 등록해 주세요." />}
              </tbody>
            </table>
          </div>
          <ListMore shown={L.rows.length} total={L.total} hasMore={L.hasMore} loading={L.loadingMore} onMore={L.loadMore} />
        </div>
      ) : (
        <div className="sb">
          <div className="card scn-list"><h3 style={{fontSize:13}}>시나리오</h3>
            {/* 키보드 조작(110회차): 사이드 목록도 div onClick 전용이던 것을 pressableProps 로 마감.
                aria-pressed 로 현재 선택 항목을 낭독(시각적 .on 강조와 동일 정보 — WCAG 2.1.1·4.1.2) */}
            {L.rows.map(s=>(<div key={s.id} className={'item'+(s.id===cur.id?' on':'')} aria-pressed={s.id===cur.id}
              {...pressableProps(()=>select(s), `${s.name} 시나리오 선택`)}>
              <b>{s.name}</b><span>{s.type}, v{s.version}, {s.status}, {(s.nodes||[]).length}노드</span></div>))}
            {L.rows.length===0 && <EmptyBox loading={L.loading} error={L.error} keep={SCN_KEEP} empty="등록된 시나리오가 없습니다" style={{ padding: '12px 0' }} />}
            <ListMore shown={L.rows.length} total={L.total} hasMore={L.hasMore} loading={L.loadingMore} onMore={L.loadMore} />
          </div>
          <div className="card">
            <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:8,flexWrap:'wrap'}}>
              <h3 style={{margin:0}}>{cur.name}</h3>
              <span className="d" style={{margin:0}}>{cur.type}, {cur.status}, v{cur.version}, {cur.updated_by||''}</span>
              <span className="sp" />
              <button type="button" className="btn sm" onClick={validate}>배포 전 점검</button>
              {cur.id !== '-' && <button type="button" className="btn sm" onClick={()=>setCur({...cur, status: cur.status==='운영'?'미운영':'운영'})}>{cur.status==='운영'?'미운영으로 바꾸기':'운영으로 바꾸기'}</button>}
              <button type="button" className="btn sm" onClick={save}>버전 저장</button>
            </div>
            {cur.id !== '-' && <div className="d" style={{margin:'0 0 8px', wordBreak:'keep-all'}}>「운영」으로 저장하면, 콜봇이 이 시나리오의 ID나 이름을 보낸 통화의 고객 화면에 단계 라벨이 그대로 보입니다. 런칭과 운영 시간 분기 단계는 보이지 않습니다.</div>}
            {cur.id !== '-' && (() => { const dn = deployNotice(cur.version); return dn ? (
              <div className="d" style={{margin:'0 0 8px', wordBreak:'break-word'}}>
                <span className="tag t-mut" style={{marginRight:6}}>{dn.label}</span>{dn.text}
                <div className="muted" style={{fontSize:13, marginTop:2}}>{dn.note}</div>
              </div>) : null; })()}
            {pre && (
              <div role="status" className="d" style={{margin:'0 0 8px', wordBreak:'break-word'}}>
                <b>{pre.ok ? '배포 전 점검: 이상 없음' : `배포 전 점검: ${pre.issues.length}건 확인 필요`}</b>
                {!pre.ok && <ul style={{margin:'6px 0 0', paddingLeft:16}}>{pre.issues.map((i)=><li key={i.code+i.text}>{i.text}</li>)}</ul>}
              </div>
            )}
            {cur.nodes.map((n,i)=>{const t=NODE_TYPES[n.type]||{c:'#999',name:n.type};return (
              <div key={n.id}>
              <div className="node">
                <div className="ic" style={{background:t.c}}><NodeIcon type={n.type} size={18} /></div>
                <div className="body"><b>{t.name}</b><span>{n.label}</span></div>
                <span className="muted" style={{fontSize:13,fontWeight:700}}>#{i+1}</span>
                {/* 접근 가능한 이름(110회차): ↑·↓·✕ 는 기호뿐이라 스크린리더가 어떤 노드의 무슨 조작인지
                    낭독하지 못하던 것을 노드명·순번 포함 aria-label 로 마감(WCAG 4.1.2) */}
                <button type="button" className="btn sm" aria-label={`${t.name} 노드 #${i+1} 라벨 수정`} onClick={()=>editLabel(n.id)}>수정</button>
                <button type="button" className="btn sm" aria-label={`${t.name} 노드 #${i+1} 위로 이동`} disabled={i === 0} onClick={()=>move(n.id,-1)}>위로</button>
                <button type="button" className="btn sm" aria-label={`${t.name} 노드 #${i+1} 아래로 이동`} disabled={i === cur.nodes.length - 1} onClick={()=>move(n.id,1)}>아래로</button>
                <button type="button" className="btn sm danger" aria-label={`${t.name} 노드 #${i+1} 삭제`} onClick={()=>delNode(n.id)}>삭제</button>
              </div>
              {n.type==='HOURS_BRANCH' && <HoursBranchEditor node={n} nodes={cur.nodes} onChange={(c)=>setConfig(n.id,c)} />}
              </div>);})}
            {cur.nodes.length===0 && <div className="d">아직 단계가 없습니다. 「노드 추가」에서 눌러 넣어 주세요.</div>}
          </div>
          <div className="card"><h3 style={{fontSize:13}}>노드 추가</h3><div className="d">누르면 맨 아래에 들어갑니다.</div>
            <div className="palette">{Object.entries(NODE_TYPES).map(([k,v])=>(
              <button key={k} type="button" aria-label={`${v.name} 노드 추가`} onClick={()=>addNode(k)}><span style={{color:v.c,display:'inline-flex',verticalAlign:'middle',marginRight:4}} aria-hidden="true"><NodeIcon type={k} size={14} /></span>{v.name}</button>))}</div>
            <h3 style={{fontSize:13, marginTop:16}}>버전 이력</h3>
            <div className="d">이 브라우저에 저장한 버전 기준, 최대 20건</div>
            {versions.length===0 ? <div className="d">저장된 버전이 없습니다.</div> : (
              <>
                <label className="d" htmlFor="ver-cmp" style={{display:'block', marginTop:6}}>비교할 버전</label>
                <select id="ver-cmp" className="input ver-sel" value={cmpIdx} onChange={e=>setCmpIdx(Number(e.target.value))} style={{width:'100%'}}>
                  {versions.map((v,i)=>(<option key={i} value={i}>{`v${v.version}${v.by?`, ${v.by}`:''}${v.at?`, ${fmtDay(v.at)}`:''}, ${v.nodes.length}노드`}</option>))}
                </select>
                {cmpDiff && (
                  <div role="status" style={{marginTop:8, fontSize:13, wordBreak:'break-word'}}>
                    <b>현재 편집본과 비교: {summarizeDiff(cmpDiff)}</b>
                    <ul style={{margin:'6px 0 0', paddingLeft:16}}>
                      {cmpDiff.added.map(n=><li key={'a'+n.id}>추가: {n.label} (#{n.pos})</li>)}
                      {cmpDiff.removed.map(n=><li key={'r'+n.id}>삭제: {n.label} (#{n.pos})</li>)}
                      {cmpDiff.relabeled.map(n=><li key={'l'+n.id}>라벨: {n.from}에서 {n.to}로</li>)}
                      {cmpDiff.retyped.map(n=><li key={'t'+n.id}>유형: {n.from}에서 {n.to}로</li>)}
                      {cmpDiff.moved.map(n=><li key={'m'+n.id}>순서: #{n.from}에서 #{n.to}로</li>)}
                      {(cmpDiff.reconfigured||[]).map(n=><li key={'c'+n.id}>설정: {n.label}</li>)}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
      <Toast t={T.toast} onClose={T.dismiss} />
    </>
  );
}
