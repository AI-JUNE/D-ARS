import fs from 'fs';
const t = fs.readFileSync('D:/Desktop/GOWON/Dev/_자동개발/prompts/_전서비스과제_1224.md', 'utf8').split(/\r?\n/);
for (let i = 159; i < 204; i++) {
  const a = t[i].split('|');
  if (a.length < 5) continue;
  const n = a.length;
  console.log(i + 1, a[1].trim(), '::', a[2].trim().slice(0, 70), '::', a[n - 3].trim().slice(0, 50), '::', a[n - 2].trim().slice(0, 20));
}
