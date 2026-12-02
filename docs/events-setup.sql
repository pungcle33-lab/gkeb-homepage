-- ==========================================================================
-- GKEB 홈페이지 · 협회 일정 (public.events) 스키마 + 기본 일정 시드
-- 프로젝트: gkeb-homepage (pzigzmchbiphwiehruil, ap-northeast-2)
-- 2026-12-02 추가 · Supabase SQL Editor 에서 실행
-- 2026-12-02 갱신: 포스터 이미지 컬럼(image_url·images), 1/17 광주·1/24 대구 반영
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
  image_url   text,                     -- 대표 포스터 경로
  images      jsonb not null default '[]'::jsonb,  -- [{src, thumb, alt}] 포스터 갤러리
  is_public   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 이미 만들어진 테이블에 이미지 컬럼만 추가하는 경우(운영 중 마이그레이션)
alter table public.events add column if not exists image_url text;
alter table public.events add column if not exists images jsonb not null default '[]'::jsonb;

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
insert into public.events (title, event_date, end_date, date_label, time_text, location, category, description, link_url, image_url, images)
select v.title, v.event_date, v.end_date, v.date_label, v.time_text, v.location, v.category, v.description, v.link_url, v.image_url, v.images
from (values
  ('유륜타투 원데이 세미나', date '2026-12-06', null::date, null::text, null::text, '아델라뷰티', '세미나',
   '유륜타투 원데이 세미나입니다. 참가 신청과 준비물은 협회로 문의해 주세요.', null::text, null::text, '[]'::jsonb),

  ('GKEB 테크니컬 포럼', date '2026-12-20', null::date, null::text, null::text, '천안', '포럼',
   '시연자는 유니폼, 일반 회원은 블랙 착장으로 참석합니다.', null::text, null::text, '[]'::jsonb),

  ('2027 뷰티트렌드 No.1 IN 광주 세미나', date '2027-01-17', null::date, null::text, '13:00 - 20:00',
   '광주 아이와즈 (광주 광산구 상완길 71 3층)', '세미나',
   '2027 뷰티트렌드 No.1 IN 광주 세미나입니다. 아래 신청 링크에서 접수할 수 있습니다.',
   'https://naver.me/GhwTm00s', 'assets/events/2027-01-17-gwangju-01.jpg',
   '[{"src":"assets/events/2027-01-17-gwangju-01.jpg","thumb":"assets/events/2027-01-17-gwangju-01-thumb.jpg","alt":"2027 뷰티트렌드 No.1 IN 광주 메인 포스터 — 박은주·이연우·이주은·이다늬 4인 연사"},
     {"src":"assets/events/2027-01-17-gwangju-02.jpg","thumb":"assets/events/2027-01-17-gwangju-02-thumb.jpg","alt":"박은주 · 미니타투"},
     {"src":"assets/events/2027-01-17-gwangju-03.jpg","thumb":"assets/events/2027-01-17-gwangju-03-thumb.jpg","alt":"이연우 · 선택받는 뷰티샵의 조건"},
     {"src":"assets/events/2027-01-17-gwangju-04.jpg","thumb":"assets/events/2027-01-17-gwangju-04-thumb.jpg","alt":"이주은 · 애니메 속눈썹 연장"},
     {"src":"assets/events/2027-01-17-gwangju-05.jpg","thumb":"assets/events/2027-01-17-gwangju-05-thumb.jpg","alt":"이다늬 · 입술"},
     {"src":"assets/events/2027-01-17-gwangju-06.jpg","thumb":"assets/events/2027-01-17-gwangju-06-thumb.jpg","alt":"2027 뷰티트렌드 IN 광주 프로그램표 — 4 speakers · 4 topics"}]'::jsonb),

  ('속눈썹펌 세미나 · 알고 나면 달라지는 속눈썹펌의 기본', date '2027-01-24', null::date, null::text, '13:00 - 16:00',
   '대구', '세미나',
   '속눈썹펌, 왜 배운 대로 안 될까? (onesome뷰티 × poppy뷰티) · 롯드 선정부터 연화·컬 유지 10가지 핵심 Q&A · 참가비 2만 원(정회원 무료)',
   'https://naver.me/xRgzRAEI', 'assets/events/2027-01-24-lash-01.jpg',
   '[{"src":"assets/events/2027-01-24-lash-01.jpg","thumb":"assets/events/2027-01-24-lash-01-thumb.jpg","alt":"속눈썹펌 세미나 메인 포스터 — 1월 24일 오후 1시-4시, onesome뷰티 × poppy뷰티"},
     {"src":"assets/events/2027-01-24-lash-02.jpg","thumb":"assets/events/2027-01-24-lash-02-thumb.jpg","alt":"속눈썹펌 세미나 커리큘럼 — 알고 나면 달라지는 속눈썹펌의 기본 Q&A 10가지"}]'::jsonb),

  ('마케팅 세미나', date '2027-01-31', null::date, '2027.01 예정', '일정 추후 공지', null::text, '세미나',
   '2027년 1월 중 개최 예정입니다. 일정이 확정되면 공지합니다.', null::text, null::text, '[]'::jsonb),

  ('PMU 세미나', date '2027-02-28', null::date, '2027.02 예정', '일정 추후 공지', null::text, '세미나',
   '2027년 2월 중 개최 예정입니다. 일정이 확정되면 공지합니다.', null::text, null::text, '[]'::jsonb),

  ('2027 대구 엑스코(EXCO) 미용 교육·비즈니스 박람회', date '2027-05-20', date '2027-05-22', null::text, null::text,
   '대구 엑스코(EXCO)', '박람회',
   '미용 교육·비즈니스 박람회입니다. 부스 참가 안내는 링크에서 확인할 수 있습니다.',
   'https://pungcle33-lab.github.io/gkeb-expo-2027/', null::text, '[]'::jsonb)
) as v(title, event_date, end_date, date_label, time_text, location, category, description, link_url, image_url, images)
where not exists (
  select 1 from public.events e
  where e.title = v.title and e.event_date = v.event_date
);

