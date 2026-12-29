// D44 줄 다음에 D45 줄을 넣는다(한 번만).
import fs from 'node:fs';
const P = 'D:/Desktop/GOWON/Dev/_자동개발/prompts/_전서비스과제_1224.md';
const s = fs.readFileSync(P, 'utf8');
if (s.includes('| D45 |')) { console.log('이미 있음'); process.exit(0); }
const lines = s.split('\n');
const i = lines.findIndex((l) => l.startsWith('| D44 |'));
if (i < 0) { console.log('D44 줄 없음'); process.exit(1); }
const row = '| D45 | 휴대폰에서 대표 전화와 문의 메일을 눌러 쓸 수 없음(작은 일) | (12-30 새벽 작업자가 표를 다 끝낸 뒤 찾아 더함) 첫 화면 문의 양식 아래 「양식을 쓰기 어려우면 … 대표 전화 0507-… 로 문의」의 번호, 요금 화면과 약관 화면 아래 「문의: 메일」이 글자로만 있어, 양식을 못 쓰는 손님이 휴대폰에서 눌러 걸거나 메일을 쓸 수 없었음(실패 안내 상자와 첫 화면 꼬리말은 이미 링크) | 완료(12-30 새벽): `app/InquiryForm.jsx` 번호를 tel 링크, `app/pricing/page.jsx`, `app/legal/LegalDoc.jsx` 메일을 mailto 링크로(색은 각 화면 링크 색 그대로, 배치 그대로). 시험 5건(tests/contact-links.test.mjs: 양식 아래 줄, 실패 상자 링크 남음, 요금과 약관 메일, 세 화면에 링크 밖 글자로 남은 전화와 메일 없음, 실패 경로, 두 메일 출처가 같은 주소), 전체 1,869건, next build 통과. 보내는 주소, 항목, 서비스 이름은 그대로라 접수처 확인 대상 아님. 못 봄: 1440, 1024, 390 폭 실제 모습(브라우저 못 씀). 다음 회차 다시 볼 차례(D45 한 건) | 4ac4c80 |';
lines.splice(i + 1, 0, row);
fs.writeFileSync(P, lines.join('\n'), 'utf8');
console.log('적음');
