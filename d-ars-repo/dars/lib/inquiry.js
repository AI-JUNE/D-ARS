// 도입 문의 접수 — 홈페이지 접수 서버(POST /api/lead)로 바로 보낸다.
// 메일 앱이 없는 손님도 문의할 수 있게 화면 안 양식으로 둔다. 순수 함수만 두어 시험에서 가짜 응답으로 돌린다.
//
// 검사 기준은 접수 서버(0. 홈피/worker/home.js 의 parseLead)와 같게 둔다(D12).
//   - 전화번호: 숫자만 남겨 0으로 시작하는 9~11자리만 받는다. 그 밖(0507 12자리 안심번호, 1588 대표번호)은
//     서버가 말없이 버리므로, 보내기 전에 까닭을 알리고 휴대폰 번호나 이메일을 적게 한다.
//   - 글자 수: 서버는 넘친 글을 잘라 저장한다. 잘린 채 「접수되었습니다」가 뜨지 않게 보내기 전에 막는다.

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

// 동의 칸 옆에 적는 수집·이용 안내(D19, 개인정보 보호법 제15조 제2항의 네 가지).
// 보관 기간은 접수 서버가 180일 뒤 자동 삭제하는 값(home.js 의 expirationTtl 180 * DAY, 홈페이지 고지 「6개월」)과 같다.
// 받는 항목은 이 양식이 실제로 보내는 칸(buildPayload)이다. 접수한 화면 주소(page)는 사람을 알아보는 값이 아니라 뺀다.
export const CONSENT_NOTICE = {
  items: '이름, 회사명, 연락처, 이메일, 관심 요금제, 문의 내용',
  purpose: '도입 문의 확인과 회신',
  retention: '접수 후 6개월이 지나면 지웁니다',
  refuse: '동의하지 않을 수 있으며, 이 경우 양식으로는 접수되지 않습니다. 아래 이메일이나 대표 전화로 문의하실 수 있습니다',
};

// D20: 요금 카드의 「도입 문의」·「견적 문의」를 누르면 그 요금제를 양식에 미리 넣는다.
// 예전에는 양식이 「선택하지 않음」으로 열려 손님이 방금 고른 요금제를 다시 골라야 했다.
// 받는 값은 요금제 id(pilot·standard·org)뿐이고, 모르는 값은 빈 값(선택하지 않음)이다.
export function planNameFromId(id, plans) {
  if (typeof id !== 'string' || !Array.isArray(plans)) return '';
  const p = plans.find((x) => x && x.id === id.trim());
  return p && typeof p.name === 'string' ? p.name : '';
}

// 다시 봄(D20): 양식 값에 요금제를 넣는 규칙을 순수 함수로 둔다(화면은 이 두 함수만 쓴다).
//   주소(?plan=)에서 온 값: 손님이 이미 고른 요금제가 있으면 덮지 않는다.
//   카드를 누른 값: 손님이 방금 고른 것이므로 바꾼다.
//   모르는 요금제(빈 이름)면 어느 쪽이든 그대로 둔다(같은 객체를 돌려 다시 그리지 않음).
export function withUrlPlan(prev, name) {
  if (!prev || typeof prev !== 'object' || !name || prev.plan) return prev;
  return { ...prev, plan: name };
}
export function withCardPlan(prev, name) {
  if (!prev || typeof prev !== 'object' || !name || prev.plan === name) return prev;
  return { ...prev, plan: name };
}

// 요금 화면(다른 주소)에서 올 때 쓰는 주소. 첫 화면 안에서는 주소를 바꾸지 않고 data-plan 으로 넘긴다.
export function inquiryHref(planId) {
  return typeof planId === 'string' && /^[a-z]+$/.test(planId) ? `/?plan=${planId}#lp-inquiry` : '/#lp-inquiry';
}

// 접수 서버가 저장하는 글자 수 상한(home.js 의 MAX 와 같은 값)
export const LIMITS = { name: 30, shop: 60, mail: 100, plan: 40, msg: 1000 };
const LIMIT_LABEL = { name: '이름', shop: '회사명', mail: '이메일', plan: '관심 요금제', msg: '문의 내용' };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TEL_RE = /^0[0-9]{8,10}$/;
// 서버의 clip 과 같은 방식으로 센다(제어 문자는 빈칸으로 바꾼 뒤 앞뒤 공백 제거)
const s = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '');

// 전화번호를 숫자만 남기고, 국가 번호(+82, 82, 국제전화 접두 0082)로 시작하면 0으로 바꾼다.
// 예: +82 10-1234-5678 → 01012345678, +82 (0)2-123-4567 → 021234567, 0082-10-1234-5678 → 01012345678
export function normalizeTel(raw) {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('0082')) d = d.slice(2); // 다시 봄(D12): 해외에서 거는 꼴(00 + 82)
  if (d.startsWith('82')) {
    d = d.slice(2);
    if (!d.startsWith('0')) d = `0${d}`;
  }
  return d;
}

