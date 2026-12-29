import Link from 'next/link';
import MailLink from '../MailLink';
import { LEGAL_META } from '@/lib/legalContent';
import { displayBody } from '@/lib/legalDisplay';

const TR='var(--brand)', INK='#0f172a', MUT='#64748b', PAGE='#f8fafc', CARD='#ffffff', LINE='#e2e8f0', BADGE='#eef4ff';

// 되돌아가기 방향 표시용 선 아이콘(← 문자 대체). 장식이므로 aria-hidden.
function BackArrow() {
  return (
    <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign:'middle', marginRight:4 }}>
      <path d="M10 6H2M5 3L2 6l3 3" />
    </svg>
  );
}

// 약관/방침 공용 렌더러 (서버 컴포넌트, 정적).
export default function LegalDoc({ title, sections }) {
  const draft = LEGAL_META.status !== 'published';
  return (
    <main style={{ minHeight:'100vh', background:PAGE, color:INK }}>
      <div style={{ maxWidth:820, margin:'0 auto', padding:'clamp(28px,5vw,56px) 20px' }}>
        <Link href="/" style={{ color:TR, fontWeight:700, fontSize:13.5, textDecoration:'none' }}><BackArrow />D-ARS 홈</Link>
        <h1 style={{ fontSize:'clamp(24px,5vw,34px)', margin:'14px 0 6px', color:INK }}>{title}</h1>
        <p style={{ color:MUT, fontSize:13.5, margin:'0 0 4px' }}>
          {LEGAL_META.service}, 운영 {LEGAL_META.operator}, 시행일 {LEGAL_META.effectiveDate}
        </p>
        {draft && (
          <div style={{ background:BADGE, color:'var(--brand-d)', border:'1px solid '+LINE, borderRadius:12, padding:'12px 14px', fontSize:13, lineHeight:1.6, margin:'12px 0 8px' }}>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign:'middle', marginRight:6 }}>
              <path d="M7 2L1.5 12h11L7 2zM7 6v3M7 10.5v.01" />
            </svg>
            본 문서는 <b>법무 검토 전 초안</b>입니다. 회사 정보, 연락처, 보관 기간, 수집 항목을 확정하고 법무 검토를 마친 뒤 게시합니다.
          </div>
        )}
        <div style={{ marginTop:18 }}>
          {sections.map((s, i) => (
            <section key={i} style={{ background:CARD, border:'1px solid '+LINE, borderRadius:16, padding:'18px 20px', marginBottom:12 }}>
              <h2 style={{ fontSize:16.5, fontWeight:800, color:INK, margin:'0 0 8px' }}>{s.h}</h2>
              <p style={{ color:'#475569', fontSize:14.5, lineHeight:1.75, margin:0, whiteSpace:'pre-line' }}>{displayBody(s.body)}</p>
            </section>
          ))}
        </div>
        <footer style={{ color:MUT, fontSize:12.5, textAlign:'center', padding:'24px 0 8px', lineHeight:1.8 }}>
          {/* D45: 글자로만 있어 휴대폰에서 눌러 메일을 쓸 수 없었다 */}
          문의: <MailLink address={LEGAL_META.contactEmail} style={{ color:TR }} /><br/>
          <Link href="/legal/terms" style={{ color:TR, textDecoration:'none', margin:'0 10px' }}>이용약관</Link>
          <Link href="/legal/privacy" style={{ color:TR, textDecoration:'none', margin:'0 10px' }}>개인정보처리방침</Link>
          <Link href="/pricing" style={{ color:TR, textDecoration:'none', margin:'0 10px' }}>요금제</Link>
        </footer>
      </div>
    </main>
  );
}
