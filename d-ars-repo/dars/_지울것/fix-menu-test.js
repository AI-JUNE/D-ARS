// 한 번 쓰는 정리 스크립트: tests/demo-menu-label.test.mjs 의 4-1 시험을 안 보이는 글자 없이 다시 쓴다.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const file = fileURLToPath(new URL('../tests/demo-menu-label.test.mjs', import.meta.url));
const src = fs.readFileSync(file, 'utf8');
const a = src.indexOf("test('4-1.");
const b = src.indexOf("test('5.");
if (a < 0 || b < 0 || b < a) throw new Error('marker not found');
const block = `test('4-1. 다시 봄: 눈에 안 보이는 글자만 넣어도 원래 이름, 섞이면 빼고 보임, 이모지를 쪼개지 않음', () => {
  const c = (...cps) => String.fromCodePoint(...cps);
  const onlyInvisible = [
    c(0x3164), c(0x3164, 0x3164), c(0x200b), c(0x200b, 0x200c, 0x200d), c(0xfeff), c(0x2060),
    c(0x115f, 0x1160), c(0xffa0), c(0x00ad), c(0x20, 0x3164, 0x20, 0x200b, 0x20), c(0x07), c(0x202f), c(0x2028), c(0x85),
  ];
  for (const v of onlyInvisible) {
    assert.equal(shownLabel(v, '주문 조회'), '주문 조회', JSON.stringify(v));
  }
  assert.equal(shownLabel('배송' + c(0x200b) + '조회', 'x'), '배송 조회');
  assert.equal(shownLabel(c(0x3164) + '배송', 'x'), '배송');
  assert.equal(shownLabel('배송 조회', 'x'), '배송 조회', '보이는 글자는 그대로');
  const emoji = '가'.repeat(13) + c(0x1f4e6);
  assert.equal(shownLabel(emoji, 'x'), emoji, '13자 + 이모지 1개 = 14글자 그대로');
  const cut = shownLabel('가'.repeat(13) + c(0x1f4e6, 0x1f4e6), 'x');
  assert.equal(Array.from(cut).length, 14);
  const last = cut.charCodeAt(cut.length - 1);
  assert.ok(!(last >= 0xd800 && last <= 0xdbff), '반쪽 이모지로 끝나지 않음');
  assert.equal(shownLabel('가'.repeat(13) + ' 나', 'x'), '가'.repeat(13), '잘린 끝 빈칸도 뺌');
});

test('4-2. 다시 봄: 소스에 안 보이는 글자를 그대로 두지 않는다', () => {
  const src = readFileSync(new URL('../app/demo/menuLabels.js', import.meta.url), 'utf8');
  for (const ch of src) {
    const cp = ch.codePointAt(0);
    if (cp === 0x0a || cp === 0x0d) continue;
    assert.ok(!isInvisible(ch), 'U+' + cp.toString(16));
  }
});

`;
fs.writeFileSync(file, src.slice(0, a) + block + src.slice(b), 'utf8');
console.log('ok');
