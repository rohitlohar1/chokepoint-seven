import {reviewSummary,assessment,inspection,advisory,ledger,seatLabel,routeSummary} from './briefing.js';
import { layoutPins } from './atlas.js';
import { mountHarbor } from './harbor.js';
import { colors, crest, passage } from './identity.js';
import { setDeskView, nextDecision, icon } from './strategy-desk.js';
import { SYNERGIES, SCENARIOS_DEF, SCENARIO_MAP, CAMPAIGN_PRESETS_DEF, BLOCS_DEF, BLOC_MAP, MINISTRIES_DEF, MINISTER_MAP, CRISIS_DECK, ORDERS_DEF, ORDER_MAP, STRAITS_DEF, STRAIT_MAP } from '../game/data.js';
import { Engine } from '../game/engine.js';
import { mountTacticalGlobe, mountShip } from './scenes.js';
import { escapeHTML as esc, cadenceLabel } from './relay-room.js';
import '../styles/cinema.css';
import '../styles/identity.css';

const button = (key, label, cls='', on=false) => `<button class="${cls}" data-scene="${key}" ${on?'aria-pressed="true"':''}>${label}</button>`;
const action = (key,label,cls='primary') => `<button class="${cls}" data-act="${key}">${label}</button>`;
const portrait = (m,c) => `<i class="portrait" style="background-position:${m.chars.indexOf(c)*20}% ${MINISTRIES_DEF.indexOf(m)*100/3}%"></i>`;
const mark = '<svg width="38" height="32" viewBox="0 0 38 32" fill="currentColor" aria-hidden="true"><path d="M0 2h38L25 14H13zm0 28h38L25 18H13z"/></svg>';
const pad = n => String(n).padStart(2,'0');
const mapHost = '<div class="orb"></div>';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const list = (items,fn) => items.map(fn).join('');

function titleScreen(u, sound) {
  const clock = new Date().toISOString().slice(11,16);
  return `<div class="titleArt" aria-hidden="true"><canvas></canvas></div>
    <header><strong>${mark} <span>Maritime Command</span></strong>${button('prefs','Settings','settings')}${button('audio', sound.isMuted()?'Sound off':'Sound on','audio')}</header>
    <main class="titles">
      <h1><svg viewBox="0 0 600 110" role="img" aria-label="Chokepoint"><text x="0" y="99" textLength="592" lengthAdjust="spacingAndGlyphs">CHOKEPOINT</text></svg></h1>
      <div class="tag">A game of global power</div>
      <nav aria-label="Main menu">
      ${recentRooms()?action('resume-relay','Resume online room',''):''}
      ${u.savedMeta?action('resume',`Continue <small>Turn ${pad(u.savedMeta.turn)}</small>`,''):''}
      ${button('new','New campaign')}${button('multi','Multiplayer')}${button('setup','Scenarios & saves')}${button('guide','How to play')}
      </nav>
    </main>
    ${button('explore',`<span class="signal">${icon('M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2q-10 10 0 20 10-10 0-20')}</span>Explore the world ↗`,'explore-world')}
    <footer><span><kbd>↑</kbd> <kbd>↓</kbd> Navigate　 <kbd>Enter</kbd> Select</span><span>01° 26′ N　 103° 32′ E　 /　${clock} UTC</span></footer>`;
}

const passageNotes={
  hormuz:'The Gulf’s narrow exit to the open ocean. Disruptions here can raise the Arabian Gulf Council’s treasury.',
  malacca:'The crossing between the Indian and Pacific oceans. Malacca Nusantara earns extra treasury while the passage stays open.',
  suez:'The canal linking the Mediterranean and Red Sea. Four nations share these home waters.',
  panama:'A shortcut between the Atlantic and Pacific, and the home route of the Mercosur–Andes Pact.',
  taiwan:'The island passage shared by the East Pacific Mandate and the Aukus–Coral Alliance.',
  natl:'A transatlantic crossing shared by the Americas Compact and the Eurasian Directorate.'
};

function worldExplorer(lane,showGlobe){
  const route=STRAIT_MAP[lane];
  const nations=BLOCS_DEF.filter(b=>b.homeId===lane);
  return `<main class="explorer"><section>
    <label>Maritime atlas　 /　 ${pad(STRAITS_DEF.indexOf(route)+1)} of 06</label>
    <h1>${esc(route.title)}</h1>
    <p>${passageNotes[lane]}</p>
    <div class="atlas-trade">${passage(lane)} Base trade · ${route.baseTrade}</div>
    <label>Start a campaign here</label>
    ${list(nations,b=>button('startat-'+BLOCS_DEF.indexOf(b),`${crest(b.id)}<span>${esc(b.name)}<small>${esc(b.passive)}</small></span> ↗`,'start-here'))}
  </section>
  <div class="atlas-model">${mapHost}
    ${showGlobe?`<div class="atlas-tools">${button('zoom-out','−')}${button('zoom-reset','Recenter')}${button('zoom-in','+')}</div>
    <small>Drag to rotate · Scroll or pinch to zoom</small>`:'<small>Choose a passage to see its trade and nations.</small>'}
  </div></main>`;
}

function recentRooms(){
  try{
    return JSON.parse(localStorage.getItem('chokepoint-recent')||'[]').map(r=>`<button class="option" data-act="resume-relay" data-code="${esc(r.roomCode)}">${esc(BLOC_MAP[r.nationId]?.name)} · ${esc(r.roomCode)}<small>Last seen ${esc(new Date(r.updated).toLocaleString())} · T${esc(r.turn)} · ${esc(r.status==='ACTIVE'?r.phase:r.status)} ${r.submitted?' · Locked':''} ${r.deadline?' · Due '+esc(new Date(r.deadline).toLocaleString()):''}</small></button>`).join('');
  }catch{return '';}
}
function multiplayer() {
  let rejoin = '';
  try {
    if (localStorage.getItem('chokepoint-last-room')) rejoin = action('resume-relay','Rejoin last room →','option');
  } catch {}
  return `<main class="report"><label>Multiplayer</label><h1>Choose a table</h1>
    ${button('shared','Shared device<small>Pass the chair between 2–4 players.</small>','option')}
    ${button('online','Host a room<small>Choose the scenario and invite friends.</small>','option')}
    ${button('join','Join a room<small>Find a table with an invite code.</small>','option')}
    ${rejoin}${recentRooms()}</main>`;
}

