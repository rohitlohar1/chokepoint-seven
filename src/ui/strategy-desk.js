import { colors, crest } from './identity.js';
import { escapeHTML as esc } from './relay-room.js';
import { ORDER_MAP, STRAIT_MAP } from '../game/data.js';
import { bindChamber } from './assembly.js';
const sections = {
  ORDERS:['World table','M12 2a10 10 0 1 0 .01 0M2 12h20M12 2q-10 10 0 20 10-10 0-20'],
  CONTRACTS:['Contracts','M5 3h10l4 4v14H5zM9 9h5M9 13h6M9 17h4'],
  PORTS:['Ports & treaties','M12 8a3 3 0 1 1 .01 0M12 8v13M6 11h12M3 15q9 12 18 0M3 19v-4h4M17 15h4v4'],
  CONGRESS:['Congress','M2 8l10-6 10 6zM5 11v7m5-7v7m4-7v7m5-7v7M2 21h20'],
  DOCTRINE:['Doctrine','M12 6Q6 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'],
  CAMPAIGN:['Campaign','M4 22V3m0 1c6-5 10 5 16 0v11c-6 5-10-5-16 0'],
  VICTORY:['Victory','M7 3h10v5q0 6-5 6T7 8zM7 5H3q0 7 6 7m8-7h4q0 7-6 7M12 14v6m-5 1h10']
};
export const icon = path => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const hints={
  ORDERS:'Choose a route and up to two orders.',
  CONTRACTS:'Connect two ports and compare the projected return before committing funds.',
  PORTS:'Respond to offers, negotiate treaties or improve your home port.',
  CONGRESS:'Vote on maritime rules or sponsor joint projects.',
  DOCTRINE:'Choose long-term national policies and recruit specialists.',
  CAMPAIGN:'Fund research, manage shortages and respond to world events.',
  VICTORY:'Compare your progress with the leaders and check your national objectives.'
};
export function operationsNav(me){
  return `<nav class="ministries-nav" aria-label="Strategy desk">
    <div class="nation-banner" style="${colors(me.id)}">${crest(me.id)}<div><small>${esc(me.passive)}</small>${esc(me.name)}</div></div>
    <div class="p1-desk-tabs" role="tablist" aria-label="Table operations">
    ${Object.entries(sections).map(([key,[name,path]])=>`<button data-table-tab="${key}" role="tab" class="p1-desk-tab" title="${hints[key]}">${icon(path)}<span>${name}</span><span id="tab-badge-${key.toLowerCase()}" class="mono p1-tab-pill"></span></button>`).join('')}
    </div>
    <button data-desk-view="0" class="rivals-link">${icon('M4 20v-2a5 5 0 0 1 10 0v2M9 4a3 3 0 1 0 .01 0M16 5a3 3 0 0 1 0 6m0 2q5 0 5 7')} Councils & intel</button>
    <div class="turn-advice"></div>
  </nav>`;
}
export function turnBar(){
  return `<footer class="turn-bar">
    <button data-desk-view="0" class="partner-link"></button>
    <button data-desk-view="1" class="back-desk">← Back to desk</button>
    <button data-desk-view="2" data-review class="orders-link"></button>
    <button data-desk-next data-review></button>
  </footer>`;
}

