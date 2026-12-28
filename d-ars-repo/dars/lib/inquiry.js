// 도입 문의 접수 — 홈페이지 접수 서버(POST /api/lead)로 바로 보낸다.
// 메일 앱이 없는 손님도 문의할 수 있게 화면 안 양식으로 둔다. 순수 함수만 두어 시험에서 가짜 응답으로 돌린다.

export const LEAD_ENDPOINT = 'https://www.gowon.co.kr/api/lead';
export const PRIVACY_URL = 'https://www.gowon.co.kr/privacy/';
export const LEAD_TIMEOUT_MS = 8000;

// 상호·사업자등록번호·대표 전화는 대표가 제공한 값(2026-12-28 과제 D6)이다.
export const COMPANY = {
  tradeName: '주식회사 고원',
  businessNumber: '231-87-03617',
  phone: '0507-1419-0185',
  email: 'info@gowon.co.kr',
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const s = (v) => (typeof v === 'string' ? v.trim() : '');

// 입력 검사. errors 의 키는 칸 이름, 값은 손님에게 보일 한 문장이다.
export function validateInquiry(values) {
  const v = values && typeof values === 'object' ? values : {};
  const errors = {};
  if (!s(v.name)) errors.name = '이름을 입력하십시오.';
  const tel = s(v.tel);
  const mail = s(v.mail);
  if (!tel && !mail) {
    errors.contact = '연락처(전화번호) 또는 이메일 중 하나를 입력하십시오.';
  } else {
    if (tel && tel.replace(/\D/g, '').length < 8) errors.tel = '전화번호를 다시 확인하십시오.';
    if (mail && !EMAIL_RE.test(mail)) errors.mail = '이메일 형식을 다시 확인하십시오.';
  }
  if (v.consent !== true) errors.consent = '개인정보 수집·이용에 동의해야 접수할 수 있습니다.';
  return { ok: Object.keys(errors).length === 0, errors };
}

export function buildPayload(values, page) {
  const v = values && typeof values === 'object' ? values : {};
  return {
    service: 'dars',
    consent: v.consent === true,
    website: typeof v.website === 'string' ? v.website : '',
    name: s(v.name).slice(0, 100),
    shop: s(v.shop).slice(0, 100),
    tel: s(v.tel).slice(0, 40),
    mail: s(v.mail).slice(0, 120),
    plan: s(v.plan).slice(0, 60),
    msg: s(v.msg).slice(0, 2000),
    src: 'dars.gowon.co.kr',
    page: typeof page === 'string' ? page.slice(0, 300) : '',
  };
}

// 결과: { status: 'invalid', errors } | { status: 'ok' } | { status: 'failed', reason }
// 서버가 { ok: true } 를 돌려준 경우에만 'ok'. 그 밖(오류 응답, 8초 초과, 끊김)은 모두 'failed' 로
// 접수됐다고 쓰지 않고 메일·전화 안내를 보이게 한다.
export async function submitInquiry(values, opts = {}) {
  const check = validateInquiry(values);
  if (!check.ok) return { status: 'invalid', errors: check.errors };
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { status: 'failed', reason: 'nofetch' };
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : LEAD_TIMEOUT_MS;
  const endpoint = opts.endpoint || LEAD_ENDPOINT;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      if (ctrl) ctrl.abort();
      resolve({ status: 'failed', reason: 'timeout' });
    }, timeoutMs);
  });
  const send = (async () => {
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(values, opts.page)),
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!res || !res.ok) return { status: 'failed', reason: 'http' };
      let body = null;
      try { body = await res.json(); } catch { body = null; }
      if (!body || body.ok !== true) return { status: 'failed', reason: 'rejected' };
      return { status: 'ok' };
    } catch {
      return { status: 'failed', reason: 'network' };
    }
  })();
  try {
    return await Promise.race([send, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