function joining(u) {
  return u.mode==='RELAY' && u.roomIntent==='JOIN';
}

function taken(u,id) {
  return joining(u) && u.roomPreview?.occupied.includes(id);
}

function roomSummary(preview) {
  if(!preview)return '<section><label>Private room</label><h2>Find your table</h2><p>Enter the code from your host to see the match settings and available nations.</p></section>';
  const nations=preview.occupied.map(id=>[BLOC_MAP[id]?.name||id,preview.occupants?.[id]||(preview.reservations?.includes(id)?'Reserved':'')].filter(Boolean).join(' · '));
  return `<section class="setup-fields" role="status">
    <label>Host settings</label><h2>${esc(SCENARIO_MAP[preview.scenarioId]?.name || SCENARIO_MAP.STANDARD.name)}</h2>
    <p>${esc(preview.maxTurns)} turns · ${esc(preview.difficulty)} · ${esc(cadenceLabel(preview.cadence))}</p>
    <small>World seed ${esc(preview.seed)} · Simulation ${esc(preview.simulation||1)} · ${esc(preview.rulesHash||'Legacy rules')}</small>
    <small>Rejoin from this browser. ${preview.cadence==='MANUAL'?'No timer. Inactive rooms expire after 72 hours.':`AI supplies missing decisions. ${preview.pauseOnMiss?'Two missed phases pause the clock.':''}`}</small>
    <label>At the table · ${nations.length} / 4</label><p>${esc(nations.join(' · '))}</p>
    ${preview.ownNation?`<small>Your seat · ${esc(BLOC_MAP[preview.ownNation]?.name)}</small>`:''}
  </section>`;
}

function setup(u,storage) {
  const online = u.mode === 'RELAY';
  const solo = u.mode === 'SOLO';
  const scenario = SCENARIO_MAP[u.scenarioId] || SCENARIO_MAP.STANDARD;
  const save = u.savedMeta;
  const settings = `<section class="setup-fields">
    <label>Scenario · ${u.rulesLabel||'Standard rules'}</label>
    <game-dropdown id="lobby-scenario" aria-label="Scenario preset">
      ${list(SCENARIOS_DEF, sc=>`<option value="${sc.id}" ${sc===scenario?'selected':''}>${esc(sc.name)}</option>`)}
    </game-dropdown>
    <p>${esc(scenario.summary)}</p>
    <label>Campaign length</label>
    <div class="row">${list(CAMPAIGN_PRESETS_DEF.filter(p=>u.scenarioId!=='TWO_CANALS'||p.maxTurns===15),p=>button('turns-'+p.maxTurns,p.maxTurns+' turns','',p.maxTurns===u.campaignTurns))}</div>
    <label for="input-seed">World seed</label>
    <div class="setup-pair"><input id="input-seed" inputmode="numeric" value="${esc(u.seedInput)}">${action('rand-seed','Randomize ↻','')}</div>
    <small>Reuse a seed to replay the same sequence of crises.</small>
  </section>`;
  const files = `<section class="setup-files">
    <label>Saved campaign</label>
    ${save?action('resume',`Continue →<small>${save.mode==='HOTSEAT'?'Shared device':'Solo'} · Turn ${save.turn} of ${save.maxTurns || 15}</small>`,'option'):'<p>No autosave on this device.</p>'}
    ${save?action('duplicate','Name a copy of autosave','option'):''}
    ${storage.slots().map(slot=>`<div><button class="option" data-act="resume" data-slot="${esc(slot.name)}">${esc(slot.name)}<small>${esc(BLOC_MAP[slot.nation]?.name)} · ${esc(SCENARIO_MAP[slot.scenario]?.name)} · ${esc(slot.difficulty)} · T${esc(slot.turn)}/${esc(slot.maxTurns)} · Rules ${esc(slot.simulation)} · ${esc(new Date(slot.savedAt).toLocaleDateString())}</small></button><button data-act="duplicate" data-slot="${esc(slot.name)}">Duplicate</button></div>`).join('')}
    ${action('import','Import save<small>Open a .json or .json.gz campaign file.</small>','option')}
    ${action('load-data-json','Load custom rules<small>Choose a game data file in JSON format.</small>','option')}
    <input id="file-data-json" type="file" accept=".json" hidden>
    <input id="file-import-lobby" type="file" accept=".gz,.json" hidden>
  </section>`;
  const room = `<section class="setup-fields">
    <label for="relay-name">Your name</label>
    <input id="relay-name" value="${esc(u.displayName)}" placeholder="2–24 characters" minlength="2" maxlength="24" required>
    <label for="relay-room">Room code</label>
    <div class="setup-pair"><input id="relay-room" value="${esc(u.roomCode)}" maxlength="40" required ${!joining(u)||u.roomPreview?'readonly':''}>
    ${joining(u)?(u.roomPreview?button('change','Change code'):''):action('new-relay-code','New code ↻','')}</div>
    ${joining(u)?'<p id="preview-error" role="alert" hidden></p>':`
    <p>Share the invite once you’ve chosen your nation and cabinet.</p>
    <label>Turn timer</label>
    <game-dropdown id="relay-cadence" aria-label="Turn timer">
      ${list([['MANUAL','No timer'],['2M','2 minutes'],['1H','1 hour'],['24H','24 hours']],([id,name])=>`<option value="${id}" ${u.cadence===id?'selected':''}>${name}</option>`)}
    </game-dropdown>
    <small>${u.cadence==='2M'?`Up to ${2*(u.campaignTurns+(u.campaignTurns===15?2:4))} minutes on the clocks, including summits.`:u.cadence==='MANUAL'?'No deadline. Inactive rooms expire after 72 hours.':'AI steps in for missed orders and votes.'}</small>
    ${u.cadence==='2M'?`<label><input type="checkbox" id="pause-misses" style="width:auto" ${u.pauseOnMiss?'checked':''}> Pause after two consecutive misses</label>`:''}
    `}
  </section>`;
  const shared = `<section><label>Local multiplayer</label><h2>One device, 2–4 players</h2>
    <p>Choose seats in play order. Reloading restores the last completed round. Anyone with the save file can inspect it.</p>
    <div class="row">${button('quick','Shared cabinet','',!u.privateCabinets)}${button('private','Private cabinets','',u.privateCabinets)}</div>
    <p>Pass the device when the next flag appears. Each player takes a private turn.</p></section>`;
  return `<main class="setup-page"><label>${solo?'Campaign archive':'Multiplayer'}</label>
    <h1>${solo?'Scenarios &amp; saves':online?(joining(u)?'Join a room':'Host a room'):'Shared device'}</h1>
    <div class="split">${online?room+(joining(u)?roomSummary(u.roomPreview):settings):settings+(solo?files:shared)}</div></main>`;
}