-- ==================== 2026-12-02 변경 반영 ====================
-- 1/24 속눈썹펌 세미나: 장소 광주 → 대구, 시간 13:00-16:00, 신청 링크·포스터 2장
update public.events set
  time_text   = '13:00 - 16:00',
  location    = '대구',
  description = '속눈썹펌, 왜 배운 대로 안 될까? (onesome뷰티 × poppy뷰티) · 롯드 선정부터 연화·컬 유지 10가지 핵심 Q&A · 참가비 2만 원(정회원 무료)',
  link_url    = 'https://naver.me/xRgzRAEI',
  image_url   = 'assets/events/2027-01-24-lash-01.jpg',
  images      = '[{"src":"assets/events/2027-01-24-lash-01.jpg","thumb":"assets/events/2027-01-24-lash-01-thumb.jpg","alt":"속눈썹펌 세미나 메인 포스터 — 1월 24일 오후 1시-4시, onesome뷰티 × poppy뷰티"},
     {"src":"assets/events/2027-01-24-lash-02.jpg","thumb":"assets/events/2027-01-24-lash-02-thumb.jpg","alt":"속눈썹펌 세미나 커리큘럼 — 알고 나면 달라지는 속눈썹펌의 기본 Q&A 10가지"}]'::jsonb
where event_date = date '2027-01-24' and title like '속눈썹펌 세미나%';

-- 1/17 광주 세미나: 시간 13:00-20:00, 장소 표기, 카드뉴스 6장
update public.events set
  time_text = '13:00 - 20:00',
  location  = '광주 아이와즈 (광주 광산구 상완길 71 3층)',
  link_url  = 'https://naver.me/GhwTm00s',
  image_url = 'assets/events/2027-01-17-gwangju-01.jpg',
  images    = '[{"src":"assets/events/2027-01-17-gwangju-01.jpg","thumb":"assets/events/2027-01-17-gwangju-01-thumb.jpg","alt":"2027 뷰티트렌드 No.1 IN 광주 메인 포스터 — 박은주·이연우·이주은·이다늬 4인 연사"},
     {"src":"assets/events/2027-01-17-gwangju-02.jpg","thumb":"assets/events/2027-01-17-gwangju-02-thumb.jpg","alt":"박은주 · 미니타투"},
     {"src":"assets/events/2027-01-17-gwangju-03.jpg","thumb":"assets/events/2027-01-17-gwangju-03-thumb.jpg","alt":"이연우 · 선택받는 뷰티샵의 조건"},
     {"src":"assets/events/2027-01-17-gwangju-04.jpg","thumb":"assets/events/2027-01-17-gwangju-04-thumb.jpg","alt":"이주은 · 애니메 속눈썹 연장"},
     {"src":"assets/events/2027-01-17-gwangju-05.jpg","thumb":"assets/events/2027-01-17-gwangju-05-thumb.jpg","alt":"이다늬 · 입술"},
     {"src":"assets/events/2027-01-17-gwangju-06.jpg","thumb":"assets/events/2027-01-17-gwangju-06-thumb.jpg","alt":"2027 뷰티트렌드 IN 광주 프로그램표 — 4 speakers · 4 topics"}]'::jsonb
where event_date = date '2027-01-17' and title like '2027 뷰티트렌드%';

-- 확인
-- select event_date, title, time_text, location, link_url, image_url, jsonb_array_length(images) from public.events order by event_date;
