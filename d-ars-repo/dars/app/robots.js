// app/robots.js — 공개 소개 화면(첫 화면, 요금제)만 색인 허용. 관리자 포털, 로그인, 시연, API는 계속 차단한다.
// (개인정보/운영정보 노출 방지). 각 화면의 meta robots 도 기본값은 noindex 이고 두 공개 화면만 덮어쓴다.
export default function robots() {
  return {
    rules: [{ userAgent: '*', allow: ['/$', '/pricing$'], disallow: '/' }],
    sitemap: 'https://dars.gowon.co.kr/sitemap.xml',
  };
}
