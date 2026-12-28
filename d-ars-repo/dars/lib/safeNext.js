// lib/safeNext.js — 로그인 뒤 돌아갈 주소(?next=)를 이 사이트 안 경로로만 받는다.
//
// 고친 결함(D18 다시 봄, 12-29): 예전에는 `next.startsWith('/')` 만 봐서
// `?next=//다른사이트` 나 `?next=/\다른사이트` 가 통과했다. 브라우저는 앞의 것을
// 「같은 프로토콜의 다른 사이트」로, 뒤의 것도 역슬래시를 빗금으로 읽어 같은 뜻으로
// 다뤄, 로그인한 손님이 바깥 사이트로 넘어갔다(가짜 로그인 화면으로 끌고 가는 데 쓰임).
//
// 받는 것: 빗금 하나로 시작하고 두 번째 글자가 빗금·역슬래시가 아니며, 제어 문자
// (탭·줄바꿈 — 브라우저가 지우고 읽어 `/\t/evil` 이 `//evil` 이 됨)가 없는 경로.
// 그 밖(빈 값, 다른 사이트, javascript:, 너무 긴 값)은 기본 화면으로 보낸다.

export const DEFAULT_NEXT = '/dashboard';

export function safeNext(raw, fallback = DEFAULT_NEXT) {
  if (typeof raw !== 'string' || raw === '') return fallback;
  if (raw.length > 2000) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  if (raw[0] !== '/') return fallback;
  if (raw[1] === '/' || raw[1] === '\\') return fallback;
  // 같은 사이트 기준으로 풀어 봐서 사이트가 바뀌면 거절(남은 꼴을 한 번 더 막음)
  try {
    const base = 'https://same.invalid';
    const u = new URL(raw, base);
    if (u.origin !== base) return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
