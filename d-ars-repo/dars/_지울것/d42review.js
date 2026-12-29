// D42 상태 칸에 「다시 봄」을 적는다(한 번만).
import fs from 'node:fs';
const P = 'D:/Desktop/GOWON/Dev/_자동개발/prompts/_전서비스과제_1224.md';
const s = fs.readFileSync(P, 'utf8');
const old = '| 완료(12-29 저녁): 「수집과 이용」으로.';
const neu = '| 완료(12-29 저녁). 다시 봄(12-29 밤): 첫 화면 다음에 처음 손님이 여는 요금, 로그인, 체험 화면과 그 자료(lib/plans, app/demo 의 업종, 날짜, 메뉴 이름, 음성, 통계)를 주석을 걷고 보니 가운뎃점 0곳(있는 것은 모두 주석과 문서 제목 접미 「%s · D-ARS」, 제목은 본문 글자 검사 대상 아님). 고칠 것 없음, 이 상태를 지키는 시험 9 추가(tests/inquiry-consent.test.mjs), 전체 1,856건, next build 통과. 앞 기록: 「수집과 이용」으로.';
if (!s.includes(old)) { console.log('찾지 못함'); process.exit(1); }
if (s.includes('다시 봄(12-29 밤): 첫 화면 다음에')) { console.log('이미 적음'); process.exit(0); }
fs.writeFileSync(P, s.replace(old, neu), 'utf8');
console.log('적음');
