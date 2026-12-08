import { describe,it,expect,afterEach } from 'vitest';
import { Engine as E } from '../src/game/engine.js';
import { BLOCS_DEF, STRAITS_DEF, ORDER_MAP, exportRules, applyExternalData } from '../src/game/data.js';
import {validateState} from '../src/game/storage.js';
const rules=exportRules();afterEach(()=>applyExternalData(rules));
const plan=(s,id)=>({crisisChoice:'B',orders:['pact','escort'],straitId:s.blocs[id].homeId,rivalId:id==='EAR'?'PRC':'EAR',ult:true,stake:10,intent:'HONOUR',redPhone:null});
function match(seed,difficulty='Standard',ids=['PRC','EAR']) {
 let s=E.createMatch(seed,ids.map(nationId=>({nationId})),difficulty,'HOTSEAT');const hashes=[];
 for(let t=1;t<=15;t++){
  const before=structuredClone(s);const subs=Object.fromEntries(ids.map(id=>[id,plan(s,id)]));
  s=E.resolveMatch(s,subs);expect(before).not.toBe(s);validateState(s);hashes.push(s.hash);
  for(const b of Object.values(s.blocs))for(const n of Object.values(b.stats))expect(Number.isFinite(n)).toBe(true);
  if([5,10].includes(t)){s=E.resolveMatchVote(s,Object.fromEntries(ids.map(id=>[id,{vote:'AYE'}])));hashes.push(s.hash);}
 }
 expect(E.advanceAfterResolution(s).phase).toBe('DEBRIEF');return hashes;
}
describe('the engine imported by the browser',()=>{
 it('replays all 15 turns and summits exactly, independently of roster insertion order',()=>{
  expect(match(424242)).toEqual(match(424242,'Standard',['EAR','PRC']));
  expect(match(424242)).not.toEqual(match(999999));
 });
 it('finishes seeded games across every bloc and difficulty with valid saves',()=>{
  for(const b of BLOCS_DEF)for(const difficulty of ['Standard','Hardcore','Chaos']){
   let s=E.createInitialState(17000+BLOCS_DEF.indexOf(b),b.id,difficulty,'SOLO');
   for(let t=0;t<15;t++){
    s=E.resolveTurn(E.applyCableChoice(s,['A','B','C'][t%3]),plan(s,b.id));validateState(s);
    s=E.advanceAfterResolution(s);if(s.phase==='SUMMIT')s=E.confirmSummitVote(s,'AYE');
   }
   expect(s.phase).toBe('DEBRIEF');
  }
 });
 it('hashes future-affecting state, including RNG and grudges',()=>{
  const s=E.createInitialState(123,'PRC','Standard','SOLO');const hash=E.computeStateHash(s);
  s.rng++;expect(E.computeStateHash(s)).not.toBe(hash);s.rng--;s.blocs.EAR.grudges.PRC=30;expect(E.computeStateHash(s)).not.toBe(hash);
 });
 it('applies weather to exactly the reported lane before economy settlement',()=>{
  applyExternalData({...rules,blackSwans:[{id:'TEST',kind:'WEATHER',title:'TEST WEATHER',text:'Weather'}],aiConfig:{...rules.aiConfig,blackSwanChancePct:100}});
  const s=E.resolveTurn(E.applyCableChoice(E.createInitialState(123,'PRC','Standard','SOLO'),'B'),plan({blocs:{PRC:{homeId:'malacca'}}},'PRC'));
  const log=s.lastResolution.blackSwanLog;expect(log).toContain('loses');const loss=Number(log.match(/loses (\d+)/)[1]);let affected=0;
  for(const def of STRAITS_DEF){const st=s.straits[def.id];const raw=st.status==='blockaded'?Math.max(4,Math.trunc(st.baseTrade*.35)):st.status==='contested'?Math.trunc(st.baseTrade*.72):st.status==='escorted'?Math.trunc(st.baseTrade*1.15):st.baseTrade;
   if(log.includes(def.title+' loses')){expect(st.trade).toBe(Math.max(0,raw+s.marketShift-loss));affected++;}else expect(st.trade).toBe(Math.max(0,raw+s.marketShift));
  }expect(affected).toBe(1);
 });
 it('does not mutate a submitted state or include a second human in AI plans',()=>{
  const s=E.createMatch(4,[{nationId:'PRC'},{nationId:'EAR'}]);const old=JSON.stringify(s);
  E.resolveMatch(s,{PRC:plan(s,'PRC'),EAR:plan(s,'EAR')});expect(JSON.stringify(s)).toBe(old);expect(s.pendingAIPlans.EAR).toBeUndefined();expect(s.pendingAIPlans.PRC).toBeUndefined();
 });
 it('supports four chairs and deterministic fallback for missed deadlines',()=>{
  const ids=['NAU','EAR','PRC','EUF'];const s=E.createMatch(401,ids.map(nationId=>({nationId})));
  const a=E.resolveMatch(s,{PRC:plan(s,'PRC')});const b=E.resolveMatch(s,{PRC:plan(s,'PRC')});expect(a.hash).toBe(b.hash);expect(Object.keys(a.lastResolution.plans)).toHaveLength(12);
 });
});
describe('strategic AI with seeded variation',()=>{
 it('stabilizes weak governments and relieves its blocked home route',()=>{
  const s=E.createInitialState(23,'PRC','Hardcore','SOLO');s.blocs.EAR.stats.stability=15;
  expect(E.pickAIOrders(s,'EAR').orders).toContain('invest');
  s.blocs.EAR.stats.stability=70;s.straits.taiwan.status='blockaded';
  const p=E.pickAIOrders(s,'EAR');expect(p.orders).toContain('escort');expect(p.straitId).toBe('taiwan');
 });
 it('responds to enemies without targeting itself or spending beyond its budget',()=>{
  const s=E.createInitialState(4,'PRC','Hardcore','SOLO');s.blocs.EAR.grudges.PRC=80;s.straits.taiwan.status='open';
  const p=E.pickAIOrders(s,'EAR');expect(p.rivalId).toBe('PRC');expect(p.orders.some(o=>['sanction','proxy','blockade'].includes(o))).toBe(true);
  for(const b of BLOCS_DEF){s.blocs[b.id].stats.treasury=3;const q=E.pickAIOrders(s,b.id);expect(q.rivalId).not.toBe(b.id);expect(q.orders.reduce((sum,id)=>sum+ORDER_MAP[id].cost,0)).toBeLessThanOrEqual(3);}
 });
 it('varies plans and initial resources across seeds without nondeterministic game RNG',()=>{
  const plans=new Set(),resources=new Set();for(let seed=1;seed<=30;seed++){
   const s=E.createInitialState(seed,'PRC','Chaos','SOLO');resources.add(s.blocs.PRC.stats.treasury);plans.add(JSON.stringify(E.pickAIOrders(s,'EAR')));
  }expect(plans.size).toBeGreaterThan(3);expect(resources.size).toBeGreaterThan(3);
 });
});
it('charges action costs once and declines unfunded orders',()=>{
 let s=E.applyCableChoice(E.createInitialState(712,'PRC','Standard','SOLO'),'B');
 for(const id of Object.keys(s.pendingAIPlans))s.pendingAIPlans[id].orders=[];
 const idle=E.resolveTurn(s,{...plan(s,'PRC'),orders:[],ult:false});
 const sanction=E.resolveTurn(s,{...plan(s,'PRC'),orders:['sanction'],ult:false});
 expect(idle.blocs.PRC.stats.treasury-sanction.blocs.PRC.stats.treasury).toBe(E.orderCost(s,'PRC','sanction'));
 s.blocs.PRC.stats.treasury=0;const poor=E.resolveTurn(s,{...plan(s,'PRC'),orders:['sanction','blockade'],ult:false});expect(poor.lastPlans.PRC.orders).toEqual([]);
});
it('keeps each human cabinet and purge state independent',()=>{
 let s=E.createMatch(777,[{nationId:'PRC'},{nationId:'EAR'}]);s.playerMeta.PRC.compromised=['treasury'];s.playerMeta.EAR.compromised=['defense'];
 const r=E.resolveMatch(s,{PRC:{...plan(s,'PRC'),purge:true},EAR:plan(s,'EAR')});
 // A ministry may be compromised again by the current seeded roll; the other chair retains its own list.
 expect(E.viewFor(r,'EAR').compromised).toEqual(r.playerMeta.EAR.compromised);expect(r.playerMeta.EAR.compromised).toContain('defense');
 expect(r.playerMeta.PRC.compromised).not.toBe(r.playerMeta.EAR.compromised);
});
