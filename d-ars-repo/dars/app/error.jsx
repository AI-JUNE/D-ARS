'use client';
import Link from 'next/link';
import { useEffect } from 'react';
// 순수 포맷터만 가져온다(전송 로직 미사용) — 브라우저에서 외부 통신은 일어나지 않는다.
//
// 고친 결함: 그 둘을 `@/lib/monitor` 에서 가져오는 동안 **전송 쪽이 함께 번들에 실렸다**
// (빌드 산출물에 `captureError`·`MONITOR_DSN` 조회·수집기로 POST 하는 `fetch` 가 들어 있었다).
// "전송 로직 미사용" 은 **부르지 않는다**는 뜻이었고, 실리지 않는다는 뜻은 아니었다.
import { buildEvent, monitorLine } from '@/lib/monitorEvent';

export default function Error({ error, reset }) {
  // 원인 추적: 화면에는 스택·메시지를 노출하지 않고 콘솔에만 남긴다.
  // 서버 로그와 같은 [MONITOR] 봉투로 찍어 두면 브라우저 콘솔·세션 리플레이에서 같은 스키마로 읽힌다.
  // PII 는 buildEvent 내부에서 마스킹된다(전화·이메일·주민번호·자격증명).
  useEffect(() => {
    if (typeof console === 'undefined') return;
    console.error(monitorLine(buildEvent({ err: error, level: 'fatal', source: 'client' })));
  }, [error]);
  return (
    <main style={{minHeight:'100dvh',display:'grid',placeItems:'center',padding:'24px',
      background:'var(--bg)',color:'var(--ink)',
      fontFamily:'"Segoe UI","Malgun Gothic","맑은 고딕",system-ui,sans-serif'}}>
      <div style={{maxWidth:460,width:'100%',textAlign:'center',
        background:'var(--panel)',border:'1px solid var(--line)',borderRadius:16,
        padding:'40px 26px',boxShadow:'var(--shadow)'}}>
        <div aria-hidden style={{width:64,height:64,margin:'0 auto 18px',borderRadius:'50%',
          display:'grid',placeItems:'center',
          background:'var(--brand-xl)',color:'var(--bad,#9f1239)'}}>
          <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" focusable="false">
            <path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4.5" /><path d="M12 17.5v.01" />
          </svg>
        </div>
        <h1 style={{margin:'0 0 8px',fontSize:'clamp(17px,5vw,20px)',wordBreak:'keep-all'}}>
          일시적인 오류가 발생했습니다
        </h1>
        <p style={{margin:'0 0 22px',fontSize:14,color:'var(--muted)',lineHeight:1.55,wordBreak:'keep-all'}}>
          잠시 후 다시 시도하십시오. 문제가 계속되면 관리자에게 문의하십시오.
        </p>
        <div style={{display:'flex',gap:10,justifyContent:'center',flexWrap:'wrap'}}>
          <button type="button" onClick={() => reset()} style={{background:'var(--brand)',color:'#fff',
            border:'1px solid var(--brand)',borderRadius:9,padding:'10px 16px',fontWeight:700,
            fontSize:14,cursor:'pointer'}}>다시 시도</button>
          <Link href="/dashboard" style={{background:'#fff',color:'var(--ink)',border:'1px solid var(--line)',
            borderRadius:9,padding:'10px 16px',fontWeight:700,fontSize:14}}>운영 현황</Link>
        </div>
      </div>
    </main>
  );
}
