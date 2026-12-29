// D43 줄 다음에 D44 줄을 넣는다(한 번만).
import fs from 'node:fs';
const P = 'D:/Desktop/GOWON/Dev/_자동개발/prompts/_전서비스과제_1224.md';
const s = fs.readFileSync(P, 'utf8');
if (s.includes('| D44 |')) { console.log('이미 있음'); process.exit(0); }
const lines = s.split('\n');
const i = lines.findIndex((l) => l.startsWith('| D43 |'));
if (i < 0) { console.log('D43 줄 없음'); process.exit(1); }
const row = '| D44 | 탭 제목의 「| D-ARS」 겹침과 빠짐(작은 일) | (12-29 밤 작업자가 빌드된 HTML 제목을 보고 더함) 루트 템플릿이 \'%s | D-ARS\' 인데 404 화면이 제목에 접미를 또 적어 「페이지를 찾을 수 없습니다 | D-ARS | D-ARS」, 사용법 화면은 체험 레이아웃의 글자 제목이 템플릿을 끊어 「보이는 ARS 사용법」만 보임 | 완료(12-29 밤): 404 는 제목만(`app/not-found.jsx`), 사용법은 `title.absolute` 로 「보이는 ARS 사용법 | D-ARS」. 빌드된 `_not-found.html`, `demo/guide.html` 제목 확인, 다른 공개 화면 제목은 그대로. 시험 5건(tests/page-titles.test.mjs: 템플릿 전제, 404, 사용법, 모든 page·layout·not-found 의 글자 제목에 접미 겹침 없음, 겹친 제목을 잡는 실패 경로), 전체 1,862건, next build 통과. D43 과 함께 다음 회차 다시 볼 차례(D43, D44) | 940c65b |';
lines.splice(i + 1, 0, row);
const j = lines.findIndex((l) => l.startsWith('| D43 |'));
lines[j] = lines[j].replace('다음 회차 다시 볼 차례(D43 한 건)', '다음 회차 다시 볼 차례(D43, D44 두 건)');
fs.writeFileSync(P, lines.join('\n'), 'utf8');
console.log('적음');
