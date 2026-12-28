// 약관·방침 본문을 화면에 그릴 때만 사내 표기를 뺀다.
// 자료(lib/legalContent.js)의 「[승인 필요]」 표식은 lib/legalReadiness.js 가 공개 전 차단 사유로 읽으므로 그대로 둔다.
// 예전에는 본문이 그대로 그려져 손님이 보는 /legal/privacy, /legal/terms 에 「⚠️ [승인 필요]」가 보였다
// (틀 LegalDoc.jsx 는 이미 사내 표기·이모지가 없었으나 본문 자료는 거르지 않았음).
// 표식 뒤의 사실 문장(예: 「유료 결제 기능은 정식 승인·검수 전까지 활성화되지 않습니다」)은 남긴다.

const MARKER = /(?:⚠️?\s*)?\[승인 필요\]\s*/gu;
const WARN = /⚠️?\s*/gu;

export function displayBody(body) {
  if (typeof body !== 'string') return '';
  return body.replace(MARKER, '').replace(WARN, '').replace(/[ \t]{2,}/g, ' ').trim();
}
