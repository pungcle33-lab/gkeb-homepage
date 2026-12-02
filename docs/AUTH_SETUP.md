# GKEB 회원 인증·권한 구조 (Supabase)

이 문서는 `gkeb-site-v2`의 로그인·회원가입·승인·자료실 권한을 실제로 켜는 절차입니다.
시안 단계에서는 `js/config.js`의 값이 비어 있어 "미리보기 모드"로 동작합니다.

## 1. 한눈에 보는 구조

```
브라우저 (index.html + js/auth.js)
   │  fetch  (SDK 없이 REST 직접 호출)
   ▼
Supabase ── Auth        : 이메일/비밀번호, Kakao, Google (OAuth)
         └─ Postgres    : profiles · memberships · posts · files
                           ↑ RLS 로 역할(pending/member/officer/admin) 통제
```

- 회원가입 직후 역할은 `pending`. 관리자가 승인하면 `member`.
- 운영진은 `officer`, 최고 관리자는 `admin`.
- 자료 열람 권한은 **클라이언트 화면 숨김이 아니라 RLS**에서 결정합니다.

| 역할 | 값 | 볼 수 있는 것 |
|---|---|---|
| 승인 대기 | `pending` | 내 정보·신청 상태 |
| 회원 | `member` | 회원 자료실(`audience = member`), 전체 공개 자료 |
| 운영진 | `officer` | 위 + 운영진 자료(`audience = officer`) |
| 관리자 | `admin` | 위 + 회원 승인·직책 변경·감사 로그 |

## 2. config.js 채우기

```js
// js/config.js
supabase: {
  url: 'https://<프로젝트ID>.supabase.co',
  anonKey: '<anon public key>'
},
auth: {
  kakao:  { enabled: true },
  google: { enabled: true }
}
```

- `anon key`는 공개되어도 되는 키입니다(권한은 RLS가 담당). **`service_role` 키는 절대 넣지 마세요.**
- 값이 들어오면 `js/auth.js`가 자동으로 실제 인증 모드로 전환됩니다(코드 수정 불필요).

## 3. 테이블 만들기 (SQL Editor에 붙여넣기)

```sql
-- 확장
create extension if not exists pgcrypto;

-- ① 회원 프로필 (auth.users 1:1)
create table public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  email       text,
  name        text,
  role        text not null default 'pending'
              check (role in ('pending','member','officer','admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ② 가입 신청 (회원 정보)
create table public.memberships (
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
create table public.posts (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  body       text not null,
  audience   text not null default 'member'
             check (audience in ('public','member','officer','admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ④ 파일 자료실 (Storage 버킷: gkeb-files)
create table public.files (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text,
  category     text,                       -- 회의록·교육자료·협회 규정·행사자료·입회 상담자료·기타
  audience     text not null default 'member'
               check (audience in ('public','member','officer','admin')),
  storage_path text not null,
  name         text,
  mime         text,
  size         bigint,
  created_at   timestamptz not null default now()
);

-- ⑤ 변경 기록
create table public.audit_log (
  id         bigserial primary key,
  actor      uuid references auth.users,
  action     text,
  target     text,
  created_at timestamptz not null default now()
);
```

### 희망 회원 유형에 임원 등급 추가 (2026-12-02)

`이사`·`총괄이사`·`전무`를 신청 폼 선택지에 추가하면서 `memberships.type` CHECK 제약도 함께 넓혔다.
이미 만들어진 프로젝트에는 아래 마이그레이션을 SQL Editor에서 실행한다.

```sql
-- 기존 type CHECK 제약을 찾아 지우고, 임원 등급을 포함해 다시 만든다.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.memberships'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%(type)%'
  loop
    execute format('alter table public.memberships drop constraint %I', c.conname);
  end loop;

  alter table public.memberships
    add constraint memberships_type_check
    check (type in ('정회원','지부','지회','지사','이사','총괄이사','전무'));
end $$;
```

- 승인 화면에서 희망 유형이 `이사`·`총괄이사`·`전무`이면 부여 권한 기본값이 `운영진(officer)`으로 선택된다.

### 회원가입 시 프로필 자동 생성

