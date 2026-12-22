-- Run only inside run_points_security.sh's new PG cluster.
alter table public.feed_posts add column comments_count int default 0,add column caption text;
alter table public.posts add column category text, add column body text, add column title text,
  add column image_url text, add column comments_count int default 0;
create table public.comments(post_id uuid,user_id uuid);
create policy fixture_post_read on public.posts for select using(true);
create policy fixture_post_insert on public.posts for insert with check(true);
alter table public.feed_posts add column visibility text, add column likes int default 0, add column images text[];
alter table public.posts add column likes_count int default 0;
create table public.post_likes(user_id uuid,post_id uuid);
create table public.connection_requests(id uuid primary key default gen_random_uuid(),requester_id uuid,soldier_id uuid,status text,
  responded_at timestamptz,message text,created_at timestamptz default now(),unique(requester_id,soldier_id));
create table public.vacation_records(id uuid,user_id uuid,title text,start_date date,end_date date,type text,days int,memo text);
create table public.vacation_budgets(user_id uuid,regular int,reward int,consolation int,petition int,other int);
create table public.feed_comments(feed_post_id uuid, user_id uuid);
grant select on public.feed_comments,public.vacation_records to authenticated, anon;
create policy fixture_legacy on public.vacation_records for select using (true);
\ir ../migrations/20261221090000_connections.sql
\ir ../migrations/20261221091000_reactions.sql

insert into public.profiles(id,user_type) values
('00000000-0000-0000-0000-000000009001','soldier'),
('00000000-0000-0000-0000-000000009002','family');
insert into public.connection_requests(id,requester_id,soldier_id,status,responded_at) values ('00000000-0000-0000-0000-000000009003',
'00000000-0000-0000-0000-000000009002','00000000-0000-0000-0000-000000009001','pending',null);
insert into public.feed_posts(id,user_id,visibility,images)
select gen_random_uuid(),'00000000-0000-0000-0000-000000009001',vis,array[vis] from unnest(array['public','connections','private']) vis;
insert into public.feed_comments select id,user_id from public.feed_posts where visibility is not null;
insert into public.vacation_records values(gen_random_uuid(),'00000000-0000-0000-0000-000000009001',
'personal','2026-03-01','2026-03-02','regular',2,'secret');
create function public.check_feed(expected int) returns void language plpgsql as $$
begin
 if (select count(images) from public.visible_feed()) <> expected
    or (select count(*) from public.feed_comments) <> expected then raise exception 'incorrect visibility'; end if;
end $$;
set role anon;
select public.check_feed(1);
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000009002';
select public.check_feed(1);
do $$ begin
 if public.respond_connection('00000000-0000-0000-0000-000000009003',true) then raise exception 'wrong caller'; end if;
end $$;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000009001';
select public.check_feed(3);
do $$ begin
 if exists(select from public.visible_feed() where comments_count<>1) then raise exception 'comment counts'; end if;
 begin
   insert into public.posts(id,board_type,category,user_id) values(gen_random_uuid(),'military_board','공지사항',auth.uid());
   raise exception 'notice role';
 exception when insufficient_privilege then null; end;
end $$;
do $$ begin
 if not public.respond_connection('00000000-0000-0000-0000-000000009003',true) then raise exception 'accept'; end if;
end $$;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000009002';
select public.check_feed(2);
do $$ declare target uuid; shared jsonb; begin
 select id into target from public.feed_posts where visibility='connections';
 if public.set_reaction(target,true,true) <> 1 then raise exception 'like'; end if;
 if public.set_reaction(target,true,true) <> 1 then raise exception 'double like'; end if;
 if public.set_reaction(target,true,false) <> 0 then raise exception 'unlike'; end if;
 shared := public.shared_vacations('00000000-0000-0000-0000-000000009001');
 if jsonb_array_length(shared)<>1 or shared::text ~ '(secret|personal)' or exists(select from public.vacation_records)
 then raise exception 'vacation scope'; end if;
 if not public.disconnect_soldier() then raise exception 'disconnect'; end if;
 if not public.request_connection('00000000-0000-0000-0000-000000009001','연동 신청') then raise exception 'reconnect'; end if;
 if public.request_connection('00000000-0000-0000-0000-000000009001','중복 신청') then raise exception 'duplicate'; end if;
 begin
   perform public.shared_vacations('00000000-0000-0000-0000-000000009001');
   raise exception 'still linked';
 exception when insufficient_privilege then null; end;
end $$;
select public.check_feed(1);
reset role;
update public.connection_requests set status='pending';
set role authenticated;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000009001';
do $$ begin
 if not public.respond_connection('00000000-0000-0000-0000-000000009003',false) then raise exception 'reject'; end if;
end $$;
set request.jwt.claim.sub='00000000-0000-0000-0000-000000009002';
select public.check_feed(1);
reset role;

-- Recreate the original constraints of the two tables changed by account removal.
create table public.market_items(user_id uuid references public.profiles(id) on delete set null);
alter table public.invite_records drop constraint invite_records_inviter_id_fkey,
  add foreign key(inviter_id) references public.profiles(id) on delete cascade;
alter table public.point_transactions drop constraint point_transactions_user_id_fkey,
  add foreign key(user_id) references public.profiles(id) on delete cascade;
\ir ../migrations/20261221111000_account_lifecycle.sql
insert into public.profiles(id, invite_code) values
 ('00000000-0000-0000-0000-000000009004','OLDINVITER'),
 ('00000000-0000-0000-0000-000000009005','NEWINVITER');
insert into public.posts(id,user_id,image_url) values
 ('10000000-0000-0000-0000-000000009004','00000000-0000-0000-0000-000000009004','data:image/png,fixture');
insert into public.market_items values('00000000-0000-0000-0000-000000009004');
set role authenticated;
do $$ begin
 if public.redeem_invite_code('OLDINVITER')->>'ok' is distinct from 'true' then raise exception 'first bonus'; end if;
end $$;
reset role;
update public.point_transactions set reference_id='00000000-0000-0000-0000-000000009004'
 where user_id='00000000-0000-0000-0000-000000009002' and type='signup_bonus';
delete from public.profiles where id='00000000-0000-0000-0000-000000009004';
do $$ begin
 if exists(select from public.posts where id='10000000-0000-0000-0000-000000009004')
   or exists(select from public.market_items)
   or exists(select from public.invite_records where invitee_id='00000000-0000-0000-0000-000000009002')
   or exists(select from public.point_transactions where reference_id='00000000-0000-0000-0000-000000009004')
 then raise exception 'account cleanup'; end if;
end $$;
set role authenticated;
do $$ begin
 if public.redeem_invite_code('NEWINVITER')->>'reason' is distinct from 'already_redeemed'
    or (select points from public.profiles where id=auth.uid()) is distinct from 2000
 then raise exception 'retained one-time bonus'; end if;
end $$;
reset role;
