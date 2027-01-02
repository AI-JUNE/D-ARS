'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import CommandPalette from './CommandPalette';
import { restoreFocus } from '@/lib/focusTrap';
import { OfflineBanner } from '@/lib/ErrorBanner';
import { getJSON, fetchOnce } from '@/lib/fetchJson';
import { aggUrl } from '@/lib/aggregate';
import { readSessionAgg } from '@/lib/sessionsAgg';
import { activeSessions } from '@/lib/kpi';
import { breadcrumbItems } from '@/lib/breadcrumb';
import { isSidebarShortcut, SIDEBAR_KEY } from '@/lib/sidebarShortcut';
import { notifyUrl, loadThresholds, CHANGE_EVENT } from '@/lib/notifyRules';
import { linkStatus, dbStatus } from '@/lib/linkStatus';

// 메뉴 아이콘: 이모지 대신 선 아이콘(SVG, currentColor). 장식이라 aria-hidden, 이름은 옆 글자가 낸다.
const ICON_PATHS = {
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  signal: 'M5 12a10 10 0 0 1 14 0M8 15a6 6 0 0 1 8 0M12 19h.01',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0',
  flow: 'M5 4h6v5H5zM13 15h6v5h-6zM8 9v3a2 2 0 0 0 2 2h3',
  layout: 'M4 5h16v14H4zM4 10h16M10 10v9',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M17.7 6.3l-1.4 1.4M7.7 16.3l-1.4 1.4',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  home: 'M4 11l8-7 8 7M6 10v10h12V10',
  shield: 'M12 3l8 3v6c0 4.5-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 3.500-6 8-6s8 2 8 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
};
const Ic = ({ n, size = 18 }) => (
  <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICON_PATHS[n]} /></svg>
);

const NAV = [
  ['운영', [['/dashboard','chart','운영 현황'],['/sessions','signal','실시간 통화 현황'],['/history','folder','화면 이용 이력'],['/stats','trend','이용 통계'],['/report','doc','운영 리포트'],['/notifications','bell','알림 센터']]],
  ['콘텐츠', [['/scenarios','flow','시나리오 관리'],['/templates','layout','화면 템플릿'],['/launcher','gear','화면 표시 설정'],['/docs','doc','필요 서류 관리']]],
  ['발송', [['/ums','mail','문자 발송 관리']]],
  ['고객 화면', [['/visual','phone','보이는 ARS 샘플 화면'],['/','home','서비스 홈']]],
];
const BOTTOM = [['/dashboard','home','홈'],['/sessions','signal','세션'],['/scenarios','flow','시나리오'],['/stats','trend','통계']];
const TITLES = {
  '/dashboard':['운영 현황','운영 모니터링'],'/sessions':['실시간 통화 현황','운영 모니터링'],
  '/scenarios':['시나리오 관리','콘텐츠 시나리오'],'/docs':['필요 서류 관리','콘텐츠 서류'],
  '/ums':['문자 발송 관리','발송 UMS'],'/stats':['이용 통계','분석 통계'],
  '/notifications':['알림 센터','운영 알림'],'/help':['도움말','지원 자주 묻는 질문'],
  '/history':['화면 이용 이력','운영 상호작용 기록'],
  '/report':['운영 리포트','운영 리포트(PDF)'],'/templates':['화면 템플릿','콘텐츠 표출 화면'],
  '/launcher':['화면 표시 설정','콘텐츠 보이는 ARS 런처'],
  '/admin/audit':['접속 감사 기록','관리 감사'],
};

