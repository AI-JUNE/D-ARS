// D43, D44 줄에 다시 봄(12-30 새벽)을 적는다(한 번만).
import fs from 'node:fs';
const P = 'D:/Desktop/GOWON/Dev/_자동개발/prompts/_전서비스과제_1224.md';
let s = fs.readFileSync(P, 'utf8');
if (s.includes('다시 봄(12-30 새벽, 5bb8547)')) { console.log('이미 있음'); process.exit(0); }
const a = '다음 회차 다시 볼 차례(D43, D44 두 건)';
const b = 'D43 과 함께 다음 회차 다시 볼 차례(D43, D44)';
if (!s.includes(a) || !s.includes(b)) { console.log('바꿀 문장 없음'); process.exit(1); }
s = s.replace(a, '다시 봄(12-30 새벽, 5bb8547): /#lp-inquiry 가 첫 화면 문의 양식 자리(app/InquiryForm.jsx id)를 가리키는 것 확인, 두 링크가 이름표 nav 안에 함께 있고 flexWrap 인지 시험에 더함. 고칠 곳 없음. 폭 확인은 여전히 못 봄');
s = s.replace(b, '다시 봄(12-30 새벽, 5bb8547): 빌드된 HTML 29개 탭 제목을 모두 봄(겹침, 빠짐 없음). 옛 시험은 겹침만 잡아, 글자 제목 레이아웃(체험, 샘플, 로그인) 밑 화면이 글자 제목을 쓰면 접미가 빠지는 것을 막는 시험 6 과 실패 경로 7 을 더함(tests/page-titles.test.mjs). 고칠 곳 없음, 전체 1,864건, next build 통과');
fs.writeFileSync(P, s, 'utf8');
console.log('적음');
