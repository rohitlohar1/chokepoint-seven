import {afterEach,expect,it} from 'vitest';
import {Engine as E} from '../src/game/engine.js';
import {exportRules,applyExternalData,validateExternalData,STRAITS_DEF,MINISTRIES_DEF} from '../src/game/data.js';
import {parseSave,validateState} from '../src/game/storage.js';
import defaults from '../public/chokepoint-data.json';
const original=exportRules();afterEach(()=>applyExternalData(original));
const idle=(s,redPhone=null)=>({orders:[],straitId:s.blocs[s.humanId].homeId,rivalId:'EAR',ult:false,stake:10,intent:'HONOUR',redPhone});
function quiet(s){s.pendingAIPlans=Object.fromEntries(Object.keys(s.blocs).filter(id=>id!==s.humanId).map(id=>[id,{orders:[],straitId:s.blocs[id].homeId,rivalId:s.humanId}]));return s;}
function next(s,choice='B'){s=E.resolveTurn(quiet(E.applyCableChoice(s,choice)),idle(s));s=E.advanceAfterResolution(s);return s.phase==='SUMMIT'?E.confirmSummitVote(s,'AYE'):s;}
function safeCabinet(rules){for(const m of rules.ministries)for(const c of m.chars){c.risk=0;c.passives=[];c.directiveEffects=[];c.modifiers={};}rules.aiConfig.blackSwanChancePct=0;rules.cableTwists=[];return rules;}
it('uses the public file as its bundled default and covers all six routes',()=>{
 expect(exportRules().crises).toEqual(defaults.crises);expect(original.crises).toHaveLength(46);expect(original.blackSwans).toHaveLength(16);
 expect(original.cableTwists).toHaveLength(8);expect(original.ministries.flatMap(m=>m.chars)).toHaveLength(24);
 for(const lane of STRAITS_DEF){expect(original.crises.filter(c=>c.straitId===lane.id&&!c.followUpOnly).length).toBeGreaterThanOrEqual(5);expect(original.crises.some(c=>c.straitId===lane.id&&c.followUpOnly)).toBe(true);}
 expect(JSON.stringify(original).length).toBeLessThan(128*1024);
});
it('follows a decision after its configured delay, including across a summit',()=>{
 const rules=safeCabinet(structuredClone(original));applyExternalData(rules);
 let s=E.createInitialState(123,'PRC','Standard','SOLO');
 const source=rules.crises.find(c=>c.straitId==='malacca'&&c.options[1].followUp);
 s.activeCrisisId=source.id;s.crisisHistory[0].id=source.id;
 s=next(s,'B');expect(s.pendingCrises[0].dueTurn).toBe(3);expect(s.activeCrisisId).not.toBe(source.options[1].followUp.crisisId);
 s=next(s,'A');expect(s.activeCrisisId).toBe(source.options[1].followUp.crisisId);expect(s.pendingCrises).toEqual([]);
 const history=[];for(let i=3;i<=15;i++){history.push(s.activeCrisisId);s=next(s,'B');if(s.phase!=='DEBRIEF')validateState(s);}
 expect(new Set(s.crisisHistory.map(c=>c.id)).size).toBe(15);expect(s.phase).toBe('DEBRIEF');
});
it('checks event conditions, independently weights candidates, and enforces cooldowns',()=>{
 const rules=safeCabinet(structuredClone(original));rules.aiConfig.blackSwanChancePct=100;
 rules.blackSwans=[{id:'ONLY',title:'Relief',text:'A measured release.',weight:1,cooldownTurns:2,conditions:{minTurn:2,requiredTags:['ALLY_GUARD']},effects:[{type:'TRADE',target:'malacca',delta:4},{type:'TENSION',delta:-2}]}];applyExternalData(rules);
 let s=E.createInitialState(213,'PRC','Standard','SOLO');s=next(s);expect(s.eventHistory).toEqual([]);
 s=next(s);expect(s.eventHistory).toEqual([{id:'ONLY',turn:2}]);expect(s.lastResolution.blackSwanLog).toContain('Malacca gains 4');
 s=next(s);s=next(s);expect(s.eventHistory).toHaveLength(1);s=next(s);expect(s.eventHistory.map(h=>h.turn)).toEqual([2,5]);
 const seen=new Set();rules.blackSwans.push({...rules.blackSwans[0],id:'OTHER',weight:10,conditions:{},cooldownTurns:0});rules.blackSwans[0].conditions={};rules.blackSwans[0].cooldownTurns=0;applyExternalData(rules);
 let heavy=0;for(let seed=1;seed<=70;seed++){const r=next(E.createInitialState(seed,'PRC','Standard','SOLO'));const id=r.eventHistory[0].id;seen.add(id);heavy+=id==='OTHER';}
 expect(seen.size).toBe(2);expect(heavy).toBeGreaterThan(50);
});
it('executes custom minister passives, directive effects, modifiers, and protected saves',async()=>{
 const rules=safeCabinet(structuredClone(original)),m=rules.ministries[0].chars[0];m.id='TR_CUSTOM';m.modifiers={costAll:-1,summitVoteBonus:3};m.passives=[{text:'Reserve released.',effects:[{type:'STATS',target:'SELF',deltas:{treasury:3}}],cooldownTurns:2}];m.directiveEffects=[{type:'STATS',target:'SELF',deltas:{intel:7}},{type:'REVEAL',count:3}];rules.synergies=[];applyExternalData(rules);
 let s=E.createInitialState(77,'PRC','Standard','SOLO');expect(s.cabinet.treasury).toBe('TR_CUSTOM');expect(E.orderCost(s,'PRC','invest')).toBe(3);expect(E.summitWeight(s,'PRC')).toBe(s.blocs.PRC.stats.influence+3);
 s=quiet(E.applyCableChoice(s,'B'));const baseline=E.resolveTurn(s,idle(s)),r=E.resolveTurn(s,idle(s,'treasury'));
 expect(r.blocs.PRC.stats.intel-baseline.blocs.PRC.stats.intel).toBe(7);expect(r.crackedRivals).toHaveLength(3);expect(r.lastResolution.ministryBriefs[0].act).toBe('Reserve released.');
 const save=JSON.stringify({version:13,state:r,rules:exportRules(),hash:E.computeStateHash(r)});
 applyExternalData(original);const restored=await parseSave(new Blob([save]));expect(restored.state.cabinet.treasury).toBe('TR_CUSTOM');expect(exportRules()).toEqual(original);
 applyExternalData(restored.rules);expect(next(restored.state.phase==='CABLE'?restored.state:E.advanceAfterResolution(restored.state))).toBeDefined();
});
it('wires consequence delays, rankings, probabilities, and configured effect sizes',()=>{
 const rules=safeCabinet(structuredClone(original));rules.causalRules.superpowerVengeance={minTurnDelay:1,topRankCutoff:12,treasuryDelta:-11,influenceDelta:-7};applyExternalData(rules);
 let s=next(E.createInitialState(62,'PRC','Standard','SOLO'),'B');s.decisionGraph=[{id:'N1',actorId:'PRC',tag:'BLAMED_RIVAL',targetId:'EAR',turn:1,label:'Past dispute',fired:false}];s=quiet(E.applyCableChoice(s,'B'));
 const hit=E.resolveTurn(s,idle(s));expect(hit.lastResolution.causalRipples.some(r=>r.to.includes('-11 TR, -7 INF'))).toBe(true);
 rules.causalRules.superpowerVengeance.minTurnDelay=3;applyExternalData(rules);const delayed=E.resolveTurn(s,idle(s));expect(delayed.blocs.PRC.stats.treasury-hit.blocs.PRC.stats.treasury).toBe(11);
 rules.causalRules.whistleblowerChancePct=100;rules.causalRules.whistleblowerCredDelta=-9;applyExternalData(rules);s.turn=3;s.decisionGraph=[{id:'N1',actorId:'PRC',tag:'SHADOW_OP',targetId:'EAR',turn:1,label:'Secret',fired:false}];expect(E.resolveTurn(s,idle(s)).lastResolution.causalRipples.some(r=>r.to.includes('-9 CRED'))).toBe(true);
});
it('makes AI configuration affect legal decisions while retaining reproducible choices',()=>{
 const base=structuredClone(original);base.aiConfig.wildGambitChancePct=0;base.aiConfig.decisionNoiseHardcore=0;applyExternalData(base);
 const s=E.createInitialState(12,'PRC','Hardcore','SOLO');s.blocs.EAR.stats.stability=70;s.straits.taiwan.status='blockaded';
 expect(E.pickAIOrders(structuredClone(s),'EAR').orders).toContain('escort');
 const noRelief=structuredClone(base);noRelief.aiConfig.homeReliefChancePct=0;applyExternalData(noRelief);expect(E.pickAIOrders(structuredClone(s),'EAR').orders).not.toContain('escort');
 const gambit=structuredClone(noRelief);gambit.aiConfig.wildGambitChancePct=100;gambit.aiConfig.gambits=[['proxy','espionage']];gambit.aiConfig.decisionNoiseHardcore=80;applyExternalData(gambit);
 const a=E.pickAIOrders(structuredClone(s),'EAR');expect(a).toEqual(E.pickAIOrders(structuredClone(s),'EAR'));expect(a).not.toEqual(E.pickAIOrders({...structuredClone(s),rng:s.rng+77},'EAR'));
});
it('rejects unsafe or ignored configuration before changing any rules',()=>{
 const invalid=[r=>r.aiConfig.imaginaryKnob=2,r=>r.causalRules.armsRaceHawkThreshold=0,r=>r.ministries[0].chars[0].directiveEffects=[{type:'EVAL',code:'alert(1)'}],r=>r.blackSwans[0].conditions={ignored:true},r=>r.crises[0].options[0].followUp={crisisId:'MISSING',delayTurns:2},r=>r.cableTwists[1].maxRoll=1,r=>r.blackSwans[0].effects=[{type:'STATS',target:'ALL',deltas:{ignored:5}}],r=>r.engineVersion='13.1.0',r=>r.ministries[0].chars[0].id='bad"onclick="evil'];
 for(const mutate of invalid){const bad=structuredClone(original);mutate(bad);expect(()=>applyExternalData(bad)).toThrow();expect(exportRules()).toEqual(original);}
 expect(()=>validateExternalData({...original,crises:original.crises.map(c=>({...c,conditions:{minTurn:2}}))})).toThrow('unconditional');
});
it('keeps different custom cabinets deterministic across relay replay and save restoration',async()=>{
 const cabinets=[Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars.at(-1).id])),Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars[0].id]))];
 const roster=[{nationId:'PRC',cabinet:cabinets[0]},{nationId:'EAR',cabinet:cabinets[1]}];
 function replay(){let s=E.createMatch(912,roster,'Chaos','HOTSEAT');for(let turn=1;turn<=15;turn++){
  s=E.resolveMatch(s,Object.fromEntries(roster.map(p=>[p.nationId,{...idle({...s,humanId:p.nationId}),'crisisChoice':turn%2?'B':'C',rivalId:p.nationId==='EAR'?'PRC':'EAR',orders:['invest','pact'],redPhone:turn%3===1?'intel':null}])));validateState(s);
  if([5,10].includes(turn))s=E.resolveMatchVote(s,{PRC:{vote:'AYE'},EAR:{vote:'NAY'}});
 }return s;}
 const a=replay();expect(replay().hash).toBe(a.hash);const saved=await parseSave(new Blob([JSON.stringify({version:13,state:a,rules:original,hash:E.computeStateHash(a)})]));expect(saved.state.hash).toBe(a.hash);
});
it('applies minister conditions and cooldowns, and records bilateral alliances',()=>{
 const rules=safeCabinet(structuredClone(original)),m=rules.ministries[0].chars[0];m.passives=[{text:'Scheduled reserve.',cooldownTurns:2,conditions:{minTreasury:0,turnParity:'ODD'},effects:[{type:'STATS',target:'SELF',deltas:{treasury:2}}]}];applyExternalData(rules);
 let s=E.createInitialState(31,'PRC','Standard','SOLO');s=next(s);expect(s.lastResolution.ministryBriefs[0].act).toBe('Scheduled reserve.');s=next(s);s=next(s);expect(s.lastResolution.ministryBriefs[0].act).toContain('Monitoring');s=next(s);s=next(s);expect(s.lastResolution.ministryBriefs[0].act).toBe('Scheduled reserve.');
 s=quiet(E.applyCableChoice(s,'B'));s=E.resolveTurn(s,{...idle(s),orders:['pact']});expect(s.blocs.PRC.pacts).toContain('EAR');expect(s.blocs.EAR.pacts).toContain('PRC');
});
