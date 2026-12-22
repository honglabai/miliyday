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

-- Preserve established names. Only new/changed names are checked, never used as authority.
create or replace function public.guard_profile_nickname() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.nickname is not distinct from old.nickname then return new; end if;
  if lower(regexp_replace(new.nickname, '[[:space:]]+', '', 'g'))
      ~ '(관리자|운영자|admin|administrator|공식|official)' then
    raise exception 'Reserved nickname' using errcode='23514';
  end if;
  return new;
end $$;
revoke execute on function public.guard_profile_nickname() from public,anon,authenticated;
create trigger guard_profile_nickname before insert or update of nickname on public.profiles
  for each row execute function public.guard_profile_nickname();

-- Never initialize the public nickname with an OAuth account's real name.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,email,display_name,nickname)
    values(new.id,coalesce(new.email,''),null,null);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public,anon,authenticated;

-- ── 4. 관리자 판별 헬퍼 ────────────────────────────────────────────────
-- RLS 정책 안에서 profiles 를 다시 조회하면 재귀가 생길 수 있으므로
-- SECURITY DEFINER 함수로 감싼다.
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant  execute on function public.is_admin() to authenticated;

-- ── 5. 사용자가 자기 권한·잔액을 못 바꾸게 한다 ─────────────────────────
-- RLS 는 컬럼을 보호하지 못한다. 컬럼 단위 GRANT 로 막는다.
revoke update,delete on public.profiles from public,anon,authenticated;
grant  update (
  display_name, nickname, nickname_updated_at,
  branch, rank_level, enlist_date, avatar_url,
  marketing_agreed, marketing_agreed_at,
  user_type, relationship,
  privacy_policy_agreed, privacy_policy_agreed_at, terms_agreed
) on public.profiles to authenticated;
-- Replace existing nickname policies by name, leaving unrelated RLS policies intact.
do $$
declare rule record;
begin
  for rule in select tablename,policyname,cmd from pg_catalog.pg_policies
    where schemaname='public' and tablename in ('posts','feed_posts','feed_comments','notices')
      and (coalesce(qual,'')||coalesce(with_check,'')) like '%nickname%'
      and cmd in ('UPDATE','DELETE','INSERT')
  loop
    execute format('drop policy %I on public.%I',rule.policyname,rule.tablename);
    if rule.tablename='notices' then
      execute format('create policy %I on public.notices for %s to authenticated %s',
        rule.policyname,rule.cmd,case when rule.cmd='INSERT' then 'with check (public.is_admin())'
        else 'using (public.is_admin())' end);
    else
      execute format('create policy %I on public.%I for %s to authenticated using (user_id=auth.uid() or public.is_admin())',
                     rule.policyname,rule.tablename,rule.cmd);
    end if;
  end loop;
end $$;
commit;
