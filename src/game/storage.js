import { Engine } from './engine.js';
import { BLOCS_DEF, BLOC_MAP, STRAITS_DEF, STRAIT_MAP, MINISTRIES_DEF, MINISTER_MAP, BLACK_SWANS, CRISIS_DECK, exportRules, validateExternalData, applyExternalData } from './data.js';

export const MAX_SAVE_BYTES = 2 * 1024 * 1024;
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
  if(!integer(s.seed,1,Number.MAX_SAFE_INTEGER)||!integer(s.rng,0,4294967295)||!integer(s.turn,1,15)||s.maxTurns!==15||!['CABLE','TABLE','RESOLUTION','SUMMIT','DEBRIEF'].includes(s.phase)||!['SOLO','HOTSEAT','RELAY'].includes(s.mode)||!['Standard','Hardcore','Chaos'].includes(s.difficulty)||!BLOC_MAP[s.humanId]||!integer(s.tension,0,100)||!integer(s.prevTension,0,100))bad();
  if(!s.blocs||Object.keys(s.blocs).length!==BLOCS_DEF.length||!s.straits||Object.keys(s.straits).length!==STRAITS_DEF.length)bad();
  for(const def of BLOCS_DEF) {
    const b=s.blocs[def.id];if(!b||b.id!==def.id||!b.stats||!integer(b.power,0,10000)||!Array.isArray(b.pacts)||b.pacts.some(id=>!BLOC_MAP[id])||!b.grudges||Object.entries(b.grudges).some(([id,n])=>!BLOC_MAP[id]||!integer(n,0,100000)))bad();
    for(const k of ['treasury','military','stability','influence','intel','cred'])if(!integer(b.stats[k],0,140))bad();
    // Presentation and geography always come from trusted application definitions.
    s.blocs[def.id]={...def,stats:b.stats,isHuman:Boolean(b.isHuman),power:b.power,pacts:b.pacts,grudges:b.grudges};
    if(!Array.isArray(s.powerHistory?.[def.id])||s.powerHistory[def.id].length<1||s.powerHistory[def.id].length>16||s.powerHistory[def.id].some(n=>!integer(n,0,10000)))bad();
  }
  for(const def of STRAITS_DEF) {
    const st=s.straits[def.id];if(!st||!['open','escorted','contested','blockaded'].includes(st.status)||!integer(st.trade,0,1000)||!integer(st.prevTrade,0,1000))bad();
    s.straits[def.id]={...def,status:st.status,trade:st.trade,prevTrade:st.prevTrade};
  }
  const cabinetOK=c=>c&&Object.keys(c).length===4&&ministries.every(m=>m.chars.some(ch=>ch.id===c[m.id]));
  if(!cabinetOK(s.cabinet)||!Array.isArray(s.compromised)||s.compromised.some(id=>!MINISTRIES_DEF.some(m=>m.id===id))||!integer(s.redPhoneCd,0,3)||!Array.isArray(s.crackedRivals)||s.crackedRivals.some(id=>!BLOC_MAP[id]))bad();
  if(!Array.isArray(s.crisisOrder)||s.crisisOrder.length<15||s.crisisOrder.some(id=>!crisisIds.includes(id))||!crisisIds.includes(s.activeCrisisId))bad();
  if(!Array.isArray(s.crisisHistory)||s.crisisHistory.length!==s.turn||new Set(s.crisisHistory.map(h=>h?.id)).size!==s.turn||s.crisisHistory.some((h,i)=>!h||!crisisIds.includes(h.id)||h.turn!==i+1)||s.crisisHistory.at(-1).id!==s.activeCrisisId)bad();
  if(!Array.isArray(s.pendingCrises)||s.pendingCrises.length>100||s.pendingCrises.some(q=>!q||!crisisIds.includes(q.crisisId)||!integer(q.dueTurn,2,25))||new Set(s.pendingCrises.map(q=>q.crisisId)).size!==s.pendingCrises.length)bad();
  if(!Array.isArray(s.eventHistory)||s.eventHistory.length>15||s.eventHistory.some((e,i)=>!e||!eventIds.includes(e.id)||!integer(e.turn,1,s.turn)||i>0&&e.turn<=s.eventHistory[i-1].turn))bad();
  if(!s.abilityLastTurns||typeof s.abilityLastTurns!=='object'||Array.isArray(s.abilityLastTurns)||Object.keys(s.abilityLastTurns).length>64)bad();
  for(const [key,turn]of Object.entries(s.abilityLastTurns)){
    const [actor,id,index,...rest]=key.split(':'), minister=ministries.flatMap(m=>m.chars).find(c=>c.id===id);
    if(rest.length||!BLOC_MAP[actor]||!minister||!/^\d$/.test(index)||!minister.passives[Number(index)]||!integer(turn,1,s.turn))bad();
  }
  for(const k of ['decisionGraph','consequenceHistory','charters','turnCaptions'])if(!Array.isArray(s[k])||s[k].length>500)bad();
  if(s.decisionGraph.some(n=>!n||!integer(n.turn,1,15)||typeof n.label!=='string'||typeof n.tag!=='string'||typeof n.fired!=='boolean'||!BLOC_MAP[n.actorId])||s.consequenceHistory.some(n=>!n||typeof n.from!=='string'||typeof n.to!=='string'))bad();
  if(s.charters.some(id=>!['FREE_PASSAGE','COVERT_RESTRAINT'].includes(id)))bad();
  if(!Array.isArray(s.straitHistory)||s.straitHistory.length!==6||s.straitHistory.some(h=>!Array.isArray(h)||h.length<1||h.length>16||h.some(c=>!['o','e','c','b'].includes(c))))bad();
  if(!s.pendingAIPlans||typeof s.pendingAIPlans!=='object')bad();
  const plansOK=plans=>Object.entries(plans).every(([id,p])=>BLOC_MAP[id]&&p&&Array.isArray(p.orders)&&p.orders.length<=2&&p.orders.every(o=>['invest','pact','escort','sanction','mobilize','blockade','proxy','espionage'].includes(o))&&STRAIT_MAP[p.straitId]&&BLOC_MAP[p.rivalId]);
  if(!plansOK(s.pendingAIPlans)||s.lastPlans&&!plansOK(s.lastPlans))bad();
  const text=v=>typeof v==='string', color=v=>text(v)&&/^#[0-9a-f]{6}$/i.test(v);
  const arrayOf=(a,test,max=500)=>Array.isArray(a)&&a.length<=max&&a.every(test);
  const ripple=r=>r&&text(r.from)&&text(r.to)&&color(r.color);
  const bluff=r=>r===null||r&&typeof r.ok==='boolean'&&text(r.title)&&text(r.detail);
  if(!text(s.rumorWire)||!(s.lastCableTwist===null||text(s.lastCableTwist))||s.turnCaptions.some(v=>!text(v))||!s.consequenceHistory.every(ripple))bad();
  if(s.lastResolution){
    const r=s.lastResolution;
    if(!integer(r.turn,1,15)||!integer(r.defconPrev,1,4)||!integer(r.defconNow,1,4)||!arrayOf(r.tiers,t=>t&&['I','II','III','IV','V'].includes(t.n)&&color(t.c)&&text(t.name)&&text(t.event)&&text(t.x)&&/^\d+(\.\d+)?%$/.test(t.x)&&text(t.y)&&/^\d+(\.\d+)?%$/.test(t.y),5)||r.tiers.length!==5)bad();
    if(!arrayOf(r.cascade,c=>c&&STRAIT_MAP[c.id]&&text(c.name)&&integer(c.trade,0,1000)&&text(c.change)&&text(c.w)&&/^\d+%$/.test(c.w)&&color(c.color)&&color(c.tc),6)||r.cascade.length!==6)bad();
    if(!arrayOf(r.ministryBriefs,m=>m&&text(m.min)&&color(m.col)&&text(m.who)&&text(m.act),16)||!arrayOf(r.rivalLedger,p=>p&&BLOC_MAP[p.id]&&text(p.tag)&&text(p.summary)&&color(p.tagCol),12)||!arrayOf(r.aiFeed,text,30)||!arrayOf(r.causalRipples,ripple,30)||!bluff(r.bluffReport))bad();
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
  if(envelope.version!==13||!envelope.state||!envelope.rules)throw new Error('Unsupported save version; expected version 13');
  const rules=validateExternalData(envelope.rules);
  if(envelope.hash!==Engine.computeStateHash(envelope.state))throw new Error('Save integrity check failed');
  const state=validateState(envelope.state,rules.crises.map(c=>c.id),rules.ministries,rules.blackSwans.map(e=>e.id));
  if(state.mode==='RELAY')throw new Error('Reconnect to the relay room to resume a multiplayer game');
  return {state,rules};
}
export function createStorage({storage=()=>localStorage,notify=()=>{},onSaved=()=>{}}={}) {
  const KEY='chokepoint_v13_autosave';
  return {
    save(state) {
      if(state.mode==='RELAY')return true;
      try {storage().setItem(KEY,JSON.stringify({version:13,hash:Engine.computeStateHash(state),savedAt:Date.now(),state,rules:exportRules()}));onSaved();return true;}
      catch {notify('Progress is not saved. Browser storage is unavailable or full. Export your game.');return false;}
    },
    load() {
      try {
        const raw=storage().getItem(KEY);if(!raw)return null;if(raw.length>MAX_SAVE_BYTES)throw Error();
        const e=JSON.parse(raw),rules=validateExternalData(e.rules);
        if(e.version!==13||e.hash!==Engine.computeStateHash(e.state))throw Error();
        const state=validateState(e.state,rules.crises.map(c=>c.id),rules.ministries,rules.blackSwans.map(e=>e.id));
        return {state,rules};
      }catch {notify('The autosave could not be read. Import a valid exported save to recover.');return null;}
    },
    async exportGzip(state) {
      const json=JSON.stringify({version:13,hash:Engine.computeStateHash(state),state,rules:exportRules()});
      const gzip=typeof CompressionStream!=='undefined';
      const stream=new Blob([json]).stream();
      const blob=await new Response(gzip?stream.pipeThrough(new CompressionStream('gzip')):stream).blob();
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`chokepoint-T${state.turn}-${state.seed}.json${gzip?'.gz':''}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    },
    async importGzip(file) {return parseSave(file);},
    applyRules:applyExternalData,
  };
}
