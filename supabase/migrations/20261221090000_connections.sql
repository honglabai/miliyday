-- Connection and visibility policies follow the roles migration.
begin;
revoke update(connected_soldier_id), insert(connected_soldier_id) on public.profiles from public, anon, authenticated;
alter table public.connection_requests enable row level security;
revoke update, delete on public.connection_requests from public, anon, authenticated;
create policy connection_parties on public.connection_requests as restrictive
  for select using (auth.uid() in (requester_id, soldier_id));
create policy connection_pending on public.connection_requests as restrictive for insert
  with check (requester_id = auth.uid() and soldier_id <> auth.uid() and status = 'pending'
              and responded_at is null);

-- A requester/soldier pair is unique. A new request after disconnect needs a fresh approval.
create function public.request_connection(soldier uuid, note text)
returns boolean language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid();
begin
  if caller is null or caller=soldier or not exists (
    select from public.profiles where id=soldier and user_type='soldier'
  ) then return false; end if;
  perform 1 from public.profiles where id=caller and connected_soldier_id is null
    and user_type in ('girlfriend','family','friend') for update;
  if not found then return false; end if;
  insert into public.connection_requests (requester_id,soldier_id,status,message)
    values(caller,soldier,'pending',nullif(btrim(note),''))
    on conflict(requester_id,soldier_id) do update
    set status='pending',message=excluded.message,responded_at=null,created_at=now()
    where public.connection_requests.status='rejected';
  return found;
end $$;
revoke all on function public.request_connection(uuid,text) from public,anon;
grant execute on function public.request_connection(uuid,text) to authenticated;

create function public.respond_connection(request_id uuid, accept boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); requester uuid;
begin
  if accept is null or not exists (select 1 from public.profiles where id=caller and user_type='soldier')
    then return false; end if;
  select requester_id into requester from public.connection_requests
    where id=request_id and soldier_id=caller and status='pending' for update;
  if not found or requester=caller then return false; end if;
  if accept then
    update public.profiles set connected_soldier_id=caller where id=requester
      and user_type in ('girlfriend','family','friend') and connected_soldier_id is null;
    if not found then return false; end if;
  end if;
  update public.connection_requests set status=case when accept then 'accepted' else 'rejected' end,
    responded_at=now() where id=request_id;
  if not found then raise exception 'Connection state changed'; end if;
  return true;
end $$;

create function public.disconnect_soldier()
returns boolean language plpgsql security definer set search_path = '' as $$
declare caller uuid := auth.uid(); soldier uuid;
begin
  select connected_soldier_id into soldier from public.profiles where id=caller for update;
  if soldier is null then return false; end if;
  update public.profiles set connected_soldier_id=null where id=caller;
  update public.connection_requests set status='rejected', responded_at=now()
    where requester_id=caller and soldier_id=soldier and status='accepted';
  return true;
end $$;

-- Both the accepted request and the current profile link are required.
create function public.is_linked(other_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.connection_requests r
      on r.requester_id=p.id and r.soldier_id=p.connected_soldier_id
    where r.status='accepted' and
      ((p.id=auth.uid() and r.soldier_id=other_id) or (r.soldier_id=auth.uid() and p.id=other_id))
  )
$$;
alter table public.vacation_records enable row level security;
alter table public.vacation_budgets enable row level security;
create policy own_vacations on public.vacation_records as restrictive
  using (user_id=auth.uid()) with check (user_id=auth.uid() and end_date>=start_date and days=end_date-start_date+1);
create policy own_budgets on public.vacation_budgets as restrictive
  using (user_id=auth.uid()) with check (user_id=auth.uid());

create function public.shared_vacations(soldier uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_linked(soldier) or not exists(select 1 from public.profiles
      where id=auth.uid() and connected_soldier_id=soldier) then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'start_date',start_date,'end_date',end_date,
           'type',type,'days',days,'title','휴가') order by start_date),'[]'::jsonb)
          from public.vacation_records where user_id=soldier);
end $$;
create function public.shared_budget(soldier uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_linked(soldier) or not exists(select 1 from public.profiles
      where id=auth.uid() and connected_soldier_id=soldier) then raise insufficient_privilege; end if;
  return (select jsonb_build_object('regular',regular,'reward',reward,'consolation',consolation,
           'petition',petition,'other',other) from public.vacation_budgets where user_id=soldier);
end $$;
revoke all on function public.respond_connection(uuid,boolean), public.disconnect_soldier(),
  public.shared_vacations(uuid), public.shared_budget(uuid), public.is_linked(uuid) from public, anon;
grant execute on function public.respond_connection(uuid,boolean), public.disconnect_soldier(),
  public.shared_vacations(uuid), public.shared_budget(uuid), public.is_linked(uuid) to authenticated;
grant execute on function public.is_linked(uuid) to anon;

alter table public.feed_posts enable row level security;
alter table public.feed_comments enable row level security;
create policy feed_view on public.feed_posts as restrictive for select using (
  user_id=auth.uid() or visibility='public' or (visibility='connections' and public.is_linked(user_id)));
create policy feed_read on public.feed_posts for select to authenticated, anon using (true);
create policy feed_create on public.feed_posts as restrictive for insert with check
  (user_id=auth.uid() and visibility in ('connections','public','private'));
create policy feed_edit on public.feed_posts as restrictive for update using (user_id=auth.uid())
  with check (user_id=auth.uid() and visibility in ('connections','public','private'));
create policy feed_remove on public.feed_posts as restrictive for delete to authenticated
  using (user_id=auth.uid() or public.is_admin());
create policy feed_comment_parent on public.feed_comments as restrictive
  using (exists (select 1 from public.feed_posts where id=feed_post_id))
  with check (user_id=auth.uid() and exists (select 1 from public.feed_posts where id=feed_post_id));
create policy feed_comment_read on public.feed_comments for select to authenticated, anon using (true);
-- A missing migration must produce a read error instead of displaying an unfiltered legacy list.
create function public.visible_feed() returns setof public.feed_posts language sql stable security invoker
  set search_path='' as $$ select * from public.feed_posts $$;
revoke all on function public.visible_feed() from public;
grant execute on function public.visible_feed() to anon, authenticated;
commit;
