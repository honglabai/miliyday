begin;
-- ── 1. role 컬럼 ────────────────────────────────────────────────────────
alter table public.profiles
  add column if not exists role text not null default 'user';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('user', 'admin'));
  end if;
end $$;

-- 관리자 승격은 이 마이그레이션에서 하지 않는다.
-- 닉네임으로 대상을 고르면 아래 3번에서 그 닉네임을 정리하는 순간 기준이 사라지고,
-- 무엇보다 "표시 이름으로 권한을 정한다"는 원래 문제를 그대로 반복하게 된다.
-- 운영자 계정은 id 로 명시 승격한다. 환경마다 다르므로 supabase/README.md 참고.
--   update public.profiles set role = 'admin' where id = '<운영자 uuid>';

-- 기존 이름을 자동 변경하지 않는다.
do $$
begin
  if exists (select 1 from public.profiles where lower(replace(nickname,' ',''))
      ~ '(관리자|운영자|admin|administrator|공식|official)') then
    raise exception 'Review reserved names with their owners first';
  end if;
end $$;

-- ── 3. 예약 닉네임은 DB 에서 막는다 ─────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and conname = 'profiles_nickname_not_reserved'
  ) then
    alter table public.profiles
      add constraint profiles_nickname_not_reserved
      check (
        nickname is null
        or lower(replace(nickname, ' ', '')) !~ '(관리자|운영자|admin|administrator|공식|official)'
      );
  end if;
end $$;

-- ── 4. 관리자 판별 헬퍼 ────────────────────────────────────────────────
-- RLS 정책 안에서 profiles 를 다시 조회하면 재귀가 생길 수 있으므로
-- SECURITY DEFINER 함수로 감싼다.
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from profiles where id = auth.uid() and role = 'admin'
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated;

-- ── 5. 사용자가 자기 권한·잔액을 못 바꾸게 한다 ─────────────────────────
-- RLS 는 컬럼을 보호하지 못한다. 컬럼 단위 GRANT 로 막는다.
revoke update on public.profiles from anon, authenticated;
grant  update (
  display_name, nickname, nickname_updated_at,
  branch, rank_level, enlist_date, avatar_url,
  marketing_agreed, marketing_agreed_at,
  user_type, relationship,
  privacy_policy_agreed, privacy_policy_agreed_at, terms_agreed
) on public.profiles to authenticated;
commit;
