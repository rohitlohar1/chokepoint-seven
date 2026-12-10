import {beforeAll,beforeEach,afterAll,it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
let db;
const alice='11111111-1111-4111-8111-111111111111',bob='22222222-2222-4222-8222-222222222222';
const state=(room='TEST',user=alice)=>({roomId:room,rules:{engineVersion:'14.0.0'},players:[{userId:user,token:'private-seat-token'}],pending:{PRC:{orders:['escort']}},deadline:'0001-01-01T00:00:00Z'});
const commit=async(room,revision,value=state(room),creator='ip',notify=true)=>(await db.query('select public.relay_commit($1,$2,$3::jsonb,$4,$5) as saved',[room,revision,JSON.stringify(value),creator,notify])).rows[0].saved;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key,is_anonymous boolean default true,created_at timestamptz default now(),last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
  create publication supabase_realtime;
  create schema cron; create table cron.job(jobname text primary key,schedule text,command text,jobid bigint generated always as identity,active boolean default true);
  create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values ($1,$2,$3) returning 1::bigint$$;
  create function cron.alter_job(bigint,active boolean) returns void language sql as $$update cron.job set active=$2 where jobid=$1$$;
  create schema vault; create table vault.decrypted_secrets(name text,decrypted_secret text);
  insert into vault.decrypted_secrets values ('relay_api_url','https://relay.example'),('relay_cron_secret','private-cron-secret');
  create schema net; create table net.requests(url text,headers jsonb,body jsonb,timeout_milliseconds integer);
  create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$insert into net.requests values ($1,$2,$3,$4) returning 1::bigint$$;`);
 const migration=readFileSync(new URL('../supabase/migrations/20261209150751_chokepoint_relay.sql',import.meta.url),'utf8');
 await db.exec(migration);
},30000);
beforeEach(async()=>{
 await db.exec('reset role; truncate public.relay_rooms,public.relay_rules,public.relay_members,public.relay_updates,public.relay_limits,auth.users cascade;');
 await db.query('insert into auth.users(id) values ($1),($2)',[alice,bob]);
});
afterAll(async()=>db?.close());
it('commits canonical state, membership and notification atomically, rejecting stale revisions',async()=>{
 expect(await commit('TEST',0)).toBe(true);expect(await commit('TEST',0,state('TEST',bob))).toBe(false);
 expect((await db.query('select revision,state from public.relay_rooms')).rows[0].state.players[0].userId).toBe(alice);
 expect((await db.query('select * from public.relay_members')).rows).toEqual([{room_id:'TEST',user_id:alice}]);
 expect(await commit('TEST',1,{...state(),players:[...state().players,{userId:bob}]})).toBe(true);
 expect((await db.query('select revision from public.relay_updates')).rows[0].revision).toBe(2);
 expect((await db.query('select state from public.relay_rooms')).rows[0].state.rules).toBeUndefined();
 expect((await db.query('select rules from public.relay_rules')).rows[0].rules).toEqual({engineVersion:'14.0.0'});
 expect(await commit('TEST',1)).toBe(false);expect(await commit('TEST',2,state(),'ip',false)).toBe(true);
 expect((await db.query('select revision from public.relay_updates')).rows[0].revision).toBe(2);
});
it('allows members to see revisions while hiding other rooms, tokens and pending orders',async()=>{
 await commit('ALICE',0,state('ALICE',alice));await commit('BOB',0,state('BOB',bob));
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[alice]);await db.exec('set role authenticated');
 try {
  expect((await db.query('select * from public.relay_updates')).rows).toEqual([{room_id:'ALICE',revision:1}]);
  expect((await db.query('select * from public.relay_members')).rows).toEqual([{room_id:'ALICE',user_id:alice}]);
  await expect(db.query('select state from public.relay_rooms')).rejects.toThrow(/permission denied/);
  await expect(db.query('select rules from public.relay_rules')).rejects.toThrow(/permission denied/);
  await expect(commit('ATTACK',0)).rejects.toThrow(/permission denied/);
  await expect(db.exec('update public.relay_updates set revision=999')).rejects.toThrow(/permission denied/);
 }finally{await db.exec('reset role');}
});
it('persists names and bounded chat in private room JSON without exposing message text in notifications',async()=>{
 const value={...state(),messageSeq:1,messages:[{sequence:1,playerId:'p1',name:'Rohit',kind:'chat',text:'friends-only message'}],players:[{...state().players[0],displayName:'Rohit'}]};
 expect(await commit('TEST',0,value)).toBe(true);
 const saved=(await db.query('select state from public.relay_rooms')).rows[0].state;
 expect(saved.players[0].displayName).toBe('Rohit');expect(saved.messages[0].text).toBe('friends-only message');
 expect((await db.query('select * from public.relay_updates')).rows).toEqual([{room_id:'TEST',revision:1}]);
 expect(await commit('TEST',0,{...value,messages:[]})).toBe(false);
 expect((await db.query('select state from public.relay_rooms')).rows[0].state.messages).toHaveLength(1);
});
it('rejects unauthenticated state reads, notifications and rate-limit RPC calls',async()=>{
 await commit('TEST',0);await db.exec('set role anon');
 try {
  await expect(db.query('select * from public.relay_updates')).rejects.toThrow(/permission denied/);
  await expect(db.query('select * from public.relay_rooms')).rejects.toThrow(/permission denied/);
  await expect(db.query("select public.relay_allow('request','attacker')")).rejects.toThrow(/permission denied/);
 }finally{await db.exec('reset role');}
});
it('enforces shared IP and global budgets and renews expired budgets',async()=>{
 await db.query("select public.relay_allow('request','one-ip')");await db.exec("update public.relay_limits set hits=120 where bucket='request:one-ip'");
 expect((await db.query("select public.relay_allow('request','one-ip') as allowed")).rows[0].allowed).toBe(false);
 expect((await db.query("select public.relay_allow('request','another-ip') as allowed")).rows[0].allowed).toBe(true);
 await db.exec("update public.relay_limits set hits=6000 where bucket='global'");
 expect((await db.query("select public.relay_allow('request','fresh-ip') as allowed")).rows[0].allowed).toBe(false);
 await db.exec("update public.relay_limits set expires_at=now()-interval '1 second'");
 expect((await db.query("select public.relay_allow('request','one-ip') as allowed")).rows[0].allowed).toBe(true);
});
it('limits new rooms per IP and keeps capacity bounded',async()=>{
 for(let i=0;i<6;i++)expect(await commit(`ROOM-${i}`,0,state(`ROOM-${i}`))).toBe(true);
 await expect(commit('ROOM-7',0,state('ROOM-7'))).rejects.toThrow('Room creation rate exceeded');
 await db.exec(`insert into public.relay_rooms(room_id,revision,state) select 'FILL-'||n,1,jsonb_build_object('roomId','FILL-'||n) from generate_series(1,122) n`);
 await expect(commit('OVER-CAPACITY',0,state('OVER-CAPACITY'),'new-ip')).rejects.toThrow('Room capacity reached');
});
it('rolls back state and notification if membership cannot be saved',async()=>{
 await expect(commit('TEST',0,state('TEST','33333333-3333-4333-8333-333333333333'))).rejects.toThrow(/foreign key/);
 expect((await db.query('select * from public.relay_rooms')).rows).toHaveLength(0);
 expect((await db.query('select * from public.relay_updates')).rows).toHaveLength(0);
});
it('expires game rooms with cascading membership without deleting Auth identities',async()=>{
 await commit('OLD',0,state('OLD',alice));await commit('ACTIVE',0,state('ACTIVE',bob));
 await db.exec("update auth.users set created_at=now()-interval '40 days'; update public.relay_rooms set expires_at=now()-interval '1 second' where room_id='OLD'; select public.relay_cleanup();");
 expect((await db.query('select room_id from public.relay_updates')).rows).toEqual([{room_id:'ACTIVE'}]);
 expect((await db.query('select id from auth.users order by id')).rows).toEqual([{id:alice},{id:bob}]);
});

it('lets the server role read and commit private state without granting browser access',async()=>{
 await db.exec('set role service_role');
 try {
  expect(await commit('SERVER',0,state('SERVER'))).toBe(true);
  expect((await db.query('select state from public.relay_rooms')).rows[0].state.players[0].token).toBe('private-seat-token');
 }finally{await db.exec('reset role');}
});
it('configures recurring jobs and builds the scheduled HTTP request from Vault',async()=>{
 const jobs=(await db.query('select * from cron.job order by jobname')).rows;
 expect(jobs.find(j=>j.jobname==='chokepoint-deadlines').active).toBe(false);
 expect(jobs.map(j=>[j.jobname,j.schedule])).toEqual([['chokepoint-cleanup','*/10 * * * *'],['chokepoint-deadlines','* * * * *']]);
 await db.exec(jobs.find(j=>j.jobname==='chokepoint-deadlines').command);
 const request=(await db.query('select * from net.requests')).rows[0];
 expect(request).toEqual({url:'https://relay.example/internal/sweep',headers:{'Content-Type':'application/json',Authorization:'Bearer private-cron-secret'},body:{},timeout_milliseconds:25000});
});