export function handoverView(bloc,turn,stage,name) {
  return `<div class="film handover identified" style="${colors(bloc.id)}"><main class="report">
    <label>Shared device　 /　 Turn ${pad(turn)} · ${stage==='VOTE'?'Summit':stage==='REPORT'?'Private report':stage==='CABINET'?'Cabinet':stage==='RESUME'?'Resume':'Orders'}</label>
    ${crest(bloc.id)}<h1>Pass to ${esc(name||bloc.name)}</h1>
    <p>${esc(bloc.name)} · Only the next player should open this briefing. Reloading restarts an unfinished round.</p>
    ${action('accept-handover','Take the chair →')}</main></div>`;
}

function nations(u) {
  const b=BLOCS_DEF[u.lobbyIdx];
  const shared=u.mode==="HOTSEAT";
  return `<main class="split">
    <section><label>01 / 02　·　${u.mode==='RELAY'?'Room '+esc(u.roomCode):shared?'Shared device':'Campaign'} · ${joining(u)?u.roomPreview.maxTurns:u.campaignTurns} turns</label>
    <h1>${shared?'Choose 2–4 nations':'Choose a nation'}</h1>
    ${shared?`<p role="status">${u.hotseatIds.length} selected · ${u.hotseatIds.map(id=>esc(BLOC_MAP[id].name)).join(' / ')}</p>`:''}
    ${shared?list(u.hotseatIds,(id,i)=>`<label>${i+1} · ${esc(BLOC_MAP[id].name)} <input id="seat-${id}" maxlength="24" value="${esc(u.seatNames?.[id]||'')}" placeholder="Player name"></label>`):''}
    ${joining(u)?'<small role="status" id="availability">Availability updates every 7 seconds. Continue to reserve for 90 seconds.</small>':''}
    <div class="grid nations">${list(BLOCS_DEF,(x,i)=>button('bloc-'+i,`${crest(x.id)}<span>${esc(x.name)}<small>${taken(u,x.id)?esc(u.roomPreview.occupants?.[x.id]||'Reserved'):esc(x.passive)}</small></span>`,'',shared?u.hotseatIds.includes(x.id):b===x))}</div>
    ${joining(u)?`<p>${esc(u.roomPreview.difficulty)} · ${esc(cadenceLabel(u.roomPreview.cadence))}</p>`:`<div class="row">${list(['Standard','Hardcore','Chaos'],d=>button('level-'+d,d,'',u.difficulty===d))}</div>`}
    </section>
    <section class="nation">${mapHost}<div class="nation-signature">${crest(b.id)}<div><label>${esc(b.home)}　 /　 ${esc(b.passive)}</label><h2>${esc(b.name)}</h2></div></div>
    <p>${esc(b.text)}</p><small>Treasury ${b.stats.treasury}　 Stability ${b.stats.stability}　 Influence ${b.stats.influence}</small>
    </section></main>`;
}

function cabinet(u){
  const m=MINISTRIES_DEF.find(x=>x.id===u.activeMinistryTab);
  const chosen=m.chars.find(c=>c.id===u.cabinetDraft[m.id]);
  const team=MINISTRIES_DEF.map(x=>MINISTER_MAP[u.cabinetDraft[x.id]]);
  const benefits=SYNERGIES.filter(x=>x.ministers.every(id=>team.some(c=>c.id===id))).map(x=>x.text);
  const shield=team.find(c=>c.modifiers?.compromiseRiskMultiplier<1);
  if(shield)benefits.push(shield.name+' reduces cabinet compromise risk.');
  return `<main><label>02 / 02　·　${u.mode==='HOTSEAT'&&!u.privateDrafts?'Shared cabinet · '+u.hotseatIds.length+' players':esc(BLOCS_DEF[u.lobbyIdx].name)}</label>${joining(u)&&u.holdUntil?action('extend-hold','Reserved until '+esc(new Date(u.holdUntil).toLocaleTimeString())+' · Extend 90s',''):''}<div class="cabinet-title"><h1>Appoint your cabinet</h1>${action('rand-cabinet','Randomize ↻','')}</div>
    <div class="row ministries">${list(MINISTRIES_DEF,x=>button('min-'+x.id,`${esc(x.name)}<small>${esc(MINISTER_MAP[u.cabinetDraft[x.id]].name)}</small>`,'',x===m))}</div>
    <div class="candidates">${list(m.chars,(c,i)=>button('char-'+i,`${portrait(m,c)}${esc(c.name)}`,'',chosen===c))}</div>
    <article><label>${esc(chosen.tag)}</label><p>${esc(chosen.perk)}</p><small>${esc(chosen.flaw)}</small><small>Cabinet line · ${esc(chosen.redPhone)}</small>
      ${list(benefits,text=>`<small class="benefit">✓ ${esc(text)}</small>`)}</article></main>`;
}

