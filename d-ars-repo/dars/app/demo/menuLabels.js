// D33: 체험 메뉴 편집기에서 이름을 비우거나 빈칸만 남겨도 휴대폰 화면의 메뉴 단추가
// 글자 없는 단추(화면 읽기 이름도 없음)가 되지 않게, 보일 이름은 원래 이름으로 돌린다.
// 입력칸에는 손님이 친 글자를 그대로 둔다(지우고 새로 쓰는 중일 수 있다).
export const MENU_LABEL_MAX = 14;

// 다시 봄(12-29): 빈칸 규칙(\s)에 들지 않아 눈에 안 보이는 글자(폭 없는 빈칸 U+200B~U+200F, U+2060~U+2064, U+FEFF,
// 한글 채움 문자 U+3164·U+115F·U+1160·U+FFA0, 제어 문자, 소프트 하이픈)만 넣어도 빈 단추가 되던 것을 같은 규칙으로 거른다.
// 한글 채움 문자는 「빈 이름」을 만들 때 흔히 쓰인다. 자르기는 글자 단위(이모지를 반으로 쪼개지 않음).
// 글자 번호 구간으로 둔다(소스에 안 보이는 글자를 그대로 넣지 않게).
export const INVISIBLE_RANGES = Object.freeze([
  [0x0000, 0x001f], [0x007f, 0x009f], [0x00ad, 0x00ad], [0x115f, 0x1160], [0x180e, 0x180e],
  [0x200b, 0x200f], [0x2028, 0x202f], [0x205f, 0x2064], [0x3164, 0x3164], [0xfeff, 0xfeff], [0xffa0, 0xffa0],
]);
export function isInvisible(ch) {
  const cp = ch.codePointAt(0);
  return INVISIBLE_RANGES.some(([a, b]) => cp >= a && cp <= b);
}

// 화면에 보일 이름: 고친 값의 안 보이는 글자와 앞뒤 빈칸을 빼고, 비었으면 원래 이름.
export function shownLabel(edited, original) {
  if (typeof edited !== 'string') return original;
  const visible = Array.from(edited).map((ch) => (isInvisible(ch) ? ' ' : ch)).join('');
  const t = Array.from(visible.replace(/\s+/g, ' ').trim()).slice(0, MENU_LABEL_MAX).join('').trim();
  return t || original;
}

// 입력칸 값: 고친 적이 있으면 친 그대로(빈 값 포함), 없으면 원래 이름.
export function inputLabel(edited, original) {
  return typeof edited === 'string' ? edited : original;
}
