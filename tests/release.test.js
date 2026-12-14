import {it,expect} from 'vitest';
import {Engine as E} from '../src/game/engine.js';
import {validateState,createStorage} from '../src/game/storage.js';
import {publicRecap} from '../src/ui/briefing.js';
const roster=['EAR','PRC','EUF','NAU'];
const match=(ids=roster.slice(0,2),opts={})=>E.createMatch(451,ids.map(nationId=>({nationId})),'Standard','RELAY',{simulation:2,...opts});
const plan=(id,extras)=>({orders:[],crisisChoice:'B',straitId:'suez',rivalId:id==='EAR'?'PRC':'EAR',ult:false,stake:5,intent:'HONOUR',...extras});
const turn=(s,a={},b={})=>E.resolveMatch(s,{EAR:plan('EAR',a),PRC:plan('PRC',b)});
const propose=()=>turn(match(),{treatyProposal:{type:'PASSAGE',straitId:'suez',duration:2,compensation:3,partnerId:'PRC'}});
const respond=(s,v)=>({treatyResponses:{[s.treatyOffers.find(o=>o.straitId).id]:v}});
it('rotates unique routes and replays identically from different join orders',()=>{
 for(let count=2;count<=4;count++){
  const ids=roster.slice(0,count),a=match(ids),b=match([...ids].reverse());
  expect(a.sharedRoutes).toEqual([...new Set(ids.map(id=>a.blocs[id].homeId))].sort());
  expect(a.hash).toBe(b.hash);
  const r=E.beginMatchTurn(turn(a));
  for(const id of ids)expect(E.viewFor(r,id).activeCrisisId).toBe(r.activeCrisisId);
  expect(r.hash).toBe(E.beginMatchTurn(turn(b)).hash);
 }
});
it('keeps the payer on a counter, starts coverage next turn and records a breach',()=>{
 let s=propose();
 s=turn(s,{},respond(s,'COUNTER_5'));
 expect(s.treatyOffers.find(o=>o.straitId)).toMatchObject({respondent:'EAR',compensation:5});
 s=turn(s,respond(s,'ACCEPT'));
 expect(s.treaties.find(t=>t.straitId)).toMatchObject({startTurn:4,expiresTurn:5,proposerId:'EAR',compensation:5});
 validateState(s);
 s=turn(s,{orders:['blockade']});
 expect(s.passageHistory.at(-1).result).toContain('EAR breached');
 expect(s.treaties.some(t=>t.straitId)).toBe(false);
});
it('expires unanswered offers immediately and prevents a second counter',()=>{
 const a=propose(),b=turn(a,{},respond(a,'COUNTER_5'));
 for(const s of [turn(a),turn(b,respond(b,'COUNTER_3'))]){
  expect(s.passageHistory.at(-1).result).toContain('Expired');
  expect(s.treatyOffers.some(t=>t.straitId)).toBe(false);
 }
});
it('finishes the optional canal campaign, recaps public information only',()=>{
 let s=match(roster,{scenarioId:'TWO_CANALS',maxTurns:45});
 expect(s.maxTurns).toBe(15);
 for(let i=1;i<=15;i++){
  s=turn(s);
  if([5,10].includes(i))s=E.resolveMatchVote(s,{PRC:{vote:'AYE'}});
 }
 s=E.advanceAfterResolution(s);
 expect(s.phase).toBe('DEBRIEF');expect(s.canals.relief).not.toBeNull();
 s.seatNames={PRC:'private-name'};
 const recap=publicRecap(s);
 expect(recap).toContain(s.blocs[s.victory.winnerId].name);
 expect(recap).not.toContain('private-name');
});
it('keeps a named copy when autosave advances and refuses overwrites',()=>{
 const m=new Map(),store=createStorage({storage:()=>({setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),get length(){return m.size},key:i=>[...m.keys()][i]})});
 const a=E.createInitialState(5,'EAR','Standard','SOLO');
 store.save(a);store.duplicate('First');store.duplicate('Fork','First');
 store.save(E.createInitialState(8,'EAR','Standard','SOLO'));
 expect(store.load('Fork').state.seed).toBe(5);
 expect(store.slots()).toHaveLength(2);
 expect(()=>store.duplicate('First')).toThrow();
});

it('matches each national cable preview to its actual roll',()=>{
 const s=match();
 const resolved=turn(s);
 for(const id of s.humanIds){
  expect(E.previewCable(s,id,'B').lastCableTwist).toBe(E.viewFor(resolved,id).lastCableTwist);
 }
});
it('can shorten the term and settle without charging an insolvent payer',()=>{
 const offered=propose(),countered=turn(offered,{},respond(offered,'TERM_1'));
 expect(countered.treatyOffers.find(o=>o.countered).duration).toBe(1);
 countered.blocs.EAR.stats.treasury=0;
 const resolved=turn(countered,respond(countered,'ACCEPT'));
 expect(resolved.passageHistory.at(-1).result).toContain('Insufficient treasury');
 expect(resolved.treaties.some(t=>t.straitId)).toBe(false);
});
it.each([30,45])('replays a %i turn v2 campaign after save restoration and all ballots',length=>{
 let a=match(roster,{maxTurns:length}), b=match([...roster].reverse(),{maxTurns:length});
 const summits=length===30?[6,12,18,24]:[9,18,27,36];
 for(let i=1;i<=length;i++){
  a=turn(a);b=turn(b);
  if(summits.includes(i)){
   const votes={EAR:{vote:'AYE'},EUF:{vote:'NAY'}};
   a=E.resolveMatchVote(a,votes);b=E.resolveMatchVote(b,votes);
  }
  if(i===14)b=validateState(b);
  expect(b.hash).toBe(a.hash);
 }
 expect(E.advanceAfterResolution(a).victory.winnerId).toBe(E.advanceAfterResolution(b).victory.winnerId);
},30000);