function cable(u){
  const s=u.state, c=CRISIS_DECK.find(x=>x.id===s.activeCrisisId)||CRISIS_DECK[0];
  const o=c.options.find(x=>x.key===u.cableOptKey)||c.options[1];
  const mods=Engine.cabinetModifiers(s,s.humanId);
  const stats=s.blocs[s.humanId].stats;
  return `<main class="split"><section class="paper"><label>Flash　 /　${esc(c.station)}　 ${esc(c.time)}</label>
    <h2>${esc(c.title.replace(/<br\s*\/?>/gi,' '))}</h2>
    <p>${esc(c.p1)}</p><p>${esc(c.p2Pre)}<b>${esc(BLOC_MAP[c.suspectId]?.name)}</b>${esc(c.p2Post)}</p><p>${esc(c.p3)}</p>
    <label>Confidence　 ${esc(c.conf)}</label>${assessment(s)}</section>
    <section><label>Morning cable　 /　 Choose your response</label>
    ${list(c.options,x=>button('opt-'+x.key,`<b>${x.key}　${esc(x.title)}</b><small>${esc(x.text)}</small><em>${esc(x.cost)}　${esc(x.risk)}</em>`,'option',x===o))}
    <small>Projected after response</small>
    <div class="forecast">${list([['treasury',0,140],['influence',0,99,mods.cableInfluenceBonus],['cred',0,100],['stability',5,100,mods.cableStabilityBonus]],([k,min,max,bonus])=>`<span>${k}<b>${stats[k]} → ${Math.max(min,Math.min(max,stats[k]+(o.d[k]||0)+(bonus||0)))}</b></span>`)}</div>
    </section></main>`;
}

function office(u){
  const s=u.state, lane=s.straits[u.selectedStrait], me=s.blocs[s.humanId];
  const next=nextDecision(u);
  const draft=u.pickedOrders.map(id=>ORDER_MAP[id].name).join(' + ');
  const nav=[
    ['news','wire','Shipping wire','Route conditions & news','M3 5h14v15H5a2 2 0 0 1-2-2zM17 10h4v8a2 2 0 0 1-2 2h-2M7 10h6M7 14h6'],
    ['phone','phone','Cabinet line',s.redPhoneCd?`Ready in ${s.redPhoneCd} turns`:u.redPhonePick?'Directive queued':'Optional directive','M4 4h5l1 5-3 2q2 4 6 6l2-3 5 1v5Q5 21 4 4Z'],
    ['files','files','State dossiers','Treaties, research & victory','M2 6h8l2 3h10v11H2zM2 10h20']
  ];
  return `<main class="stations">
    <section>
      <label>Situation room　 /　 Turn ${pad(s.turn)}</label>
      <h1>${esc(me.name)}</h1>
      <div class="advantage">${crest(me.id)}<div><b>${esc(me.passive)}</b><small>${esc(BLOC_MAP[me.id].text)}</small></div></div>
      <dl>${list(['stability','influence','intel'],k=>`<div><dt>${k}</dt><dd>${me.stats[k]}</dd></div>`)}</dl>
      ${advisory(u)}<label>Next decision</label><h2>${next.label}</h2><p>${next.tip}</p>
      ${button('orders',`${passage(lane.id)}<span>${esc(STRAIT_MAP[lane.id].title)} · ${esc(lane.status)} · Trade ${lane.trade}</span><small>${u.pickedOrders.length}/2 orders　${esc(draft||'No orders drafted')} · Edit →</small>`,'world')}
    </section>
    <div class="office-tools">${button('review','Review decisions →')}${ledger(s)}${list(nav,([key,cls,name,desc,path])=>button(key,icon(path)+`<span>${name}<small>${esc(desc)}</small></span>`,cls))}</div>
    <button class="ship" data-scene="orders" aria-label="Open the world table"></button>
  </main>`;
}

function officeAction(u){
  const {dest,label}=nextDecision(u);
  return button(dest==='2'?'review':dest==='FLOOR'?'ballot':dest==='PORTS'?'offers':'orders',label+' →','primary');
}

function orders(u){
  const s=u.state, lane=s.straits[u.selectedStrait], pair=Engine.comboFor(...u.pickedOrders);
  return `<main class="split"><section class="nation">${mapHost}
    <div class="grid routes">${list(u.sortTrade?[...STRAITS_DEF].sort((a,b)=>s.straits[b.id].trade-s.straits[a.id].trade):STRAITS_DEF,x=>button('lane-'+x.id,passage(x.id)+esc(x.title)+'<small>'+esc(s.straits[x.id].status)+' · '+s.straits[x.id].trade+'</small>','',x.id===(u.inspected||lane.id)))}</div>
    <div class="row">${button('sort',u.sortTrade?'Default order':'Sort by trade')}${u.light?'':button('projection',u.mapViewMode==='3D'?'Chart':'Globe')}</div>
    ${inspection(u)}
    </section><section><label>World table　 /　${esc(STRAIT_MAP[lane.id].title)}　·　Trade ${lane.trade}</label>
    <h1>Issue orders</h1>
    <label>Counterpart <game-dropdown id="counterpart" aria-label="Counterpart">${list(BLOCS_DEF.filter(b=>b.id!==s.humanId),b=>`<option value="${b.id}" ${b.id===u.selectedRival?'selected':''}>${esc(b.name)} · ${esc(seatLabel(u,b.id))}</option>`)}</game-dropdown></label>
    <div class="grid orders">${list(ORDERS_DEF,(x,i)=>button('pick-'+x.id,`<em>${i+1}　/　${Engine.orderCost(s,s.humanId,x.id)} TR</em><b>${esc(x.name)}</b><small>${esc(x.effect)}</small>`,'',u.pickedOrders.includes(x.id)))}</div>
    <small>${pair?esc(pair.name+' · '+pair.text):'Select up to two orders. A third replaces the oldest.'}</small></section></main>`;
}

