// 이용 통계 리포트 CSV 생성(PolyFlow 8, 리포트 다운로드). 서비스별 상세 표와 같은 열 구조에 합계 행을 붙인다.
import { servicesTotal } from './services.js';

function ratio(done, sent) {
  return sent > 0 ? Math.round((done / sent) * 1000) / 10 : 0;
}

// 쉼표, 따옴표, 줄바꿈을 감싸고, 스프레드시트 수식으로 읽히는 선두 문자(= + - @)는 앞에 작은따옴표를 붙인다.
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const SERVICE_CSV_HEAD = ['서비스', '발송', '화면 전환', '문자 발송', '이탈', '완료', '완료율(%)'];

// rows: readServices 결과. 빈 입력이면 머리줄과 합계 행(0)만 만든다. 첫 글자 BOM 은 엑셀 한글 깨짐 방지용.
export function servicesCsv(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const lines = [SERVICE_CSV_HEAD];
  for (const r of list) lines.push([r.name, r.sent, r.launch, r.sms, r.drop, r.done, ratio(r.done, r.sent)]);
  const t = servicesTotal(list);
  lines.push(['합계', t.sent, t.launch, t.sms, t.drop, t.done, ratio(t.done, t.sent)]);
  return '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function servicesCsvName(rangeKey, now = new Date()) {
  const key = String(rangeKey || 'all').replace(/[^0-9A-Za-z_-]/g, '');
  const d = now.toISOString().slice(0, 10);
  return `d-ars-service-stats-${key || 'all'}-${d}.csv`;
}
