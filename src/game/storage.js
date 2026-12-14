import { Engine } from './engine.js';
import {
  BLOCS_DEF, BLOC_MAP, STRAITS_DEF, STRAIT_MAP, MINISTRIES_DEF, MINISTER_MAP,
  BLACK_SWANS, CRISIS_DECK, PORT_MAP, CARGO_MAP, COVERAGE_MAP, PORT_UPGRADE_MAP,
  TREATY_TYPE_MAP, SECONDARY_OBJECTIVE_MAP,
  DOCTRINE_MAP, DOCTRINE_BRANCH_MAP, CONGRESS_RESOLUTION_MAP,
  INDEPENDENT_PORTS_DEF, MEGAPROJECT_MAP, SPECIALIST_MAP,
  CAMPAIGN_PRESET_MAP, SCENARIO_MAP, TECH_MAP, COMMODITY_MAP,
  TASKFORCE_MISSION_MAP, WORLD_SHOCK_MAP, COVERT_OP_MAP, LEGACY_TYPE_MAP, GEO_PROJECTS_DEF,
  exportRules, validateExternalData, applyExternalData
} from './data.js';

export const MAX_SAVE_BYTES = 2 * 1024 * 1024;
export const SAVE_VERSION = 14;
export function validateState(input, crisisIds = CRISIS_DECK.map(c=>c.id), ministries=MINISTRIES_DEF, eventIds=BLACK_SWANS.map(e=>e.id)) {
  const bad=()=>{throw new Error('Save is incomplete or incompatible with this version');};
  if(!input||typeof input!=='object'||Array.isArray(input))bad();
  let nodes=0;
  const scan=(v,key="")=>{
    if(++nodes>100000)bad();
    if(typeof v==='string'&&(v.length>4000||/</.test(v)))throw new Error('Save contains unsafe text');
    if(typeof v==='string'&&['color','c','tagCol','tc'].includes(key)&&!/^#[0-9a-f]{6}$/i.test(v))bad();
    if(typeof v==='number'&&!Number.isFinite(v))bad();
    if(v&&typeof v==='object')for(const [k,x]of Object.entries(v)){
      if(['__proto__','prototype','constructor'].includes(k))bad();scan(x,k);
    }
  };scan(input);
  const s=structuredClone(input), integer=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
  const maxT=s.maxTurns;
  if(!CAMPAIGN_PRESET_MAP[maxT]||!integer(s.seed,1,Number.MAX_SAFE_INTEGER)||!integer(s.rng,0,4294967295)||!integer(s.turn,1,maxT)||!['CABLE','TABLE','RESOLUTION','SUMMIT','DEBRIEF'].includes(s.phase)||!['SOLO','HOTSEAT','RELAY'].includes(s.mode)||!['Standard','Hardcore','Chaos'].includes(s.difficulty)||!BLOC_MAP[s.humanId]||!integer(s.tension,0,100)||!integer(s.prevTension,0,100))bad();
  const idsOK=(ids,set)=>Array.isArray(ids)&&Array.isArray(set)&&ids.length===set.length&&new Set(ids).size===ids.length&&ids.every(id=>set.includes(id));
  if(s.seating&&!idsOK(s.seating,s.humanIds))bad();
  if(s.simulation!==undefined&&s.simulation!==2)bad();
  if(s.sharedSeats&&(!idsOK(s.sharedSeats,s.humanIds)||!idsOK(s.sharedRoutes,[...new Set(s.sharedSeats.map(id=>BLOC_MAP[id]?.homeId))])))bad();
  if(s.canals&&(s.scenarioId!=='TWO_CANALS'||maxT!==15||!integer(s.canals.peak,0,60)||!integer(s.canals.restored,0,6)||![true,false,null].includes(s.canals.relief)))bad();
  if(!s.blocs||Object.keys(s.blocs).length!==BLOCS_DEF.length||!s.straits||Object.keys(s.straits).length!==STRAITS_DEF.length)bad();
  for(const def of BLOCS_DEF) {
    const b=s.blocs[def.id];if(!b||b.id!==def.id||!b.stats||!integer(b.power,0,10000)||!Array.isArray(b.pacts)||b.pacts.some(id=>!BLOC_MAP[id])||!b.grudges||Object.entries(b.grudges).some(([id,n])=>!BLOC_MAP[id]||!integer(n,0,100000)))bad();
    for(const k of ['treasury','military','stability','influence','intel','cred'])if(!integer(b.stats[k],0,140))bad();
    // Presentation and geography always come from trusted application definitions.
    s.blocs[def.id]={...def,stats:b.stats,isHuman:Boolean(b.isHuman),power:b.power,pacts:b.pacts,grudges:b.grudges};
    if(!Array.isArray(s.powerHistory?.[def.id])||s.powerHistory[def.id].length<1||s.powerHistory[def.id].length>maxT+1||s.powerHistory[def.id].some(n=>!integer(n,0,10000)))bad();
  }
  for(const def of STRAITS_DEF) {
    const st=s.straits[def.id];if(!st||!['open','escorted','contested','blockaded'].includes(st.status)||!integer(st.trade,0,1000)||!integer(st.prevTrade,0,1000))bad();
    s.straits[def.id]={...def,baseTrade:integer(st.baseTrade,1,100)?st.baseTrade:def.baseTrade,status:st.status,trade:st.trade,prevTrade:st.prevTrade};
  }
  const cabinetOK=c=>c&&Object.keys(c).length===4&&ministries.every(m=>m.chars.some(ch=>ch.id===c[m.id]));
  if(!cabinetOK(s.cabinet)||!Array.isArray(s.compromised)||s.compromised.some(id=>!MINISTRIES_DEF.some(m=>m.id===id))||!integer(s.redPhoneCd,0,3)||!Array.isArray(s.crackedRivals)||s.crackedRivals.some(id=>!BLOC_MAP[id]))bad();
  if(!Array.isArray(s.crisisOrder)||s.crisisOrder.length<15||s.crisisOrder.some(id=>!crisisIds.includes(id))||!crisisIds.includes(s.activeCrisisId))bad();
  if(!Array.isArray(s.crisisHistory)||s.crisisHistory.length!==s.turn||(maxT===15&&new Set(s.crisisHistory.map(h=>h?.id)).size!==s.turn)||s.crisisHistory.some((h,i)=>!h||!crisisIds.includes(h.id)||h.turn!==i+1)||s.crisisHistory.at(-1).id!==s.activeCrisisId)bad();
  if(!Array.isArray(s.pendingCrises)||s.pendingCrises.length>100||s.pendingCrises.some(q=>!q||!crisisIds.includes(q.crisisId)||!integer(q.dueTurn,2,maxT+10))||new Set(s.pendingCrises.map(q=>q.crisisId)).size!==s.pendingCrises.length)bad();
  if(!Array.isArray(s.eventHistory)||s.eventHistory.length>maxT||s.eventHistory.some((e,i)=>!e||!eventIds.includes(e.id)||!integer(e.turn,1,s.turn)||i>0&&e.turn<=s.eventHistory[i-1].turn))bad();
  if(!s.abilityLastTurns||typeof s.abilityLastTurns!=='object'||Array.isArray(s.abilityLastTurns)||Object.keys(s.abilityLastTurns).length>64)bad();
  for(const [key,turn]of Object.entries(s.abilityLastTurns)){
    const [actor,id,index,...rest]=key.split(':'), minister=ministries.flatMap(m=>m.chars).find(c=>c.id===id);
    if(rest.length||!BLOC_MAP[actor]||!minister||!/^\d$/.test(index)||!minister.passives[Number(index)]||!integer(turn,1,s.turn))bad();
  }
  for(const k of ['decisionGraph','consequenceHistory','charters','turnCaptions'])if(!Array.isArray(s[k])||s[k].length>500)bad();
  if(s.decisionGraph.some(n=>!n||!integer(n.turn,1,maxT)||typeof n.label!=='string'||typeof n.tag!=='string'||typeof n.fired!=='boolean'||!BLOC_MAP[n.actorId])||s.consequenceHistory.some(n=>!n||typeof n.from!=='string'||typeof n.to!=='string'))bad();
  if(s.charters.some(id=>!['FREE_PASSAGE','COVERT_RESTRAINT','STRATEGIC_RESERVES','INFRASTRUCTURE_ACCORD'].includes(id)))bad();
  if(!Array.isArray(s.straitHistory)||s.straitHistory.length!==6||s.straitHistory.some(h=>!Array.isArray(h)||h.length<1||h.length>maxT+1||h.some(c=>!['o','e','c','b'].includes(c))))bad();
  if(!s.pendingAIPlans||typeof s.pendingAIPlans!=='object')bad();
  const plansOK=plans=>Object.entries(plans).every(([id,p])=>BLOC_MAP[id]&&p&&Array.isArray(p.orders)&&p.orders.length<=2&&p.orders.every(o=>['invest','pact','escort','sanction','mobilize','blockade','proxy','espionage'].includes(o))&&STRAIT_MAP[p.straitId]&&BLOC_MAP[p.rivalId]);
  if(!plansOK(s.pendingAIPlans)||s.lastPlans&&!plansOK(s.lastPlans))bad();
  const text=v=>typeof v==='string', color=v=>text(v)&&/^#[0-9a-f]{6}$/i.test(v);
  const arrayOf=(a,test,max=500)=>Array.isArray(a)&&a.length<=max&&a.every(test);
  const ripple=r=>r&&text(r.from)&&text(r.to)&&color(r.color);
  const bluff=r=>r===null||r&&typeof r.ok==='boolean'&&text(r.title)&&text(r.detail);
  const aftermathItem=a=>a&&text(a.category)&&text(a.label)&&text(a.deltaText)&&text(a.reason)&&['positive','negative','neutral'].includes(a.tone);
  if(!arrayOf(s.contracts,c=>c&&text(c.id)&&BLOC_MAP[c.ownerId]&&PORT_MAP[c.originId]&&PORT_MAP[c.destId]&&c.originId!==c.destId&&CARGO_MAP[c.cargoId]&&[2,3,4].includes(c.duration)&&integer(c.turnsLeft,1,4)&&COVERAGE_MAP[c.coverage]&&Array.isArray(c.lanes)&&c.lanes.length>=1&&c.lanes.length<=6&&c.lanes.every(l=>STRAIT_MAP[l])&&integer(c.startTurn,1,maxT),60)||!integer(s.nextContractSeq,1,10000))bad();
  if(!s.ports||typeof s.ports!=='object'||!s.blocMeta||typeof s.blocMeta!=='object'||!s.aiStates||typeof s.aiStates!=='object'||!s.victory||typeof s.victory!=='object')bad();
  for(const def of BLOCS_DEF) {
    const pt=s.ports[def.id], bm=s.blocMeta[def.id], ai=s.aiStates[def.id], vh=s.victory.holds?.[def.id];
    if(!pt||!PORT_MAP[pt.portId]||!Array.isArray(pt.upgrades)||pt.upgrades.length>3||new Set(pt.upgrades).size!==pt.upgrades.length||pt.upgrades.some(u=>!PORT_UPGRADE_MAP[u]))bad();
    if(pt.project!==null&&(!pt.project||!PORT_UPGRADE_MAP[pt.project.upgradeId]||!integer(pt.project.turnsLeft,1,5)||!integer(pt.project.totalTurns,1,5)))bad();
    if(!bm||!integer(bm.reliability,0,100)||!integer(bm.cumulativeRouteProfit,0,20000)||!integer(bm.completedProtectedContracts,0,200)||!integer(bm.treatyHonouredTurns,0,500)||!integer(bm.lastBreachTurn,0,maxT)||!integer(bm.homeSafeStreak,0,maxT+5)||!integer(bm.escortTurns,0,maxT+5)||!SECONDARY_OBJECTIVE_MAP[bm.secondaryObjectiveId]||typeof bm.secondaryDone!=='boolean')bad();
    if(!ai||!['TRADE_EMPIRE','DIPLO_COALITION','MARITIME_SECURITY','OPPORTUNIST_RAID'].includes(ai.goal)||!integer(ai.goalSince,1,maxT)||!integer(ai.reserveBudget,0,140))bad();
    if(!vh||(vh.track!==null&&!['TRADE','DIPLOMACY','SECURITY','INFLUENCE'].includes(vh.track))||!integer(vh.count,0,5))bad();
  }
  if(!arrayOf(s.treaties,t=>t&&text(t.id)&&TREATY_TYPE_MAP[t.type]&&BLOC_MAP[t.proposerId]&&BLOC_MAP[t.partnerId]&&t.proposerId!==t.partnerId&&integer(t.compensation,0,20)&&integer(t.startTurn,1,maxT)&&integer(t.expiresTurn,2,maxT+10)&&t.status==='ACTIVE',80))bad();
  if(s.passageHistory&&!arrayOf(s.passageHistory,e=>e&&text(e.id)&&text(e.result)&&integer(e.turn,1,maxT)&&BLOC_MAP[e.from]&&BLOC_MAP[e.to]&&STRAIT_MAP[e.route]&&integer(e.duration,1,3)&&[0,3,5].includes(e.price),800))bad();
  if(!arrayOf(s.treatyOffers,o=>o&&/^OF\d{1,6}$/.test(o.id)&&(!o.straitId||(STRAIT_MAP[o.straitId]&&integer(o.duration,1,3)&&(!o.respondent||o.respondent===o.proposerId)))&&TREATY_TYPE_MAP[o.type]&&BLOC_MAP[o.proposerId]&&BLOC_MAP[o.partnerId]&&o.proposerId!==o.partnerId&&integer(o.compensation,0,20)&&integer(o.createdTurn,1,maxT),40)||!integer(s.nextTreatySeq,1,10000))bad();
  if((s.victory.winnerId!==null&&!BLOC_MAP[s.victory.winnerId])||(s.victory.winTrack!==null&&!['TRADE','DIPLOMACY','SECURITY','INFLUENCE','POWER'].includes(s.victory.winTrack))||!text(s.victory.winReason))bad();
  if(!s.doctrines||typeof s.doctrines!=='object'||!s.softPower||typeof s.softPower!=='object'||!s.resilience||typeof s.resilience!=='object'||!s.authorities||typeof s.authorities!=='object'||!s.congress||typeof s.congress!=='object'||!s.specialists||typeof s.specialists!=='object')bad();
  for(const def of BLOCS_DEF) {
    const doc=s.doctrines[def.id], sp=s.softPower[def.id], res=s.resilience[def.id], spec=s.specialists[def.id];
    if(!doc||(doc.id!==null&&!DOCTRINE_MAP[doc.id])||(doc.branchId!==null&&DOCTRINE_BRANCH_MAP[doc.branchId]?.doctrineId!==doc.id)||!integer(doc.adoptedTurn,0,maxT))bad();
    if(!integer(sp,0,100)||!integer(res,0,100))bad();
    if(!spec||!integer(spec.cooldown,0,5)||(spec.active!==null&&(!spec.active||!SPECIALIST_MAP[spec.active.id]||!integer(spec.active.xp,0,60)||!integer(spec.active.recruitedTurn,1,maxT))))bad();
  }
  for(const aDef of INDEPENDENT_PORTS_DEF) {
    const auth=s.authorities[aDef.id];
    if(!auth||!auth.standing||!auth.distrust||(auth.alignedId!==null&&!BLOC_MAP[auth.alignedId]))bad();
    for(const def of BLOCS_DEF)if(!integer(auth.standing[def.id],0,100)||!integer(auth.distrust[def.id],0,100))bad();
  }
  if(!integer(s.congress.nextSeq,1,10000)||!arrayOf(s.congress.activeResolutions,r=>r&&text(r.id)&&CONGRESS_RESOLUTION_MAP[r.type]&&BLOC_MAP[r.proposerId]&&integer(r.enactedTurn,1,maxT)&&integer(r.expiresTurn,2,maxT+10),20)||!arrayOf(s.congress.history,h=>h&&text(h.id)&&CONGRESS_RESOLUTION_MAP[h.type]&&typeof h.passed==='boolean'&&integer(h.aye,0,500)&&integer(h.nay,0,500)&&integer(h.turn,1,maxT),60))bad();
  if(s.congress.floorMotion!==null&&(!s.congress.floorMotion||!text(s.congress.floorMotion.id)||!CONGRESS_RESOLUTION_MAP[s.congress.floorMotion.type]||!BLOC_MAP[s.congress.floorMotion.proposerId]||!integer(s.congress.floorMotion.tabledTurn,1,maxT)||!integer(s.congress.floorMotion.voteTurn,2,maxT+1)))bad();
  if(s.megaproject!==null&&(!s.megaproject||!MEGAPROJECT_MAP[s.megaproject.id]||!BLOC_MAP[s.megaproject.sponsorId]||!integer(s.megaproject.startTurn,1,maxT)||!integer(s.megaproject.deadlineTurn,2,maxT+10)||!integer(s.megaproject.goal,1,200)||!integer(s.megaproject.total,0,500)||typeof s.megaproject.contributions!=='object'))bad();
  if(!arrayOf(s.completedMegaprojects,m=>m&&MEGAPROJECT_MAP[m.id]&&integer(m.completedTurn,1,maxT)&&typeof m.stalled==='boolean'&&Array.isArray(m.goldIds)&&Array.isArray(m.silverIds)&&Array.isArray(m.bronzeIds),20))bad();
  // Phase 3 validation
  if(!SCENARIO_MAP[s.scenarioId]||!s.research||!s.supplyChains||!s.taskforces||!s.geoProjects)bad();
  for(const def of BLOCS_DEF) {
    const rs=s.research[def.id], sc=s.supplyChains[def.id], tfs=s.taskforces[def.id];
    if(!rs||!Array.isArray(rs.unlocked)||rs.unlocked.some(t=>!TECH_MAP[t])||(rs.activeTechId!==null&&!TECH_MAP[rs.activeTechId])||!rs.progress||typeof rs.progress!=='object')bad();
    if(!sc||!sc.stockpiles||typeof sc.reserveActive!=='boolean'||!Array.isArray(sc.lastShortages))bad();
    for(const cid of Object.keys(COMMODITY_MAP))if(!integer(sc.stockpiles[cid],0,100))bad();
    if(!Array.isArray(tfs)||tfs.length!==2||tfs.some(tf=>!tf||!text(tf.id)||!text(tf.name)||!STRAIT_MAP[tf.straitId]||!TASKFORCE_MISSION_MAP[tf.mission]||!integer(tf.readiness,0,100)||!integer(tf.fuel,0,100)||!integer(tf.repairTurns,0,5)||!integer(tf.turnsDeployed,0,45)))bad();
  }
  if(!integer(s.nextShockSeq,1,10000)||!arrayOf(s.worldShocks,w=>w&&text(w.id)&&WORLD_SHOCK_MAP[w.type]&&STRAIT_MAP[w.straitId]&&['TELEGRAPHED','ACTIVE'].includes(w.status)&&integer(w.turnsLeft,1,10)&&integer(w.createdTurn,1,maxT)&&text(w.reason),10))bad();
  if(!integer(s.nextCovertSeq,1,10000)||!arrayOf(s.covertOps,o=>o&&text(o.id)&&BLOC_MAP[o.ownerId]&&BLOC_MAP[o.targetId]&&COVERT_OP_MAP[o.opType]&&integer(o.prepLeft,0,5)&&['PREP','DONE','EXPOSED'].includes(o.status)&&typeof o.exposed==='boolean'&&integer(o.startedTurn,1,maxT)&&text(o.report),40))bad();
  if(!integer(s.nextLegacySeq,1,10000)||!arrayOf(s.legacies,l=>l&&text(l.id)&&LEGACY_TYPE_MAP[l.type]&&STRAIT_MAP[l.straitId]&&text(l.title)&&text(l.detail)&&integer(l.createdTurn,1,maxT)&&(l.attributedBlocId===null||BLOC_MAP[l.attributedBlocId])&&(l.claimedBy===null||BLOC_MAP[l.claimedBy])&&(l.claimChoice===null||['SALVAGE','PRESERVE','PUBLISH'].includes(l.claimChoice)),16))bad();
  for(const gpDef of GEO_PROJECTS_DEF) {
    const gp=s.geoProjects[gpDef.id];
    if(!gp||gp.id!==gpDef.id||!integer(gp.goal,1,100)||(gp.ownerId!==null&&!BLOC_MAP[gp.ownerId])||!integer(gp.completedTurn,0,maxT)||!gp.progressByBloc||typeof gp.progressByBloc!=='object')bad();
  }
  if(!arrayOf(s.chronicle,c=>c&&integer(c.turn,1,maxT)&&text(c.category)&&text(c.title)&&text(c.detail)&&(c.actorId===null||BLOC_MAP[c.actorId])&&['positive','negative','neutral'].includes(c.tone),150))bad();
  if(!text(s.rumorWire)||!(s.lastCableTwist===null||text(s.lastCableTwist))||s.turnCaptions.some(v=>!text(v))||!s.consequenceHistory.every(ripple))bad();
  if(s.lastResolution){
    const r=s.lastResolution;
    if(!integer(r.turn,1,maxT)||!integer(r.defconPrev,1,4)||!integer(r.defconNow,1,4)||!arrayOf(r.tiers,t=>t&&['I','II','III','IV','V'].includes(t.n)&&color(t.c)&&text(t.name)&&text(t.event)&&text(t.x)&&/^\d+(\.\d+)?%$/.test(t.x)&&text(t.y)&&/^\d+(\.\d+)?%$/.test(t.y),5)||r.tiers.length!==5)bad();
    if(!arrayOf(r.cascade,c=>c&&STRAIT_MAP[c.id]&&text(c.name)&&integer(c.trade,0,1000)&&text(c.change)&&text(c.w)&&/^\d+%$/.test(c.w)&&color(c.color)&&color(c.tc),6)||r.cascade.length!==6)bad();
    if(!arrayOf(r.ministryBriefs,m=>m&&text(m.min)&&color(m.col)&&text(m.who)&&text(m.act),16)||!arrayOf(r.rivalLedger,p=>p&&BLOC_MAP[p.id]&&text(p.tag)&&text(p.summary)&&color(p.tagCol),12)||!arrayOf(r.aiFeed,text,30)||!arrayOf(r.causalRipples,ripple,30)||!bluff(r.bluffReport))bad();
    if(r.economicAftermath!==undefined&&!arrayOf(r.economicAftermath,aftermathItem,40))bad();
    if(r.economicAftermathMap!==undefined&&(!r.economicAftermathMap||typeof r.economicAftermathMap!=='object'||Object.entries(r.economicAftermathMap).some(([id,list])=>!BLOC_MAP[id]||!arrayOf(list,aftermathItem,40))))bad();
    for(const k of ['incidentLog','blackSwanLog'])if(r[k]!==null&&!text(r[k]))bad();
    if(!r.dispatch||['leadTitle','leadBody','sec1Title','sec1Body','sec2Title','sec2Body'].some(k=>!text(r.dispatch[k])))bad();
    r.rivalLedger=r.rivalLedger.map(p=>({...p,name:BLOC_MAP[p.id].name,code:BLOC_MAP[p.id].code,flag:BLOC_MAP[p.id].flag}));
    if(s.mode!=='SOLO'&&(!r.plans||!plansOK(r.plans)||!r.ultReports||Object.values(r.ultReports).some(p=>!bluff(p))))bad();
  }
  if(['RESOLUTION','SUMMIT','DEBRIEF'].includes(s.phase)&&!s.lastResolution)bad();
  if(s.mode!=='SOLO') {
    if(!Array.isArray(s.humanIds)||s.humanIds.length<2||s.humanIds.length>4||!s.humanIds.includes(s.humanId)||new Set(s.humanIds).size!==s.humanIds.length)bad();
    for(const id of s.humanIds)if(!BLOC_MAP[id]||!cabinetOK(s.cabinets?.[id])||!s.playerMeta?.[id]||!Array.isArray(s.playerMeta[id].compromised)||!integer(s.playerMeta[id].redPhoneCd,0,3)||!Array.isArray(s.playerMeta[id].crackedRivals)||s.playerMeta[id].crackedRivals.some(id=>!BLOC_MAP[id])||s.playerMeta[id].compromised.some(k=>!MINISTRIES_DEF.some(m=>m.id===k)))bad();
  }
  s.hash=Engine.computeStateHash(s);return s;
}

async function readLimited(stream) {
  const reader=stream.getReader();let size=0;const chunks=[];
  try {for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_SAVE_BYTES)throw new Error('Save exceeds the 2 MB limit');chunks.push(value);}}
  catch(e){await reader.cancel().catch(()=>{});throw e;}
  return new Blob(chunks).text();
}
export async function parseSave(file) {
  if(file.size>MAX_SAVE_BYTES)throw new Error('Save exceeds the 2 MB limit');
  const prefix=new Uint8Array(await file.slice(0,2).arrayBuffer());
  const gzip=prefix[0]===31&&prefix[1]===139;
  if(gzip&&typeof DecompressionStream==='undefined')throw new Error('This browser cannot read gzip saves; use a JSON save');
  const text=await readLimited(gzip?file.stream().pipeThrough(new DecompressionStream('gzip')):file.stream());
  const envelope=JSON.parse(text);
  if(envelope.version!==SAVE_VERSION||!envelope.state||!envelope.rules)throw new Error(`Unsupported save version; expected version ${SAVE_VERSION}`);
  const rules=validateExternalData(envelope.rules);
  if(envelope.hash!==Engine.computeStateHash(envelope.state))throw new Error('Save integrity check failed');
  const state=validateState(envelope.state,rules.crises.map(c=>c.id),rules.ministries,rules.blackSwans.map(e=>e.id));
  if(state.mode==='RELAY')throw new Error('Reconnect to the relay room to resume a multiplayer game');
  return {state,rules};
}
export function createStorage({storage=()=>localStorage,notify=()=>{},onSaved=()=>{}}={}) {
  const KEY='chokepoint_v14_autosave';
  return {
    save(state) {
      if(state.mode==='RELAY')return true;
      try {storage().setItem(KEY,JSON.stringify({version:SAVE_VERSION,hash:Engine.computeStateHash(state),savedAt:Date.now(),state,rules:exportRules()}));onSaved();return true;}
      catch {notify('Progress is not saved. Browser storage is unavailable or full. Export your game.');return false;}
    },
    slots(){
      try{
        const store=storage();
        return Array.from({length:store.length},(_,i)=>store.key(i)).filter(k=>k?.startsWith(KEY+':')).map(k=>{
          const {state:s,savedAt,version}=JSON.parse(store.getItem(k));
          return {name:k.slice(KEY.length+1),nation:s.humanId,scenario:s.scenarioId,turn:s.turn,maxTurns:s.maxTurns,difficulty:s.difficulty,savedAt,version,simulation:s.simulation||1};
        }).sort((a,b)=>b.savedAt-a.savedAt);
      }catch{return [];}
    },
    duplicate(name,source=''){
      const clean=name.trim();
      if(!clean||clean.length>40)throw Error('Choose a name up to 40 characters.');
      const store=storage(),target=KEY+':'+clean;
      if(store.getItem(target))throw Error('That name already exists. Choose a new name.');
      const raw=store.getItem(source?KEY+':'+source:KEY);
      if(!raw)throw Error('No checkpoint available.');
      store.setItem(target,raw);
    },
    load(name='') {
      let raw=null;
      try {
        const store=storage();
        try{store.removeItem?.('chokepoint_v13_autosave');}catch{}
        raw=store.getItem(name?KEY+':'+name:KEY);
      }catch {return null;}
      if(!raw)return null;
      try {
        if(raw.length>MAX_SAVE_BYTES)throw Error();
        const e=JSON.parse(raw),rules=validateExternalData(e.rules);
        if(e.version!==SAVE_VERSION||e.hash!==Engine.computeStateHash(e.state))throw Error();
        const state=validateState(e.state,rules.crises.map(c=>c.id),rules.ministries,rules.blackSwans.map(e=>e.id));
        return {state,rules};
      }catch {notify('This checkpoint failed validation or uses another save version. The original is unchanged. Try importing a compatible export.');return null;}
    },
    async exportGzip(state) {
      const json=JSON.stringify({version:SAVE_VERSION,hash:Engine.computeStateHash(state),state,rules:exportRules()});
      const gzip=typeof CompressionStream!=='undefined';
      const stream=new Blob([json]).stream();
      const blob=await new Response(gzip?stream.pipeThrough(new CompressionStream('gzip')):stream).blob();
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`chokepoint-T${state.turn}-${state.seed}.json${gzip?'.gz':''}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    },
    async importGzip(file) {return parseSave(file);},
    applyRules:applyExternalData,
  };
}
