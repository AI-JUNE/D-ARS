// tests/demo-followup.test.mjs — D8: 체험을 마친 손님을 도입 문의로 잇기, 시연 날짜를 늘 앞날로
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seoulDay, nextDow, fmtDay, clinicDates, datedTask, isFixedHoliday, nextOpenDow } from '../app/demo/dates.js';
import { INDUSTRIES } from '../app/demo/industries.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const DAY = 24 * 3600 * 1000;
const DOW = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
// 「1월 5일 화요일」 → 그 해 안에서 요일이 맞는지 확인할 수 있게 [월, 일, 요일] 로
const parse = (s) => { const m = s.match(/(\d+)월 (\d+)일 (.)요일/); return m && [Number(m[1]), Number(m[2]), DOW[m[3]]]; };

test('1. 완료 화면과 사용법에 첫 화면 문의 양식 링크, 요금 답에 /pricing 링크', () => {
  const demo = read('../app/demo/page.jsx');
  const guide = read('../app/demo/guide/page.jsx');
  const home = read('../app/InquiryForm.jsx');
  assert.match(home, /id="lp-inquiry"/, '링크가 가리키는 양식 자리가 있다');
  const done = demo.slice(demo.indexOf("screen === 'done'"), demo.indexOf("screen === 'info'"));
  assert.match(done, /처음부터 다시/);
  assert.match(done, /<Link className="vd-link" href="\/#lp-inquiry">/);
  assert.match(guide, /<Link className="vd-link" href="\/#lp-inquiry">/);
  assert.match(guide, /<Link href="\/pricing">요금 안내<\/Link>에 있습니다/);
  assert.doesNotMatch(guide, /요금 안내 페이지에 있습니다/);
});

test('1-1. D43: 체험을 끝내지 않아도 상단에서 문의 양식으로 갈 수 있다(어느 화면에서나 보이는 자리)', () => {
  const demo = read('../app/demo/page.jsx');
  const top = demo.slice(demo.indexOf('<div className="vd-top">'), demo.indexOf('<div className="vd-tabs"'));
  assert.ok(top.length > 0, '상단 줄 위치');
  assert.match(top, /<nav aria-label="[^"]+"/, '링크 묶음에 이름표');
  assert.match(top, /<Link className="vd-link" href="\/demo\/guide">사용법<\/Link>/, '사용법 링크는 그대로');
  assert.match(top, /<Link className="vd-link" href="\/#lp-inquiry">도입 문의<\/Link>/);
  // 다시 봄(12-30): 두 링크가 nav 바깥에 따로 있으면 이름표가 묶지 못한다. nav 안에 둘 다 있어야 한다.
  const nav = top.slice(top.indexOf('<nav '), top.indexOf('</nav>'));
  assert.ok(top.indexOf('</nav>') > top.indexOf('<nav '), 'nav 가 닫힌다');
  assert.match(nav, /href="\/demo\/guide">사용법</);
  assert.match(nav, /href="\/#lp-inquiry">도입 문의</);
  assert.match(nav, /flexWrap: 'wrap'/, '좁은 폭(390)에서 줄을 바꿔 넘치지 않는다');
  // 상단 줄은 화면 상태(screen) 조건 밖이라 문자, 메뉴, 상담사 연결 어느 화면에서도 보인다.
  assert.doesNotMatch(top, /screen ===/);
  // 실패 경로: 완료 화면의 링크는 그대로 남는다(지우고 옮긴 것이 아니다).
  const done = demo.slice(demo.indexOf("screen === 'done'"), demo.indexOf("screen === 'info'"));
  assert.match(done, /href="\/#lp-inquiry">우리 업무로 도입 문의하기/);
});

test('2. 병원 예약 날짜는 고정값이 아니고, 여는 날보다 뒤이며 요일이 맞다', () => {
  assert.doesNotMatch(read('../app/demo/industries.js'), /\d+월 \d+일/, '자료에 고정 날짜가 없다');
  for (const iso of ['2026-12-28T12:00:00+09:00', '2027-03-01T00:00:00+09:00', '2027-06-17T23:59:00+09:00']) {
    const now = new Date(iso);
    const c = clinicDates(now);
    const { today, current, tue, thu } = c.days;
    assert.ok(current > today && tue > current && thu > tue, iso);
    assert.equal(new Date(current).getUTCDay(), 5);
    assert.equal(new Date(tue).getUTCDay(), 2);
    assert.equal(new Date(thu).getUTCDay(), 4);
    for (const s of [c.current, ...c.options]) {
      const [m, d, w] = parse(s);
      assert.ok(m >= 1 && m <= 12 && d >= 1 && d <= 31, s);
      assert.ok(w >= 0, s);
    }
  }
});

