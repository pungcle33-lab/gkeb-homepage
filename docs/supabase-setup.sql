-- ==========================================================================
-- GKEB 홈페이지 · Supabase 초기 스키마 (docs/AUTH_SETUP.md 3·4장 실행본)
-- 프로젝트: gkeb-homepage (pzigzmchbiphwiehruil, ap-northeast-2)
-- ==========================================================================

-- 확장
create extension if not exists pgcrypto;

-- ① 회원 프로필 (auth.users 1:1)
create table if not exists public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  email       text,
  name        text,
  role        text not null default 'pending'
              check (role in ('pending','member','officer','admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ② 가입 신청
create table if not exists public.memberships (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users on delete cascade,
  name          text not null,
  phone         text not null,
  organization  text,
  region        text,
  type          text check (type in ('정회원','지부','지회','지사','이사','총괄이사','전무')),
  status        text not null default 'pending'
                check (status in ('pending','approved','suspended','rejected')),
  expires       date,
  created_at    timestamptz not null default now()
);

-- ③ 공지·교육자료
create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text not null,
  audience   text not null default 'member'
             check (audience in ('public','member','officer','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ④ 파일 자료실 (Storage 버킷: gkeb-files)
create table if not exists public.files (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text,
  category     text,
  audience     text not null default 'member'
               check (audience in ('public','member','officer','admin')),
  storage_path text not null,
  name         text,
  mime         text,
  size         bigint,
  created_at   timestamptz not null default now()
);

-- ⑤ 변경 기록
create table if not exists public.audit_log (
  id         bigserial primary key,
  actor      uuid references auth.users,
  action     text,
  target     text,
  created_at timestamptz not null default now()
);

-- 회원가입 시 프로필 자동 생성
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email,'@',1)),
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 역할 확인 도우미
create or replace function public.current_role()
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'guest');
$$;

create or replace function public.has_role(roles text[])
returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_role() = any(roles); $$;

-- 자기 역할 임의 상승 방지 (관리자만 변경 가능)
create or replace function public.protect_profile_role()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.role is distinct from old.role and not coalesce(public.has_role(array['admin']), false) then
    new.role := old.role;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists on_profile_before_update on public.profiles;
create trigger on_profile_before_update
before update on public.profiles
for each row execute function public.protect_profile_role();

-- ============================ RLS ============================
alter table public.profiles     enable row level security;
alter table public.memberships  enable row level security;
alter table public.posts        enable row level security;
alter table public.files        enable row level security;
alter table public.audit_log    enable row level security;

drop policy if exists "own profile read"   on public.profiles;
drop policy if exists "own profile insert" on public.profiles;
drop policy if exists "own profile update" on public.profiles;
drop policy if exists "admin profile all"  on public.profiles;

create policy "own profile read" on public.profiles
  for select using (auth.uid() = id or public.has_role(array['admin']));
create policy "own profile insert" on public.profiles
  for insert with check (auth.uid() = id and role = 'pending');
create policy "own profile update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "admin profile all" on public.profiles
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

drop policy if exists "own membership read"   on public.memberships;
drop policy if exists "own membership insert" on public.memberships;
drop policy if exists "admin membership all"  on public.memberships;

create policy "own membership read" on public.memberships
  for select using (auth.uid() = user_id or public.has_role(array['admin']));
create policy "own membership insert" on public.memberships
  for insert with check (auth.uid() = user_id and status = 'pending');
create policy "admin membership all" on public.memberships
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

drop policy if exists "posts read"        on public.posts;
drop policy if exists "posts admin write" on public.posts;

create policy "posts read" on public.posts
  for select using (
    audience = 'public'
    or (audience = 'member'  and public.has_role(array['member','officer','admin']))
    or (audience = 'officer' and public.has_role(array['officer','admin']))
    or (audience = 'admin'   and public.has_role(array['admin']))
  );
create policy "posts admin write" on public.posts
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

drop policy if exists "files read"        on public.files;
drop policy if exists "files officer write" on public.files;

create policy "files read" on public.files
  for select using (
    audience = 'public'
    or (audience = 'member'  and public.has_role(array['member','officer','admin']))
    or (audience = 'officer' and public.has_role(array['officer','admin']))
    or (audience = 'admin'   and public.has_role(array['admin']))
  );
create policy "files officer write" on public.files
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

drop policy if exists "audit admin" on public.audit_log;
create policy "audit admin" on public.audit_log
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

-- ====================== Data API 권한 ======================
grant usage on schema public to anon, authenticated;
grant all on all tables    in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
alter default privileges in schema public grant all on tables    to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;

-- ====================== Storage ======================
insert into storage.buckets (id, name, public)
values ('gkeb-files','gkeb-files', false)
on conflict (id) do update set public = false;

drop policy if exists "gkeb files read"  on storage.objects;
drop policy if exists "gkeb files write" on storage.objects;

create policy "gkeb files read" on storage.objects
  for select using (
    bucket_id = 'gkeb-files'
    and (
      (name like 'office/%' and public.has_role(array['officer','admin']))
      or (name not like 'office/%' and public.has_role(array['member','officer','admin']))
    )
  );
create policy "gkeb files write" on storage.objects
  for all using (
    bucket_id = 'gkeb-files' and public.has_role(array['admin'])
  ) with check (
    bucket_id = 'gkeb-files' and public.has_role(array['admin'])
  );
