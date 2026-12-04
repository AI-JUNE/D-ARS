'use client';
import { useEffect, useState } from 'react';
// lib/ErrorBanner.jsx — 데이터 로드/저장 실패를 알리는 공통 인라인 배너 (상용 에러처리 UX)
// 디자인 원칙: 모바일 무붕괴·무오버랩 — 폭 100%, 긴 메시지는 줄바꿈, 버튼은 축소되지 않음.
export default function ErrorBanner({ message, onRetry, retryLabel = '다시 시도' }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      style={{
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        margin: '12px 0', padding: '10px 12px', borderRadius: 10,
        /* 실패 배너는 브랜드 틴트가 아니라 경고 계열로 읽혀야 한다 — globals.css 의
           .t-bad·.auth-err 와 같은 한 벌(배경 #fbe2e7 · 글자 var(--bad)). */
        background: '#fbe2e7', border: '1px solid #f3cbd5', color: '#9f1239',
        fontSize: 13, lineHeight: 1.5, wordBreak: 'break-word',
      }}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: '0 0 auto' }}>
        <path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4" /><path d="M12 17.5v.01" />
      </svg>
      <span style={{ flex: '1 1 160px', minWidth: 0 }}>{message}</span>
      {onRetry && (
        <button type="button" className="btn sm" style={{ flex: '0 0 auto' }} onClick={onRetry}>{retryLabel}</button>
      )}
    </div>
  );
}

// 브라우저 온라인 상태 구독 훅(SSR 안전: 서버 렌더 시 항상 true → 하이드레이션 불일치 없음).
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);
  return online;
}

// 전역 오프라인 배너: 네트워크가 끊기면 포털 상단에 노출되어
// "화면이 갱신되지 않는 이유"를 사용자에게 즉시 알린다. 온라인 복귀 시 자동으로 사라진다.
// 레이아웃 무붕괴: 문서 흐름 안(인라인)에 배치 — 겹침·가림 없음, 모바일에서 줄바꿈.
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        margin: '0 0 12px', padding: '10px 12px', borderRadius: 10,
        background: '#fff8e6', border: '1px solid #eddcb0', color: '#92400e',
        fontSize: 13, lineHeight: 1.5, wordBreak: 'break-word',
      }}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: '0 0 auto' }}>
        <path d="M2 9a15 15 0 0 1 20 0" /><path d="M5.5 12.5a10 10 0 0 1 13 0" /><path d="M9 16a5 5 0 0 1 6 0" /><path d="M12 19.5v.01" /><path d="M3 3l18 18" />
      </svg>
      <span style={{ flex: '1 1 160px', minWidth: 0 }}>
        오프라인 상태입니다. 네트워크 연결을 확인해 주세요. 연결이 복구되면 자동으로 갱신됩니다.
      </span>
    </div>
  );
}
