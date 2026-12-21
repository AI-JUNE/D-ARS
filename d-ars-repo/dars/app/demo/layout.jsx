import './demo.css';

export const metadata = {
  title: '보이는 ARS 시연',
  description: '전화 중 문자 링크로 열리는 고객 화면을 쇼핑몰, 병원, 공공 민원 세 업종으로 직접 눌러 보는 시연 화면입니다.',
};

export default function DemoLayout({ children }) {
  return (
    <div className="vd">
      <div className="vd-badge">시연 환경입니다. 실제 구축 때 고객사 대표번호와 연결합니다.</div>
      {children}
    </div>
  );
}