// 접수 서버가 받는 번호인지. 받지 않으면 손님에게 보일 까닭 한 문장, 받으면 ''.
export function telProblem(raw, hasMail) {
  const d = normalizeTel(raw);
  if (TEL_RE.test(d)) return '';
  const tail = hasMail ? ' 전화번호 칸을 비우면 이메일로만 접수할 수도 있습니다.' : '';
  if (/^050\d{9}$/.test(d)) {
    return `050 으로 시작하는 12자리 안심번호는 접수할 수 없습니다. 휴대폰 번호나 이메일을 적어 주십시오.${tail}`;
  }
  if (/^1[5-9]\d{6}$/.test(d)) {
    return `1588 같은 전국 대표번호는 접수할 수 없습니다. 휴대폰 번호나 이메일을 적어 주십시오.${tail}`;
  }
  return `전화번호는 0으로 시작하는 9~11자리로 적어 주십시오(예: 010-1234-5678).${tail}`;
}

// 입력 검사. errors 의 키는 칸 이름, 값은 손님에게 보일 한 문장이다.
export function validateInquiry(values) {
  const v = values && typeof values === 'object' ? values : {};
  const errors = {};
  if (!s(v.name)) errors.name = '이름을 입력하십시오.';
  const tel = s(v.tel);
  const mail = s(v.mail);
  const mailOk = !!mail && EMAIL_RE.test(mail);
  if (!tel && !mail) {
    errors.contact = '연락처(전화번호) 또는 이메일 중 하나를 입력하십시오.';
  } else {
    if (tel) {
      const why = telProblem(tel, mailOk);
      if (why) errors.tel = why;
    }
    if (mail && !mailOk) errors.mail = '이메일 형식을 다시 확인하십시오.';
  }
  for (const k of Object.keys(LIMITS)) {
    const n = s(v[k]).length;
    if (n > LIMITS[k] && !errors[k]) {
      errors[k] = `${LIMIT_LABEL[k]}은(는) ${LIMITS[k].toLocaleString('ko-KR')}자까지 접수됩니다. 지금 ${n.toLocaleString('ko-KR')}자입니다. 줄여 주십시오.`;
    }
  }
  if (v.consent !== true) errors.consent = '개인정보 수집과 이용에 동의해야 접수할 수 있습니다.';
  return { ok: Object.keys(errors).length === 0, errors };
}

// 검사를 통과한 값만 들어온다. 상한 자르기는 만일을 위한 것이며 검사에서 이미 막힌다.
export function buildPayload(values, page) {
  const v = values && typeof values === 'object' ? values : {};
  const tel = s(v.tel);
  return {
    service: 'dars',
    consent: v.consent === true,
    website: typeof v.website === 'string' ? v.website : '',
    name: s(v.name).slice(0, LIMITS.name),
    shop: s(v.shop).slice(0, LIMITS.shop),
    tel: tel ? normalizeTel(tel) : '',
    mail: s(v.mail).slice(0, LIMITS.mail),
    plan: s(v.plan).slice(0, LIMITS.plan),
    msg: s(v.msg).slice(0, LIMITS.msg),
    src: 'dars.gowon.co.kr',
    page: typeof page === 'string' ? page.slice(0, 300) : '',
  };
}

// 서버가 거절한 까닭(error 칸)마다 손님에게 보일 한 문장
const REJECT_TEXT = {
  tel: '접수 서버가 전화번호를 받지 않았습니다. 휴대폰 번호나 이메일을 확인해 주십시오.',
  mail: '접수 서버가 이메일 주소를 받지 않았습니다. 주소를 확인해 주십시오.',
  consent: '개인정보 수집과 이용 동의가 확인되지 않았습니다. 동의 칸을 확인해 주십시오.',
  rate: '짧은 시간에 접수가 많아 받지 않았습니다. 10분쯤 뒤에 다시 보내 주십시오.',
};
// 까닭을 모르면 '' (화면은 「접수하지 못했습니다」만 보인다)
export function rejectMessage(code) {
  return REJECT_TEXT[code] || '';
}

// 결과:
//   { status: 'invalid', errors }       보내기 전 검사에서 막힘(보내지 않음)
//   { status: 'ok' }                    서버가 { ok: true } 로 답함
//   { status: 'rejected', code }        서버가 받지 않았다고 답함(ok:false). 접수되지 않은 것이 확실
//   { status: 'unknown', reason }       답을 못 받음(8초 초과, 연결 끊김, 읽을 수 없는 답).
//                                       이미 접수됐을 수 있으니 「접수하지 못했다」고 단정하지 않는다
export async function submitInquiry(values, opts = {}) {
  const check = validateInquiry(values);
  if (!check.ok) return { status: 'invalid', errors: check.errors };
  const fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) return { status: 'rejected', code: 'nofetch' }; // 보내지 못했으니 접수되지 않은 것이 확실
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : LEAD_TIMEOUT_MS;
  const endpoint = opts.endpoint || LEAD_ENDPOINT;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => {
      if (ctrl) ctrl.abort();
      resolve({ status: 'unknown', reason: 'timeout' });
    }, timeoutMs);
  });
  const send = (async () => {
    let res;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(values, opts.page)),
        signal: ctrl ? ctrl.signal : undefined,
      });
    } catch {
      return { status: 'unknown', reason: 'network' };
    }
    let body = null;
    try { body = res ? await res.json() : null; } catch { body = null; }
    if (res && res.ok && body && body.ok === true) return { status: 'ok' };
    if (body && typeof body === 'object' && body.ok === false) {
      return { status: 'rejected', code: typeof body.error === 'string' ? body.error : '' };
    }
    // 읽을 수 없는 답(중간 장비의 오류 화면 등)은 서버가 받았는지 알 수 없다
    return { status: 'unknown', reason: 'unreadable' };
  })();
  try {
    return await Promise.race([send, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
