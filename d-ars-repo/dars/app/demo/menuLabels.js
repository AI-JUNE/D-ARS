// D33: 체험 메뉴 편집기에서 이름을 비우거나 빈칸만 남겨도 휴대폰 화면의 메뉴 단추가
// 글자 없는 단추(화면 읽기 이름도 없음)가 되지 않게, 보일 이름은 원래 이름으로 돌린다.
// 입력칸에는 손님이 친 글자를 그대로 둔다(지우고 새로 쓰는 중일 수 있다).
export const MENU_LABEL_MAX = 14;

// 화면에 보일 이름: 고친 값의 앞뒤 빈칸을 빼고, 비었으면 원래 이름.
export function shownLabel(edited, original) {
  if (typeof edited !== 'string') return original;
  const t = edited.replace(/\s+/g, ' ').trim().slice(0, MENU_LABEL_MAX);
  return t || original;
}

// 입력칸 값: 고친 적이 있으면 친 그대로(빈 값 포함), 없으면 원래 이름.
export function inputLabel(edited, original) {
  return typeof edited === 'string' ? edited : original;
}
