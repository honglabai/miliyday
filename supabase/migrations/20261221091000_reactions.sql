begin;
create table public.feed_likes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  feed_post_id uuid not null references public.feed_posts(id) on delete cascade,
  primary key (user_id,feed_post_id)
);
alter table public.feed_likes enable row level security;
create policy own_reactions on public.feed_likes for select to authenticated
  using (user_id=auth.uid() and exists (select 1 from public.feed_posts where id=feed_post_id));
grant select on public.feed_likes to authenticated;
revoke insert,update,delete on public.feed_likes, public.post_likes from public, anon, authenticated;
do $$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.post_likes'::regclass
    and contype in ('u','p') and pg_get_constraintdef(oid) in
      ('PRIMARY KEY (post_id, user_id)','PRIMARY KEY (user_id, post_id)','UNIQUE (post_id, user_id)','UNIQUE (user_id, post_id)')) then
    create unique index post_likes_once on public.post_likes(user_id,post_id);
  end if;
end $$;

-- Serialize changes on the parent row, retaining historical counts without inventing owners.
create function public.set_reaction(target uuid, feed boolean, desired boolean)
returns integer language plpgsql security definer set search_path='' as $$
declare caller uuid := auth.uid(); delta int := 0; total int;
begin
  if caller is null or desired is null or feed is null then raise insufficient_privilege; end if;
  if feed then
    perform 1 from public.feed_posts where id=target and
      (visibility='public' or user_id=caller or (visibility='connections' and public.is_linked(user_id))) for update;
    if not found then raise insufficient_privilege; end if;
    if desired then
      insert into public.feed_likes(user_id,feed_post_id) values(caller,target) on conflict do nothing;
      if found then delta := 1; end if;
    else
      delete from public.feed_likes where user_id=caller and feed_post_id=target;
      if found then delta := -1; end if;
    end if;
    update public.feed_posts set likes=greatest(0,likes+delta) where id=target returning likes into total;
  else
    perform 1 from public.posts where id=target and board_type in ('military_board','benefits') for update;
    if not found then raise insufficient_privilege; end if;
    if desired then
      insert into public.post_likes(user_id,post_id) values(caller,target) on conflict do nothing;
      if found then delta := 1; end if;
    else
      delete from public.post_likes where user_id=caller and post_id=target;
      if found then delta := -1; end if;
    end if;
    update public.posts set likes_count=greatest(0,likes_count+delta) where id=target returning likes_count into total;
  end if;
  return total;
end $$;
revoke all on function public.set_reaction(uuid,boolean,boolean) from public, anon;
grant execute on function public.set_reaction(uuid,boolean,boolean) to authenticated;
-- Keep counters server-owned, including when a reader comments on another person's post.
revoke update on public.posts, public.feed_posts from public, anon, authenticated;
grant update(title,body,category,image_url) on public.posts to authenticated;
grant update(caption,images,visibility) on public.feed_posts to authenticated;
alter table public.posts enable row level security;
create policy post_create on public.posts as restrictive for insert to authenticated
  with check (auth.uid()=user_id and (category is distinct from '공지사항' or public.is_admin())
    and coalesce(likes_count,0)=0 and coalesce(comments_count,0)=0);
create policy post_edit on public.posts as restrictive for update to authenticated
  using (user_id=auth.uid() or public.is_admin())
  with check ((user_id=auth.uid() and category is distinct from '공지사항') or public.is_admin());
create policy post_remove on public.posts as restrictive for delete to authenticated
  using (user_id=auth.uid() or public.is_admin());
create policy feed_initial_counts on public.feed_posts as restrictive for insert
  with check (likes=0 and comments_count=0);

create function public.sync_comment_total() returns trigger
language plpgsql security definer set search_path='' as $$
declare delta int := case when tg_op='INSERT' then 1 else -1 end;
begin
  if tg_table_name='feed_comments' then
    update public.feed_posts set comments_count=greatest(0,coalesce(comments_count,0)+delta)
      where id=case when tg_op='INSERT' then new.feed_post_id else old.feed_post_id end;
  else
    update public.posts set comments_count=greatest(0,coalesce(comments_count,0)+delta)
      where id=case when tg_op='INSERT' then new.post_id else old.post_id end;
  end if;
  return null;
end $$;
revoke all on function public.sync_comment_total() from public, anon, authenticated;
create trigger sync_feed_comment_total after insert or delete on public.feed_comments
  for each row execute function public.sync_comment_total();
create trigger sync_post_comment_total after insert or delete on public.comments
  for each row execute function public.sync_comment_total();
-- Keep like counts in sync for reactions removed by a profile cascade.
create function public.remove_profile_reactions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.posts p set likes_count=greatest(0,likes_count-1)
    from public.post_likes l where l.post_id=p.id and l.user_id=old.id and p.user_id is distinct from old.id;
  update public.feed_posts p set likes=greatest(0,likes-1)
    from public.feed_likes l where l.feed_post_id=p.id and l.user_id=old.id and p.user_id is distinct from old.id;
  return old;
end $$;
revoke all on function public.remove_profile_reactions() from public,anon,authenticated;
create trigger remove_profile_reactions before delete on public.profiles
  for each row execute function public.remove_profile_reactions();
commit;