```sql
create function public.handle_new_user()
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

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
```

### 역할 확인 도우미

```sql
create function public.current_role()
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'guest');
$$;

create function public.has_role(roles text[])
returns boolean
language sql stable
as $$ select public.current_role() = any(roles); $$;
```

## 4. RLS 정책

```sql
alter table public.profiles     enable row level security;
alter table public.memberships  enable row level security;
alter table public.posts        enable row level security;
alter table public.files        enable row level security;
alter table public.audit_log    enable row level security;

-- profiles: 본인 조회/이름 수정, 관리자는 전체
create policy "own profile read"   on public.profiles
  for select using (auth.uid() = id or public.has_role(array['admin']));
create policy "own profile update" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id and role = (select role from public.profiles p where p.id = auth.uid()));
create policy "admin profile all"  on public.profiles
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

-- memberships: 본인 신청 조회·생성, 관리자는 전체
create policy "own membership read" on public.memberships
  for select using (auth.uid() = user_id or public.has_role(array['admin']));
create policy "own membership insert" on public.memberships
  for insert with check (auth.uid() = user_id and status = 'pending');
create policy "admin membership all" on public.memberships
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

-- posts: 공개 글은 누구나, 나머지는 역할별
create policy "posts read" on public.posts
  for select using (
    audience = 'public'
    or (audience = 'member'  and public.has_role(array['member','officer','admin']))
    or (audience = 'officer' and public.has_role(array['officer','admin']))
    or (audience = 'admin'   and public.has_role(array['admin']))
  );
create policy "posts admin write" on public.posts
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

-- files: 같은 규칙
create policy "files read" on public.files
  for select using (
    audience = 'public'
    or (audience = 'member'  and public.has_role(array['member','officer','admin']))
    or (audience = 'officer' and public.has_role(array['officer','admin']))
    or (audience = 'admin'   and public.has_role(array['admin']))
  );
create policy "files officer write" on public.files
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));

-- audit_log: 관리자만
create policy "audit admin" on public.audit_log
  for all using (public.has_role(array['admin'])) with check (public.has_role(array['admin']));
```

> 승인 처리 예시(관리자 화면 또는 SQL):
> ```sql
> update public.memberships set status='approved', expires='2027-12-31' where id = '...';
> update public.profiles set role='member' where id = '<user_id>';
> ```

## 5. 카카오 로그인