export default function PortalLayout({ children }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);   // mobile drawer
  const [menu, setMenu] = useState(false);   // user menu
  const [big, setBig] = useState(false);
  const [live, setLive] = useState(0);
  const [noti, setNoti] = useState(0);
  const [me, setMe] = useState(null);
  const [link, setLink] = useState(linkStatus(null)); // 머리 연동 상태: /api/health 의 콜봇 설정 여부
  const [dbs, setDbs] = useState(dbStatus(null)); // 왼쪽 아래 데이터베이스 표시: /api/health 의 db 값
  const [folded, setFolded] = useState(false); // 넓은 화면 사이드바 접기
  const prevOverlay = useRef(null); // 메뉴·드로어 닫힘 시 포커스 복귀용(WCAG 2.4.3)
  const meta = TITLES[path] || ['D-ARS',''];
  const crumbItems = breadcrumbItems(path, TITLES[path] ? meta[0] : '');
  const crumb = (
    <nav aria-label="이동 경로">
      <ol className="crumb">
        {crumbItems.map((t, i) => <li key={t + i} aria-current={i === crumbItems.length - 1 && crumbItems.length > 1 ? 'page' : undefined}>{t}</li>)}
      </ol>
    </nav>
  );

  useEffect(() => { setOpen(false); setMenu(false); }, [path]);
  // 「[」 키로 사이드바 접기와 펼치기. 선택은 브라우저에 기억한다(저장소 접근 실패는 무시).
  useEffect(() => {
    try { setFolded(window.localStorage.getItem(SIDEBAR_KEY) === '1'); } catch (_) {}
    const onKey = (e) => {
      if (!isSidebarShortcut(e)) return;
      e.preventDefault();
      setFolded((v) => {
        const next = !v;
        try { window.localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0'); } catch (_) {}
        return next;
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Esc 로 사용자 메뉴·모바일 드로어 닫기(키보드 사용자 — 기존엔 스크림 클릭으로만 닫혀 키보드로는 못 닫았다)
  useEffect(() => {
    if (!menu && !open) return;
    const onKey = (e) => { if (e.key === 'Escape') { setMenu(false); setOpen(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, open]);
  // 메뉴·드로어가 닫힌 뒤 포커스가 유실(body)됐으면 열었던 트리거(아바타·☰)로 복귀 —
  // Esc/스크림 클릭 닫기에서 키보드 사용자가 문서 처음으로 튕기지 않게. 링크 이동 등
  // 다른 요소가 포커스를 가진 정상 흐름엔 개입하지 않는다(restoreFocus 내부 방어).
  useEffect(() => {
    if (menu || open) {
      if (!prevOverlay.current) prevOverlay.current = document.activeElement;
      return;
    }
    if (prevOverlay.current) { restoreFocus(prevOverlay.current); prevOverlay.current = null; }
  }, [menu, open]);
  // 라우트별 문서 제목(WCAG 2.4.2 Page Titled): 포털 페이지는 전부 클라이언트 컴포넌트라 metadata 를 못 내보내
  // 모든 탭·히스토리·북마크가 루트 기본 제목 하나로 고정돼 있었다 → 이동 시 root metadata 의
  // `%s · D-ARS` 템플릿과 동일 규격으로 갱신(미등록 경로는 기본 제목 폴백). 화면 표시는 불변.
  useEffect(() => {
    const t = TITLES[path];
    document.title = t ? `${t[0]} | D-ARS` : 'D-ARS 보이는 ARS 관리자';
  }, [path]);
  useEffect(() => { document.documentElement.style.fontSize = big ? '18px' : ''; }, [big]);
  // 사이드바 세션 카운터: 기존엔 목록 배열 길이(최대 20건 상한)라 세션이 쌓이면 실제보다 적게 표시됐다.
  // → 서버 집계(/api/sessions?agg=1) 총계로 전환(진행 중 세션 전체). 실패해도 조용히 유지(배지만 미갱신).
  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      const { data, error } = await getJSON(aggUrl('/api/sessions'), { retries: 0 });
      if (stopped || error) return;
      setLive(activeSessions(readSessionAgg(data)));
    };
    poll();
    const t = setInterval(poll, 6000);
    return () => { stopped = true; clearInterval(t); };
  }, []);
  // 헤더 벨 배지: 알림 센터에서 운영자가 조정한 **임계값과 같은 기준**으로 센다(설정과 배지가 어긋나지 않게).
  // 원시 fetch → getJSON 으로 교체(타임아웃·재시도 정책 일원화). 실패 시 조용히 유지(30초 후 재조회가 곧 재시도).
  useEffect(() => {
    let stopped = false;
    const pn = async () => {
      const { data, error } = await getJSON(notifyUrl('/api/notifications', loadThresholds()), { retries: 0 });
      if (stopped || error) return;
      const s = data && data.summary;
      setNoti(s ? (s.bad || 0) + (s.warn || 0) : 0);
    };
    pn();
    const t = setInterval(pn, 30000);
    window.addEventListener(CHANGE_EVENT, pn); // 기준 변경 즉시 배지 동기화
    return () => { stopped = true; clearInterval(t); window.removeEventListener(CHANGE_EVENT, pn); };
  }, []);

  // 연동 상태는 5분마다 다시 읽는다. 조회가 안 되면(503 포함) 확인 중으로 둔다.
  useEffect(() => {
    let stopped = false;
    const ph = async () => {
      const { data } = await getJSON('/api/health', { retries: 0 });
      if (!stopped) { setLink(linkStatus(data)); setDbs(dbStatus(data)); }
    };
    ph();
    const t = setInterval(ph, 300000);
    return () => { stopped = true; clearInterval(t); };
  }, []);

  useEffect(() => { getJSON('/api/auth/me').then(({ data }) => { if (data) setMe(data); }); }, [path]);
  // 로그아웃은 서버 응답을 기다리되 **무한정은 아니다** — 상한이 없으면 응답 없는 서버에서
  // 버튼을 눌러도 아무 일도 일어나지 않는 것처럼 보인다. 실패해도 로그인 화면으로는 간다
  // (쿠키 만료는 서버가 하지만, 사용자를 붙잡아 두는 쪽이 더 나쁘다).
  const logout = async () => { await fetchOnce('/api/auth/logout', { method: 'POST' }); window.location.href = '/login'; };
  const roleLabel = { admin:'관리자', operator:'상담 운영자', viewer:'뷰어' };
  const openCmdk = () => window.dispatchEvent(new Event('dars:cmdk'));

  const UserMenu = () => (
    <div className="usermenu">
      <div className="um-head"><div className="um-av"><Ic n="user" /></div><div><b>{me?.user?.name || '운영 관리자'}</b><br/><span className="muted" style={{fontSize:13}}>{me?.user ? (roleLabel[me.user.role]||me.user.role)+', '+me.user.u : 'admin@d-ars'}</span></div></div>
      <Link href="/dashboard" className="um-item">운영 현황</Link>
      <Link href="/" className="um-item">서비스 홈</Link>
      <Link href="/visual" className="um-item">보이는 ARS 체험</Link>
      <button type="button" className="um-item" onClick={()=>{setBig(v=>!v);setMenu(false);}}>{big?'큰글씨 끄기':'큰글씨 켜기'}</button>
      {me?.user
        ? <button type="button" className="um-item" onClick={logout}>로그아웃</button>
        : <Link href="/login" className="um-item">로그인</Link>}
    </div>
  );

  return (
    <div className={'app' + (open ? ' open' : '') + (folded ? ' fold' : '')}>
      <div className="overlay" onClick={() => setOpen(false)} />
      <aside className="side">
        <Link href="/" className="brand" title="서비스 홈으로">
          <span className="dot" /><div>D-ARS<small>보이는 ARS 관리자</small></div>
        </Link>
        {/* nav 랜드마크 + aria-current: 스크린리더가 "주요 메뉴" 영역과 현재 페이지 링크를 식별(시각 .on 강조와 동일 기준) */}
        <nav className="side-nav" aria-label="주요 메뉴">
          {NAV.map(([grp, items]) => (
            <div key={grp}>
              <div className="navgrp">{grp}</div>
              {items.map(([href, e, label]) => (
                <Link key={href+label} href={href} className={'nav' + (path === href ? ' on' : '')} aria-current={path === href ? 'page' : undefined}>
                  <span className="e"><Ic n={e} /></span>{label}
                  {href === '/sessions' && <span className="cnt">{live}</span>}
                </Link>
              ))}
            </div>
          ))}
          {/* 관리 그룹(P0-7 감사 열람): admin 전용 — 데모 모드(me.user 없음)에서는 노출(다른 화면과 동일 정책),
              로그인 상태에서는 admin 역할일 때만 보인다. 비admin 직접 접근은 미들웨어가 차단(이중 게이트). */}
          {(!me?.user || me.user.role === 'admin') && (
            <div>
              <div className="navgrp">관리</div>
              <Link href="/admin/audit" className={'nav' + (path === '/admin/audit' ? ' on' : '')} aria-current={path === '/admin/audit' ? 'page' : undefined}>
                <span className="e"><Ic n="shield" /></span>접속 감사 기록
              </Link>
            </div>
          )}
        </nav>
        <div className="side-foot">
          <div className="gw-logo">GOWON</div>
          <div className="gw-stat"><span className="d" style={dbs.tone === 'ok' ? undefined : { background: dbs.tone === 'bad' ? 'var(--bad)' : '#94a3b8' }} />{dbs.label}</div>
          <div className="gw-build">D-ARS 콜봇 연계 v4</div>
        </div>
      </aside>

      <div className="main">
        <a href="#main" className="skip-link">본문 바로가기</a>
        {/* desktop top */}
        <div className="top">
          <div><h1>{meta[0]}</h1>{crumb}</div>
          <div className="sp" />
          <button type="button" className="cmdk-btn" onClick={openCmdk} aria-label="빠른 이동 (Ctrl+K)" title="빠른 이동 (Ctrl+K)"><Ic n="search" size={16} /><span className="cmdk-btn-t">빠른 이동</span><kbd>Ctrl K</kbd></button>
          <button type="button" className="btn sm" onClick={() => setBig(v => !v)} aria-pressed={big}>가 {big ? '작게' : '큰글씨'}</button>
          <span className={'chip chip-' + link.tone} role="status"><i />{link.label}</span>
          <Link href="/notifications" className="bell" aria-label="알림 센터"><Ic n="bell" />{noti>0 && <span className="bell-badge">{noti>9?'9+':noti}</span>}</Link>
          <div className="who" style={{position:'relative'}}>
            <button type="button" className="av-btn" onClick={() => setMenu(v=>!v)} aria-label="사용자 메뉴" aria-haspopup="menu" aria-expanded={menu}><Ic n="user" /></button>
            {menu && <><div className="um-catch" onClick={()=>setMenu(false)} /><UserMenu/></>}
          </div>
        </div>
        {/* mobile top */}
        <div className="m-top">
          <button type="button" className="hamb" onClick={() => setOpen(true)} aria-label="메뉴 열기" aria-expanded={open}><Ic n="menu" /></button>
          <div><h1>{meta[0]}</h1>{crumb}</div>
          <div className="sp" />
          <button type="button" className="bell" onClick={openCmdk} aria-label="빠른 이동"><Ic n="search" /></button>
          <Link href="/notifications" className="bell" aria-label="알림 센터"><Ic n="bell" />{noti>0 && <span className="bell-badge">{noti>9?'9+':noti}</span>}</Link>
          <div style={{position:'relative'}}>
            <button type="button" className="av-btn" onClick={() => setMenu(v=>!v)} aria-label="사용자 메뉴" aria-haspopup="menu" aria-expanded={menu}><Ic n="user" /></button>
            {menu && <><div className="um-catch" onClick={()=>setMenu(false)} /><UserMenu/></>}
          </div>
        </div>

        {/* 109회차: div → main 랜드마크(WCAG 1.3.1 — 스크린리더 본문 랜드마크 탐색). .wrap 는 클래스 셀렉터라 표시 불변, skip-link(#main) 대상 유지 */}
        <main className="wrap" id="main"><OfflineBanner />{children}</main>
      </div>

      <nav className="botnav" aria-label="하단 빠른 메뉴">
        {BOTTOM.map(([href, e, label]) => (
          <Link key={href} href={href} className={path === href ? 'on' : ''} aria-current={path === href ? 'page' : undefined}><span className="e"><Ic n={e} size={20} /></span>{label}</Link>
        ))}
        {/* href 부여로 키보드 포커스·Enter 활성화 가능(기존엔 href 없는 앵커라 탭 이동 불가) · 스타일(.botnav a)은 그대로 */}
        <a href="#" role="button" onClick={(ev) => { ev.preventDefault(); setOpen(true); }}><span className="e"><Ic n="menu" size={20} /></span>메뉴</a>
      </nav>
      <CommandPalette />
    </div>
  );
}
