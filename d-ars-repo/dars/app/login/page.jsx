'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchOnce, getJSON } from '@/lib/fetchJson';
import { safeNext } from '@/lib/safeNext';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState({ enforced: false, demo: true });

  useEffect(() => {
    getJSON('/api/auth/me').then(({ data: d }) => { if (d) setInfo({ enforced: !!d.enforced, demo: !!d.demo }); });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    // 시간 상한이 필요한 이유: 예전에는 맨 fetch 라 서버가 응답하지 않으면 버튼이
    // disabled 인 채 "확인 중…" 에서 영영 멈췄다. 실패했다는 말도, 다시 누를 방법도 없었다.
    //
    // 본문도 **같은 상한 안에서** 읽는다(`json: true`). 고친 결함: 그 상한은 응답 머리까지만
    // 덮었고, 바로 아래에서 손으로 하던 `await res.json()` 은 상한 밖이었다 — 게이트웨이가
    // 헤더만 보내고 본문을 흘리지 않으면 버튼은 다시 "확인 중…" 에서 영영 멈춘다
    // (lib/fetchJson 의 그 자리 주석 · 응답이 JSON 이 아닌 경우의 안내는 그대로다).
    const { res, failure, data: d } = await fetchOnce('/api/auth/login', {
      method: 'POST', json: true, body: { username: username.trim(), password },
    });
    if (failure) {
      setErr(failure === 'offline'
        ? '오프라인 상태입니다. 네트워크 연결을 확인해 주세요.'
        : '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
      setBusy(false); return;
    }
    // 응답이 JSON 이 아닐 수 있다(게이트웨이 오류 페이지 등). 그때 `d` 는 null 이고 아래
    // 안내는 **상태코드**로 갈린다 — 예전에는 그 예외가 catch 로 흘러 "네트워크 오류" 라고
    // 잘못 안내됐다(연결은 멀쩡했는데도).
    if (!d || !d.ok) {
      setErr((d && d.error) || (res.status >= 500
        ? '서버 오류로 로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.'
        : '로그인에 실패했습니다.'));
      setBusy(false); return;
    }
    // D18 다시 봄: `//다른사이트`, `/\다른사이트` 가 통과해 로그인 뒤 바깥으로 넘어가던 것을 막음
    const params = new URLSearchParams(window.location.search);
    window.location.href = safeNext(params.get('next'));
  };

  const fill = (u) => { setUsername(u); setPassword('dars2026!'); setErr(''); };

  // 109회차: 루트 div → main 랜드마크(WCAG 1.3.1). .auth-wrap 클래스 셀렉터라 표시 불변
  return (
    <main className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-brand"><span className="auth-dot" /><b>D-ARS</b><small>보이는 ARS 관리자</small></div>
        <h1 className="auth-h1">로그인</h1>
        <p className="auth-sub">관리 콘솔 접속에는 계정 로그인이 필요합니다.</p>

        {err && <div className="auth-err" role="alert">{err}</div>}

        <label className="auth-lbl" htmlFor="login-username">아이디</label>
        <input id="login-username" className="input auth-inp" value={username} onChange={e => setUsername(e.target.value)}
          autoComplete="username" autoFocus placeholder="admin / operator / viewer" />

        <label className="auth-lbl" htmlFor="login-password">비밀번호</label>
        <input id="login-password" className="input auth-inp" type="password" value={password} onChange={e => setPassword(e.target.value)}
          autoComplete="current-password" placeholder="비밀번호" />

        <button className="btn primary auth-btn" type="submit" disabled={busy}>
          {busy ? '확인 중…' : '로그인'}
        </button>

        {info.demo && (
          <div className="auth-demo">
            <div className="auth-demo-t">샘플 계정 {info.enforced ? '' : '(접근 제한이 적용되지 않은 체험 환경입니다)'}</div>
            <div className="auth-chips">
              <button type="button" className="auth-chip" onClick={() => fill('admin')}>admin (관리자)</button>
              <button type="button" className="auth-chip" onClick={() => fill('operator')}>operator (상담사)</button>
              <button type="button" className="auth-chip" onClick={() => fill('viewer')}>viewer (뷰어)</button>
            </div>
            <div className="auth-demo-p">비밀번호 공통: <code>dars2026!</code></div>
          </div>
        )}
        {/* D18: 계정이 없는 처음 손님이 갈 곳이 「서비스 홈」뿐이라 막혔다 → 체험 화면과 도입 문의를 같은 꼬리 줄에 */}
        <p className="auth-sub" style={{ margin: '16px 0 0', textAlign: 'center' }}>
          계정이 없으면 가입 없이 <Link href="/demo">체험 화면</Link>에서 써 보거나 <Link href="/#lp-inquiry">도입 문의</Link>를 남기십시오.
        </p>
        <div className="auth-foot"><Link href="/">서비스 홈으로 이동</Link></div>
      </form>

      <style>{`
        /* AICC 라인 이식 — 기준 원본 admin.html 의 .login/.loginbox 규격
           (radial-gradient #eef4ff→바탕 · 라운드 18 · 전역 토큰 상속). 랜딩은 블루인데
           로그인만 테라코타여서 「서비스 홈 → 로그인 → 콘솔」 세 화면의 색이 중간에 끊겼다. */
        .auth-wrap{min-height:100dvh;display:grid;place-items:center;padding:24px 16px;background:radial-gradient(120% 80% at 50% 0%,var(--brand-xl),var(--bg));}
        .auth-card{width:100%;max-width:380px;background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:26px 22px;box-shadow:0 12px 40px rgba(15,23,42,.12);}
        .auth-brand{display:flex;align-items:center;gap:8px;color:var(--brand-d);font-size:16px;margin-bottom:18px;flex-wrap:wrap}
        .auth-brand small{color:var(--muted);font-weight:600;font-size:12px}
        .auth-dot{width:12px;height:12px;border-radius:50%;background:var(--brand);box-shadow:0 0 0 4px rgba(37,99,235,.18)}
        .auth-h1{margin:0 0 4px;font-size:20px;color:var(--ink)}
        .auth-sub{margin:0 0 18px;color:var(--muted);font-size:13px}
        .auth-lbl{display:block;font-size:12.5px;font-weight:700;color:var(--ink);margin:12px 0 6px}
        .auth-inp{width:100%;box-sizing:border-box}
        .auth-btn{width:100%;justify-content:center;margin-top:18px;padding:12px;font-size:15px}
        .auth-err{background:#fbe2e7;color:var(--bad);border:1px solid #f3cbd5;border-radius:9px;padding:10px 12px;font-size:13px;font-weight:600;margin-bottom:4px}
        .auth-demo{margin-top:20px;padding-top:16px;border-top:1px dashed var(--line)}
        .auth-demo-t{font-size:11.5px;color:var(--muted);font-weight:700;margin-bottom:9px;line-height:1.5}
        .auth-chips{display:flex;flex-wrap:wrap;gap:7px}
        .auth-chip{border:1px solid var(--line);background:var(--brand-xl);color:var(--brand-d);border-radius:100px;padding:6px 11px;font-size:12px;font-weight:700;cursor:pointer}
        .auth-chip:hover{background:var(--brand-l)}
        .auth-demo-p{margin-top:10px;font-size:12px;color:var(--muted)}
        .auth-demo-p code{background:var(--panel2);border:1px solid var(--line);border-radius:6px;padding:1px 6px;font-size:12px}
        .auth-foot{margin-top:18px;text-align:center;font-size:13px}
        .auth-foot a{color:var(--brand-d);font-weight:600;text-decoration:none}
        .auth-foot a:hover{text-decoration:underline}
      `}</style>
    </main>
  );
}
