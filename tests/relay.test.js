import {it,expect,vi} from 'vitest';
import {RelayClient} from '../src/net/relay.js';
function fixture() {
 const listeners={};let callbacks;
 const channel={on:vi.fn((event,filter,cb)=>{listeners.change=cb;return channel;}),subscribe:vi.fn(cb=>{callbacks=cb;return channel;})};
 const supabase={auth:{getSession:vi.fn(async()=>({data:{session:{access_token:'auth-token'}},error:null})),signInAnonymously:vi.fn()},channel:vi.fn(()=>channel),removeChannel:vi.fn(async()=>{})};
 const timers={pending:[],setTimeout:vi.fn((fn,ms)=>{const item={fn,ms};timers.pending.push(item);return item;}),clearTimeout:vi.fn(item=>{if(item)item.cancelled=true;})};
 let history=[],revision=1;const room={type:'ROOM_STATE',roomId:'TEST',players:[],status:'ACTIVE'};
 const fetcher=vi.fn(async(url,options)=>{const body=JSON.parse(options.body);return {ok:true,status:200,json:async()=>body.type==='JOIN_ROOM'?{type:'WELCOME',token:'seat-token',playerId:'p1',room,rules:{},revision,history:[...history],historyFrom:0}:{type:'SYNC',room,history:history.slice(body.since||0),historyFrom:body.since||0,revision}};});
 const onMessage=vi.fn(),onStatus=vi.fn(),onError=vi.fn();
 const c=new RelayClient({supabase,fetcher,timers,sessionId:()=> 'browser-session-001',onMessage,onStatus,onError});
 return {c,supabase,fetcher,timers,onMessage,onStatus,onError,listeners,subscribed:()=>callbacks('SUBSCRIBED'),add:entry=>{history.push(entry);revision++;},last:()=>JSON.parse(fetcher.mock.calls.at(-1)[1].body)};
}
async function connect(f){f.c.connect('https://relay.example',{roomId:'TEST',preferredNationId:'PRC'});await f.c.queue;}
it('calls the browser fetch implementation with its required global context',async()=>{
 const f=fixture();
 vi.stubGlobal('fetch',function(...args){expect(this).toBe(globalThis);return f.fetcher(...args);});
 const c=new RelayClient({supabase:f.supabase,timers:f.timers,onMessage:f.onMessage,onStatus:f.onStatus,onError:f.onError});
 try {
  c.connect('https://relay.example',{roomId:'TEST',preferredNationId:'PRC'});await c.queue;
  expect(c.ready).toBe(true);expect(f.fetcher).toHaveBeenCalledOnce();
 } finally {c.disconnect();vi.unstubAllGlobals();}
});
it('joins with verified auth, saves credentials and subscribes to safe revision notifications',async()=>{
 const f=fixture();await connect(f);expect(f.last()).toMatchObject({type:'JOIN_ROOM',roomId:'TEST',sessionId:'browser-session-001'});
 expect(f.fetcher.mock.calls[0][1].headers.Authorization).toBe('Bearer auth-token');expect(f.c.join.token).toBe('seat-token');expect(f.onStatus).toHaveBeenLastCalledWith('CONNECTED');
 expect(f.supabase.channel).toHaveBeenCalled();f.c.disconnect();expect(f.supabase.removeChannel).toHaveBeenCalled();
});
it('replays missed turns once and repairs the subscription gap without trusting notification payloads',async()=>{
 const f=fixture();await connect(f);f.add({turn:1,phase:'ORDERS',submissions:{}});f.subscribed();await f.c.queue;
 expect(f.onMessage.mock.calls.filter(([m])=>m.type==='TURN_READY')).toHaveLength(1);
 f.listeners.change({new:{revision:0,token:'forged',submissions:{}}});await f.c.queue;
 expect(f.onMessage.mock.calls.filter(([m])=>m.type==='TURN_READY')).toHaveLength(1);expect(f.c.join.token).toBe('seat-token');f.c.disconnect();
});
it('refreshes room history on heartbeat if realtime messages were lost',async()=>{
 const f=fixture();await connect(f);f.add({turn:1,phase:'ORDERS',submissions:{}});f.timers.pending.find(item=>item.ms===25000).fn();await f.c.queue;
 expect(f.last().type).toBe('HEARTBEAT');expect(f.c.historyLength).toBe(1);f.c.disconnect();
});
it('stops a replaced seat instead of retrying commands from the old tab',async()=>{
 const f=fixture();await connect(f);f.fetcher.mockResolvedValueOnce({ok:false,status:409,json:async()=>({message:'Another tab took this seat',code:'SEAT_REPLACED'})});await f.c.send({type:'START_GAME'});
 expect(f.c.stopped).toBe(true);expect(f.onError).toHaveBeenCalledWith('Another tab took this seat');expect(f.timers.pending.some(item=>item.ms===500)).toBe(false);
});
it('resyncs after an ambiguous failed submission instead of automatically resubmitting orders',async()=>{
 const f=fixture();await connect(f);f.fetcher.mockRejectedValueOnce(new Error('Connection lost'));await f.c.send({type:'SUBMIT_TURN',turn:1});expect(f.c.ready).toBe(false);
 f.add({turn:1,phase:'ORDERS',submissions:{}});f.timers.pending.find(item=>item.ms===500).fn();await f.c.queue;
 expect(f.last().type).toBe('SYNC_ROOM');expect(f.c.historyLength).toBe(1);expect(f.c.ready).toBe(true);f.c.disconnect();
});
it('ignores pending responses after leaving and rejects disconnected sends',async()=>{
 const f=fixture();expect(()=>f.c.send({type:'START_GAME'})).toThrow();await connect(f);
 let resolve;f.fetcher.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));f.c.sync();await Promise.resolve();await Promise.resolve();await Promise.resolve();
 f.c.disconnect();f.onMessage.mockClear();resolve({ok:true,json:async()=>({})});await f.c.queue;expect(f.onMessage).not.toHaveBeenCalled();
});
it('creates one anonymous session when needed and uses it for the join',async()=>{
 const f=fixture();f.supabase.auth.getSession.mockResolvedValueOnce({data:{session:null}});f.supabase.auth.signInAnonymously.mockResolvedValue({data:{session:{access_token:'auth-token'}},error:null});
 await connect(f);expect(f.supabase.auth.signInAnonymously).toHaveBeenCalledOnce();expect(f.c.ready).toBe(true);f.c.disconnect();
});

