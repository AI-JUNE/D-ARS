'use client';
import { useEffect, useRef, useState } from 'react';
import { submitInquiry, rejectMessage, planNameFromId, withUrlPlan, withCardPlan, COMPANY, PRIVACY_URL, LIMITS, CONSENT_NOTICE } from '@/lib/inquiry';
import { PLANS } from '@/lib/plans';

const field = { display: 'block', width: '100%', padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 9, fontSize: 15, background: '#fff', color: 'var(--ink)', fontFamily: 'inherit' };
const label = { display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6, color: 'var(--ink)' };
const err = { color: '#b91c1c', fontSize: 13, marginTop: 4 };

const EMPTY = { name: '', shop: '', tel: '', mail: '', plan: '', msg: '', website: '', consent: false };

export default function InquiryForm() {
  const [v, setV] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle'); // idle | sending | ok | rejected | unknown
  const [why, setWhy] = useState('');
  const busy = useRef(false);
  // D20: 요금 화면에서 온 주소(?plan=)와 첫 화면 요금 카드(data-plan)의 요금제를 미리 넣는다.
  // 손님이 이미 고른 값은 덮지 않는다(카드를 눌렀을 때만 그 요금제로 바꿈).
  useEffect(() => {
    const fromUrl = planNameFromId(new URLSearchParams(window.location.search).get('plan') || '', PLANS);
    if (fromUrl) setV((p) => withUrlPlan(p, fromUrl));
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[data-plan]') : null;
      const name = a ? planNameFromId(a.getAttribute('data-plan') || '', PLANS) : '';
      if (name) setV((p) => withCardPlan(p, name));
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  const set = (k) => (e) => setV((p) => ({ ...p, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    if (busy.current) return; // 두 번 누르기 방지
    busy.current = true;
    setState('sending');
    setErrors({});
    setWhy('');
    const r = await submitInquiry(v, { page: typeof location !== 'undefined' ? location.href : '' });
    busy.current = false;
    if (r.status === 'invalid') { setErrors(r.errors); setState('idle'); return; }
    if (r.status === 'ok') { setV(EMPTY); setState('ok'); return; }
    // 실패해도 쓴 내용(v)은 그대로 둔다
    if (r.status === 'rejected') { setWhy(rejectMessage(r.code)); setState('rejected'); return; }
    setState('unknown');
  }
  const msgLen = v.msg.trim().length;

  return (
    <section id="lp-inquiry" aria-labelledby="lp-inquiry-h" style={{ padding: '0 0 80px' }}>
      <div className="wrap" style={{ maxWidth: 720 }}>
        <h2 id="lp-inquiry-h" style={{ fontSize: 24, margin: '0 0 8px', color: 'var(--ink)' }}>도입 문의 접수</h2>
        <p style={{ margin: '0 0 20px', color: 'var(--body)', fontSize: 15 }}>
          연락처를 남겨 주시면 적용 범위를 검토해 회신합니다.
        </p>
        {state === 'ok' ? (
          <div role="status" style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 20, background: '#fff' }}>
            문의가 접수되었습니다. 남기신 연락처로 회신하겠습니다.
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 14, background: '#fff', border: '1px solid var(--line)', borderRadius: 12, padding: 20 }}>
            <div style={{ position: 'absolute', left: -9999, width: 1, height: 1, overflow: 'hidden' }} aria-hidden="true">
              <label>웹사이트<input type="text" name="website" tabIndex={-1} autoComplete="off" value={v.website} onChange={set('website')} /></label>
            </div>
            <div>
              <label style={label} htmlFor="iq-name">이름 (필수)</label>
              <input id="iq-name" style={field} value={v.name} onChange={set('name')} autoComplete="name" aria-invalid={!!errors.name} />
              {errors.name && <div role="alert" style={err}>{errors.name}</div>}
            </div>
            <div>
              <label style={label} htmlFor="iq-shop">회사명</label>
              <input id="iq-shop" style={field} value={v.shop} onChange={set('shop')} autoComplete="organization" aria-invalid={!!errors.shop} />
              {errors.shop && <div role="alert" style={err}>{errors.shop}</div>}
            </div>
            <div>
              <label style={label} htmlFor="iq-tel">연락처</label>
              <input id="iq-tel" type="tel" style={field} value={v.tel} onChange={set('tel')} autoComplete="tel" aria-invalid={!!(errors.tel || errors.contact)} />
              {errors.tel && <div role="alert" style={err}>{errors.tel}</div>}
            </div>
            <div>
              <label style={label} htmlFor="iq-mail">이메일</label>
              <input id="iq-mail" type="email" style={field} value={v.mail} onChange={set('mail')} autoComplete="email" aria-invalid={!!(errors.mail || errors.contact)} />
              {errors.mail && <div role="alert" style={err}>{errors.mail}</div>}
              {errors.contact && <div role="alert" style={err}>{errors.contact}</div>}
            </div>
            <div>
              <label style={label} htmlFor="iq-plan">관심 요금제</label>
              <select id="iq-plan" style={field} value={v.plan} onChange={set('plan')}>
                <option value="">선택하지 않음</option>
                {PLANS.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label style={label} htmlFor="iq-msg">문의 내용</label>
              <textarea id="iq-msg" rows={4} style={field} value={v.msg} onChange={set('msg')} aria-invalid={!!errors.msg} aria-describedby="iq-msg-count" />
              <div id="iq-msg-count" style={{ fontSize: 13, marginTop: 4, color: msgLen > LIMITS.msg ? '#b91c1c' : 'var(--body)' }}>
                {msgLen.toLocaleString('ko-KR')}/{LIMITS.msg.toLocaleString('ko-KR')}자
              </div>
              {errors.msg && <div role="alert" style={err}>{errors.msg}</div>}
            </div>
            <div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14 }}>
                <input type="checkbox" checked={v.consent} onChange={set('consent')} aria-invalid={!!errors.consent} aria-describedby="iq-consent-notice" style={{ marginTop: 3 }} />
                <span>개인정보 수집과 이용에 동의합니다 (필수). <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">개인정보처리방침 보기</a></span>
              </label>
              {/* D19: 받는 항목, 쓰는 곳, 보관 기간, 거부 안내가 없어 무엇에 동의하는지 알 수 없었다 */}
              <ul id="iq-consent-notice" style={{ margin: '6px 0 0', paddingLeft: 26, fontSize: 13, color: 'var(--body)', lineHeight: 1.6 }}>
                <li>받는 항목: {CONSENT_NOTICE.items}</li>
                <li>쓰는 곳: {CONSENT_NOTICE.purpose}</li>
                <li>보관 기간: {CONSENT_NOTICE.retention}</li>
                <li>{CONSENT_NOTICE.refuse}</li>
              </ul>
              {errors.consent && <div role="alert" style={err}>{errors.consent}</div>}
            </div>
            {(state === 'rejected' || state === 'unknown') && (
              <div role="alert" style={{ border: '1px solid #fca5a5', background: '#fef2f2', borderRadius: 9, padding: 12, fontSize: 14 }}>
                {state === 'rejected'
                  ? <>접수하지 못했습니다. {why} 쓰신 내용은 그대로 있습니다. 아래 연락처로 직접 문의하셔도 됩니다.</>
                  : <>접수 여부를 확인하지 못했습니다. 이미 접수됐을 수 있으니, 다시 보내기 전에 아래 연락처로 확인해 주십시오. 쓰신 내용은 그대로 있습니다.</>}
                <br />
                이메일 <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>, 대표 전화 <a href={`tel:${COMPANY.phone.replace(/-/g, '')}`}>{COMPANY.phone}</a>
              </div>
            )}
            <button type="submit" className="btn btn-primary" disabled={state === 'sending'} style={{ justifyContent: 'center' }}>
              {state === 'sending' ? '접수 중' : '문의 접수'}
            </button>
          </form>
        )}
        <p style={{ margin: '14px 0 0', fontSize: 14, color: 'var(--body)' }}>
          양식을 쓰기 어려우면 <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> 또는 대표 전화 <a href={`tel:${COMPANY.phone.replace(/-/g, '')}`}>{COMPANY.phone}</a> 로 문의하십시오.
        </p>
      </div>
    </section>
  );
}
