-- ==========================================================================
-- GKEB 홈페이지 · 운영진 전용 영상 자료 (docs/office-videos-setup.sql)
-- 프로젝트: gkeb-homepage (pzigzmchbiphwiehruil, ap-northeast-2)
-- --------------------------------------------------------------------------
-- 운영진 자료실(#office)의 영상을 담는 표.
-- 영상 주소(유튜브 ID)는 이 저장소에 쓰지 않는다. 공개 저장소라서 여기에 적으면
-- '일부 공개' 영상의 주소가 그대로 노출된다. 실제 영상 행은 Supabase 대시보드
-- (Table editor → office_videos)나 아래 형태의 SQL 로 서버에서만 넣는다.
--
--   insert into public.office_videos (title, description, provider, video_id, duration, audience, sort)
--   values ('제목', '설명', 'youtube', '<영상 ID>', '19:29', 'officer', 1);
--
--   · 조회: officer · admin 만 (RLS) → 비로그인·정회원은 행 자체를 받지 못한다.
--   · 쓰기: admin 만
-- ==========================================================================

create table if not exists public.office_videos (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  provider    text not null default 'youtube' check (provider in ('youtube','vimeo')),
  video_id    text not null,
  duration    text,
  audience    text not null default 'officer' check (audience in ('officer','admin')),
  sort        int  not null default 0,
  created_at  timestamptz not null default now()
);

comment on table public.office_videos is '운영진 전용 영상 자료 (officer·admin 열람)';

alter table public.office_videos enable row level security;

drop policy if exists "office videos read"  on public.office_videos;
drop policy if exists "office videos admin" on public.office_videos;

create policy "office videos read" on public.office_videos
  for select using (
    (audience = 'officer' and public.has_role(array['officer','admin']))
    or (audience = 'admin' and public.has_role(array['admin']))
  );
create policy "office videos admin" on public.office_videos
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

-- 비로그인 요청에는 어떤 행도 내려가지 않도록 anon 에서는 회수
grant select on public.office_videos to authenticated;
revoke all on public.office_videos from anon;
