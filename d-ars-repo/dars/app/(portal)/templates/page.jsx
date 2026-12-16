'use client';
import { useState } from 'react';
import { NODE_TYPES } from '@/lib/ui';
import NodeIcon from '@/lib/NodeIcon';

/* 화면 템플릿 — 보이는 ARS에서 고객 휴대폰에 표출되는 화면 카드 템플릿 갤러리.
   시나리오 노드에 연결해 재사용. 정적/읽기 전용 · 모바일 우선 · 브랜드 #2563eb. */

const TEMPLATES = [
  { id: 'T-ORDER', node: 'SHOW_CARD', name: '주문 상세 카드', use: 8, desc: '상품, 주문번호, 결제금액 표시',
    rows: [['상품', '한우 등심 세트 1.2kg'], ['주문번호', '2026-0703-8841'], ['결제금액', '₩129,000']] },
  { id: 'T-TRACK', node: 'SHOW_CARD', name: '배송 추적 카드', use: 6, desc: '송장번호, 현재 위치, 예상 도착 시각 표시',
    rows: [['송장번호', '6483-1120-7755'], ['현재 위치', '동서울 물류센터'], ['예상 도착', '오늘 18시']] },
  { id: 'T-DOC', node: 'REQUEST_DOC', name: '필요서류 안내 카드', use: 7, desc: '접수서 작성 버튼, 문자 링크 발송 버튼 포함',
    rows: [['서류', '반품 접수서'], ['입력', '불량 사유, 환불 계좌'], ['발송', '문자 링크']] },
  { id: 'T-MENU', node: 'SHOW_MENU', name: '메뉴 표시', use: 5, desc: '문의가 많은 업무를 버튼 메뉴로 표시',
    rows: [['1. 주문 상세', '조회'], ['2. 배송 추적', '조회'], ['3. 필요서류', '안내']] },
  { id: 'T-RAG', node: 'RAG_ANSWER', name: 'RAG 응답 카드', use: 4, desc: '지식 문서 기반 FAQ 답변 표시',
    rows: [['질문', '반품 기간이 어떻게 되나요?'], ['답변', '수령일로부터 7일 이내'], ['근거', '이용약관 §12']] },
  { id: 'T-SWITCH', node: 'CHANNEL_SWITCH', name: '채널 전환 카드', use: 3, desc: '상담사 전환, 콜백 예약 선택 표시',
    rows: [['대기', '약 1분'], ['옵션', '지금 연결 / 콜백 예약'], ['전달', '상담 이력 함께 전달']] },
];

function Preview({ t }) {
  const nt = NODE_TYPES[t.node] || { c: 'var(--brand)' };
  return (
    <div style={{ background: '#f4f1ee', borderRadius: 16, padding: 12, border: '1px solid var(--line)' }}>
      <div style={{ background: 'linear-gradient(135deg,var(--brand),var(--brand-d))', color: '#fff', borderRadius: '12px 12px 0 0', padding: '10px 12px', fontSize: 12, fontWeight: 700 }}>
        보이는 ARS 화면 안내
      </div>
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderTop: 0, borderRadius: '0 0 12px 12px', padding: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span style={{ width: 28, height: 28, borderRadius: 8, background: nt.c, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 15 }}><NodeIcon type={t.node} size={16} /></span>
          <b style={{ fontSize: 13 }}>{t.name}</b>
        </div>
        {t.rows.map(([k, v], i) => (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px dashed #eee', fontSize: 12.5 }}>
            <span className="muted">{k}</span><b style={{ textAlign: 'right', maxWidth: '62%' }}>{v}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Templates() {
  const [active, setActive] = useState(null);
  return (
    <>
      <div className="sectionhead">
        <h2>화면 템플릿</h2>
        <span className="d">고객 휴대폰에 표시되는 화면 카드 6종, 시나리오 노드에 연결해 사용</span>
      </div>

      <div className="grid g3">
        {TEMPLATES.map(t => {
          const nt = NODE_TYPES[t.node];
          return (
            <div key={t.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b style={{ fontSize: 14 }}>{t.name}</b>
                <span className="sp" />
                <span className="tag t-mut">사용 {t.use}</span>
              </div>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>{t.desc}</div>
              <Preview t={t} />
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="tag t-info">{nt ? nt.name : t.node}</span>
                <span className="sp" />
                <button type="button" className="btn sm" onClick={() => setActive(active === t.id ? null : t.id)}>
                  {active === t.id ? '닫기' : '연결 정보'}
                </button>
              </div>
              {active === t.id && (
                <div className="muted" style={{ fontSize: 12, background: 'var(--brand-xl)', borderRadius: 10, padding: 10, lineHeight: 1.6 }}>
                  템플릿 ID <b>{t.id}</b>, 노드 타입 <b>{t.node}</b><br />
                  시나리오 화면에서 해당 노드에 이 템플릿을 지정하면 통화 흐름에 맞춰 표시됩니다.
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.6 }}>
          화면 템플릿은 시나리오 노드(정보 카드, 필요서류 안내, 메뉴 표시, RAG 응답, 채널 전환)에 연결되어
          고객 휴대폰에 표시됩니다. 색과 배치는 <b>전 화면 공통 브랜드 규격</b>을 따르며,
          템플릿별로 지정하지 않습니다.
        </div>
      </div>
    </>
  );
}
