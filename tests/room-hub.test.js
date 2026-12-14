import {it,expect} from 'vitest';
import {friendStandings,turnStandingsView,activityNotice} from '../src/ui/room-hub.js';
import {relayRoomView,relayDeadline,countdownLabel,inviteLink} from '../src/ui/relay-room.js';
import {Engine} from '../src/game/engine.js';
import {MINISTRIES_DEF} from '../src/game/data.js';
const cabinet=Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars[0].id]));
const players=[{playerId:'alice',nationId:'NAU',displayName:'Rohit',cabinet,connected:true},{playerId:'bob',nationId:'EAR',displayName:'Aditi',cabinet,connected:true}];
const room={roomId:'FRIENDS',hostId:'alice',players,status:'WAITING',seed:123,difficulty:'Standard',cadence:'MANUAL'};
it('shows a selectable invite above the roster even when the host is alone',()=>{
 const view=relayRoomView({...room,players:[players[0]]},{playerId:'alice',status:'CONNECTED'});
 expect(view).toContain('readonly value="?room=FRIENDS"');
 expect(view.match(/data-act="copy-relay"/g)).toHaveLength(1);
 expect(view.indexOf('id="room-invite"')).toBeLessThan(view.indexOf('class="relay-roster"'));
 expect(inviteLink('ROOM-A','https://example.org/game/?room=OTHER&token=secret#private')).toBe('https://example.org/game/?room=ROOM-A');
});
it('ranks friends without including AI, handles ties, and shows movement and overall rank',()=>{
 const state={blocs:{NAU:{id:'NAU',name:'Americas Compact',power:100},EAR:{id:'EAR',name:'East Pacific Mandate',power:100},EUF:{id:'EUF',name:'Euro-Med Union',power:120}},powerHistory:{NAU:[90,100],EAR:[105,100]}};
 const ranked=friendStandings(room,state);expect(ranked).toHaveLength(2);expect(ranked.every(p=>p.rank===1&&p.worldRank===2)).toBe(true);
 expect(ranked.find(p=>p.name==='Rohit').delta).toBe(10);expect(ranked.find(p=>p.name==='Aditi').delta).toBe(-5);
 expect(turnStandingsView(room,state)).toContain('share the lead');
});
it('display names and renames never change the seeded simulation or replay hashes',()=>{
 const a=Engine.createMatch(123,players,'Standard','RELAY');
 const b=Engine.createMatch(123,players.map(p=>({...p,displayName:'Another name'})),'Standard','RELAY');
 expect(a.hash).toBe(b.hash);
 const submissions=Object.fromEntries(players.map(p=>[p.nationId,{crisisChoice:'B',orders:['pact','escort'],straitId:'malacca',rivalId:p.nationId==='NAU'?'EAR':'NAU',ult:false,stake:5,intent:'HONOUR',redPhone:null}]));
 expect(Engine.resolveMatch(a,submissions).hash).toBe(Engine.resolveMatch(b,submissions).hash);
});
it('escapes friend names in lobby and turn summaries and provides readable departure notices',()=>{
 const unsafe={...room,players:[{...players[0],displayName:'<img src=x>'},players[1]]};
 expect(relayRoomView(unsafe,{playerId:'alice',status:'CONNECTED'})).toContain('&lt;img src=x&gt;');
 expect(relayRoomView(unsafe,{playerId:'alice',status:'CONNECTED'})).not.toContain('<img src=x>');
 const state=Engine.createMatch(123,unsafe.players,'Standard','RELAY');expect(turnStandingsView(unsafe,state)).toContain('&lt;img src=x&gt;');
 expect(activityNotice({kind:'leave',name:'Rohit',sequence:3})).toContain('Rohit');
 expect(activityNotice({kind:'disconnect',name:'Aditi',sequence:1})).toContain('Aditi');
});

it('shows the host campaign settings in the waiting room',()=>{
 const view=relayRoomView({...room,maxTurns:45,scenarioId:'HORMUZ_SHOCK'},{playerId:'bob',status:'CONNECTED'});
 expect(view).toContain('45 TURNS');
 expect(view).toContain('Hormuz Energy Shock');
 expect(view).not.toContain('15 TURNS');
});

it('requires explicit readiness in new rooms and preserves existing rooms',()=>{
 const lobby=state=>relayRoomView(state,{playerId:'alice',status:'CONNECTED'});
 expect(lobby(room)).not.toContain('data-act="toggle-ready"');
 const staged={...room,requireReady:true,players:players.map(p=>({...p,ready:p.playerId==='alice'}))};
 expect(lobby(staged)).toContain('Waiting for Aditi to mark ready');
 expect(lobby(staged)).toMatch(/data-act="start-room"[^>]*disabled/);
 staged.players[1].ready=true;
 expect(lobby(staged)).not.toMatch(/data-act="start-room"[^>]*disabled/);
 staged.players[1].connected=false;
 expect(lobby(staged)).toMatch(/data-act="start-room"[^>]*disabled/);
});

it('uses the server cutoff across clock skew, expiry and untimed games',()=>{
 const timed={status:'ACTIVE',turnDeadlineMs:120500,serverNowMs:500};
 const clock=relayDeadline(timed,3000);
 expect(clock.endsAt).toBe(123000);
 expect(countdownLabel(clock.endsAt-3000)).toBe('02:00');
 expect(countdownLabel(1)).toBe('00:01');
 expect(countdownLabel(-1)).toBe('00:00');
 expect(countdownLabel(86400000)).toBe('24:00:00');
 expect(relayDeadline({...timed,turnDeadlineMs:0})).toBeNull();
 expect(relayDeadline({...timed,status:'COMPLETE'})).toBeNull();
});
