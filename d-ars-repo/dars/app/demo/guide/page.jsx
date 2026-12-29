import Link from 'next/link';

// D44: 체험 레이아웃의 제목이 글자 하나라 루트 템플릿이 이 화면까지 오지 않는다(빌드된 탭 제목에 「| D-ARS」가 없었다).
// 다른 공개 화면과 같은 꼴로 접미를 직접 적는다.
export const metadata = { title: { absolute: '보이는 ARS 사용법 | D-ARS' } };

const STEPS = [
  { img: '/guide/1.png', title: '1. 안내 멘트를 정합니다', body: '기존 ARS 에 「화면으로 보시겠습니까?」 한 문장을 더합니다. 고객이 동의하면 문자로 링크가 나갑니다.' },
  { img: '/guide/2.png', title: '2. 메뉴를 만듭니다', body: '많이 묻는 업무 여섯 개를 고르고 이름을 적습니다. 업종 템플릿에서 시작하면 고칠 곳만 고치면 됩니다.' },
  { img: '/guide/3.png', title: '3. 고객이 끝냅니다', body: '고객은 통화를 유지한 채 화면에서 고르고 확인합니다. 결과와 접수번호가 운영 콘솔에 남습니다.' },
];

const FAQ = [
  { q: '쓰던 ARS 를 바꿔야 하나요?', a: '아닙니다. 기존 교환기와 ARS 는 그대로 두고 문자 발송과 화면을 더합니다. 연결 방식은 장비를 확인한 뒤 정합니다.' },
  { q: '고객이 앱을 깔아야 하나요?', a: '아닙니다. 문자로 받은 링크가 휴대폰 브라우저에서 바로 열립니다.' },
  { q: '화면이 안 열리면 어떻게 되나요?', a: '기존 음성 안내로 이어집니다. 고객이 다시 전화하지 않아도 됩니다.' },
  { q: '준비할 서류가 있나요?', a: '발신번호 등록을 위한 통신서비스 이용증명원과 사업자등록증이 일반적으로 필요합니다. 업종에 따라 더해질 수 있습니다.' },
  { q: '요금은 얼마인가요?', a: <><Link href="/pricing">요금 안내</Link>에 있습니다. 공공기관과 대규모 도입은 범위를 확인하고 견적을 드립니다.</> },
];

export default function DemoGuide() {
  return (
    <main className="vd-wrap">
      <div className="vd-top">
        <div>
          <h1>보이는 ARS 사용법</h1>
          <p>도입은 세 단계입니다.</p>
        </div>
        <Link className="vd-link" href="/demo">직접 눌러 보기</Link>
      </div>
      <ol className="vd-guide">
        {STEPS.map((s) => (
          <li key={s.title}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.img} alt={`${s.title} 화면`} loading="lazy" />
            <div><h2>{s.title}</h2><p>{s.body}</p></div>
          </li>
        ))}
      </ol>
      <section className="vd-faq" aria-labelledby="vd-faq">
        <h2 id="vd-faq">자주 묻는 질문</h2>
        {FAQ.map((f) => (
          <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>
        ))}
      </section>
      {/* D8: 사용법을 다 읽은 손님이 바로 문의할 수 있게 첫 화면의 문의 양식으로 잇는다. */}
      <p><Link className="vd-link" href="/#lp-inquiry">우리 업무로 도입 문의하기</Link></p>
    </main>
  );
}
