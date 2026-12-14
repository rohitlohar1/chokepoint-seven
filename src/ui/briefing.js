import {Engine} from '../game/engine.js';
import {BLOC_MAP, STRAIT_MAP, STRAITS_DEF, SCENARIO_MAP, ORDER_MAP, CONGRESS_RESOLUTION_MAP, SPECIALIST_MAP, COVERT_OP_MAP} from '../game/data.js';
import {escapeHTML as esc} from './relay-room.js';
import {crest} from './identity.js';

const join=values=>values.filter(Boolean).join('');
export function ledger(s,route){
  const rows=(s.passageHistory||[]).filter(e=>[e.from,e.to].includes(s.humanId)&&(!route||e.route===route));
  return rows.length?`<details><summary>Passage ledger · ${rows.length} entries</summary>${rows.slice().reverse().map(e=>`<p>${esc(e.id)} · T${esc(e.turn)} · ${esc(STRAIT_MAP[e.route]?.title)} · ${esc(BLOC_MAP[e.from]?.code)} → ${esc(BLOC_MAP[e.to]?.code)} · ${esc(e.price)} TR / ${esc(e.duration)} turns · ${esc(e.result)}</p>`).join('')}</details>`:'';
}
export function exposure(s,lane) {
  return s.contracts.filter(c=>c.ownerId===s.humanId&&c.lanes.includes(lane));
}
export function routeSummary(s,id,pin){
  const l=s.straits[id], contracts=exposure(s,id),previous=s.straitHistory[STRAITS_DEF.findIndex(x=>x.id===id)]?.at(-2);
  const deals=s.treaties.filter(t=>t.straitId===id&&[t.proposerId,t.partnerId].includes(s.humanId));
  return `<article class="route-card"><b>${esc(l.title)} · ${esc(l.status)}</b><small>Previous ${({o:'open',c:'contested',b:'blockaded',e:'escorted'})[previous]||'—'} · Live trade ${l.trade}</small>
    ${contracts.length?contracts.map(c=>{
      const pv=Engine.previewContract(s,s.humanId,c);
      return `<small>${esc(c.originId)} → ${esc(c.destId)} · ${c.turnsLeft}T · ${pv.covCost} TR cover · Est. net ${pv.netCurrent} TR/turn<br>Depends on ${c.lanes.map(k=>esc(STRAIT_MAP[k].title)).join(' / ')} ${pin&&pin!==id&&c.lanes.includes(pin)?'· Shared exposure':''}</small>`;
    }).join(''):'<small>No exposed contracts</small>'}
    ${deals.map(t=>`<small>Passage · T${t.startTurn}–${t.expiresTurn}</small>`).join('')}
    ${ledger(s,id)}</article>`;
}
export function advisory(u){
  const s=u.state;
  if(u.dismissedRisk===s.turn)return '';
  const lanes=STRAITS_DEF.map(l=>({id:l.id,count:exposure(s,l.id).length})).filter(l=>l.count&&['blockaded','contested'].includes(s.straits[l.id].status)).sort((a,b)=>b.count-a.count);
  const expiring=s.treaties.filter(t=>[t.proposerId,t.partnerId].includes(s.humanId)&&t.expiresTurn<=s.turn+1);
  const top=lanes[0];
  if(!top&&!expiring.length)return '';
  return `<aside class="route-card">${top?`<button data-scene="inspect-${top.id}">${esc(STRAIT_MAP[top.id].title)} · ${s.straits[top.id].status} · ${top.count} contracts at risk →</button>`:''}
  ${expiring.length?`<button data-scene="tab-PORTS">${expiring.length} treaties expire by T${s.turn+1} →</button>`:''}<button data-scene="dismiss">Dismiss this turn</button></aside>`;
}
export function assessment(s){
  const b=s.blocs[s.humanId];
  const prompts={PRC:'Fund an escort at Malacca or ask a partner to share costs?',NAC:'Protect Suez influence or back a coalition at Congress?',GEB:'Take short-term gains or keep customers on side?',EUF:'Sign another pact or keep funds in reserve?'};
  return `<small>National assessment · ${esc(b.home)} is ${esc(s.straits[b.homeId].status)} · ${exposure(s,b.homeId).length} home contracts. ${esc(prompts[b.id]||b.passive)}</small>${canals(s)}`;
}
function canals(s){
  if(!s.canals)return '';
  const c=s.canals;
  return `<p>Two canals · Suez pays +2 gross TR through T4. Panama peak ${c.peak}/3. ${c.relief===null?'Pass the T5 summit to prevent congestion and a 3 TR levy at T10.':c.relief?'Relief passed.':'Relief failed. Three simultaneous Panama contracts through T9 trigger the T10 levy.'} Joint recovery · ${c.restored}/4 clear turns since T10.</p>`;
}
export function seatLabel(u,id){
  return u.room?.players?.find(p=>p.nationId===id)?.displayName||u.seatNames?.[id]||(u.state.humanIds?.includes(id)?'Human':'AI');
}
export function inspection(u){
 const s=u.state,id=u.inspected||u.selectedStrait,pin=u.pinnedLane;
 const b=s.blocs[u.inspectedNation||u.selectedRival];
 const terms=s.treaties.filter(t=>[t.proposerId,t.partnerId].includes(b.id));
 return `<div class="route-tools"><div class="row"><button data-scene="pin">${id===pin?'Unpin':'Pin to compare'}</button><button data-scene="tab-CONTRACTS">Contracts ↗</button><button data-scene="passage">Offer passage ↗</button></div>
 <div class="route-pair">${routeSummary(s,id,pin)}${pin&&id!==pin?routeSummary(s,pin,id):''}</div>
 ${id!==u.selectedStrait?`<button data-scene="target">Set ${esc(STRAIT_MAP[id].title)} as order target</button>`:''}
 <details><summary>Inspect a nation</summary><game-dropdown id="inspect-nation" aria-label="Inspect nation">${Object.values(s.blocs).filter(n=>n.id!==s.humanId).map(n=>`<option value="${n.id}" ${n.id===b.id?'selected':''}>${esc(n.name)} · ${esc(seatLabel(u,n.id))}</option>`).join('')}</game-dropdown>
 <p>${crest(b.id)} ${esc(b.name)} · ${esc(seatLabel(u,b.id))} · ${esc(b.passive)}</p>${terms.map(t=>`<small>${esc(t.type)} · ${esc(BLOC_MAP[t.proposerId===b.id?t.partnerId:t.proposerId]?.name)} · through T${t.expiresTurn}</small>`).join('')}
 <button data-scene="setrival">Set counterpart</button></details></div>`;
}
export function budget(u){
 const s=u.state,id=s.humanId;
 const costs=[
  ['Minister purge',u.purgeRequested?4:0,'tab-ORDERS'],
  ['Orders',u.pickedOrders.reduce((n,o)=>n+Engine.orderCost(s,id,o),0),'orders'],
  ['Contract',u.stagedContract?Engine.previewContract(s,id,u.stagedContract)?.upfrontCost:0,'tab-CONTRACTS'],
  ['Port',u.stagedPortProject?Engine.portUpgradeCost(s,id,u.stagedPortProject):0,'tab-PORTS'],
  ['Congress',u.stagedCongressProposal?CONGRESS_RESOLUTION_MAP[u.stagedCongressProposal.type]?.cost:0,'tab-CONGRESS'],
  ['Authority',u.stagedAuthorityAction?4:0,'tab-CONGRESS'],
  ['Megaproject',u.stagedMegaprojectAction?.kind==='CONTRIBUTE'?u.stagedMegaprojectAction.amount:0,'tab-CONGRESS'],
  ['Recruitment',u.stagedSpecialistAction?.kind==='RECRUIT'?(SPECIALIST_MAP[u.stagedSpecialistAction.specialistId]?.recruitCost||4):0,'tab-DOCTRINE'],
  ['Research',u.stagedResearchAction?4:0,'tab-CAMPAIGN'],
  ['Supply',u.stagedSupplyAction?.kind==='STOCKPILE'?3:0,'tab-CAMPAIGN'],
  ['Shock',u.stagedWorldShockAction?4:0,'tab-CAMPAIGN'],
  ['Global project',u.stagedGeoProjectAction?.amount||0,'tab-CAMPAIGN'],
  ['Intelligence',u.stagedCovertAction&&s.mode!=='RELAY'?(COVERT_OP_MAP[u.stagedCovertAction.opType]?.cost||3):0,'tab-CAMPAIGN']
 ];
 const upfront=costs.reduce((sum,[,cost])=>sum+(cost||0),0);
 const conditional=(u.stagedTreaty?.compensation||0)+s.treatyOffers.filter(o=>o.proposerId===id&&(!o.countered||u.treatyResponses[o.id]==='ACCEPT')).reduce((sum,o)=>sum+o.compensation,0);
 const available=s.blocs[id].stats.treasury;
 return {costs,upfront,conditional,available};
}
export function reviewSummary(u){
 const s=u.state,{costs,upfront,conditional,available}=budget(u);
 const replies=Object.entries(u.treatyResponses).map(([id,v])=>`${id} · ${v}`);
 const actions=Object.entries(u).filter(([k,v])=>k.startsWith('staged')&&v).map(([k,v])=>`${k.slice(6).replace(/([A-Z])/g,' $1')} · ${typeof v==='string'?v:Object.values(v).join(' / ')}`);
 return `<p>Cable ${esc(u.cableOptKey)} · ${esc(u.pickedOrders.map(k=>ORDER_MAP[k].name).join(' + ')||'Hold')} · ${esc(s.straits[u.selectedStrait].title)}</p>
 ${join([...actions,...replies,s.congress?.floorMotion&&'Congress · '+u.congressVote,u.ult&&'Ultimatum · '+u.stake+' TR · '+u.intent,u.purgeRequested&&'Minister purge'].filter(Boolean).map(x=>`<small>${esc(x)}</small>`))}
 ${costs.filter(([,cost])=>cost).map(([name,cost,target])=>`<button data-scene="${target}">${name} · ${cost} TR ↗</button>`).join('')}
 <p>Available ${available} TR · Planned ${upfront} · Conditional offers ${conditional} · Estimated balance ${available-upfront-conditional} TR</p>
 ${upfront>available?'<strong>Reduce spending before signing.</strong>':conditional?'Offer payments depend on acceptance and funds at settlement.':''}
 ${ledger(s)}`;
}
export function publicRecap(s){
 const ranked=Object.values(s.blocs).sort((a,b)=>b.power-a.power);
 const winner=s.blocs[s.victory?.winnerId]||ranked[0];
 const points=s.powerHistory[winner.id].slice(1).map((n,i)=>({turn:i+1,delta:n-s.powerHistory[winner.id][i]})).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)).slice(0,3).sort((a,b)=>a.turn-b.turn);
 return [SCENARIO_MAP[s.scenarioId]?.name+' · '+s.maxTurns+' turns',winner.name+' · T'+(s.decidedAt||s.turn)+' · '+s.victory.winReason,'Power ranking · '+ranked.map(b=>b.name+' '+b.power).join(' / '),'Largest shifts for '+winner.name,...points.map(p=>{
   const lanes=STRAITS_DEF.filter((l,i)=>s.straitHistory[i][p.turn]!==s.straitHistory[i][p.turn-1]);
   const vote=s.publicVotes?.find(v=>v.turn===p.turn);
   return ['T'+p.turn,(p.delta>=0?'+':'')+p.delta+' power',vote&&vote.title+' '+(vote.passed?'passed':'failed'),lanes.length?'Changed routes · '+lanes.map(l=>l.title).join(', '):''].filter(Boolean).join(' · ');
 }),s.canals&&(s.canals.restored>=4?'Joint recovery achieved':'Joint recovery missed')].filter(Boolean).join('\n');
}
