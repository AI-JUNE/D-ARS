// D42 커밋 칸에 7f32a77 을 더하고, D42 줄 다음에 D43 줄을 넣는다(한 번만). 인자: D43 커밋 번호
import fs from 'node:fs';
const P = 'D:/Desktop/GOWON/Dev/_자동개발/prompts/_전서비스과제_1224.md';
const hash = process.argv[2] || '';
let s = fs.readFileSync(P, 'utf8');
if (s.includes('| D43 |')) { console.log('이미 있음'); process.exit(0); }
const lines = s.split('\n');
const i = lines.findIndex((l) => l.startsWith('| D42 |'));
if (i < 0) { console.log('D42 줄 없음'); process.exit(1); }
lines[i] = lines[i].replace(/\| 81d06fd \|\s*$/, '| 81d06fd, 7f32a77 |');
const row = '| D43 | 체험 화면 중간에서 문의로 가는 길 | (12-29 밤 작업자가 표를 다 끝낸 뒤 찾아 더함) `/demo` 에서 도입 문의 링크가 완료 화면에만 있어, 끝까지 누르지 않거나 상담사 연결·안내 화면에 멈춘 손님은 문의 양식으로 갈 길이 없었음(요금표 파일럿 「무료로 체험」이 이 화면으로 오고, 「관리 콘솔은 문의 후 시연」이라 문의가 다음 걸음) | 완료(12-29 밤): 상단 「사용법」 옆에 같은 모양(vd-link)의 「도입 문의」(`/#lp-inquiry`) 링크를 두고 둘을 이름표 있는 nav 로 묶음(줄바꿈 허용, 간격 8). 화면 상태와 상관없이 늘 보임. 완료 화면 링크는 그대로. 시험 1-1(tests/demo-followup.test.mjs: 상단 위치, 이름표, 사용법 그대로, 상태 조건 밖, 완료 화면 링크 남음), 전체 1,857건, next build 통과. 보내는 주소, 항목, 서비스 이름은 그대로라 접수처 확인 대상 아님. 못 봄: 1440, 1024, 390 폭 실제 모습(브라우저 못 씀, flex-wrap 이라 좁으면 제목 아래로 내려감). 다음 회차 다시 볼 차례(D43 한 건) | ' + hash + ' |';
lines.splice(i + 1, 0, row);
fs.writeFileSync(P, lines.join('\n'), 'utf8');
console.log('적음');