test('3. 연말을 넘길 때: 12월 30일에 열면 다음 해 1월 날짜와 맞는 요일(1월 1일 신정 금요일은 건너뜀)', () => {
  const c = clinicDates(new Date('2026-12-30T10:00:00+09:00')); // 수요일
  assert.equal(c.current, '1월 8일 금요일 10:00');
  assert.deepEqual(c.options, ['1월 12일 화요일 오전 10:00', '1월 12일 화요일 오후 3:00', '1월 14일 목요일 오전 11:30']);
  assert.equal(new Date(c.days.current).getUTCFullYear(), 2027);
});

test('3-1. 다시 봄: 예약과 옮길 날이 양력 고정 공휴일에 잡히지 않는다(여는 날 2년치 전부)', () => {
  const start = Date.UTC(2026, 11, 1);
  for (let t = start; t < start + 730 * DAY; t += DAY) {
    const { days } = clinicDates(new Date(t + 3 * 3600 * 1000)); // 한국 정오
    for (const d of [days.current, days.tue, days.thu]) assert.equal(isFixedHoliday(d), false, fmtDay(d));
    assert.ok(days.current > days.today && days.tue > days.current && days.thu > days.tue);
  }
  assert.equal(isFixedHoliday(Date.UTC(2027, 0, 1)), true);
  assert.equal(isFixedHoliday(Date.UTC(2027, 0, 2)), false);
  // 어린이날(2028-05-05 금요일)도 한 주 뒤로
  assert.equal(fmtDay(nextOpenDow(seoulDay(new Date('2028-05-02T12:00:00+09:00')), 5, 2)), '5월 12일 금요일');
});

test('4. 서버와 브라우저 날짜가 다를 때: 한국 시각 하루 안이면 어느 시간대에서 열어도 같은 날짜', () => {
  // 한국 12월 29일 오전 8시 = 런던 12월 28일 23시 = 뉴욕 12월 28일 18시
  const a = clinicDates(new Date('2026-12-29T08:00:00+09:00'));
  const b = clinicDates(new Date('2026-12-28T23:00:00Z'));
  const c = clinicDates(new Date('2026-12-28T18:00:00-05:00'));
  assert.deepEqual(a.options, b.options);
  assert.deepEqual(a.options, c.options);
  // 한국 자정 앞뒤 1분은 다른 날로 센다
  assert.equal(seoulDay(new Date('2026-12-28T23:59:00+09:00')) + DAY, seoulDay(new Date('2026-12-29T00:01:00+09:00')));
});

test('5. 금요일·목요일에 열어도 지금 예약은 적어도 이틀 뒤 금요일', () => {
  const fri = seoulDay(new Date('2027-01-08T09:00:00+09:00')); // 금요일
  assert.equal(new Date(fri).getUTCDay(), 5);
  assert.equal((nextDow(fri, 5, 2) - fri) / DAY, 7);
  const thu = seoulDay(new Date('2027-01-07T09:00:00+09:00'));
  assert.equal((nextDow(thu, 5, 2) - thu) / DAY, 8);
  assert.equal(fmtDay(Date.UTC(2027, 0, 8)), '1월 8일 금요일');
});

test('6. 날짜가 없는 업종과 첫 그리기(now 없음)는 자료 그대로, 잘못된 시각은 오늘로', () => {
  const shop = INDUSTRIES.find((x) => x.key === 'shop');
  const clinic = INDUSTRIES.find((x) => x.key === 'clinic');
  assert.equal(datedTask(shop, new Date()), shop.task);
  assert.equal(datedTask(clinic, null), clinic.task);
  const t = datedTask(clinic, new Date('2026-12-30T10:00:00+09:00'));
  assert.equal(t.rows[0][1], '1월 8일 금요일 10:00');
  assert.equal(t.rows[1][1], '내과 일반 진료', '다른 줄은 그대로');
  assert.equal(clinic.task.rows[0][1], '금요일 10:00', '원본 자료는 바꾸지 않는다');
  assert.equal(seoulDay(new Date('x')), seoulDay(new Date()));
});

test('7. 화면은 첫 그리기 뒤에 날짜를 만든다(미리 만든 화면과 어긋남 방지)', () => {
  const demo = read('../app/demo/page.jsx');
  assert.match(demo, /useEffect\(\(\) => \{ setNow\(new Date\(\)\); \}, \[\]\)/);
  assert.match(demo, /datedTask\(ind, now\)/);
});