it('requests a full welcome after a failed initial reconnect with saved credentials',async()=>{
 const f=fixture();f.fetcher.mockRejectedValueOnce(new Error('Connection lost'));
 f.c.connect('https://relay.example',{roomId:'TEST',preferredNationId:'PRC',token:'saved-seat-token'});await f.c.queue;
 f.timers.pending.find(item=>item.ms===500).fn();await f.c.queue;
 expect(f.last().type).toBe('JOIN_ROOM');expect(f.onMessage).toHaveBeenCalledWith(expect.objectContaining({type:'WELCOME',rules:{}}));f.c.disconnect();
});
it('stops if deterministic replay fails instead of silently skipping a turn',async()=>{
 const f=fixture();await connect(f);f.onMessage.mockImplementation(message=>{if(message.type==='TURN_READY')throw new Error('Replay failed');});
 f.add({turn:1,phase:'ORDERS',submissions:{}});f.c.sync();await f.c.queue;
 expect(f.c.stopped).toBe(true);expect(f.onError).toHaveBeenCalledWith('Replay failed');
});
it('receives chat deltas once without replaying a game turn',async()=>{
 const f=fixture();await connect(f);
 const response={room:{type:'ROOM_STATE',players:[],status:'WAITING'},history:[],historyFrom:0,revision:2,chat:[{sequence:1,id:'message-id-00001',kind:'chat',text:'hello'}],chatCursor:1};
 f.fetcher.mockResolvedValueOnce({ok:true,status:200,json:async()=>response});f.c.sync();await f.c.queue;
 f.fetcher.mockResolvedValueOnce({ok:true,status:200,json:async()=>response});f.c.sync();await f.c.queue;
 expect(f.last().chatSince).toBe(1);expect(f.c.historyLength).toBe(0);
 expect(f.onMessage.mock.calls.filter(([m])=>m.type==='ROOM_CHAT')).toHaveLength(1);
 expect(f.onMessage.mock.calls.filter(([m])=>m.type==='TURN_READY')).toHaveLength(0);f.c.disconnect();
});
it('keeps gameplay connected when chat is rate limited or a name is taken',async()=>{
 const f=fixture();await connect(f);
 for(const status of [400,409,429]) {
  f.fetcher.mockResolvedValueOnce({ok:false,status,json:async()=>({message:'Please try a different name or pause'})});
  expect(await f.c.send({type:'RENAME_PLAYER',displayName:'Rohit'})).toBe(false);
  expect(f.c.ready).toBe(true);expect(f.c.stopped).toBe(false);
 }
 expect(f.timers.pending.some(item=>[500,60000].includes(item.ms))).toBe(false);f.c.disconnect();
});
it('announces a closing page once and removes its browser lifecycle listener',async()=>{
 let closePage;
 const add=vi.fn((event,callback)=>{if(event==='pagehide')closePage=callback;}),remove=vi.fn();
 vi.stubGlobal('addEventListener',add);vi.stubGlobal('removeEventListener',remove);
 const f=fixture();
 try {
  await connect(f);closePage();closePage();
  expect(f.fetcher.mock.calls.filter(([,options])=>JSON.parse(options.body).type==='LEAVE_ROOM')).toHaveLength(1);
  expect(f.fetcher.mock.calls.at(-1)[1].keepalive).toBe(true);
  f.c.disconnect();expect(remove).toHaveBeenCalledWith('pagehide',f.c.leaveOnPageHide);
 } finally {f.c.disconnect();vi.unstubAllGlobals();}
});

it('previews a room without claiming a seat or subscribing to changes',async()=>{
 const f=fixture();
 f.fetcher.mockResolvedValueOnce({ok:true,json:async()=>({roomId:'TEST',occupied:['EAR']})});
 const preview=await f.c.preview('https://relay.example','TEST');
 expect(preview.occupied).toEqual(['EAR']);
 expect(f.last()).toMatchObject({type:'PREVIEW_ROOM',roomId:'TEST',token:''});
 expect(f.fetcher).toHaveBeenCalledOnce();
 expect(f.supabase.channel).not.toHaveBeenCalled();
 expect(f.c.stopped).toBe(true);
});

it('does not retry a missing room or switch a guest to hosting',async()=>{
 const f=fixture();
 f.fetcher.mockResolvedValueOnce({ok:false,status:404,json:async()=>({message:'Room not found'})});
 f.c.connect('https://relay.example',{roomId:'TEST',intent:'JOIN'});
 await f.c.queue;
 expect(f.last().intent).toBe('JOIN');
 expect(f.onError).toHaveBeenCalledWith('Room not found');
 expect(f.c.stopped).toBe(true);
 expect(f.timers.pending).toHaveLength(0);
});