export function nextDecision(u){
  const s=u.state;
  const offers=(s.treatyOffers||[]).filter(o=>(o.respondent||o.partnerId)===s.humanId&&!u.treatyResponses[o.id]);
  if(s.congress?.floorMotion&&!u.ballotReviewed)return {dest:'FLOOR',label:'Choose vote',tip:'Your default ballot is Aye. Choose a position before ending your turn or keep the default.'};
  if(offers.some(o=>o.straitId||s.turn-o.createdTurn>=2))return {dest:'PORTS',label:'Reply before signing',tip:'A treaty expires this turn. Accept, counter or decline it. Silence lets the offer lapse.'};
  if(!u.pickedOrders.length)return {dest:'ORDERS',label:'Choose orders',tip:'Each turn gives you two actions. Choose a card on the world table, or review the turn to hold.'};
  if(offers.length)return {dest:'PORTS',label:'Review offers',tip:`You have ${offers.length} unanswered treaty ${offers.length===1?'offer':'offers'}. Compare terms before accepting.`};
  if(u.pickedOrders.length===1)return {dest:'ORDERS',label:'Choose second order',tip:'You have one action left. Combine two compatible orders for a bonus, or review now.'};
  return {dest:'2',label:'Review turn',tip:'Both actions are assigned. Check the targets and any staged deals, then confirm your turn.'};
}
export function setDeskView(view){
  const desk=document.querySelector('#app .strategy');
  if(!desk)return;
  desk.dataset.view=view;
  desk.querySelectorAll('[data-desk-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.deskView===String(view))));
  const go=desk.querySelector('[data-desk-next]');
  if(go&&go.dataset.destination)go.textContent=(String(view)==='1'&&go.dataset.keep==='true'?'Keep Aye':go.dataset.destination)+'  →';
  desk.querySelectorAll('[data-table-tab]').forEach(b=>b.setAttribute('aria-selected',String(String(view)==='1'&&b.dataset.tableTab===desk.dataset.section)));
}
export function updateDesk(u){
  const desk=document.querySelector('#app .strategy');
  if(!desk)return;
  if(!desk.dataset.bound){bindChamber(desk);desk.dataset.bound='true'}
  const s=u.state;
  const title=desk.querySelector('.desk-title');
  if(desk.dataset.section!==u.tableTab){
    desk.dataset.section=u.tableTab;
    desk.querySelector('.table-stage-viewport').scrollTop=0;
    title.querySelector('h1').textContent=u.tableTab==='VICTORY'?'Paths to victory':u.tableTab==='CONGRESS'?'Maritime Congress':sections[u.tableTab][0];
    title.querySelector('small').textContent=s.blocs[s.humanId].name;
    title.querySelector('p').textContent=hints[u.tableTab];
    desk.querySelector('[data-table-tab][aria-selected=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  setDeskView(desk.dataset.view);
  const rival=s.blocs[u.selectedRival];
  const next=nextDecision(u);
  const step=desk.querySelector('[data-desk-next]');
  const count=desk.querySelector('#slip-staged-cnt').textContent;
  const orders=u.pickedOrders.map(id=>ORDER_MAP[id].name).join(' + ');
  const vote=s.congress?.floorMotion;
  const ballot=vote?('Ballot · '+u.congressVote+(u.ballotReviewed?'':' (default)')):'';
  const onBallot=next.dest==='FLOOR'&&u.tableTab==='CONGRESS'&&u.congressSubTab==='FLOOR';
  step.dataset.destination=next.label;
  step.dataset.keep=String(onBallot);
  step.textContent=(desk.dataset.view==='1'&&onBallot?'Keep Aye':next.label)+'  →';
  desk.querySelector('.turn-advice').innerHTML=`<small>Suggested next step</small><b>${next.label}</b><p>${next.tip}</p>`;
  desk.querySelector('.partner-link').innerHTML=`<small>Counterpart</small>${esc(rival?.name)}　⌃`;
  desk.querySelector('.orders-link').innerHTML=`<small>Review orders · ${u.pickedOrders.length}/2　 ·　Staged ${count}</small>${esc(orders||'No orders selected')}　⌃`;
  desk.querySelector('.review-context').innerHTML=`<strong>${esc(STRAIT_MAP[u.selectedStrait].title)} · ${esc(rival?.name)}</strong>
    ${ballot?'<button data-desk-view="FLOOR">'+ballot+' ↗</button>':''}
    ${u.redPhonePick?'<span>Cabinet · '+esc(u.redPhonePick)+'</span>':''}
    ${u.ult?'<span>Ultimatum · '+esc(u.intent)+' · '+u.stake+'</span>':''}
    <span>${u.pickedOrders.length===0?'You will hold both actions.':u.pickedOrders.length===1?'One action will go unused.':'Both actions assigned.'}</span>
    ${s.compromised.length?'<span>Compromised ministry · '+esc(s.compromised.join(', '))+'</span>':''}`;
  const inbox=(s.treatyOffers||[]).filter(o=>(o.respondent||o.partnerId)===s.humanId);
  if(inbox.length){
    const unanswered=inbox.filter(o=>!u.treatyResponses[o.id]).length;
    const badge=desk.querySelector('#tab-badge-ports');
    badge.textContent=unanswered?String(unanswered):'✓';
    badge.classList.toggle('warn',unanswered>0);
  }
  if(vote)desk.querySelector('#tab-badge-congress').textContent=u.ballotReviewed?u.congressVote:'Vote';
  desk.querySelectorAll('.standing-row').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pickRival===u.selectedRival)));
  desk.querySelectorAll('[data-rp]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.rp===u.redPhonePick)));
  desk.querySelector('#slip-combo').classList.toggle('has-combo',Boolean(u.pickedOrders.length===2&&desk.querySelector('#slip-combo').dataset.combo!=='NONE'));
}
