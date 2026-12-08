import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, buildXlsx, colName, xmlEscape, sheetXml } from '../lib/xlsx.js';
import { servicesXlsx, servicesXlsxName } from '../lib/statsCsv.js';

const dec = new TextDecoder();

// 무압축 ZIP 을 읽어 { 이름: 내용 } 으로 돌려준다(중앙 디렉터리 기준, CRC 검증 포함).
function readZip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const eocd = b.length - 22;
  assert.equal(v.getUint32(eocd, true), 0x06054b50);
  const n = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = {};
  for (let i = 0; i < n; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50);
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true);
    const nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    assert.equal(v.getUint32(off, true), 0x04034b50);
    const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true);
    const data = b.subarray(start, start + size);
    assert.equal(crc32(data), crc, name + ' CRC');
    out[name] = dec.decode(data);
    p += 46 + nl;
  }
  return out;
}

test('crc32 표준 값', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('열 이름과 XML 이스케이프', () => {
  assert.equal(colName(0), 'A');
  assert.equal(colName(25), 'Z');
  assert.equal(colName(26), 'AA');
  assert.equal(xmlEscape('a<b>&"c\u0001'), 'a&lt;b&gt;&amp;&quot;c');
});

test('시트: 숫자는 숫자 칸, 문자열은 inlineStr, 수식처럼 보이는 글자는 그대로 글자', () => {
  const x = sheetXml([['=SUM(A1)', 3], ['a', NaN]]);
  assert.match(x, /<c r="A1" t="inlineStr">.*=SUM\(A1\)/);
  assert.match(x, /<c r="B1"><v>3<\/v><\/c>/);
  assert.match(x, /<c r="B2" t="inlineStr">/);
});

test('XLSX 묶음: 필수 파일 5개와 CRC 가 맞고 합계 행이 있다', () => {
  const z = readZip(servicesXlsx([{ name: '멀티모달', sent: 10, launch: 8, sms: 1, drop: 2, done: 5 }]));
  assert.deepEqual(Object.keys(z).sort(), ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort());
  assert.match(z['xl/worksheets/sheet1.xml'], /멀티모달/);
  assert.match(z['xl/worksheets/sheet1.xml'], /합계/);
  assert.match(z['xl/worksheets/sheet1.xml'], /<v>50<\/v>/); // 완료율 5/10
  assert.match(z['xl/workbook.xml'], /name="서비스별 통계"/);
});

test('빈 입력과 잘못된 입력은 머리줄과 합계 행만 만든다', () => {
  for (const bad of [[], null, undefined]) {
    const z = readZip(servicesXlsx(bad));
    assert.match(z['xl/worksheets/sheet1.xml'], /합계/);
  }
  assert.ok(readZip(buildXlsx(null))['xl/worksheets/sheet1.xml'].includes('<sheetData>'));
});

test('시트 이름의 금지 문자 제거, 파일 이름 확장자', () => {
  assert.match(readZip(buildXlsx([], 'a:b/c?'))['xl/workbook.xml'], /name="abc"/);
  assert.equal(servicesXlsxName('7d', new Date('2026-12-09T00:00:00Z')), 'd-ars-service-stats-7d-2026-12-09.xlsx');
});
