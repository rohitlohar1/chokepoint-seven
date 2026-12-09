-- Private canonical state. Only the Go API's service role can read or write it.
create table public.relay_rooms (
 room_id text primary key check (room_id ~ '^[A-Z0-9-]{1,40}$'),
 revision bigint not null check (revision > 0),
 state jsonb not null check (octet_length(state::text) <= 2097152),
 deadline_at timestamptz,
 expires_at timestamptz not null default now() + interval '72 hours'
);
create index relay_rooms_due on public.relay_rooms(deadline_at) where deadline_at is not null;
create index relay_rooms_expiry on public.relay_rooms(expires_at);
-- Kept separate so heartbeats never read the full immutable content pack.
create table public.relay_rules (
 room_id text primary key references public.relay_rooms on delete cascade,
 rules jsonb not null check (octet_length(rules::text) <= 196608)
);
create table public.relay_members (
 room_id text not null references public.relay_rooms on delete cascade,
 user_id uuid not null references auth.users on delete cascade,
 primary key (room_id,user_id)
);
create index relay_members_user on public.relay_members(user_id);
-- Notifications contain a revision only, never tokens, orders or game state.
create table public.relay_updates (
 room_id text primary key references public.relay_rooms on delete cascade,
 revision bigint not null
);
create table public.relay_limits (
 bucket text primary key,
 hits integer not null,
 expires_at timestamptz not null
);
create index relay_limits_expiry on public.relay_limits(expires_at);
alter table public.relay_rooms enable row level security;
alter table public.relay_rules enable row level security;
alter table public.relay_members enable row level security;
alter table public.relay_updates enable row level security;
alter table public.relay_limits enable row level security;
revoke all on public.relay_rooms, public.relay_rules, public.relay_members, public.relay_updates, public.relay_limits from anon, authenticated;
grant all on public.relay_rooms, public.relay_rules, public.relay_members, public.relay_updates, public.relay_limits to service_role;
grant select on public.relay_members, public.relay_updates to authenticated;
create policy member_reads_own on public.relay_members for select to authenticated using (user_id = (select auth.uid()));
create policy room_member_updates on public.relay_updates for select to authenticated using (
 exists (select 1 from public.relay_members m where m.room_id = relay_updates.room_id and m.user_id = (select auth.uid()))
);

-- Atomic, shared budgets. The global lock also bounds the number of buckets
-- created by rotated IPs. A failed request consumes its budget intentionally.
create function public.relay_allow(p_kind text,p_key text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare n integer; maximum integer; period interval; k text;
begin
 if p_kind not in ('request','user','create') or length(p_key) > 128 then return false; end if;
 perform pg_advisory_xact_lock(84261001);
 if p_kind = 'request' then
  insert into public.relay_limits values ('global',1,now()+interval '1 minute')
   on conflict(bucket) do update set
    hits = case when relay_limits.expires_at <= now() then 1 else relay_limits.hits+1 end,
    expires_at = case when relay_limits.expires_at <= now() then now()+interval '1 minute' else relay_limits.expires_at end
   returning hits into n;
  if n > 6000 then return false; end if;
 end if;
 maximum := case when p_kind = 'create' then 6 else 120 end;
 period := case when p_kind = 'create' then interval '1 hour' else interval '1 minute' end;
 k := p_kind || ':' || p_key;
 if not exists(select 1 from public.relay_limits where bucket=k) then
  delete from public.relay_limits where expires_at <= now();
  if (select count(*) from public.relay_limits) >= 4096 then return false; end if;
 end if;
 insert into public.relay_limits values (k,1,now()+period)
  on conflict(bucket) do update set
   hits = case when relay_limits.expires_at <= now() then 1 else relay_limits.hits+1 end,
   expires_at = case when relay_limits.expires_at <= now() then now()+period else relay_limits.expires_at end
  returning hits into n;
 return n <= maximum;
end $$;

-- Compare-and-swap plus membership and notification are one transaction.
-- Retries on another Vercel instance cannot overwrite an accepted submission.
create function public.relay_commit(p_room text,p_revision bigint,p_state jsonb,p_creator text,p_notify boolean) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare current_revision bigint; next_revision bigint; cutoff timestamptz;
begin
 -- Only creation needs the shared capacity lock; ordinary rooms proceed independently.
 if p_revision=0 then perform pg_advisory_xact_lock(84261001); end if;
 perform pg_advisory_xact_lock(84261002,hashtext(p_room));
 if p_room !~ '^[A-Z0-9-]{1,40}$' or p_state->>'roomId' is distinct from p_room then raise exception 'Invalid room'; end if;
 delete from public.relay_rooms where room_id=p_room and expires_at<=now();
 select revision into current_revision from public.relay_rooms where room_id=p_room for update;
 if coalesce(current_revision,0) <> p_revision then return false; end if;
 if p_revision=0 then
  if (select count(*) from public.relay_rooms where expires_at>now()) >= 128 then raise exception 'Room capacity reached'; end if;
  if p_creator='' or not public.relay_allow('create',p_creator) then raise exception 'Room creation rate exceeded'; end if;
 end if;
 next_revision := p_revision+1;
 cutoff := nullif(p_state->>'deadline','0001-01-01T00:00:00Z')::timestamptz;
 insert into public.relay_rooms(room_id,revision,state,deadline_at,expires_at)
  values (p_room,next_revision,p_state-'rules',cutoff,now()+interval '72 hours')
  on conflict(room_id) do update set revision=excluded.revision,state=excluded.state,deadline_at=excluded.deadline_at,expires_at=excluded.expires_at;
 if p_revision=0 then
  insert into public.relay_rules values (p_room,p_state->'rules');
 end if;
 insert into public.relay_members(room_id,user_id)
  select p_room,(player->>'userId')::uuid from jsonb_array_elements(p_state->'players') as player
  on conflict do nothing;
 if p_notify then
  insert into public.relay_updates values (p_room,next_revision)
   on conflict(room_id) do update set revision=excluded.revision;
 end if;
 return true;
end $$;
create function public.relay_cleanup() returns void
language plpgsql security invoker set search_path = '' as $$
begin
 delete from public.relay_rooms where expires_at<=now();
 delete from public.relay_limits where expires_at<=now();

end $$;
revoke all on function public.relay_allow(text,text), public.relay_commit(text,bigint,jsonb,text,boolean), public.relay_cleanup() from public,anon,authenticated;
grant execute on function public.relay_allow(text,text), public.relay_commit(text,bigint,jsonb,text,boolean) to service_role;

-- Hosted scheduling (Supabase extensions). Enable pg_cron and pg_net first.
-- Only this safe notification table is included in Realtime.
alter publication supabase_realtime add table public.relay_updates;
select cron.schedule('chokepoint-cleanup','*/10 * * * *','select public.relay_cleanup()');
-- Add relay_api_url and relay_cron_secret to Vault before this job runs.
select cron.schedule('chokepoint-deadlines','* * * * *',$job$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='relay_api_url') || '/internal/sweep',
  headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
   (select decrypted_secret from vault.decrypted_secrets where name='relay_cron_secret')),
  body := '{}'::jsonb, timeout_milliseconds := 25000
 );
$job$);

-- Enable after the backend has its environment variables and passes /health.
select cron.alter_job((select jobid from cron.job where jobname='chokepoint-deadlines'), active := false);
