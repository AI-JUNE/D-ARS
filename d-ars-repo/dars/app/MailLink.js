'use client';
// D46: 문의 메일 링크 부품 하나.
// 운영 앞단이 서버 글 안의 메일 주소(글자와 mailto 링크 주소)를 「[email protected]」 으로 바꿔 보내면,
// 브라우저에서 React 가 이어 붙일 때 글이 달라 첫 그리기 오류가 난다.
// 그래서 서버가 내보내는 글에는 메일 주소 꼴(`이름@도메인`)을 두지 않는다:
// 보이는 글은 「@」 를 따로 감싸 나누고, 링크 주소는 화면이 붙은 뒤에 채운다.
// 글자는 처음부터 보이고, 링크는 스크립트가 돌면 눌러서 쓸 수 있다.
import { createElement as h, useEffect, useState } from 'react';

export default function MailLink({ address, style }) {
  const [href, setHref] = useState(undefined);
  useEffect(() => { setHref(`mailto:${address}`); }, [address]);
  const at = String(address).indexOf('@');
  const label = at < 0
    ? [String(address)]
    : [String(address).slice(0, at), h('span', { key: 'at' }, '@'), String(address).slice(at + 1)];
  return h('a', { href, style }, ...label);
}