1. [Kakao Developers](https://developers.kakao.com) → 애플리케이션 추가.
2. **플랫폼 → Web** 에 사이트 도메인 등록(`https://gkeb.example.com`).
3. **카카오 로그인** 활성화, Redirect URI에
   `https://<프로젝트ID>.supabase.co/auth/v1/callback` 등록.
4. **동의항목**에서 닉네임(필수), 카카오계정(이메일) 동의 설정.
5. Supabase → Authentication → Providers → Kakao 에 REST API 키(Client ID)와 Client Secret 입력 후 Enable.
6. `config.js`의 `auth.kakao.enabled = true`.

## 6. 구글 로그인

1. Google Cloud Console → OAuth 동의 화면 구성(외부, 게시).
2. 사용자 인증 정보 → OAuth 클라이언트 ID(웹 애플리케이션) 생성.
3. 승인된 리디렉션 URI: `https://<프로젝트ID>.supabase.co/auth/v1/callback`.
4. Supabase → Authentication → Providers → Google 에 Client ID/Secret 입력 후 Enable.
5. `config.js`의 `auth.google.enabled = true`.

## 7. 사이트 URL 설정

Supabase → Authentication → URL Configuration

- Site URL: `https://<사이트 도메인>`
- Redirect URLs: `https://<사이트 도메인>/#account` (시안은 해시 라우팅)

## 8. 동작 확인 체크리스트

- [ ] 이메일로 회원가입 → 메일 인증 → 로그인 → `profiles` 행이 `pending`으로 생성됨
- [ ] 가입 신청 폼 제출 → `memberships` 행 생성(`status=pending`)
- [ ] 관리자 계정으로 `role`을 `member`로 변경 → `#member` 자료실이 열림
- [ ] `#office`는 `officer`만 열리고, 비회원 API 호출은 RLS에서 차단됨
- [ ] 비회원·`pending` 계정에서 `#office`를 열면 목록·다운로드 버튼 없이 "운영진 승인 후 열람·다운로드할 수 있습니다" 안내만 보임
- [ ] `officer`·`admin` 계정에서 `#office` 자료가 보이고, 서명 URL(Supabase Storage)로 내려받아짐
- [ ] `downloads/office/` 정적 경로가 404인지 확인 (저장소에서 제거됨)
- [ ] 카카오/구글 버튼 → 동의 화면 → `/#account`로 복귀 후 로그인 상태
- [ ] 로그아웃 시 로컬 세션 삭제

## 9. 현재 배포·설정 상태 (2026-12-02)

| 항목 | 값 |
|---|---|
| 공개 사이트 | https://pungcle33-lab.github.io/gkeb-homepage/ |
| GitHub 저장소 | https://github.com/pungcle33-lab/gkeb-homepage (public, `main` / root 배포) |
| Supabase 프로젝트 | `gkeb-homepage` · ref `pzigzmchbiphwiehruil` · 리전 ap-northeast-2 (Seoul) |
| Supabase URL | https://pzigzmchbiphwiehruil.supabase.co |
| `config.js` | Project URL·anon public key 반영 완료 (service_role 키는 넣지 않음) |
| Auth URL Configuration | Site URL `https://pungcle33-lab.github.io/gkeb-homepage`, Redirect `…/#account`, `…/**`, `http://localhost:3000/**` |
| DB | `profiles`·`memberships`·`posts`·`files`·`audit_log`·`events`(협회 일정) + 트리거 `handle_new_user`·`protect_profile_role`·`touch_events_updated_at`, 함수 `current_role`·`has_role`, RLS 정책 적용 |
| Storage | 비공개 버킷 `gkeb-files` — 읽기: `office/`는 officer 이상, 그 외 member 이상 / 쓰기: admin. 운영진 문서 3종(협회 정의·입회 상담 Q&A·상담 매뉴얼 치트시트)은 `office/`에 보관하고 저장소 `downloads/docs/`·`downloads/office/`에서는 제거 |
| 카카오 로그인 | **연결 완료** (2026-12-02) — 아래 표 참고 |
| 구글 로그인 | **미연결** — 아래 10장 참고 |

**카카오 로그인 설정값 (2026-12-02 적용)**

| 항목 | 값 |
|---|---|
| Kakao 앱 | `GKEB 홈페이지` (앱 ID 1675279 · 카테고리 교육 · 개인 개발자 비즈 앱) |
| REST API 키 (Client ID) | `1448d25f06abf05855f4f7be1b503d7b` |
| Client Secret | 발급·활성화 후 Supabase Kakao Provider 에만 입력 (문서·저장소에는 기재하지 않음) |
| Redirect URI | `https://pzigzmchbiphwiehruil.supabase.co/auth/v1/callback` |
| 동의항목 | 닉네임(필수), 카카오계정(이메일)(필수), 프로필 사진(선택) |
| Supabase Provider | Kakao Enabled · Allow users without an email 켜짐 |
| `config.js` | `auth.kakao.enabled = true` (구글은 `false` 유지) |

> 카카오 `account_email` 동의항목은 **비즈 앱**에서만 설정할 수 있다. Supabase Auth 의 Kakao Provider 는 이 스코프를 항상 함께 요청하므로, 비즈 앱이 아니면 `KOE205` 오류로 로그인이 막힌다. 그래서 앱을 개인 개발자 비즈 앱으로 전환했다(앱 아이콘 등록 + 전환 목적 `이메일 필수 동의`).
> 소셜 로그인 복귀 시 토큰은 `#account#access_token=…` 형태로 돌아오며, `js/auth.js` 의 `applyRedirect()` 가 이를 읽어 세션을 저장하고 `#account` 로 정리한다.

## 10. 관리자 페이지 (`#admin`)

`js/auth.js` 의 관리자 모듈이 `role = 'admin'` 계정에서만 실제 화면을 그립니다. 비로그인·일반 회원에게는 "최고 관리자만 사용할 수 있습니다" 안내와 로그인/내 정보 버튼만 보입니다.

| 영역 | 내용 | 사용하는 테이블·API |
|---|---|---|
| 지표 | 승인 대기 · 승인 완료 · 전체 회원 · 운영진·관리자 수 | `memberships`, `profiles` |
| 가입 신청 관리 | 상태 탭(승인 대기/전체/승인 완료/반려·정지), 신청자·연락처·소속·지역·희망 유형·신청일·상태 표시 | `GET /rest/v1/memberships?select=*&order=created_at.desc` |
| 승인 | 권한(정회원/운영진)과 유효기간(기본 다음 해 12-31)을 정해 승인 | `PATCH memberships` (status=approved, expires) → `PATCH profiles` (role) → `INSERT audit_log` |
| 반려 | 확인 단계를 거쳐 반려 처리 | `PATCH memberships` (status=rejected) → `INSERT audit_log` |
| 회원·권한 관리 | 이름·이메일 검색, 역할 배지, 권한 변경(승인 대기/정회원/운영진/최고 관리자) | `GET /rest/v1/profiles?select=*` → `PATCH profiles` (role) |
| 변경 기록 | 최근 12건의 승인·반려·권한 변경 | `GET /rest/v1/audit_log?select=*&order=created_at.desc&limit=12` |
| 협회 일정 관리 | 일정 목록(공개/비공개)·추가·삭제 | `GET/POST/DELETE /rest/v1/events` → `INSERT audit_log` (`event.create`·`event.delete`) |

- 본인 계정 행은 권한 변경이 잠깁니다(스스로 강등 방지). 최고 관리자가 한 명뿐일 때 마지막 관리자를 강등하는 요청도 화면에서 막습니다. 서버 쪽에서는 `protect_profile_role` 트리거와 `admin profile all` RLS 정책이 같은 규칙을 강제합니다.
- 남의 권한을 `admin` 으로 올리거나 `admin` 을 내리는 경우에는 한 번 더 확인 단계를 거칩니다.
- 시간은 Supabase(UTC) 값을 한국 시간으로 바꿔 표시합니다.
- 로그인한 관리자에게는 `#account` 프로필 카드에 **관리자 페이지** 버튼과 하단 **Administration** 배너가 함께 보입니다.

## 11. 남은 구글 로그인 연결 절차

사용자 본인의 계정 인증이 필요합니다.

**구글** (Google Cloud 사용을 위해 계정 2단계 인증 필요)
1. pungcle33@gmail.com 계정에서 2단계 인증(2SV) 활성화 — 현재 이 설정이 없어 Google Cloud 콘솔 접근이 차단됩니다.
2. Google Cloud Console → 새 프로젝트 생성 → API 및 서비스 → OAuth 동의 화면(외부, 게시)
3. 사용자 인증 정보 → OAuth 클라이언트 ID(웹 애플리케이션) 생성, 승인된 리디렉션 URI `https://pzigzmchbiphwiehruil.supabase.co/auth/v1/callback`
4. Client ID/Secret을 Supabase → Authentication → Providers → Google 에 입력 후 Enable
5. 두 경우 모두 완료 후 `js/config.js`의 `auth.kakao.enabled` / `auth.google.enabled`를 `true`로 변경해 배포

## 12. 협회 일정 (`public.events`)

실행 SQL: `docs/events-setup.sql` (2026-12-02 Supabase SQL Editor에서 적용 완료).

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | uuid | 기본키 (`gen_random_uuid()`) |
| `title` | text | 일정 제목 |
| `event_date` | date | 시작일 (정렬 기준) |
| `end_date` | date | 종료일 (여러 날 일정) |
| `date_label` | text | 날짜 대신 표시할 문구 (예: `2027.01 예정`) |
| `time_text` | text | 시간 표기 (예: `13:00`, `일정 추후 공지`) |
| `location` | text | 장소 |
| `category` | text | `세미나`·`포럼`·`박람회`·`기타` |
| `description` | text | 안내 문구 |
| `link_url` | text | 신청·안내 링크 |
| `is_public` | boolean | 공개 여부 (기본 true) |
| `created_at` / `updated_at` | timestamptz | 생성·수정 시각 (수정 시 트리거가 갱신) |

- RLS: `events public read` — `is_public = true` 이거나 관리자일 때 `select`. `events admin write` — `admin` 만 `insert/update/delete`. 익명(anon) 쓰기는 RLS에서 401로 거부됩니다.
- 홈페이지는 anon 키로 `GET /rest/v1/events?select=*&order=event_date.asc` 를 읽고, 실패하면 `data/events.json` 으로 대체합니다.
- 기본 일정 7건(2026-12-06 유륜타투 원데이 세미나 ~ 2027-05-20 엑스코 박람회)을 시드로 넣었습니다. 이후 일정은 관리자 페이지 → **협회 일정 관리**에서 추가·삭제합니다.

## 13. 자료실 접근 제어 (2026-12-02 보강)

로그인만 한 `pending` 계정에서도 운영진 자료 카드와 다운로드 링크가 보이던 문제를 고쳤습니다.

### 화면(클라이언트) 가드

`js/app.js`의 `renderDocGrids()`가 자료마다 `audience`를 보고 그립니다.

| audience | 볼 수 있는 역할 |
|---|---|
| `public` | 전체 (비회원 포함) |
| `member` | `member`·`officer`·`admin` |
| `officer` | `officer`·`admin` |

- `pending`과 `guest`는 같은 등급(0)이라 **승인 전에는 회원·운영진 자료가 목록에도 나오지 않습니다.**
- 권한이 없으면 카드 대신 `"운영진 승인 후 열람·다운로드할 수 있습니다"`(회원 자료는 `"가입 승인 후…"`) 안내만 표시됩니다.
- `#office`의 문서 그리드는 `data-doc-grid="officer"`, `#member`의 공용 자료는 `data-doc-grid="member"`, 회원 전용 자료는 `data-doc-grid="member-only"`입니다.
- 로그인·로그아웃·승인 상태가 바뀌면 `js/auth.js`가 `gkeb:authchange` 이벤트를 보내고 `js/app.js`가 다시 그립니다.
- 액세스 토큰이 만료돼 `profiles` 조회가 401이면 `refresh_token`으로 한 번 갱신해 권한을 복구합니다(재로그인 불필요).

### 파일 자체 보호 (정적 URL 차단)

GitHub Pages는 정적 호스팅이라 `downloads/office/*.pdf`가 그대로 공개됩니다. 그래서

1. 운영진 문서 3종(협회 정의·입회 상담 Q&A·상담 매뉴얼 치트시트)을 Supabase Storage 비공개 버킷 `gkeb-files/office/`로 옮기고,
2. 저장소의 `downloads/office/` 폴더를 삭제했으며,
3. 비회원·`pending`이 버킷을 읽지 못하도록 `storage.objects` RLS를 적용했습니다.

```sql
-- docs/supabase-setup.sql 발췌
create policy "gkeb files read" on storage.objects
  for select using (
    bucket_id = 'gkeb-files'
    and (
      (name like 'office/%' and public.has_role(array['officer','admin']))
      or (name not like 'office/%' and public.has_role(array['member','officer','admin']))
    )
  );
```

- `js/auth.js`의 `docUrl()`이 로그인 토큰으로 `POST /storage/v1/object/sign/gkeb-files/office/<파일>`을 호출해 **5분짜리 서명 URL**을 받아 내려받습니다. 토큰이 없거나 권한이 낮으면 400/403으로 거부됩니다.
- `data/assets.json`의 운영진 문서에는 `storageBucket`·`storagePath`가 있고, `file` 키는 없습니다.

> 남은 노출: 문서 카드의 **썸네일(첫 페이지 미리보기 PNG)** 은 `downloads/thumbs/`에 남아 있어 URL을 아는 사람은 이미지 한 장을 볼 수 있습니다. 본문 PDF는 열리지 않습니다. 썸네일까지 감추려면 같은 방식으로 버킷으로 옮겨 서명 URL로 불러오면 됩니다.
