// D44 줄의 칸 안 「| D-ARS」를 「\| D-ARS」로 바꾼다(표 칸이 나뉘지 않게).
import fs from 'node:fs';
const P = 'D:/Desktop/GOWON/Dev/_자동개발/prompts/_전서비스과제_1224.md';
const lines = fs.readFileSync(P, 'utf8').split('\n');
const i = lines.findIndex((l) => l.startsWith('| D44 |'));
if (i < 0) { console.log('D44 줄 없음'); process.exit(1); }
if (lines[i].includes('\\| D-ARS')) { console.log('이미 고침'); process.exit(0); }
lines[i] = lines[i].replace(/(?<!\\)\| D-ARS/g, '\\| D-ARS');
fs.writeFileSync(P, lines.join('\n'), 'utf8');
console.log('칸 수', lines[i].split(/(?<!\\)\|/).length - 2);
