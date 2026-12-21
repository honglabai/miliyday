-- Changes future account removal only. Never delete or rename existing user data on deployment.
begin;
alter table public.posts drop constraint posts_user_id_fkey,
  add constraint posts_user_id_fkey foreign key(user_id) references public.profiles(id) on delete cascade;
alter table public.market_items drop constraint market_items_user_id_fkey,
  add constraint market_items_user_id_fkey foreign key(user_id) references public.profiles(id) on delete cascade;

-- An anonymized invite reward remains on the other person's ledger.
create function public.detach_invite_reference() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.point_transactions set reference_id=null
    where user_id<>old.id and reference_id=old.id and type in ('invite_reward','signup_bonus');
  return old;
end $$;
revoke all on function public.detach_invite_reference() from public,anon,authenticated;
create trigger detach_invite_reference before delete on public.profiles
  for each row execute function public.detach_invite_reference();
commit;