function review(u){
  const s=u.state;
  return `<main class="paper report"><label>Presidential authorization　 /　${pad(s.turn)}</label>
    <h2>${esc(STRAIT_MAP[u.selectedStrait].title)}</h2><p>Counterpart · ${esc(BLOC_MAP[u.selectedRival].name)}</p>
    ${list(u.pickedOrders,id=>`<p><b>${esc(ORDER_MAP[id].name)}　 /　${Engine.orderCost(s,s.humanId,id)} TR</b><br>${esc(ORDER_MAP[id].effect)}</p>`)||'<p>Hold all orders this turn.</p>'}
    ${u.redPhonePick?'<p>Cabinet line · '+esc(MINISTER_MAP[s.cabinet[u.redPhonePick]].redPhone)+'</p>':''}
    <label>Order cost　 ${u.pickedOrders.reduce((n,id)=>n+Engine.orderCost(s,s.humanId,id),0)} / ${s.blocs[s.humanId].stats.treasury} TR</label>
    ${reviewSummary(u)}
    <div class="row">${button('phone','Cabinet line')}${button('offers','Treaties')}${button('detail','Strategy desk')}</div>
    <p>Signing ends this turn.</p></main>`;
}

function phone(u){
  const s=u.state;
  return `<main class="report"><label>Cabinet line　 /　${s.redPhoneCd?'Available in '+s.redPhoneCd+' turns':'Choose one directive'}</label>
  ${list(MINISTRIES_DEF,m=>{
    const c=MINISTER_MAP[s.cabinet[m.id]];
    return button('call-'+m.id,portrait(m,c)+esc(c.name)+(s.compromised.includes(m.id)?' · Compromised':'')+'<small>'+esc(c.redPhone)+'</small>','option',u.redPhonePick===m.id);
  })}</main>`;
}

function broadcast(u,idx){
  const s=u.state, dispatch=s.lastResolution?.dispatch;
  const t=s.lastResolution?.tiers[idx];
  const lead=dispatch&&idx===0;
  return `<main class="bulletin"><label>World Maritime Service　 /　${lead?'Lead story':t?esc(t.name):'Shipping report'}</label>
  <h2>${lead?esc(dispatch.leadTitle):t?esc(t.event):'Global tension at '+s.tension+'%'}</h2>
  ${lead?'<p>'+esc(dispatch.leadBody)+'</p>':''}
  ${s.mode==='RELAY'&&u.personalLog?.at(-1)?.includes('AI substitution')?'<p>AI supplied your missing decision this phase.</p>':''}
  ${ledger(s)}
  ${t?`<div class="row">${list(s.lastResolution.tiers,(_,i)=>button('story-'+i,pad(i+1),'',idx===i))}</div>`:''}
  <p>${list(STRAITS_DEF,x=>button('reportlane-'+x.id,`${passage(x.id)}${esc(x.title)} · ${esc(s.straits[x.id].status)}`))}</p></main>`;
}

