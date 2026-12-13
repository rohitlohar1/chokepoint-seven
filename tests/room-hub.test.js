import {it,expect} from 'vitest';
import {friendStandings,turnStandingsView,activityNotice} from '../src/ui/room-hub.js';
import {relayRoomView} from '../src/ui/relay-room.js';
import {Engine} from '../src/game/engine.js';
import {MINISTRIES_DEF} from '../src/game/data.js';
const cabinet=Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars[0].id]));
const players=[{playerId:'alice',nationId:'NAU',displayName:'Rohit',cabinet,connected:true},{playerId:'bob',nationId:'EAR',displayName:'Aditi',cabinet,connected:true}];
const room={roomId:'FRIENDS',hostId:'alice',players,status:'WAITING',seed:123,difficulty:'Standard',cadence:'MANUAL'};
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
