-- ==========================================================================
-- GKEB 홈페이지 · 협회 일정 (public.events) 스키마 + 기본 일정 시드
-- 프로젝트: gkeb-homepage (pzigzmchbiphwiehruil, ap-northeast-2)
-- 2026-12-02 추가 · Supabase SQL Editor 에서 실행
-- ==========================================================================

-- ⑥ 협회 일정
create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  event_date  date not null,
  end_date    date,
  date_label  text,                     -- 날짜 대신 표시할 문구 (예: '2027.01 예정')
  time_text   text,
  location    text,
  category    text not null default '기타'
              check (category in ('세미나','포럼','박람회','기타')),
  description text,
  link_url    text,
  is_public   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists events_date_idx on public.events (event_date);

-- 수정 시 updated_at 갱신
create or replace function public.touch_events_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists on_event_update on public.events;
create trigger on_event_update
before update on public.events
for each row execute function public.touch_events_updated_at();

-- ============================ RLS ============================
alter table public.events enable row level security;

drop policy if exists "events public read"  on public.events;
drop policy if exists "events admin write"  on public.events;

-- 공개 일정은 누구나 읽고, 비공개 일정은 관리자만 읽는다
create policy "events public read" on public.events
  for select using (is_public = true or public.has_role(array['admin']));

-- 추가·수정·삭제는 관리자만
create policy "events admin write" on public.events
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

-- ====================== Data API 권한 ======================
grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;

-- ====================== 기본 일정 시드 ======================
insert into public.events (title, event_date, end_date, date_label, time_text, location, category, description, link_url)
select v.title, v.event_date, v.end_date, v.date_label, v.time_text, v.location, v.category, v.description, v.link_url
from (values
  ('유륜타투 원데이 세미나', date '2026-12-06', null::date, null::text, null::text, '아델라뷰티', '세미나',
   '유륜타투 원데이 세미나입니다. 참가 신청과 준비물은 협회로 문의해 주세요.', null::text),

  ('GKEB 테크니컬 포럼', date '2026-12-20', null::date, null::text, null::text, '천안', '포럼',
   '시연자는 유니폼, 일반 회원은 블랙 착장으로 참석합니다.', null::text),

  ('2027 뷰티트렌드 No.1 IN 광주 세미나', date '2027-01-17', null::date, null::text, '13:00',
   '광주 아이와즈 (광주 광산구 상완길 71, 3층)', '세미나',
   '2027 뷰티트렌드 No.1 IN 광주 세미나입니다. 아래 신청 링크에서 접수할 수 있습니다.',
   'https://naver.me/GhwTm00s'),

  ('속눈썹펌 세미나 · 알고 나면 달라지는 속눈썹펌의 기본', date '2027-01-24', null::date, null::text, '13:00',
   '광주 (장소 추후 공지)', '세미나',
   '속눈썹펌의 기본을 다시 정리하는 세미나입니다. 장소는 추후 공지됩니다.', null::text),

  ('마케팅 세미나', date '2027-01-31', null::date, '2027.01 예정', '일정 추후 공지', null::text, '세미나',
   '2027년 1월 중 개최 예정입니다. 일정이 확정되면 공지합니다.', null::text),

  ('PMU 세미나', date '2027-02-28', null::date, '2027.02 예정', '일정 추후 공지', null::text, '세미나',
   '2027년 2월 중 개최 예정입니다. 일정이 확정되면 공지합니다.', null::text),

  ('2027 대구 엑스코(EXCO) 미용 교육·비즈니스 박람회', date '2027-05-20', date '2027-05-22', null::text, null::text,
   '대구 엑스코(EXCO)', '박람회',
   '미용 교육·비즈니스 박람회입니다. 부스 참가 안내는 링크에서 확인할 수 있습니다.',
   'https://pungcle33-lab.github.io/gkeb-expo-2027/')
) as v(title, event_date, end_date, date_label, time_text, location, category, description, link_url)
where not exists (
  select 1 from public.events e
  where e.title = v.title and e.event_date = v.event_date
);

-- 확인
-- select * from public.events order by event_date;