export function createCinema(u,sound,render,disposeLegacy,{storage,newRelayRoomCode,previewRoom,rejoinRoom,refreshSeats}){
  function selectLane(id) {
    const index=BLOCS_DEF.findIndex(b=>b.homeId===id&&!taken(u,b.id));
    if(index>=0)u.lobbyIdx=index;
  }
  let harbor, ship, view='title', phase='', globe, story=0, timer, returnView, orbit;
  const root=document.getElementById('app');
  const defaults={BLOC:'nations',CABINET:'cabinet',CABLE:'cable',TABLE:'office',RESOLUTION:'broadcast'};
  let explored='malacca',reportLane=null,reportScroll=0,orderCamera=null,reviewScroll=0;
  const back={explore:'title',guide:'title',multi:'title',setup:'title',nations:'title',orders:'office',phone:'office',news:'office',review:'orders',files:'office'};
  function clear(){
    clearTimeout(timer);
    ship?.dispose();
    ship=null;
    harbor?.dispose();
    harbor=null;
    if(view==='orders'&&globe&&u.state)orderCamera={turn:u.state.turn,id:u.state.humanId,pose:globe.snapshot?.()};
    globe?.dispose();
    globe=null;
    orbit=null;
  }
  function clearInvite(){
    const url=new URL(location.href);
    if(!url.searchParams.has('room'))return;
    url.searchParams.delete('room');
    history.replaceState(history.state,'',url);
  }
  function go(next){
    if(view==='review')reviewScroll=root.querySelector('.film')?.scrollTop||0;
    if(next==='title'||next==='multi')clearInvite();
    if(next==='title')u.mode='SOLO';
    if(next!==view)clear();
    view=next;
    render();
  }
  function detailed(tab){
    returnView=view;
    if(tab)u.tableTab=tab;
    go('detail');
  }
  function draw(){
    const s=u.state;
    const key=s?s.phase+s.turn:u.lobbyStep;
    if(phase!==key){
      clear();
      orderCamera=null;reportLane=null;reviewScroll=0;
      if(phase) view=defaults[s?.phase||u.lobbyStep]||'detail';
      phase=key;
      story=0;
    }
    if(s && (view==='detail'||u.coachActive)){
      if(root.querySelector('.film'))root.replaceChildren();
      return false;
    }
    disposeLegacy();
    clearTimeout(timer);
    const previous=root.querySelector('.film');
    const active=document.activeElement?.dataset.scene;
    const same=previous?.classList.contains(view);
    const y=previous?.scrollTop||0;
    document.documentElement.classList.toggle('large-print',!!u.large);
    document.documentElement.classList.toggle('still',!!u.still);
    if(!same&&view==='broadcast')sound.cue('wire');
    if(!same&&view==='review')sound.cue('stamp');
    const stats=s?.blocs[s.humanId].stats;
    const views={
      explore:[()=>worldExplorer(explored,u.mapViewMode==='3D'&&!u.light),button('title','← Menu'),`<div class="atlas-pages">${button('step-prev','← Previous')}${button('step-next','Next passage →','primary')}</div>`],
      setup:[()=>setup(u,storage),button(u.mode==='SOLO'?'title':'multi','← Back'),button('proceed',joining(u)&&!u.roomPreview?'Find room →':joining(u)&&u.roomPreview.ownNation?'Rejoin room →':u.mode==='HOTSEAT'?'Choose nations →':'Choose a nation →','primary')],
      nations:[nations,button('settings',u.mode==='SOLO'?'Advanced setup':'← Match settings'),u.mode==='HOTSEAT' && u.hotseatIds.length<2?'<button class="primary" disabled>Choose at least two nations</button>':action('go-cabinet','Choose cabinet →')],
      cabinet:[cabinet,action('back-bloc','← Nations',''),action('launch',u.mode==='RELAY'?'Enter room →':u.privateDrafts?'Confirm cabinet →':'Begin campaign →')],
      cable:[cable,button('detail','Full briefing'),action('send-cable','Send response →')],
      office:[office,button('detail','Strategy desk'),view==='office'?officeAction(u):''],
      orders:[orders,button('office','← Situation room'),button('review','Review orders →','primary')],
      review:[review,button('orders','← Edit orders'),action('seal-transmit','Sign & end turn')],
      phone:[phone,'',button('office','Return to desk →','primary')],
      files:[()=>`<main class="report"><label>State dossiers</label>${list(['CONTRACTS','PORTS','CONGRESS','DOCTRINE','CAMPAIGN','VICTORY'],(id,i)=>button('tab-'+id,['Shipping contracts','Ports & treaties','Congress','Doctrine & specialists','Research & supply','Victory mandates'][i],'option'))}</main>`,'',button('office','Return to desk →','primary')],
      news:[()=>broadcast(u,story),'',button('office','Return to desk →','primary')],
      passageReport:[()=>`<main class="split"><section>${mapHost}</section><section>${routeSummary(s,reportLane)}</section></main>`,button('backstory','← Return to report'),''],
      broadcast:[()=>broadcast(u,story),button('detail','Full report'),action('continue-res','Continue →')],
      multi:[multiplayer,'',button('title','← Main menu')],
      prefs:[()=>`<main class="report"><label>Presentation</label><h1>Settings</h1>
        ${button('audio',sound.isMuted()?'Sound off':'Sound on','option')}
        ${button('still','Static harbor & reduced motion','option',u.still)}
        ${button('light','Lightweight graphics · 2D charts','option',u.light)}
        ${button('large','Large text','option',u.large)}
        ${u.light?'':button('projection',u.mapViewMode==='3D'?'Map · 3D globe':'Map · Chart & routes','option')}</main>`,'',button('title','← Main menu')],
      guide:[()=>`<main class="report"><label>Field manual</label><h1>How to play</h1><p>Keep your nation stable and compete for power over ${u.campaignTurns} turns. Check Victory mandates in State dossiers for scoring.</p><p>Choose a nation and cabinet. Each morning, read the cable and send one response. The projected numbers show its immediate impact.</p><p>At the world table choose a route, a counterpart and up to two orders. Use the cabinet line for an extra directive. Review and sign to end the turn.</p><p>Start a guided campaign for a walkthrough of the controls. Choose Strategy desk in the situation room to tour all seven tabs.</p></main>`,button('setup','Advanced setup'),'<button class="guided-start" data-guide-start data-scene="new">Guided campaign →</button>']
    };
    const [body,left,right]=views[view]||[];
    const identity=s?.humanId || (['nations','cabinet'].includes(view)?BLOCS_DEF[u.lobbyIdx].id:null);
    root.innerHTML=`<div style="${identity?colors(identity):''}" class="film ${view} ${identity?'identified':''} ${same?'steady':''}">${view==='title'?titleScreen(u,sound):`
      <header>${action('home',mark+'<span>Menu</span>','brand')}
      ${s?`<strong>${crest(s.humanId)}${esc(BLOC_MAP[s.humanId].name)}　 /　 Turn ${pad(s.turn)} of ${s.maxTurns}</strong><span>${stats.treasury} TR　·　Tension ${s.tension}%</span>`:identity?`<strong>${crest(identity)}${esc(BLOC_MAP[identity].name)}</strong>`:'<strong>Chokepoint</strong>'}
      ${(['guide','multi','setup','explore'].includes(view)||u.mode!=='SOLO')?'':'<button class="field-help" data-guide-open>? Guide</button>'}
      ${button('audio',sound.isMuted()?'Sound off':'Sound on','audio')}</header>
      ${body(u)}
      <footer>${left||'<span></span>'}${right}</footer>`}</div>`;
    if(view==='review'&&!same)root.firstChild.scrollTop=reviewScroll;
    if(same){
      root.firstChild.scrollTop=y;
      if(active)root.querySelector(`[data-scene="${active}"]`)?.focus({preventScroll:true});
    }
    ship?.dispose();
    ship=null;
    root.querySelectorAll('[data-scene^="turns-"],[data-scene^="level-"],[data-scene^="pick-"],[data-scene^="opt-"],[data-scene^="call-"],[data-scene^="bloc-"],[data-scene^="char-"],[data-scene^="lane-"]').forEach(b=>{
      if(!b.hasAttribute('aria-pressed'))b.setAttribute('aria-pressed','false');
    });
    if(view==='nations'&&joining(u))timer=setTimeout(refreshSeats,7000);
    if(view==='nations')root.querySelectorAll('[data-scene^="bloc-"]').forEach((tile,i)=>{tile.style.cssText=colors(BLOCS_DEF[i].id);tile.disabled=!!taken(u,BLOCS_DEF[i].id);});
    if(view==='phone'&&s.redPhoneCd)root.querySelectorAll('.option').forEach(b=>b.disabled=true);
    if(view==='title'){
      harbor?.dispose();
      if(!u.still&&!u.light)harbor=mountHarbor(root.querySelector('.titleArt canvas'));
    }
    if(view==='office'&&!u.still&&!u.light)ship=mountShip(root.querySelector('.ship'),s.straits[u.selectedStrait].trade);
    const host=root.querySelector('.orb');
    if(host&&(u.mapViewMode!=='3D'||u.light)){
      host.classList.add('chart-list');
      host.innerHTML=list(STRAITS_DEF,l=>button('sea-'+l.id,passage(l.id)+esc(l.title)));
    }else if(host){
      const lane=view==='passageReport'?reportLane:view==='explore'?explored:s?(u.inspected||u.selectedStrait):BLOCS_DEF[u.lobbyIdx].homeId;
      if(orbit)host.replaceWith(orbit);
      else {
        orbit=host;
        const pins=document.createElement('div');
        pins.className='orb-pins';
        pins.innerHTML=`<svg class="leaders" aria-hidden="true"></svg>${list(STRAITS_DEF,st=>`<button data-scene="sea-${st.id}" data-pick-strait="${st.id}" class="sea-name">${esc(st.title)}</button>`)}`;
        globe=mountTacticalGlobe(host,{onUnavailable(){u.mapViewMode='2D';clear();render();},selectedStrait:lane,autoSpin:false,onProject:points=>layoutPins(pins,points),onPickStrait:id=>{
          if(view==='passageReport')reportLane=id;
          else if(view==='explore')explored=id;
          else if(s)u.inspected=id;
          else selectLane(id);
          render();
        }});
        host.append(pins);
        if(s)globe.updateState(s,lane);
      }
      orbit.querySelectorAll('.sea-name').forEach(pin=>pin.setAttribute('aria-pressed',String(pin.dataset.pickStrait===lane)));
      if(orbit.dataset.center!==lane){
        globe.focusStrait(lane);
        if(view==='orders'&&!orbit.dataset.center&&orderCamera?.turn===s.turn&&orderCamera.id===s.humanId)globe.restore?.(orderCamera.pose);
        orbit.dataset.center=lane;
      }
    }
    if(view==='broadcast'&&!u.still&&!reduce.matches&&story<s.lastResolution.tiers.length-1){
      const advance=()=>{
        if(document.querySelector('.field-guide[open]'))timer=setTimeout(advance,4800);
        else {story++;render()}
      };
      timer=setTimeout(advance,4800);
    }
    return true;
  }

  root.addEventListener('click',e=>{
    const key=e.target.closest('[data-scene]')?.dataset.scene;
    if(!key)return;
    const [op,id]=key.split('-');
    sound.click();
    switch(op){
      case 'light':case 'still':case 'large':case 'projection':
        if(op==='projection')u.mapViewMode=u.mapViewMode==='3D'?'2D':'3D';
        else u[op]=!u[op];
        try{localStorage.setItem('chokepoint-settings',JSON.stringify({still:u.still,large:u.large,light:u.light,mapViewMode:u.mapViewMode}));}catch{}
        clear();break;
      case 'audio':sound.toggle();e.target.textContent=sound.isMuted()?'Sound off':'Sound on';return;
      case 'phone':sound.cue('line');return go('phone');
      case 'sea':
        if(view==='passageReport')reportLane=id;
          else if(view==='explore')explored=id;
        else if(u.state)u.inspected=id;
        else selectLane(id);
        break;
      case 'step': {
        const index=STRAITS_DEF.findIndex(st=>st.id===explored);
        explored=STRAITS_DEF[(index+(id==='prev'?-1:1)+STRAITS_DEF.length)%STRAITS_DEF.length].id;
        break;
      }
      case 'zoom':
        globe?.zoom(id);
        if(id==='reset')globe?.focusStrait(explored);
        return;
      case 'startat':case 'new':
        if(op==='startat')u.lobbyIdx=Number(id);
        sound.cue('harbor');u.mode='SOLO';u.seedInput=String(crypto.getRandomValues(new Uint32Array(1))[0]||1);u.campaignTurns=15;u.scenarioId='STANDARD';u.coachActive=false;return go('nations');
      case 'online':case 'join':
        u.mode='RELAY';
        u.roomIntent=op==='online'?'HOST':'JOIN';
        u.roomCode=op==='online'?newRelayRoomCode():'';
        u.roomPreview=null;
        return go('setup');
      case 'change':
        u.roomPreview=null;
        return go('setup');
      case 'shared':case 'setup':
        u.mode=op==='shared'?'HOTSEAT':'SOLO';
        return go('setup');
      case 'private':case 'quick':u.privateCabinets=op==='private';break;
      case 'settings':return go('setup');
      case 'turns':u.campaignTurns=Number(id);break;
      case 'proceed': {
        if(u.mode==='RELAY'){
          const name=root.querySelector('#relay-name'),code=root.querySelector('#relay-room');
          if(joining(u)&&!u.roomPreview){
            if(code.reportValidity())previewRoom();
            return;
          }
          const clean=name.value.trim().replace(/\s+/g,' ');
          name.setCustomValidity(clean.length<2||/[\p{Cc}\p{Cf}]/u.test(clean)?'Enter a name with 2–24 characters.':'');
          if(!name.reportValidity()||!code.reportValidity())return;
          if(joining(u)&&u.roomPreview.ownNation)return rejoinRoom();
        }
        return go('nations');
      }
      case 'detail':return detailed(u.state?.phase==='TABLE'?'ORDERS':null);
      case 'tab':return detailed(id);
      case 'ballot':u.congressSubTab='FLOOR';return detailed('CONGRESS');
      case 'offers':u.treatyPanel='INBOX';return detailed('PORTS');
      case 'review':return go('review');
      case 'return':return go(returnView||'office');
      case 'bloc': {
        if(u.mode==='HOTSEAT'){
          const nation=BLOCS_DEF[Number(id)].id;
          if(u.hotseatIds.includes(nation))u.hotseatIds=u.hotseatIds.filter(x=>x!==nation);
          else if(u.hotseatIds.length<4)u.hotseatIds.push(nation);
          else {
            root.querySelector('[role=status]').textContent='Four seats filled. Deselect a nation to replace it.';
            return;
          }
        }
        u.lobbyIdx=Number(id);
        break;
      }
      case 'level':u.difficulty=id;break;
      case 'min':u.activeMinistryTab=id;break;
      case 'char':u.cabinetDraft[u.activeMinistryTab]=MINISTRIES_DEF.find(m=>m.id===u.activeMinistryTab).chars[id].id;break;
      case 'opt':u.cableOptKey=id;break;
      case 'lane':u.inspected=id;break;
      case 'pin':u.pinnedLane=u.pinnedLane===(u.inspected||u.selectedStrait)?null:u.inspected||u.selectedStrait;break;
      case 'sort':u.sortTrade=!u.sortTrade;break;
      case 'target':u.selectedStrait=u.inspected||u.selectedStrait;break;
      case 'setrival':u.selectedRival=u.inspectedNation||u.selectedRival;break;
      case 'dismiss':u.dismissedRisk=u.state.turn;break;
      case 'inspect':u.inspected=id;return go('orders');
      case 'passage':
        u.draftTreaty={partnerId:u.inspectedNation||u.selectedRival,type:'PASSAGE',compensation:3,duration:2,straitId:u.inspected||u.selectedStrait};
        u.treatyPanel='OFFER';return detailed('PORTS');
      case 'call':if(!u.state.redPhoneCd)u.redPhonePick=u.redPhonePick===id?null:id;break;
      case 'pick':
        u.pickedOrders=u.pickedOrders.includes(id)?u.pickedOrders.filter(x=>x!==id):[...u.pickedOrders,id].slice(-2);
        if(Engine.comboFor(...u.pickedOrders))sound.fusion();
        break;
      case 'reportlane':reportLane=id;reportScroll=root.firstChild.scrollTop;return go('passageReport');
      case 'backstory':go(u.state.phase==='RESOLUTION'?'broadcast':'news');root.firstChild.scrollTop=reportScroll;return;
      case 'story':story=Number(id);break;
      default:return go(op);
    }
    render();
  });
  root.addEventListener('change',e=>{if(e.target.id==='counterpart')u.selectedRival=e.target.value;
    if(e.target.id==='inspect-nation'){u.inspectedNation=e.target.value;render();const panel=root.querySelector('.route-tools details:last-child');if(panel)panel.open=true;}});
  return {
    draw,
    home(){clearInvite();clear();phase='';view='title';u.coachActive=false;u.mode='SOLO';},
    resume(){clear();phase='resume';},
    restart(){clear();phase='';view='nations';},
    review(){u.coachActive=false;go('review');},
    cabinet(){clear();phase='';view='cabinet';},
    invite(){clear();phase='';view='setup';},
    decorate(){
      if(u.state&&['CABLE','RESOLUTION','TABLE'].includes(u.state.phase)&&!u.coachActive){
        returnView=defaults[u.state.phase];
        root.querySelector('[data-act="home"]')?.insertAdjacentHTML('afterend',button('return',u.state.phase==='TABLE'?'← Room':'← Brief','film-return'));
      }
    },
    key(e){
      if(!root.querySelector('.film'))return false;
      if(e.altKey||e.ctrlKey||e.metaKey||e.target.closest('game-dropdown'))return true;
      if(view==='cabinet'&&e.key==='Escape')root.querySelector('[data-act="back-bloc"]').click();
      else if(view==='explore'&&['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();
        root.querySelector(e.key==='ArrowLeft'?'[data-scene="step-prev"]':'[data-scene="step-next"]').click();
      }
      else if(view==='office'&&e.key.toLowerCase()==='o')go('orders');
      else if(view==='title'&&['ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault();
        const buttons=[...root.querySelectorAll('nav button,.explore-world')],i=buttons.indexOf(document.activeElement);
        buttons[i<0?0:(i+(e.key==='ArrowUp'?-1:1)+buttons.length)%buttons.length].focus();
      }else if(view==='title'&&e.key==='Enter'&&e.target.tagName!=='BUTTON')root.querySelector('nav button').click();
      else if(e.key==='Escape'&&u.mode!=='SOLO'&&['setup','nations'].includes(view))go(view==='setup'?'multi':'setup');
      else if(e.key==='Escape'&&back[view])go(back[view]);
      else if(view==='orders'&&ORDERS_DEF[Number(e.key)-1])root.querySelectorAll('[data-scene^="pick-"]')[Number(e.key)-1].click();
      else if(view==='cable'&&/^[abc]$/i.test(e.key))root.querySelector('[data-scene="opt-'+e.key.toUpperCase()+'"]').click();
      return true;
    }
  };
}
