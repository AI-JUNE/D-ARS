-- Seed data (개발/데모)
insert into scenarios (id,name,type,status,version,nodes,updated_by,updated_at) values
('SC-01','반품·교환·환불','인바운드','운영',7,
 '[{"id":1,"type":"VISUAL_LAUNCH","label":"상담 시작 화면 런칭"},{"id":2,"type":"SHOW_CARD","label":"주문 상세 카드"},{"id":3,"type":"REQUEST_DOC","label":"반품 접수서 안내+문자"},{"id":4,"type":"CHANNEL_SWITCH","label":"상담사 전환(미해결)"},{"id":5,"type":"END","label":"만족도 조사"}]'::jsonb,
 '김운영',(now() at time zone 'Asia/Seoul')::date - 3),
('SC-02','주문/배송 조회','인바운드','운영',4,
 '[{"id":1,"type":"VISUAL_LAUNCH","label":"조회 화면 런칭"},{"id":2,"type":"SHOW_CARD","label":"배송 추적 카드"},{"id":3,"type":"RAG_ANSWER","label":"배송 FAQ"},{"id":4,"type":"END","label":"종료"}]'::jsonb,
 '김운영',(now() at time zone 'Asia/Seoul')::date - 11),
('SC-03','영수증·증빙 발급','인바운드','운영',2,
 '[{"id":1,"type":"VISUAL_LAUNCH","label":"발급 화면 런칭"},{"id":2,"type":"SHOW_CARD","label":"전자 영수증 카드"},{"id":3,"type":"REQUEST_DOC","label":"거래 영수증 UMS"},{"id":4,"type":"END","label":"종료"}]'::jsonb,
 '박환불',(now() at time zone 'Asia/Seoul')::date - 6),
('SC-04','이탈고객 재안내(OB)','아웃바운드','미운영',1,
 '[{"id":1,"type":"VISUAL_LAUNCH","label":"재안내 화면"},{"id":2,"type":"SHOW_MENU","label":"재예약 메뉴"},{"id":3,"type":"END","label":"종료"}]'::jsonb,
 '박환불',(now() at time zone 'Asia/Seoul')::date - 2)
on conflict (id) do nothing;

insert into docs (id,biz,name,req,sent,done,in_use) values
('D1','반품·교환','반품 접수서',540,512,430,true),
('D2','결제','거래 영수증',420,400,352,true),
('D3','배송','배송 확인서',260,248,201,true),
('D4','멤버십','등급 안내문',180,170,120,true),
('D5','결제','세금계산서',96,88,70,false)
on conflict (id) do nothing;

-- 설치한 날까지 30일. 멀티모달 = 완료 + 이탈 + 상담사 전환(나머지)이라 완료율이 100%를 넘지 않는다.
insert into daily_stats (day,inbound,multimodal,completed,dropped)
select day, inbound, multimodal, round(multimodal * (0.74 + (n * 7 % 5) * 0.01))::int as completed, round(multimodal * (0.07 + (n * 3 % 4) * 0.01))::int as dropped
from (
  select day, n, inbound, round(inbound * (0.122 + (n * 5 % 7) * 0.002))::int as multimodal
  from (
    select ((now() at time zone 'Asia/Seoul')::date - n) as day, n,
      (case when extract(isodow from (now() at time zone 'Asia/Seoul')::date - n) >= 6 then 2450 else 4050 end + (n * 37 % 11) * 28 - 140)::int as inbound
    from generate_series(0, 29) as n
  ) a
) b
on conflict (day) do nothing;

-- 설치한 때부터 30일 안에 고르게 48건. 전화번호는 넣지 않는다.
insert into multimodal_log (id,ts,scenario,service,channel,node,result,duration)
select 'MM-S' || n, now() - (n * interval '15 hours') - interval '10 minutes',
  (array['반품·교환·환불','주문/배송 조회','영수증·증빙 발급','이탈고객 재안내(OB)'])[1 + n % 4],
  (array['반품 접수 안내','배송추적 안내','영수증 발급','주문상세 안내'])[1 + n % 4],
  (array['화면 표출','음성 안내','메뉴 선택','서류 안내','RAG 응답','문자 발송','채널 전환'])[1 + n % 7],
  (array['SHOW_CARD','VISUAL_LAUNCH','SHOW_MENU','REQUEST_DOC','RAG_ANSWER','REQUEST_DOC','CHANNEL_SWITCH'])[1 + n % 7],
  case when n * 7 % 11 = 3 then '이탈' when n * 7 % 19 in (2, 9, 14) then '상담원 전환' else '완료' end,
  20 + (n * 37 % 130)
from generate_series(0, 47) as n
on conflict (id) do nothing;
