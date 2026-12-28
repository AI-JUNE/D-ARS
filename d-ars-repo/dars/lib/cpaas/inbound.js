// lib/cpaas/inbound.js — 인입 웹훅의 본문 읽기와 발신번호 판정(순수 함수, 환경변수·외부 호출 없음)
//
// D27: 인입 웹훅(/api/cpaas/voice)이 번호가 없거나 빈 값이면 기본 번호 01000000000 으로 화면 링크 문자를
// 보냈다(남의 번호일 수 있음). 본문도 JSON 만 읽어, 폼 본문(From=%2B8210...&CallSid=...)으로 오면 번호와
// 통화 번호를 모두 잃고 같은 기본 번호로 보냈다. anonymous, 02 유선, 1588 대표번호에도 문자를 보냈다.
// 여기서는 본문을 JSON 과 폼 둘 다 읽고, 문자를 받을 수 있는 휴대폰 번호일 때만 번호를 돌려준다.

const FORM_RE = /^[^=&\s{}[\]"]+=[^&]*(?:&[^=&]+=[^&]*)*$/;

/** 웹훅 본문 글자를 객체로. JSON(객체)과 application/x-www-form-urlencoded 를 받는다. 못 읽으면 {}. */
export function parseInboundBody(text, contentType = '') {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return {};
  const ct = String(contentType || '').toLowerCase();
  const asForm = () => {
    try { return Object.fromEntries(new URLSearchParams(raw)); } catch { return {}; }
  };
  if (ct.includes('application/x-www-form-urlencoded')) return asForm();
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    // 내용 형식을 안 밝힌 폼 본문도 받는다(일부 공급자 기본값).
    return FORM_RE.test(raw) ? asForm() : {};
  }
}

const text = (v) => (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim() : '';

/** 본문에서 발신번호 원문(공급자별 칸 이름). 없으면 ''. */
export function pickCaller(b) {
  const o = b && typeof b === 'object' ? b : {};
  return text(o.from) || text(o.From) || text(o.phone) || text(o.caller);
}

/** 본문에서 통화 번호(멱등 키). 없으면 ''. */
export function pickCallId(b) {
  const o = b && typeof b === 'object' ? b : {};
  return text(o.callId) || text(o.CallSid) || text(o.call_id);
}

/**
 * 국내 번호 숫자만. +82, 82, 0082 는 0 으로 바꾼다(+82 010… 처럼 0 을 함께 적은 꼴도 0 하나).
 * 국내 번호는 0 이나 1(1588 등)로 시작하므로 82 로 시작하면 나라 번호로 본다.
 */
export function koreanDigits(raw) {
  let d = String(raw ?? '').replace(/[^0-9]/g, '');
  const cc = d.startsWith('0082') ? 4 : d.startsWith('82') ? 2 : 0;
  if (cc) {
    const rest = d.slice(cc);
    d = rest.startsWith('0') ? rest : `0${rest}`;
  }
  return d;
}

/** 문자를 받을 수 있는 휴대폰 번호면 숫자만(예: 01012345678), 아니면 null(번호 없음, anonymous, 유선, 1588, 외국 번호). */
export function smsMobile(raw) {
  const d = koreanDigits(raw);
  return /^010\d{8}$/.test(d) || /^01[16789]\d{7,8}$/.test(d) ? d : null;
}
