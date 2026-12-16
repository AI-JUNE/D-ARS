'use client';
import { useEffect, useState } from 'react';
import { getJSON } from '@/lib/fetchJson';
import { SHORTCUTS } from '@/lib/helpShortcut';

const FAQ = [
  ['보이는 ARS(Visual ARS)란 무엇인가요?',
   '전화 상담 중 고객 휴대폰에 메뉴, 정보 카드, 서류 안내 화면을 함께 보여 주는 서비스입니다. 콜봇 시나리오와 연계되어 통화 흐름에 맞춰 화면이 전환됩니다.'],
  ['시나리오는 어떻게 구성합니까?',
   '시나리오 관리에서 노드(런칭, 메뉴 표시, 정보 카드, 필요서류 안내, RAG 응답, 채널 전환, 종료)를 순서대로 배치합니다. 저장하면 버전이 올라가고, 검증 버튼으로 런칭 노드와 종료 노드 유무를 확인합니다.'],
  ['필요서류 안내와 발송은 어떻게 동작합니까?',
   '필요서류 관리에서 업무별 서류를 등록하고 사용 여부를 지정하면, 보이는 ARS 흐름과 UMS 문자발송에서 해당 서류 링크를 고객에게 안내하고 발송합니다. 완료율은 요청 건수 대비 완료 건수입니다.'],
  ['실시간 세션 화면의 숫자는 어떤 기준입니까?',
   '실시간 세션은 4초마다 갱신되며 고객 번호는 마스킹됩니다. 진행 세션 수, 평균 경과 시간, 단계별 현황을 표시합니다.'],
  ['목록을 파일로 저장할 수 있습니까?',
   '세션, 필요서류, 시나리오, UMS, 멀티모달 이력 화면 상단의 CSV 또는 Excel 버튼으로 현재 목록을 다운로드합니다. CSV는 UTF-8 BOM, Excel(.xls)은 서식을 포함해 한글과 전화번호가 깨지지 않습니다.'],
  ['모바일에서도 사용할 수 있습니까?',
   '사용할 수 있습니다. 모바일에서는 왼쪽 상단 메뉴 버튼과 하단 탭으로 이동하며, 표는 카드 안에서 가로로 스크롤됩니다. 상단 큰글씨 버튼으로 글자 크기를 키울 수 있습니다.'],
];

const LINKS = [
  ['보이는 ARS 체험', '/visual'],
  ['서비스 홈', '/'],
  ['운영 현황', '/dashboard'],
];

export default function Help() {
  const [health, setHealth] = useState(null);
  useEffect(() => {
    // 상한 없는 맨 fetch 였다 — 서버가 응답하지 않으면 상태가 null 에 머물러 "확인 중"이 끝나지 않는다.
    getJSON('/api/health').then(({ data }) => setHealth(data || { ok: false }));
  }, []);
  return (
    <>
      <div className="sectionhead"><h2>도움말과 FAQ</h2>
        <span className="d">관리자 포털 사용 안내와 자주 묻는 질문</span></div>

      <div className="grid g4" style={{marginBottom:16}}>
        <div className="card kpi">
          <div className="n" style={{fontSize:22}}>{health ? (health.ok!==false ? '정상' : '점검') : '…'}</div>
          <div className="l">시스템 상태</div>
        </div>
        <div className="card kpi"><div className="n" style={{fontSize:22}}>연동</div><div className="l">콜봇 연계 정상</div></div>
        <div className="card kpi"><div className="n" style={{fontSize:22}}>UMS</div><div className="l">문자발송 정상</div></div>
        <div className="card kpi"><div className="n" style={{fontSize:22}}>데이터베이스</div><div className="l">연결 상태</div></div>
      </div>

      <div className="card">
        <h3>자주 묻는 질문</h3>
        <div style={{marginTop:8}}>
          {FAQ.map(([q, a], i) => (
            <details key={i} style={{borderBottom:'1px solid #eef2f7', padding:'10px 2px'}}>
              <summary style={{cursor:'pointer', fontWeight:700, fontSize:14.5, listStyle:'none'}}>
                <span style={{color:'var(--brand)', marginRight:8}}>Q</span>{q}
              </summary>
              <div className="muted" style={{marginTop:8, lineHeight:1.6, fontSize:13.5, paddingLeft:22}}>{a}</div>
            </details>
          ))}
        </div>
      </div>

      <div className="card" id="shortcuts" style={{marginTop:16}}>
        <h3>단축키</h3>
        <table aria-label="단축키 목록" style={{marginTop:8}}>
          <thead><tr><th scope="col">키</th><th scope="col">동작</th></tr></thead>
          <tbody>
            {SHORTCUTS.map(([k, d]) => (
              <tr key={k}><td><kbd>{k}</kbd></td><td>{d}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="muted" style={{marginTop:8, fontSize:12.5}}>입력란에 글자를 치는 중에는 단축키가 동작하지 않습니다.</div>
      </div>

      <div className="card" style={{marginTop:16}}>
        <h3>바로가기</h3>
        <div className="palette" style={{marginTop:8}}>
          {LINKS.map(([label, href]) => (
            <a key={href} href={href}>{label}</a>
          ))}
        </div>
        <div className="muted" style={{marginTop:12, fontSize:12.5}}>
          운영 문의: 관리자(GOWON). 시스템 장애 시 <b>/api/health</b> 응답을 먼저 확인합니다.
        </div>
      </div>
    </>
  );
}
