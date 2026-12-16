import {budget,publicRecap,ledger} from './ui/briefing.js';
import { colors, crest } from './ui/identity.js';
import './ui/dropdown.js';
import { createFieldGuide } from './ui/first-turn.js';
import { createCinema, handoverView } from './ui/cinema.js';
import './styles/resolution.css';
import './styles/relay.css';
import './styles/social.css';
import './styles/phase1.css';
import './styles/command-deck.css';
import './styles/strategy.css';
import './styles/assembly.css';
import './styles/atlas.css';
import { SEA_COLORS, layoutPins, syncChart } from './ui/atlas.js';
import { operationsNav, turnBar, updateDesk, setDeskView, nextDecision } from './ui/strategy-desk.js';
import {RoomHub, playerName, friendStandings, turnStandingsView} from './ui/room-hub.js';
import {escapeHTML, connectionLabel, relayDeadline, countdownLabel, relayReadiness, relayRoomView, relayConnectionView} from './ui/relay-room.js';
import {
  renderContractSvgArcs, renderPortMapPins, renderContractsPane, renderPortsTreatiesPane,
  renderVictoryMandatePane, renderStagedEconomicSummary, renderAftermathLedger, renderDebriefVictorySummary
} from './ui/phase1-panels.js';
import { renderCongressPane, renderDoctrineSpecialistsPane } from './ui/phase2-panels.js';
import { renderCampaignPane, renderDebriefChronicle } from './ui/phase3-panels.js';
import { mountTacticalGlobe } from './ui/scenes.js';
import {
  renderTutorialModal, renderLiveCoachBar, markTutorialSeen,
  disposeTutorialGlobe, getTourKeyForContext, getSectionSteps
} from './ui/tutorial.js';
import { createStorage, MAX_SAVE_BYTES } from "./game/storage.js";
import { RelayClient } from "./net/relay.js";
import {
  MAP_SVG_URI, BLOCS_DEF, BLOC_MAP, MINISTRIES_DEF, MINISTER_MAP, STRAITS_DEF, STRAIT_MAP,
  ORDERS_DEF, ORDER_MAP, COMBOS_DEF, STATE_STYLE, DEFCON_META, CRISIS_DECK, BLACK_SWANS,
  AI_CONFIG, CABLE_TWISTS, CAUSAL_RULES, SUMMIT_DEFS,
  SCENARIO_MAP, getSummitTurns, getSummitDef, COVERT_OP_MAP,
  PORTS_DEF, TREATY_TYPE_MAP, CONGRESS_RESOLUTION_MAP, SPECIALIST_MAP,
  TEAL, RED, BLUE, AMBER, VIOLET, BONE, exportRules, applyExternalData
} from "./game/data.js";
import { Engine } from "./game/engine.js";
// =========================================================================
// 3. SOUND + STORAGE + DUAL-LAYER BUTTER-SMOOTH TRANSITION ENGINE
// =========================================================================
const Sound = (() => {
  let ctx = null, muted = false;
  try{muted=localStorage.getItem('chokepoint-muted')==='true';}catch{}
  function tone(freq, dur, type, vol) {
    if (muted) return;
    if (!ctx) try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    try {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.032, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (dur || 0.065));
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + (dur || 0.065));
    } catch {}
  }
  return {
    cue(name) {
      if(muted)return;
      const notes={
        harbor:[[73,1.7,0],[110,1.5,90],[147,1.25,140]],
        line:[[440,.36,0],[480,.36,0],[440,.36,380],[480,.36,380]],
        wire:[[262,.32,0],[392,.35,150],[523,.6,290]],
        stamp:[[96,.12,0],[55,.2,35]]
      };
      for(const [hz,length,delay] of notes[name])setTimeout(()=>tone(hz,length,'triangle',.045),delay);
    },
    click: () => tone(520, 0.045, 'triangle', 0.028),
    fusion: () => { tone(523, 0.08, 'sine', 0.04); setTimeout(() => tone(659, 0.09, 'sine', 0.04), 55); setTimeout(() => tone(784, 0.13, 'sine', 0.04), 110); },
    confirm: () => { tone(440, 0.065, 'sine', 0.035); setTimeout(() => tone(660, 0.09, 'sine', 0.035), 55); },
    alert: () => { tone(320, 0.1, 'sawtooth', 0.03); setTimeout(() => tone(260, 0.14, 'sawtooth', 0.03), 90); },
    toggle: () => { muted = !muted;try{localStorage.setItem('chokepoint-muted',String(muted));}catch{} },
    isMuted: () => muted
  };
})();

const Storage = createStorage({
  notify(message){
    showToast(message);
    let warning=document.getElementById('save-warning');
    if(!warning){warning=document.createElement('aside');warning.id='save-warning';warning.setAttribute('role','alert');warning.style.cssText='position:fixed;bottom:40px;left:16px;right:16px;padding:14px;background:#261216;border:2px solid #FF5436;color:#FFD6CE;z-index:90';document.body.appendChild(warning);}
    warning.textContent=message;
  },
  onSaved(){document.getElementById('save-warning')?.remove();}
});

const UI = {
  hotseatIds:['PRC','EAR'], matchState:null, matchSubmissions:{}, localNationId:null, handover:null, room:null, playerId:null, relayStatus:'DISCONNECTED', relayLocked:false, relayStarting:false, relayError:'',
  lobbyIdx: 6, lobbyStep: 'BLOC', activeMinistryTab: 'treasury', resTab: 'BRIEFING',
  cabinetDraft: { treasury: 'TR_VOGEL', defense: 'DF_VANCE', intel: 'IN_MORO', foreign: 'FA_OKAFOR' },
  difficulty: 'Standard', mode: 'SOLO', seedInput: String(crypto.getRandomValues(new Uint32Array(1))[0] || 20261208),
  roomIntent:'HOST', roomPreview:null, roomCode: newRelayRoomCode(), displayName:'', cadence: '24H', savedMeta: null, state: null, showTour: false,
  cableOptKey: 'B', pickedOrders: ['pact', 'escort'], selectedStrait: 'malacca', selectedRival: 'EAR',
  redPhonePick: null, ult: false, stake: 10, intent: 'HONOUR', defconPreview: null, resTierIdx: 0, summitVote: 'AYE', debriefTurn: 1,
  congressSubTab: 'FLOOR', doctrineSubTab: 'DOCTRINES',
  tableTab: 'ORDERS',
  mapLayers: { lanes: true, contracts: true, ports: true },
  draftContract: { originId: 'SIN', destId: 'ROT', cargoId: 'containers', duration: 3, coverage: 'INSURED' },
  stagedContract: null,
  stagedPortProject: null,
  draftTreaty: { partnerId: 'EUF', type: 'PASSAGE', compensation: 3, stance: 'AYE' },
  stagedTreaty: null,
  treatyResponses: {}, treatyPanel: null,
  draftCongress: { type: 'DEMILITARIZED_LANE', targetId: 'hormuz' },
  stagedCongressProposal: null,
  congressVote: 'AYE', ballotReviewed:false,
  stagedDoctrinePick: null,
  stagedAuthorityAction: null,
  stagedMegaprojectAction: null,
  stagedSpecialistAction: null,
  campaignTurns: 15,
  scenarioId: 'STANDARD',
  relayCovertOps: null,
  stagedResearchAction: null,
  stagedSupplyAction: null,
  stagedTaskforceAction: null,
  stagedWorldShockAction: null,
  stagedGeoProjectAction: null,
  stagedLegacyAction: null,
  stagedCovertAction: null,
  covertTargetId: 'EAR',
  mapViewMode: '3D',
  slipTab: 'CABINET',
  campaignSubTab: 'TECH_SUPPLY',
  debriefTab: 'REPLAY',
  showTutorial: false,
  tutorialStep: 0,
  tutStraitDemo: { hormuz: 'contested', malacca: 'open', suez: 'escorted', panama: 'open', taiwan: 'blockaded', natl: 'open' },
  tutCableDemo: 'B',
  tutCardDemo: ['pact', 'escort'],
  coachActive: false
};

function resetPhase1Drafts(state) {
  if (!state) return;
  UI.inspected=null;UI.inspectedNation=null;UI.dismissedRisk=null;UI.pinnedLane=null;
  const me = state.blocs[state.humanId];
  const originId = me?.homePortId || 'SIN';
  const destId = PORTS_DEF.find(p => p.id !== originId)?.id || 'ROT';
  const partnerId = BLOCS_DEF.find(b => b.id !== state.humanId)?.id || 'EUF';
  UI.draftContract = { originId, destId, cargoId: 'containers', duration: 3, coverage: 'INSURED' };
  UI.stagedContract = null;
  UI.stagedPortProject = null;
  UI.draftTreaty = { partnerId, type: 'PASSAGE', compensation: 3, stance: 'AYE' };
  UI.stagedTreaty = null;
  UI.treatyResponses = {};
  UI.treatyPanel = null;
  UI.draftCongress = { type: 'DEMILITARIZED_LANE', targetId: me?.homeId || 'hormuz' };
  UI.stagedCongressProposal = null;
  UI.congressVote = 'AYE';
  UI.ballotReviewed = false;
  UI.stagedDoctrinePick = null;
  UI.stagedAuthorityAction = null;
  UI.stagedMegaprojectAction = null;
  UI.stagedSpecialistAction = null;
  UI.stagedResearchAction = null;
  UI.stagedSupplyAction = null;
  UI.stagedTaskforceAction = null;
  UI.stagedWorldShockAction = null;
  UI.stagedGeoProjectAction = null;
  UI.stagedLegacyAction = null;
  UI.stagedCovertAction = null;
  UI.covertTargetId = partnerId;
}

const $ = (id) => document.getElementById(id);
let MOUNTED_SCREEN = '', TOAST_T = null;
let tableGlobe = null;
let chartObserver, focusedSea;
function disposeScreenGlobes() {
  chartObserver?.disconnect();
  chartObserver = focusedSea = null;
  if (tableGlobe) { tableGlobe.dispose(); tableGlobe = null; }
}

const fieldGuide=createFieldGuide(UI,patchTableScreen);
const cinema=createCinema(UI,Sound,render,disposeScreenGlobes,{storage:Storage,newRelayRoomCode,previewRoom,refreshSeats,rejoinRoom:connectRoom});
let relay=null, relayRoomMarkup='';
let relayToastQueue=[],relayToastTimer=null;
function queueRelayToast(message) {
  if(!message)return;
  relayToastQueue.push(message);relayToastQueue=relayToastQueue.slice(-5);
  if(relayToastTimer)return;
  const next=()=>{const text=relayToastQueue.shift();if(!text){relayToastTimer=null;return;}showToast(text);relayToastTimer=setTimeout(next,2900);};next();
}
const roomHub=new RoomHub({
  async onSend(message,messageId) {
    if(!await relay?.send({type:'SEND_CHAT',message,messageId}))throw new Error(UI.relayError||'Message not confirmed. Your draft is saved.');
    return true;
  },
  async onRename(displayName) {
    const accepted=await relay?.send({type:'RENAME_PLAYER',displayName});
    if(accepted){UI.displayName=UI.room?.players.find(p=>p.playerId===UI.playerId)?.displayName||displayName;try{localStorage.setItem('chokepoint-display-name',UI.displayName);}catch{}}
    if(!accepted)throw new Error(UI.relayError||'Reconnect before changing your room name.');
    return true;
  },
  onNotice:queueRelayToast
});
function syncRelaySocial() {
  if(UI.matchState)roomHub.context={turn:UI.matchState.turn,lane:UI.inspected||UI.selectedStrait};
  if(!UI.room)return;
  roomHub.setRoom(UI.room,UI.playerId,UI.matchState);roomHub.setStatus(UI.relayStatus);
  document.querySelectorAll('[data-relay-player-name]').forEach(label=>{const player=UI.room.players.find(p=>p.nationId===label.dataset.relayPlayerName);label.textContent=player?playerName(player):'AI';});
  document.querySelectorAll('[data-map-cap]').forEach(pin=>{const player=UI.room.players.find(p=>p.nationId===pin.dataset.mapCap),bloc=BLOC_MAP[pin.dataset.mapCap];if(bloc)pin.title=`${bloc.name} · ${player?playerName(player):'AI'} (${bloc.passive})`;});
  const dossier=$('app').querySelector('.resolution-dossier');
  if(dossier&&UI.matchState?.lastResolution){let summary=$('relay-turn-summary');if(!summary){summary=document.createElement('section');summary.id='relay-turn-summary';summary.className='social-turn-summary';summary.setAttribute('aria-label','Friend standings after this turn');dossier.prepend(summary);}const html=turnStandingsView(UI.room,UI.matchState);if(summary.innerHTML!==html)summary.innerHTML=html;}
  roomHub.refreshTriggers();
}
function newRelayRoomCode() {
  return 'ROOM-'+Array.from(crypto.getRandomValues(new Uint8Array(4)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
}
function setPlayerView(id,state=UI.matchState) {
  UI.localNationId=id;UI.state=Engine.viewFor(state,id);UI.summitVote='AYE';
  UI.selectedStrait=UI.state.blocs[id].homeId;UI.selectedRival=id==='EAR'?'NAU':'EAR';
  UI.ult=false;UI.stake=10;UI.intent='HONOUR';UI.defconPreview=null;UI.inspected=null;UI.inspectedNation=null;UI.pinnedLane=null;UI.dismissedRisk=null;UI.pickedOrders=['pact','escort'];UI.cableOptKey='B';UI.redPhonePick=null;UI.purgeRequested=false;
  resetPhase1Drafts(UI.state);
}
function applyEntry(entry) {
  const own=entry.submissions?.[UI.localNationId];
  (UI.personalLog??=[]).push(`T${entry.turn} · ${entry.phase} · ${own?(own.vote||own.orders?.join(' + ')||'Hold'):'AI substitution'}`);
  if(!UI.matchState)throw new Error('Match is not initialized');
  UI.matchState=entry.phase==='VOTE'?Engine.resolveMatchVote(UI.matchState,entry.submissions):Engine.resolveMatch(UI.matchState,entry.submissions);
}
function nextOrdersDue(room) {
  return UI.matchState.phase==='RESOLUTION'&&room.phase==='ORDERS'&&room.currentTurn>UI.matchState.turn;
}
function initialiseRoomMatch(room) {
  UI.matchState=Engine.createMatch(room.seed,room.players,room.difficulty,'RELAY',{maxTurns:room.maxTurns||15,simulation:room.simulation||1,scenarioId:room.scenarioId||'STANDARD'});
}
function showRelayRoom() {
  const room=UI.room;if(!room)return;
  const markup=relayRoomView({...room,packLabel:room.rulesHash===UI.baseRulesHash?'Standard rules':'Custom rules'},{playerId:UI.playerId,status:UI.relayStatus,starting:UI.relayStarting,error:UI.relayError});
  if(MOUNTED_SCREEN!=='RELAY_ROOM'||relayRoomMarkup!==markup) {
    const focusedAction=$('app').contains(document.activeElement)?document.activeElement.dataset.act:null;
    $('app').innerHTML=markup;
    if(focusedAction)$('app').querySelector(`[data-act="${focusedAction}"]`)?.focus();
    relayRoomMarkup=markup;
  }
  MOUNTED_SCREEN='RELAY_ROOM';
  syncRelaySocial();
}
function showRelayConnection(recovery=false) {
  MOUNTED_SCREEN=recovery?'RELAY_RECOVERY':'RELAY_CONNECTING';
  $('app').innerHTML=relayConnectionView({roomId:UI.roomCode,nationId:UI.localNationId,cabinet:UI.cabinetDraft,status:UI.relayStatus,recovery,error:UI.relayError});
}
function patchRelayConnection() {
  const label=$('room-connection');if(label)label.textContent=connectionLabel(UI.relayStatus);
  label?.closest('[data-connection]')?.setAttribute('data-connection',connectionLabel(UI.relayStatus));
  const error=$('relay-error');if(error){error.textContent=UI.relayError;error.hidden=!UI.relayError;}
  const edit=$('relay-edit');if(edit)edit.hidden=UI.relayStatus!=='DISCONNECTED';
  const retry=$('relay-retry');if(retry)retry.hidden=UI.relayStatus!=='DISCONNECTED';
}
const relayConfig={supabaseURL:import.meta.env.VITE_SUPABASE_URL,supabaseKey:import.meta.env.VITE_SUPABASE_ANON_KEY,captchaSiteKey:import.meta.env.VITE_TURNSTILE_SITE_KEY};
const relayURL=import.meta.env.VITE_RELAY_URL||'http://localhost:8080';
let submissionInFlight=null;
let deadline=null,clockTick,refreshingClock=false;

function rememberRoom(room) {
  const me=room.players.find(p=>p.playerId===UI.playerId);
  if(!me)return;
  try{
    const key='chokepoint-recent';
    const recent=JSON.parse(localStorage.getItem(key)||'[]');
    const entry={roomCode:room.roomId,nationId:me.nationId,seed:room.seed,difficulty:room.difficulty,cadence:room.cadence,turn:room.currentTurn,phase:room.phase,status:room.status,deadline:room.turnDeadlineMs,submitted:me.submitted,updated:Date.now()};
    localStorage.setItem(key,JSON.stringify([entry,...recent.filter(r=>r.roomCode!==room.roomId)].slice(0,8)));
    localStorage.setItem('chokepoint-last-room',JSON.stringify(entry));
  }catch{}
}
function receiveRoom(room) {
  if(UI.room!==room)deadline=relayDeadline(room);
  const rematchChanged=JSON.stringify(UI.room?.rematch)!==JSON.stringify(room.rematch);
  UI.room=room;
  if(room.players.find(p=>p.playerId===UI.playerId)?.submitted)clearDraft();
  if(rematchChanged&&document.querySelector('dialog[open] [data-act="rematch"]')&&UI.state?.phase==='DEBRIEF')showResult();
  rememberRoom(room);
  refreshingClock=false;
}

function clockExpired() {
  return deadline && performance.now()>=deadline.endsAt;
}

function refreshClock() {
  if(!deadline||!relay?.ready||refreshingClock||UI.state?.mode!=='RELAY')return;
  refreshingClock=true;
  syncRelayControls();
  relay.sync();
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&UI.room?.status==='ACTIVE')refreshClock();
});

function updateClock() {
  clearTimeout(clockTick);
  const clock=$('relay-clock');
  if(!clock||!deadline)return;
  const remaining=deadline.endsAt-performance.now();
  clock.textContent=remaining<=0?`RESOLVING TURN ${UI.room.currentTurn}…`:`${countdownLabel(remaining)} LEFT · ${deadline.local}`;
  clock.dataset.urgent=remaining<=30000;
  if(remaining<=0){
    if(!refreshingClock)refreshClock();
    return;
  }
  clockTick=setTimeout(updateClock,Math.min(1000,remaining));
}

async function refreshSeats(){
  const notice=$('availability');
  if(!notice||document.hidden){if(notice)setTimeout(refreshSeats,7000);return;}
  try{
    const preview=await new RelayClient(relayConfig).preview(relayURL,UI.roomCode);
    if(!notice.isConnected)return;
    if(preview.ownNation){UI.roomPreview=preview;UI.lobbyIdx=BLOCS_DEF.findIndex(b=>b.id===preview.ownNation);cinema.invite();render();return;}
    if(JSON.stringify(preview)!==JSON.stringify(UI.roomPreview)){
      UI.roomPreview=preview;
      if(preview.occupied.includes(BLOCS_DEF[UI.lobbyIdx].id))UI.lobbyIdx=BLOCS_DEF.findIndex(b=>!preview.occupied.includes(b.id));
      render();return;
    }
    notice.textContent='Seats checked · Continue to reserve for 90 seconds.';
  }catch(e){if(notice.isConnected)notice.textContent=e.message;}
  if(notice.isConnected)setTimeout(refreshSeats,7000);
}
async function reserveNation(){
  const button=document.querySelector('[data-act="go-cabinet"],[data-act="extend-hold"]');
  if(!button||button.disabled)return;
  const nation=BLOCS_DEF[UI.lobbyIdx].id;
  button.disabled=true;
  try {
    await new RelayClient(relayConfig).preview(relayURL,UI.roomCode,'RESERVE',nation);
    if(!button.isConnected||nation!==BLOCS_DEF[UI.lobbyIdx].id)return;
    UI.holdUntil=UI.roomPreview?.simulation===2?Date.now()+90000:null;
    UI.lobbyStep='CABINET';render();
  }catch(err){
    if(!button.isConnected)return;
    UI.lobbyStep='BLOC';UI.roomPreview=null;cinema.invite();render();previewRoom();showToast(err.message);
  }finally{button.disabled=false;}
}
async function previewRoom() {
  const code=$('relay-room'),button=document.querySelector('[data-scene="proceed"]'),error=$('preview-error');
  if(button.disabled)return;
  button.disabled=true;button.textContent='Finding room…';code.readOnly=true;error.hidden=true;
  try {
    const preview=await new RelayClient(relayConfig).preview(relayURL,UI.roomCode);
    if(!code.isConnected)return;
    if(preview?.roomId!==UI.roomCode||!Array.isArray(preview.occupied))throw new Error('Could not verify this room. Check the code and try again.');
    const index=BLOCS_DEF.findIndex(b=>preview.ownNation?b.id===preview.ownNation:!preview.occupied.includes(b.id));
    if(index<0)throw new Error('No available nations in this room.');
    const editingName=document.activeElement===$('relay-name');
    const suggested=BLOCS_DEF.findIndex(b=>b.id===UI.preferredNext&&!preview.occupied.includes(b.id));
    UI.roomPreview=preview;UI.lobbyIdx=suggested>=0&&!preview.ownNation?suggested:index;UI.preferredNext=null;render();
    if(editingName)$('relay-name')?.focus();
    else document.querySelector('[data-scene="proceed"]')?.focus({preventScroll:true});
  } catch(err) {
    error.textContent=err.message;error.hidden=false;
    button.disabled=false;button.textContent='Find room →';code.readOnly=false;
    if(code.isConnected)code.focus();
  }
}
function connectRoom() {
  submissionInFlight=null;UI.relayLocked=false;deadline=null;refreshingClock=false;clearTimeout(clockTick);
  if(import.meta.env.PROD&&!import.meta.env.VITE_RELAY_URL)throw new Error('Set VITE_RELAY_URL to your Go API HTTPS URL in the frontend build environment.');
  const nationId=BLOCS_DEF[UI.lobbyIdx].id;
  if(!/^[A-Z0-9-]{1,40}$/.test(UI.roomCode))throw new Error('Use 1–40 letters, numbers, or hyphens for the room code');
  UI.seatReplaced=false;UI.localNationId=nationId;UI.state=null;UI.room=null;UI.matchState=null;UI.relayError='';UI.relayStarting=false;
  if(roomHub.room?.roomId!==UI.roomCode)roomHub.reset();
  const key='chokepoint-seat:'+UI.roomCode+':'+nationId;
  let token='';try{token=localStorage.getItem(key)||'';}catch{}
  relay?.disconnect();
  relay=new RelayClient({
    ...relayConfig,
    onStatus(status){UI.relayStatus=status;roomHub.setStatus(status);if(status==='CONNECTED')UI.relayError='';if(UI.room?.status==='WAITING')showRelayRoom();else patchRelayConnection();syncRelayControls();},
    onError(message){
      if(message.includes('another tab')){UI.seatReplaced=true;clearDraft();showBook('Read-only seat','<p>Control moved to another tab. Continue there. This tab cannot submit changes.</p><button data-act="home">Return home</button>');}
      UI.relayError=message;showToast(message);if(UI.room?.status==='WAITING')showRelayRoom();else patchRelayConnection();},
    onMessage(msg){
      if(msg.type==='WELCOME') {
        UI.matchState=null;UI.personalLog=[];
        UI.displayName=msg.room.players.find(p=>p.playerId===msg.playerId)?.displayName||UI.displayName;
        try{localStorage.setItem('chokepoint-display-name',UI.displayName);localStorage.setItem(key,msg.token);localStorage.setItem('chokepoint-last-room',JSON.stringify({roomCode:UI.roomCode,nationId,seed:msg.room.seed,difficulty:msg.room.difficulty,cadence:msg.room.cadence}));}catch{showToast('Reconnect credentials could not be saved; keep this tab open');}
        applyExternalData(msg.rules);UI.playerId=msg.playerId;msg.room.receipt=msg.receipt;msg.room.acceptedAt=msg.acceptedAt;receiveRoom(msg.room);
        roomHub.setRoom(msg.room,msg.playerId,null);roomHub.addMessages(msg.chat||[],{initial:true});
        if(msg.room.status!=='WAITING') {
          initialiseRoomMatch(msg.room);for(const entry of msg.history)applyEntry(entry);
          if(msg.history.length&&msg.room.simulation===2){
            const last=msg.history.at(-1);
            relay.send({type:'HASH_ACK',turn:last.turn,phase:last.phase,nationId,stateHash:Engine.computeStateHash(UI.matchState)});
          }
          if(nextOrdersDue(msg.room))UI.matchState=Engine.beginMatchTurn(UI.matchState);
          setPlayerView(nationId);UI.relayLocked=msg.room.players.find(p=>p.nationId===nationId)?.submitted||false;
          restoreDraft();render();syncRelayControls();
          if(msg.history.length||UI.relayLocked)showRoomLog('Since you left');
        }else showRelayRoom();
      }else if(msg.type==='ROOM_STATE') {
        receiveRoom(msg);
        if(msg.status==='WAITING'){showRelayRoom();return;}
        if(!UI.matchState){initialiseRoomMatch(msg);setPlayerView(nationId);render();}
        UI.relayLocked=msg.players.find(p=>p.nationId===nationId)?.submitted||false;syncRelayControls();syncRelaySocial();
      }else if(msg.type==='TURN_READY') {
        document.querySelector('dialog.logbook[open]')?.close();
        clearDraft();applyEntry(msg.entry);setPlayerView(nationId);UI.relayLocked=false;UI.resTierIdx=0;UI.resTab='BRIEFING';render();
        if(msg.entry.phase==='ORDERS'){const leaders=friendStandings(UI.room,UI.matchState).filter(p=>p.rank===1);queueRelayToast(`Turn ${msg.entry.turn}: ${leaders.map(p=>p.name).join(' & ')} ${leaders.length>1?'share the crown':'leads the friends’ table'}. ${Math.round(leaders[0]?.power||0)} power.`);}
        relay.send({type:'HASH_ACK',turn:msg.entry.turn,phase:msg.entry.phase,nationId,stateHash:Engine.computeStateHash(UI.matchState)});
      }else if(msg.type==='ROOM_CHAT') {
        roomHub.addMessages(msg.messages);
      }else if(msg.type==='COVERT_VIEW') {
        UI.relayCovertOps=msg.ops;
        if(UI.state?.phase==='TABLE'&&UI.tableTab==='CAMPAIGN')patchTableScreen();
      }else if(msg.type==='DESYNC_ALERT') {
        const ref=UI.room.currentTurn+'-'+UI.room.phase;
        if(UI.rebuild!==UI.roomCode+ref){UI.rebuild=UI.roomCode+ref;saveDraft();connectRoom();return;}
        relay.disconnect();UI.relayError='Replay mismatch · '+ref;showRelayRecovery();
      }
    }
  });
  UI.relayStatus='CONNECTING';showRelayConnection();
  relay.connect(relayURL,{simulation:2,pauseOnMiss:UI.cadence==='2M'&&!!UI.pauseOnMiss,intent:UI.roomIntent,roomId:UI.roomCode,preferredNationId:nationId,displayName:UI.displayName,token,seed:Number(UI.seedInput)||20261208,cadence:UI.cadence,difficulty:UI.difficulty,maxTurns:UI.campaignTurns,scenarioId:UI.scenarioId,cabinet:{...UI.cabinetDraft},rules:exportRules(),rulesHash:Engine.computeStateHash(exportRules())});
}
function askPlayer(title,message,action,initial){
  const dlg=document.createElement('dialog');
  dlg.className='logbook';
  dlg.setAttribute('aria-label',title);
  dlg.innerHTML=`<form method="dialog">
    <h2>${escapeHTML(title)}</h2><p>${escapeHTML(message)}</p>
    ${initial===undefined?'':'<label>Save name<input maxlength="40" required autofocus></label>'}
    <button value="accept">${escapeHTML(action)}</button>
    <button value="cancel" formnovalidate ${initial===undefined?'autofocus':''}>Cancel</button>
  </form>`;
  const input=dlg.querySelector('input');
  if(input)input.value=initial.slice(0,40);
  document.body.append(dlg);
  dlg.showModal();
  input?.select();
  return new Promise(resolve=>dlg.addEventListener('close',()=>{
    dlg.remove();
    resolve(dlg.returnValue==='accept'?(input?input.value.trim():true):null);
  },{once:true}));
}

function showBook(title,body){
  document.querySelector('dialog.logbook[open]')?.close();
  const dlg=document.createElement('dialog');
  dlg.className='logbook';dlg.setAttribute('aria-label',title);
  dlg.innerHTML=`<form method="dialog"><button autofocus>Close ×</button></form><h2>${escapeHTML(title)}</h2>${body}`;
  dlg.addEventListener('close',()=>dlg.remove(),{once:true});
  document.body.append(dlg);dlg.showModal();return dlg;
}
roomHub.openRecord=ref=>{
  const s=UI.matchState;
  const vote=s?.publicVotes?.find(v=>'T'+v.turn===ref);
  if(vote){showBook('Summit · '+ref,`<p>${escapeHTML(vote.title)} · ${vote.passed?'Passed':'Rejected'} · ${vote.aye} aye / ${vote.nay} nay</p>`);return;}
  const deal=s?.passageHistory?.find(e=>e.id===ref&&e.result.startsWith('Accepted'));
  if(!deal){roomHub.setError('No published record in this game.');return;}
  showBook('Published treaty · '+ref,`<p>${escapeHTML(STRAIT_MAP[deal.route].title)} · ${escapeHTML(BLOC_MAP[deal.from].name)} → ${escapeHTML(BLOC_MAP[deal.to].name)} · ${escapeHTML(deal.result)}</p>`);
};
roomHub.openRoute=(id,turn)=>{
  const s=UI.matchState,index=STRAITS_DEF.findIndex(l=>l.id===id);
  if(!s||index<0||turn<1||turn>s.turn)return;
  const history=s.straitHistory[index];
  const status=({o:'Open',b:'Blockaded',e:'Escorted',c:'Contested'})[history[turn-1]];
  showBook(STRAIT_MAP[id].title,`<p>Start of T${turn} · ${status}</p><p>Now · ${escapeHTML(s.straits[id].status)} · ${s.straits[id].trade} trade</p>`);
};
function sinceLast(s){
  const recent=(s.chronicle||[]).slice(-3).map(e=>`<p>T${escapeHTML(e.turn)} · ${escapeHTML(e.title)}</p>`).join('');
  const due=s.treaties.filter(t=>[t.partnerId,t.proposerId].includes(s.humanId)&&t.expiresTurn<=s.turn+2).map(t=>`<p>${escapeHTML(t.type)} ends T${t.expiresTurn}</p>`).join('');
  const changed=STRAITS_DEF.filter((l,i)=>s.straitHistory[i].length>1&&s.straitHistory[i].at(-1)!==s.straitHistory[i].at(-2)).map(l=>l.title+' · '+s.straits[l.id].status);
  return `<p>${escapeHTML(s.blocs[s.humanId].name)} · T${s.turn}/${s.maxTurns} · ${escapeHTML(s.phase)}</p>${recent}${due}<p>${escapeHTML(changed.join(' / '))}</p>${ledger(s)}`;
}
function showRoomLog(title='Room log'){
  const r=UI.room,s=UI.state,me=r.players.find(p=>p.playerId===UI.playerId);
  const receipt=r.receipt;
  const noteKey='note:'+UI.playerId;
  const log=UI.personalLog||[];
  const dlg=showBook(title,`<p>${escapeHTML(me.displayName)} · ${escapeHTML(BLOC_MAP[me.nationId].name)} · ${escapeHTML(r.phase)} T${r.currentTurn}</p>
    ${receipt?`<p>Confirmed ${escapeHTML(new Date(r.acceptedAt).toLocaleString())} · ${escapeHTML(receipt.vote||receipt.orders?.join(' + ')||'Hold')} ${escapeHTML(receipt.straitId)}</p>`:`<p>${r.status==='COMPLETE'?'Match complete':me.retired?'Retired':r.paused?'Clock paused':'Awaiting your decision'}</p>`}
    ${sinceLast(s)}
    <details><summary>Decision history · ${log.length}</summary>${log.map(line=>`<p>${escapeHTML(line)}</p>`).join('')}</details>
    <label>Private note for this tab<textarea maxlength="600"></textarea></label>
    <p>${r.turnDeadlineMs?'Due '+escapeHTML(new Date(r.turnDeadlineMs).toLocaleString()):'No active deadline'}. Leaving preserves your seat until the room expires.</p>
    <button data-act="home">Leave for now</button>
    ${r.status==='ACTIVE'&&!me.retired?'<button data-act="retire">Retire permanently</button>':''}`);
  const field=dlg.querySelector('textarea');
  try{field.value=sessionStorage.getItem(noteKey)||'';}catch{}
  field.oninput=()=>{try{sessionStorage.setItem(noteKey,field.value);}catch{}};
}
function showResult(){
  const s=UI.state,m=UI.room?.rematch;
  const controls=s.mode!=='RELAY'?'<button data-act="new-round" data-mode="FRESH">Fresh seed</button><button data-act="new-round" data-mode="ROTATE">Rotate nations</button>':
    m?`<p>${m.mode==='ROTATE'?'Same seed · Rotate nations':'Fresh seed'} · ${m.players.length} opted in. ${m.creator===UI.playerId?'Open the next table after two accept.':'Wait for the organizer to open the next table.'}</p>
    <button data-act="rematch" data-mode="${m.players.includes(UI.playerId)?'DECLINE':m.mode}">${m.players.includes(UI.playerId)?'Withdraw':'Opt in'}</button>
    ${m.players.length>=2&&m.players.includes(UI.playerId)?'<button data-act="new-round">Open next table</button>':''}`:
    '<button data-act="rematch" data-mode="FRESH">Propose fresh seed</button><button data-act="rematch" data-mode="ROTATE">Propose rotation</button>';
  showBook('Campaign record',`<p>${escapeHTML(publicRecap(s))}</p><button data-act="copy-recap">Copy public recap</button>${controls}<button data-act="home">Lobby</button>`);
}
function nextGame(mode){
  const s=UI.state,r=UI.room,m=r?.rematch;
  const online=s.mode==='RELAY';
  const ids=online?r.players.filter(p=>m.players.includes(p.playerId)).map(p=>p.nationId):s.seating||[s.humanId];
  const rotate=(m?.mode||mode)==='ROTATE';
  const next=rotate?(ids.length>1?ids[(ids.indexOf(s.humanId)+1)%ids.length]:BLOCS_DEF[(BLOCS_DEF.findIndex(b=>b.id===s.humanId)+1)%BLOCS_DEF.length].id):s.humanId;
  UI.seedInput=String(rotate?s.seed:crypto.getRandomValues(new Uint32Array(1))[0]||1);
  UI.lobbyIdx=BLOCS_DEF.findIndex(b=>b.id===next);UI.campaignTurns=s.maxTurns;UI.difficulty=s.difficulty;UI.scenarioId=s.scenarioId;
  UI.lobbyStep='BLOC';UI.matchState=null;UI.state=null;UI.room=null;UI.roomPreview=null;UI.matchSubmissions={};UI.handover=null;UI.debriefTab='REPLAY';
  if(online){
    relay.disconnect();relay=null;roomHub.reset();deadline=null;clearTimeout(clockTick);
    UI.roomIntent=m.creator===UI.playerId?'HOST':'JOIN';UI.roomCode=m.code;UI.cadence=r.cadence;
    if(UI.roomIntent==='JOIN'){UI.preferredNext=next;cinema.invite();render();previewRoom();return;}
  }
  if(s.mode==='HOTSEAT'&&rotate){
    const names={};ids.forEach((id,i)=>names[ids[(i+1)%ids.length]]=s.seatNames?.[id]||id);UI.seatNames=names;
  }
  cinema.restart();render();
}
function showRelayRecovery() {
  showRelayConnection(true);
}
const draftKeys=['cableOptKey','pickedOrders','selectedStrait','selectedRival','redPhonePick','ult','stake','intent','summitVote','congressVote','treatyResponses','purgeRequested',...Object.keys(UI).filter(k=>k.startsWith('staged'))];
function draftKey(){return 'chokepoint-draft:'+UI.playerId;}
function clearDraft(){try{sessionStorage.removeItem(draftKey());}catch{}}
function saveDraft(){
  const s=UI.state,r=UI.room;
  if(!s||s.mode!=='RELAY'||!r||UI.relayLocked||!['TABLE','SUMMIT','CABLE'].includes(s.phase)||r.currentTurn!==s.turn||UI.seatReplaced)return;
  try{sessionStorage.setItem(draftKey(),JSON.stringify({phase:s.phase,turn:s.turn,room:r.roomId,seat:s.humanId,fields:Object.fromEntries(draftKeys.map(k=>[k,UI[k]]))}));}catch{}
}
function restoreDraft(){
  if(UI.relayLocked){clearDraft();return;}
  try{
    const d=JSON.parse(sessionStorage.getItem(draftKey()));
    if(!d||d.turn!==UI.room.currentTurn||d.room!==UI.roomCode||d.seat!==UI.localNationId||(d.phase==='SUMMIT')!==(UI.room.phase==='VOTE')){clearDraft();return;}
    if(d.phase==='TABLE')UI.state=Engine.previewCable(UI.matchState,d.seat,d.fields.cableOptKey);
    if(d.phase==='SUMMIT')UI.state=Engine.advanceAfterResolution(UI.state);
    for(const key of draftKeys)if(Object.hasOwn(d.fields,key))UI[key]=d.fields[key];
  }catch{clearDraft();}
}
window.addEventListener('pagehide',saveDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveDraft();});
document.addEventListener('click',()=>queueMicrotask(saveDraft));
function submitPhase(phase,submission,covertOp) {
  saveDraft();
  if(UI.relayLocked||submissionInFlight)return;
  if(refreshingClock||clockExpired()||!relay?.ready||UI.room.phase!==phase||UI.room.currentTurn!==UI.state.turn)throw new Error('Wait for the room to sync before submitting.');
  const request=relay.send({type:'SUBMIT_TURN',turn:UI.state.turn,phase,nationId:UI.localNationId,submission,covertOp});
  submissionInFlight=request;
  syncRelayControls();
  request.finally(()=>{
    if(submissionInFlight!==request)return;
    submissionInFlight=null;
    syncRelayControls();
  });
}
function syncRelayControls() {
  if(UI.state?.mode!=='RELAY')return;
  const room=UI.room;
  const waitingForSync=refreshingClock||clockExpired();
  const me=room?.players.find(p=>p.playerId===UI.playerId);
  const pending=!!room?.paused||!!me?.retired||!!submissionInFlight||UI.relayLocked||UI.relayStatus!=='CONNECTED'||!!waitingForSync;
  for(const action of ['seal-transmit','confirm-vote']) {
    const button=document.querySelector(`[data-act="${action}"]`);
    if(!button)continue;
    const vote=action==='confirm-vote';
    button.disabled=pending;
    button.setAttribute('aria-busy',String(!!submissionInFlight||!!waitingForSync));
    if(me?.retired)button.textContent='RETIRED · AI CONTROL';
    else if(room?.paused)button.textContent='CLOCK PAUSED';
    else if(UI.relayStatus!=='CONNECTED')button.textContent='RECONNECTING…';
    else if(waitingForSync)button.textContent=clockExpired()?'RESOLVING…':'CHECKING DEADLINE…';
    else if(UI.relayLocked)button.textContent=(vote?'VOTE':'ORDERS')+' LOCKED · WAITING FOR PLAYERS';
    else if(submissionInFlight)button.textContent=`SENDING TURN ${UI.state.turn} ${vote?'VOTE':'ORDERS'}…`;
    else button.textContent=vote?'CONFIRM VOTE':button.closest('.film.review')?'SEAL AND TRANSMIT':'REVIEW ALL DECISIONS';
  }
  const header=$('app').querySelector('header');if(!header)return;
  let status=$('relay-status');if(!status){status=document.createElement('div');status.id='relay-status';status.className='relay-match-status mono';status.setAttribute('role','status');header.insertAdjacentElement('afterend',status);}
  const waiting=(room?.players||[]).filter(p=>!p.retired&&!p.submitted).map(playerName);
  const reporting=UI.state.phase==='RESOLUTION';
  const stage=room?.phase==='VOTE'?'SUMMIT':(reporting?'NEXT TURN ':'TURN ')+(room?.currentTurn||1);
  const markup=`<span class="relay-match-room"><span class="relay-connection" data-connection="${connectionLabel(UI.relayStatus)}"><i aria-hidden="true"></i>RELAY ${connectionLabel(UI.relayStatus)}</span><span>ROOM ${escapeHTML(UI.roomCode)}</span></span>${deadline?'<span role="timer" aria-live="off" id="relay-clock"></span>':''}<span class="relay-match-locks">${room?.status==='COMPLETE'?'MATCH COMPLETE':stage+' · '+(room?.players.filter(p=>p.submitted).length||0)+' / '+(room?.players.length||0)+' LOCKED'}${room?.status==='ACTIVE'&&waiting.length?' · WAITING ON '+escapeHTML(waiting.join(', ')):''}</span>${room?.paused&&!me?.retired?'<button class="social-trigger" data-act="resume-clock">RESUME CLOCK</button>':''}<button class="social-trigger" data-act="room-log">${room?.receipt?'RECEIPT':'ROOM LOG'}</button><button data-act="toggle-room-hub" class="social-trigger mono" aria-controls="room-hub" aria-expanded="false">CHAT & PLAYERS <span data-hub-unread hidden></span></button>`;
  if(status.dataset.markup!==markup){
    status.innerHTML=markup;
    status.dataset.markup=markup;
  }
  updateClock();
  const edit=document.querySelector('.film.review [data-scene="orders"]');
  if(edit)edit.disabled=pending;
  roomHub.refreshTriggers();
}
function handover(id,stage) {
  UI.showTutorial=false;renderTourModal();document.querySelectorAll('.transition-ghost').forEach(el=>el.remove());
  clearTimeout(TOAST_T);$('toast-box')?.classList.remove('show');
  fieldGuide.reset();disposeScreenGlobes();document.querySelectorAll('dialog[open]').forEach(el=>el.close());
  UI.handover={id,stage};UI.state=null;MOUNTED_SCREEN='HANDOVER';
  $('app').innerHTML=handoverView(BLOC_MAP[id],UI.matchState?.turn||1,stage,UI.seatNames?.[id]);
  document.querySelector('[data-act="accept-handover"]')?.focus();
}
function localSubmit(plan,phase='ORDERS') {
  UI.matchSubmissions[UI.localNationId]=plan;
  const next=seatOrder().find(id=>!UI.matchSubmissions[id]);
  if(next){handover(next,phase);return;}
  UI.matchState=phase==='VOTE'?Engine.resolveMatchVote(UI.matchState,UI.matchSubmissions):Engine.resolveMatch(UI.matchState,UI.matchSubmissions);
  UI.matchSubmissions={};UI.resTierIdx=0;UI.resTab='BRIEFING';Storage.save(UI.matchState);
  if(phase==='VOTE'){handover(seatOrder()[0],'ORDERS');return;}
  publicRound();
}
function seatOrder(){return UI.matchState.seating||UI.matchState.humanIds;}
function publicRound(){
  const s=UI.matchState;
  UI.state=null;UI.handover={stage:'PUBLIC'};
  const rows=Object.values(s.straits).map(l=>`<p>${escapeHTML(l.title)} · ${escapeHTML(l.status)} · ${l.trade} trade</p>`).join('');
  $('app').innerHTML=`<div class="film"><main class="report"><label>Turn ${s.turn} · Public report</label><h1>World trade</h1>${rows}<button class="primary" data-act="read-private">Private reports →</button></main></div>`;
}
function cabinetHandoff(){
  const id=UI.hotseatIds.find(n=>!UI.privateDrafts[n]);
  UI.lobbyIdx=BLOCS_DEF.findIndex(b=>b.id===id);
  UI.cabinetDraft=Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars[0].id]));
  handover(id,'CABINET');
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden||UI.mode!=='HOTSEAT'||UI.handover)return;
  if(UI.privateDrafts&&UI.lobbyStep==='CABINET'&&!UI.state){
    handover(BLOCS_DEF[UI.lobbyIdx].id,'CABINET');return;
  }
  if(UI.state&&UI.state.phase!=='DEBRIEF'){
    UI.coveredView=UI.state;
    handover(UI.localNationId,'RESUME');
  }
});
function restoreSave(saved) {
  UI.pickedOrders=[];UI.redPhonePick=null;UI.ult=false;UI.cableOptKey='B';UI.resTierIdx=0;
  Storage.applyRules(saved.rules);UI.state=saved.state;UI.mode=UI.state.mode;UI.matchSubmissions={};
  if(UI.mode==='HOTSEAT'){
    UI.mode='HOTSEAT';UI.matchState=saved.state;UI.seatNames=saved.state.seatNames||{};
    cinema.resume();handover(seatOrder()[0],saved.state.phase==='RESOLUTION'?'REPORT':'ORDERS');return;
  }
  UI.selectedStrait=UI.state.blocs[UI.state.humanId].homeId;UI.selectedRival=UI.state.humanId==='EAR'?'NAU':'EAR';resetPhase1Drafts(UI.state);MOUNTED_SCREEN='';render();if(UI.state.maxTurns>15)showBook('Campaign briefing',sinceLast(UI.state));
}

function showToast(msg) {
  const box = $('toast-box'); if (!box) return;
  box.textContent = msg; box.classList.add('show');
  clearTimeout(TOAST_T);
  TOAST_T = setTimeout(() => box.classList.remove('show'), 2400);
}

function copyTextSafe(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(() => {});
}

function transitionScreen(mountFn, patchFn) {
  const app = $('app');
  const hadContent = app.childElementCount > 0;
  let ghost = null;
  if (hadContent) {
    ghost = document.createElement('div');
    ghost.className = 'transition-ghost';ghost.inert=true;ghost.setAttribute('aria-hidden','true');
    ghost.style.opacity = '1';
    ghost.style.transform = 'perspective(1400px) translateZ(0px) rotateX(0deg) scale(1)';
    ghost.style.filter = 'blur(0px)';
    ghost.innerHTML = app.innerHTML;
    ghost.querySelectorAll('canvas').forEach(c => c.remove());
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    document.body.appendChild(ghost);
  }
  disposeScreenGlobes();
  app.style.transition = 'none';
  app.style.opacity = hadContent ? '0' : '1';
  app.style.transform = hadContent ? 'perspective(1400px) translateZ(34px) rotateX(-1.6deg) scale(1.012)' : 'none';
  mountFn();
  patchFn();
  if (hadContent) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        app.style.transition = '';
        app.style.opacity = '1';
        app.style.transform = 'none';
        if (ghost) {
          ghost.style.opacity = '0';
          ghost.style.transform = 'perspective(1400px) translateZ(-90px) rotateX(2.2deg) scale(0.975)';
          ghost.style.filter = 'blur(2px)';
          setTimeout(() => ghost.remove(), 290);
        }
      });
    });
  }
}

// =========================================================================
// 5. SCREEN 02 · MORNING CABLE (THEATER-MATCHED + ACTIVE CAUSAL GRAPH WARNINGS)
// =========================================================================
function mountCableShell() {
  const s = UI.state, me = s.blocs[s.humanId];
  const crisis = CRISIS_DECK.find(c => c.id === s.activeCrisisId) || CRISIS_DECK[0];
  const st = STRAIT_MAP[crisis.straitId] || STRAITS_DEF[1];
  const suspect = BLOC_MAP[crisis.suspectId] || BLOCS_DEF[4];
  const def = DEFCON_META[Engine.getDefcon(s.tension)];
  const activeNodes = s.decisionGraph.filter(n => !n.fired).slice(-3);

  $('app').innerHTML = `
    <div class="deck-screen session-report" style="${colors(s.humanId)}">
      <header style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;height:52px;flex:none;padding:0 20px;border-bottom:1px solid #38342e">
        <button data-act="home" style="font-weight:900;font-stretch:122%;font-size:15px;letter-spacing:0.12em">CHOKEPOINT</button>
        <span class="mono" style="font-size:12px;font-weight:600">TURN ${String(s.turn).padStart(2,'0')}<span style="color:#c5c1ba">/${s.maxTurns} · MORNING CABLE</span></span>
        <div style="display:flex;align-items:center;gap:10px">
          <button data-act="open-tutorial" class="mono pill-btn" style="font-size:10px;color:#ff995f;padding:5px 9px;border:1px solid #413b33">? TUTORIAL</button>
          <button id="btn-mute" data-act="mute" class="mono pill-btn" style="font-size:10.5px;color:#c5c1ba;padding:5px 9px;border:1px solid #413b33">${Sound.isMuted() ? 'SFX OFF' : 'SFX ON'}</button>
          <span class="mono" style="font-size:11px;font-weight:600;background:${def.color};color:#0e1214;padding:5px 9px">${def.label}</span>
        </div>
      </header>
      ${UI.coachActive ? renderLiveCoachBar(s, UI.tableTab, UI.light?'2D':UI.mapViewMode) : ''}

      <main class="cable-shell">
        <section aria-label="Intelligence dossier" style="min-width:0;min-height:0;padding:18px 22px 18px 26px;display:flex;flex-direction:column;overflow:hidden">
          <div class="mono" style="align-self:flex-start;margin-left:20px;background:#D9BE7E;color:#2A2010;padding:6px 22px;font-size:10.5px;font-weight:600;letter-spacing:0.14em;border-radius:6px 6px 0 0;flex:none">FILE ${String(s.turn).padStart(2,'0')} · ${st.name}</div>
          <article style="flex:1;min-height:0;position:relative;background:#D9BE7E;padding:14px;display:flex;overflow:hidden">
            <div style="flex:1;min-height:0;background:#F5ECD6;color:#1C170D;padding:22px 26px;box-shadow:0 8px 24px rgba(0,0,0,0.35);transform:rotate(-0.4deg);display:flex;flex-direction:column;gap:14px;overflow:hidden">
              <div class="mono" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;font-size:10.5px;font-weight:500;letter-spacing:0.12em;border-bottom:2px solid #1C170D;padding-bottom:8px;flex:none">
                <span>FLASH</span><span>FROM: ${crisis.station}</span><span>${crisis.time}</span>
              </div>
              <h1 style="margin:0;font-size:clamp(24px,2.8vw,34px);line-height:1.04;font-weight:900;font-stretch:112%;flex:none">${crisis.title}</h1>
              <div style="display:flex;gap:20px;flex:1;min-height:0;align-items:flex-start">
                <div class="mono" style="flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;font-size:12.5px;line-height:1.58">
                  <p style="margin:0">${crisis.p1}</p>
                  <p style="margin:0">${crisis.p2Pre}<span style="background:#1C170D;color:#F5ECD6;padding:0 4px">${suspect.name}</span>${crisis.p2Post} Confidence: <strong style="color:#A3200F">${crisis.conf}</strong>.</p>
                  <p style="margin:0">${crisis.p3}</p>
                </div>
                <figure style="flex:0 0 226px;margin:0;background:#fff;padding:8px 8px 10px;transform:rotate(2deg);box-shadow:0 6px 16px rgba(28,23,13,0.3);display:flex;flex-direction:column;gap:6px">
                  <div style="position:relative;height:180px;width:210px;max-width:100%;overflow:hidden;background:#171b1c">
                    <img src="${MAP_SVG_URI}" alt="Chart of ${st.title}" style="position:absolute;width:1200px;height:578px;max-width:none;left:${st.cropLeft}px;top:${st.cropTop}px" />
                    <span aria-hidden="true" class="strait-ping" style="position:absolute;left:64px;top:52px;width:80px;height:80px;border:3px solid #FF5436;border-radius:50%"></span>
                    <span aria-hidden="true" style="position:absolute;left:98px;top:86px;width:12px;height:12px;background:#FF5436;transform:rotate(45deg)"></span>
                  </div>
                  <figcaption class="mono" style="font-size:9.5px;color:#1C170D">PLATE A · ${st.name}</figcaption>
                </figure>
              </div>
              ${activeNodes.length > 0 ? `
                <div class="mono" style="padding:7px 10px;background:rgba(28,23,13,0.08);border-left:4px solid #A3200F;font-size:10.5px;flex:none">
                  <strong>LIVE CAUSAL THREADS:</strong> ${activeNodes.map(n => n.label).join(' · ')}
                </div>` : ''}
              <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex:none">
                <span class="mono" style="font-size:10px">${me.passive.toUpperCase()} · DECISIONS FEED THE DEPENDENCY GRAPH</span>
                <span class="stamp-anim" style="border:3px double #A3200F;color:#A3200F;padding:4px 12px;font-weight:900;font-stretch:122%;font-size:18px;letter-spacing:0.12em;transform:rotate(-8deg)">EYES ONLY</span>
              </div>
            </div>
          </article>
        </section>

        <section aria-label="Your response" style="min-height:0;padding:18px 24px 18px 8px;display:flex;flex-direction:column;gap:10px;overflow:hidden">
          <h2 style="margin:0;font-size:12px;letter-spacing:0.14em;flex:none">HOW DO YOU ANSWER?</h2>
          <div style="display:flex;flex-direction:column;gap:8px;flex:none">
            ${crisis.options.map(o => `
              <button data-cable-opt="${o.key}" data-color="${o.c}" aria-pressed="false" class="cable-opt tilt-3d" style="border:2px solid ${o.c};padding:11px 14px">
                <span data-opt-key class="mono" style="font-size:24px;font-weight:600;line-height:1">${o.key}</span>
                <span style="flex:1;display:flex;flex-direction:column;gap:3px">
                  <span style="font-size:15.5px;font-weight:800">${o.title}</span>
                  <span style="font-size:12px;line-height:1.35">${o.text}</span>
                  <span class="mono" style="font-size:10px;font-weight:600">${o.cost}</span>
                </span>
              </button>`).join('')}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;flex:none">
            <span class="mono" style="font-size:10px;color:#c5c1ba;letter-spacing:0.14em">EXPECTED IMPACT</span>
            <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">
              ${['TREASURY','INFLUENCE','CREDIBILITY','STABILITY'].map((nm, i) => `
                <div id="cs-card-${i}" class="mono" style="background:#212523;border-bottom:3px solid #6C7691;padding:7px 8px;display:flex;flex-direction:column;gap:2px;transition:border-color 160ms ease">
                  <span style="font-size:9px;color:#e0d8c9">${nm}</span>
                  <span id="cs-val-${i}" style="font-size:19px;font-weight:500"></span>
                  <span id="cs-del-${i}" style="font-size:10px"></span>
                </div>`).join('')}
            </div>
            <span id="cable-branch-txt" style="font-size:11px;color:#e0d8c9;line-height:1.38"></span>
          </div>
          <button data-act="send-cable" ${UI.coachActive ? 'data-coach-focus="true"' : ''} class="cta-btn" style="margin-top:auto;height:48px;background:#FFB627;color:#0e1214;flex:none">
            <span>SEND AND GO TO THE TABLE</span><span aria-hidden="true">→</span>
          </button>
        </section>
      </main>
    </div>`;
}

function patchCableScreen() {
  const s = UI.state, me = s.blocs[s.humanId];
  const crisis = CRISIS_DECK.find(c => c.id === s.activeCrisisId) || CRISIS_DECK[0];
  const cur = crisis.options.find(o => o.key === UI.cableOptKey) || crisis.options[1];
  const mods=Engine.cabinetModifiers(s,s.humanId),d={...cur.d};
  d.influence=(d.influence||0)+(mods.cableInfluenceBonus||0);d.stability=(d.stability||0)+(mods.cableStabilityBonus||0);

  document.querySelectorAll('[data-cable-opt]').forEach(el => {
    const on = el.dataset.cableOpt === UI.cableOptKey, c = el.dataset.color;
    el.setAttribute('aria-pressed', String(on));
    el.style.background = on ? c : 'transparent';
    el.style.color = on ? '#0e1214' : BONE;
    el.style.transform = on ? 'translateX(-24px)' : 'none';
    el.querySelector('[data-opt-key]').style.color = on ? '#0e1214' : c;
  });

  [[me.stats.treasury,d.treasury||0,0,140],[me.stats.influence,d.influence||0,0,99],[me.stats.cred,d.cred||0,0,100],[me.stats.stability,d.stability||0,5,100]].forEach(([base,raw,lo,hi],i)=>{
    const dv=Math.max(lo,Math.min(hi,base+raw))-base;
    const col = dv > 0 ? TEAL : dv < 0 ? RED : '#6C7691';
    $('cs-card-' + i).style.borderBottomColor = col;
    $('cs-val-' + i).textContent = String(base + dv);
    const del = $('cs-del-' + i);
    del.textContent = dv === 0 ? '– same' : dv > 0 ? '▲ ' + dv : '▼ ' + (-dv);
    del.style.color = col;
  });
  $('cable-branch-txt').textContent = 'Causal weight: ' + cur.risk;
}

// =========================================================================
// 6. SCREEN 03 · TABLE PHASE (COUNCILS ON MAP + REAL INTEL + RED PHONE)
// =========================================================================
function mountTableShell() {
  const s = UI.state, me = s.blocs[s.humanId];
  const summitTurns = getSummitTurns(s.maxTurns || 15);
  const nextSummit = summitTurns.find(t => t > s.turn) || 0;
  const nextSummitIn = nextSummit ? nextSummit - s.turn : 0;
  const ranked = Object.values(s.blocs).sort((a, b) => b.power - a.power);

  $('app').innerHTML = `
    <div class="deck-screen strategy assembly" data-view="1" style="position:relative;${colors(s.humanId)}">
      <div id="table-defcon-glow" class="defcon-glow" aria-hidden="true" style="position:absolute;inset:0;pointer-events:none;z-index:5;border-top:4px solid #FFB627"></div>

      <header style="display:flex;align-items:stretch;border-bottom:1px solid #1E263A;height:52px;flex:none">
        <div style="width:222px;padding:0 14px;display:flex;align-items:center;gap:10px;border-right:1px solid #1E263A;flex:none">
          <span aria-hidden="true" style="width:18px;height:18px;background:conic-gradient(#FF5436 25%,#FFB627 0 50%,#2FD6B5 0 75%,#5B8CFF 0);transform:rotate(45deg)"></span>
          <button data-act="home" style="font-weight:900;font-stretch:122%;font-size:14px;letter-spacing:0.12em">CHOKEPOINT</button>
        </div>
        <div style="flex:1 1 0;min-width:0;display:flex;align-items:center;gap:12px;padding:0 14px">
          <span class="mono" style="font-size:11.5px;font-weight:600;white-space:nowrap">TURN ${String(s.turn).padStart(2,'0')}<span style="color:#9AA3B8">/${s.maxTurns}</span></span>
          <div role="img" aria-label="Turn timeline" style="display:flex;gap:2px;align-items:flex-end;flex:1 1 0;max-width:260px">
            ${Array.from({ length: s.maxTurns || 15 }, (_, i) => {
              const n = i + 1, sum = summitTurns.includes(n);
              return `<span style="flex:1 1 0;height:${sum ? '15px' : '8px'};background:${n === s.turn ? BONE : sum ? VIOLET : n < s.turn ? '#6C7691' : '#27304A'}"></span>`;
            }).join('')}
          </div>
          <span class="mono" style="font-size:10px;color:#B58CFF;white-space:nowrap">${nextSummitIn > 0 ? 'SUMMIT IN ' + nextSummitIn : 'FINAL STRETCH'}</span>
        </div>
        <div class="resources">${[['Treasury','treasury'],['Military','military'],['Stability','stability'],['Influence','influence'],['Intel','intel'],['Credibility','cred']].map(([label,k])=>`<span>${label}<b>${me.stats[k]}</b></span>`).join('')}</div>
        <nav aria-label="Desk tools" style="display:flex;align-items:center;gap:4px;padding:0 10px">
          <button data-guide-open class="mono pill-btn" style="padding:6px 9px;margin-left:4px;border:1px solid #2FD6B5;font-size:9.5px;color:#2FD6B5;font-weight:700">? GUIDE</button>
          <button data-act="export" class="mono pill-btn" style="padding:6px 8px;border:1px solid #27304A;font-size:9.5px;color:#9AA3B8">EXPORT</button>
        </nav>
        <div style="width:338px;padding:0 14px;display:flex;align-items:center;justify-content:space-between;flex:none;border-left:1px solid #1E263A">
          <span class="mono" style="display:flex;flex-direction:column;gap:1px;font-size:10px;font-weight:600;letter-spacing:0.14em"><span>DEFCON</span><span id="table-defcon-mood">ALERT</span></span>
          <div role="group" aria-label="DEFCON lighting" class="mono" style="display:flex;gap:4px;font-size:13px;font-weight:600">
            ${[4,3,2,1].map(n => `<button class="pill-btn" data-defcon="${n}" style="width:34px;height:34px;text-align:center;border:2px solid ${DEFCON_META[n].color}">${n}</button>`).join('')}
          </div>
        </div>
      </header>
      <div id="table-coach-slot">${UI.coachActive ? renderLiveCoachBar(s, UI.tableTab, UI.light?'2D':UI.mapViewMode) : ''}</div>

      <div class="table-body-grid">
        ${operationsNav(me)}
        <aside aria-label="Standings" class="table-left-rail">
          <div class="mono" style="display:flex;justify-content:space-between;padding:7px 12px 4px;font-size:10px;color:#9AA3B8;letter-spacing:0.1em;flex:none"><span>Councils</span><span>Power</span></div>
          <div class="table-standings-list">
            ${ranked.map((b, i) => {
              const you = b.id === s.humanId;
              return `
                <button data-pick-rival="${b.id}" data-you="${you}" class="standing-row" style="background:${you ? BONE : 'transparent'};color:${you ? '#070A12' : BONE}">
                  <span class="mono" style="width:14px;font-size:10px">${i + 1}</span>
                  ${crest(b.id)}
                  <span style="flex:1;min-width:0;font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${you ? 'You · ' + b.code : b.name}${s.mode==='RELAY'?`<span class="relay-friend-tag" data-relay-player-name="${b.id}"></span>`:''}</span>
                  <span class="mono" style="font-size:11.5px;font-weight:600">${b.power}</span>
                </button>`;
            }).join('')}
          </div>
          <div style="border-top:1px solid #1E263A;padding:8px 12px 10px;display:flex;flex-direction:column;gap:6px;flex:none;background:#090D18">
            <div class="mono" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;font-size:10px">
              <span>TR <b id="st-tr">${me.stats.treasury}</b></span><span>MIL <b>${me.stats.military}</b></span><span>STB <b id="st-sb">${me.stats.stability}</b></span>
              <span>INF <b>${me.stats.influence}</b></span><span>INT <b>${me.stats.intel}</b></span><span>CRD <b>${me.stats.cred}</b></span>
            </div>
            <div style="border-top:1px solid #1E263A;padding-top:6px;display:flex;flex-direction:column;gap:2px">
              <div class="mono" style="display:flex;justify-content:space-between;font-size:9.5px;font-weight:600">
                <span id="intel-code" style="color:#FFB627"></span>
                <span id="intel-att"></span>
              </div>
              <div id="intel-hdr" class="mono" style="font-size:9px;color:#2FD6B5;letter-spacing:0.06em"></div>
              <div id="intel-doc" style="font-size:11px;font-weight:700;line-height:1.28;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>
              <div id="intel-conf" class="mono" style="font-size:9px;color:#9AA3B8"></div>
            </div>
          </div>
        </aside>

        <main class="table-center-col">
          <div class="mono desk-wire" style="padding:4px 14px;background:#0C111F;border-bottom:1px solid #1E263A;font-size:10px;color:#C3CADB;display:flex;justify-content:space-between;gap:10px;flex:none;white-space:nowrap;overflow:hidden">
            <span style="overflow:hidden;text-overflow:ellipsis">${s.lastCableTwist ? `<b style="color:#FFB627">${s.lastCableTwist}</b> · ` : ''}${s.rumorWire}</span>
            <span id="cab-alert-chip" style="color:#FF5436;font-weight:600;flex:none"></span>
          </div>

          <div class="table-stage-viewport">
            <div class="desk-title"><small></small><h1></h1><p></p></div>
            <section id="p1-pane-ORDERS" aria-label="Theater map and orders" class="table-map-dock deck-pane-enter">
              <div id="table-map-stage" class="table-map-box">
                <div id="chart-scroll"><div id="table-2d-stage" class="table-map-frame">
                  <img src="${MAP_SVG_URI}" alt="World map with 12 councils and 6 chokepoints" style="display:block;width:100%;height:100%" />
                  <svg viewBox="0 0 1200 578" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">
                    <g id="p1-lanes-layer" fill="none" stroke-linecap="round">
                      ${STRAITS_DEF.map(sd => `
                        <path id="lane-glow-${sd.id}" d="${sd.path}" stroke-width="7" stroke-opacity="0.16" style="transition:stroke 200ms ease"></path>
                        <path id="lane-line-${sd.id}" d="${sd.path}" stroke-width="3" style="transition:stroke 200ms ease"></path>`).join('')}
                    </g>
                    <g id="p1-contract-arcs" fill="none" stroke-linecap="round"></g>
                    <g fill="none" stroke-linecap="round">
                      <path id="aim-arc" d="" fill="none" stroke="#2FD6B5" stroke-width="2.5" stroke-dasharray="6 6" opacity="0" style="animation:aimBeam 1s linear infinite;transition:opacity 180ms ease,stroke 180ms ease"></path>
                      <path id="rival-arc" d="" fill="none" stroke="#B58CFF" stroke-width="2" stroke-dasharray="4 6" opacity="0" style="animation:aimBeam 1.2s linear infinite;transition:opacity 180ms ease,stroke 180ms ease"></path>
                    </g>
                  </svg>
                  <svg class="leaders" aria-hidden="true"></svg><div id="p1-port-pins"></div>
                  ${BLOCS_DEF.map(b => {
                    const leftPct = ((b.capXY[0] / 1200) * 100).toFixed(2), topPct = ((b.capXY[1] / 578) * 100).toFixed(2);
                    const you = b.id === s.humanId, g = (s.blocs[b.id].grudges && s.blocs[b.id].grudges[s.humanId]) || 0;
                    return `
                      <button data-pick-rival="${b.id}" data-map-cap="${b.id}" data-you="${you}" class="cap-pin" title="${b.name} (${b.passive})" style="left:${leftPct}%;top:${topPct}%">
                        <span style="width:10px;height:8px;background:${b.flag};display:inline-block;flex:none"></span>
                        <span>${you ? 'YOU' : b.code}</span>
                        ${g >= 14 ? `<span class="cap-pulse" style="width:6px;height:6px;border-radius:50%;background:#FF5436;display:inline-block"></span>` : ''}
                      </button>`;
                  }).join('')}
                  ${STRAITS_DEF.map(sd => `
                    <button data-pick-strait="${sd.id}" class="strait-btn" style="position:absolute;left:${sd.x};top:${sd.y};width:36px;height:36px;margin:-18px 0 0 -18px;display:flex;align-items:center;justify-content:center;z-index:4">
                      <span id="st-halo-${sd.id}" style="position:absolute;inset:2px;border:1px solid transparent;border-radius:50%;transition:border-color 160ms ease"></span>
                      <span id="st-node-${sd.id}" class="strait-node"></span>
                    </button>
                    <button id="st-lbl-${sd.id}" data-pick-strait="${sd.id}" class="mono sea-name" style="left:${sd.x};top:${sd.y}"></button>`).join('')}
                </div></div>
                <div id="table-3d-stage" class="globe-stage" style="display:none">
                  <div id="table-globe-host"></div>
                  <div id="globe-pins">
                    <svg class="leaders" aria-hidden="true"></svg>
                    ${STRAITS_DEF.map(sd=>`<button data-pick-strait="${sd.id}" class="mono sea-name"></button>`).join('')}
                    <div id="globe-ports"></div>
                    <div id="globe-capitals"></div>
                  </div>
                  <div class="sea-index mono" role="group" aria-label="Fly to strait">
                    ${STRAITS_DEF.map(sd=>`<button data-pick-strait="${sd.id}"></button>`).join('')}
                  </div>
                  <div class="orbit-controls" role="group" aria-label="Globe controls">
                    <button data-orbit="in" aria-label="Zoom in">+</button>
                    <button data-orbit="reset" aria-label="Center selected strait" title="Center selected strait">◎</button>
                    <button data-orbit="out" aria-label="Zoom out">−</button>
                  </div>
                  <span class="orbit-help mono">Drag to orbit · Scroll or pinch to zoom</span>
                </div>
                <div class="map-tabs mono" role="group" aria-label="Map projection">
                  <button data-map-view="2D" aria-pressed="true"><svg viewBox="0 0 20 20"><path d="m2 5 5-2 6 2 5-2v12l-5 2-6-2-5 2zM7 3v12m6-10v12"/></svg>2D Chart</button>
                  <button data-map-view="3D" aria-pressed="false"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/><ellipse cx="10" cy="10" rx="4" ry="8"/><path d="M2 10h16"/></svg>3D Globe</button>
                </div>
                <div class="map-filters mono" role="group" aria-label="Map layers">
                  <button data-map-layer="lanes" title="Shipping lanes">Lanes</button>
                  <button data-map-layer="contracts" title="Contract routes">Routes</button>
                  <button data-map-layer="ports" title="Port destinations">Ports</button>
                </div>
                <div id="table-map-legend" class="mono">
                  ${Object.entries(SEA_COLORS).map(([key,color],i)=>`<span style="color:${color}">${['○','●','◇','■'][i]} ${key}</span>`).join('')}
                </div>
              </div>

              <div class="lane-caption">
                <span id="focus-bar-col" style="width:8px;height:20px;flex:none;transition:background-color 180ms ease"></span>
                <button data-cycle-sea="-1" aria-label="Previous strait">‹</button>
                <button id="focus-title" title="Center selected strait" style="font-size:13.5px;font-weight:800;white-space:nowrap"></button>
                <button data-cycle-sea="1" aria-label="Next strait">›</button>
                <span id="focus-state" class="mono" style="font-size:10.5px;font-weight:600;white-space:nowrap"></span>
                <span id="focus-note" class="mono"></span>
              </div>

              <div class="table-hand-dock">
                <div style="display:flex;justify-content:space-between;align-items:center">
                  <h2 style="margin:0;font-size:11px;letter-spacing:0.14em;font-weight:800">YOUR HAND <span style="color:#9AA3B8;font-weight:500">· KEYS 1–8 · DASHED = FUSION</span></h2>
                  <span class="mono" style="font-size:10px;color:#2FD6B5">Select up to two orders</span>
                </div>
                <div class="table-hand-row">
                  ${ORDERS_DEF.map((o, i) => `
                    <button data-order-card="${o.id}" data-idx="${i}" aria-pressed="false" class="hand-card tilt-3d">
                      <span style="height:40px;flex:none;width:100%;background:${o.color};display:flex;align-items:center;justify-content:center">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#070A12" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${o.icon}"></path></svg>
                      </span>
                      <span style="flex:1;display:flex;flex-direction:column;gap:3px;padding:6px 7px;width:100%;min-height:0">
                        <span style="font-size:12px;font-weight:800;line-height:1.08">${o.name}</span>
                        <span style="font-size:9.5px;line-height:1.25;color:#C3CADB;overflow:hidden">${o.effect}</span>
                        <span data-card-hint class="mono" style="margin-top:auto;font-size:8.5px;font-weight:600;line-height:1.25;color:${o.color}"></span>
                      </span>
                    </button>`).join('')}
                </div>
              </div>
            </section>

            <section id="p1-pane-CONTRACTS" class="table-desk-pane deck-pane-enter" aria-label="Shipping contracts" style="display:none"><div id="p1-body-CONTRACTS" class="table-desk-scroll-safe"></div></section>
            <section id="p1-pane-PORTS" class="table-desk-pane deck-pane-enter" aria-label="Ports and treaties" style="display:none"><div id="p1-body-PORTS" class="table-desk-scroll-safe"></div></section>
            <section id="p1-pane-CONGRESS" class="table-desk-pane deck-pane-enter" aria-label="Maritime Congress and megaprojects" style="display:none"><div id="p1-body-CONGRESS" class="table-desk-scroll-safe"></div></section>
            <section id="p1-pane-DOCTRINE" class="table-desk-pane deck-pane-enter" aria-label="Policy doctrines and specialist careers" style="display:none"><div id="p1-body-DOCTRINE" class="table-desk-scroll-safe"></div></section>
            <section id="p1-pane-CAMPAIGN" class="table-desk-pane deck-pane-enter" aria-label="Campaign tech, supply chains, fleets, and covert operations" style="display:none"></section>
            <section id="p1-pane-VICTORY" class="table-desk-pane deck-pane-enter" aria-label="Victory tracks and mandate" style="display:none"><div id="p1-body-VICTORY" class="table-desk-scroll-safe"></div></section>
          </div>
        </main>

        <aside aria-label="Order slip and Cabinet" class="table-right-rail">
          <div style="display:flex;justify-content:space-between;align-items:center;flex:none">
            <h2 style="margin:0;font-size:12px;letter-spacing:0.14em;font-weight:800">Review turn</h2>
            <span id="slip-ap-left" class="mono" style="font-size:11px;font-weight:600;color:#FFB627"></span>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;flex:none">
            ${[0,1].map(idx => `
              <div id="slot-box-${idx}" style="border:1px solid #35405C;border-left:6px solid #27304A;padding:5px 10px;min-height:44px;display:flex;align-items:center;gap:8px;transition:border-color 160ms ease">
                <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:1px">
                  <span id="slot-name-${idx}" style="font-size:13.5px;font-weight:800"></span>
                  <span id="slot-tgt-${idx}" class="mono" style="font-size:9.5px;color:#9AA3B8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></span>
                </div>
                <button id="slot-rm-${idx}" data-rm-idx="${idx}" aria-label="Remove order" style="width:28px;height:28px;text-align:center;font-size:18px;color:#9AA3B8">×</button>
              </div>`).join('')}
          </div>
          <div class="review-context"></div>
          <div id="slip-combo" style="padding:9px 11px;display:flex;flex-direction:column;gap:3px;min-height:68px;flex:none;transition:background-color 200ms ease,color 160ms ease,border-color 160ms ease">
            <span id="combo-kicker" class="mono" style="font-size:9px;font-weight:600;letter-spacing:0.14em"></span>
            <span id="combo-name" style="font-size:18px;font-weight:900;font-stretch:118%;line-height:1.02"></span>
            <span id="combo-text" style="font-size:10.5px;font-weight:600;line-height:1.3"></span>
          </div>

          <div class="seg-tabs mono" role="tablist" aria-label="Order slip drawers" style="width:100%;flex:none">
            <button data-slip-tab="CABINET" role="tab" aria-selected="true" class="seg-tab" style="flex:1;text-align:center">CABINET</button>
            <button data-slip-tab="ULTIMATUM" role="tab" aria-selected="false" class="seg-tab" style="flex:1;text-align:center">ULTIMATUM</button>
            <button data-slip-tab="STAGED" role="tab" aria-selected="false" class="seg-tab" style="flex:1;text-align:center">STAGED <span id="slip-staged-cnt">0</span></button>
          </div>

          <div class="slip-drawer-body">
            <div id="slip-pane-CABINET" style="display:flex;flex-direction:column;gap:6px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="mono" style="font-size:9.5px;font-weight:600;letter-spacing:0.1em;color:#FFB627">RED PHONE DIRECTIVE</span>
                <span id="rp-status" class="mono" style="font-size:9.5px;color:#9AA3B8"></span>
              </div>
              <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px">
                ${MINISTRIES_DEF.map(m => {
                  const ch = MINISTER_MAP[s.cabinet[m.id]];
                  return `<button data-rp="${m.id}" class="pill-btn" style="padding:6px 7px;border:1px solid #27304A;background:#0C111F;display:flex;flex-direction:column;gap:1px">
                    <i class="minister-photo" style="background-position:${m.chars.findIndex(c=>c.id===ch?.id)*20}% ${MINISTRIES_DEF.indexOf(m)*100/3}%"></i>
                    <span class="mono" style="font-size:8.5px;color:${m.color};font-weight:600">${m.id.toUpperCase()} <span id="comp-tag-${m.id}" style="color:#FF5436"></span></span>
                    <span style="font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${ch ? ch.name : m.name}</span>
                  </button>`;
                }).join('')}
              </div>
              <div id="rp-desc" class="mono" style="font-size:9.5px;color:#C3CADB;line-height:1.35"></div>
              <div id="purge-row" style="display:none">
                <button data-act="purge-mole" class="mono pill-btn" style="width:100%;padding:6px 8px;border:1px solid #FF5436;color:#FF5436;font-size:9.5px;font-weight:600;text-align:center">PURGE COMPROMISED MINISTER (−4 TR, −2 STAB)</button>
              </div>
            </div>

            <div id="slip-pane-ULTIMATUM" style="display:none;flex-direction:column;gap:6px">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <h3 style="margin:0;font-size:11px;letter-spacing:0.12em">PUBLIC ULTIMATUM</h3>
                <button id="btn-toggle-ult" data-act="toggle-ult" class="pill-btn mono" style="min-width:68px;height:30px;text-align:center;border:1px solid #FF5436;font-size:10px;font-weight:600"></button>
              </div>
              <div id="ult-drawer" class="ult-drawer">
                <div>
                  <p id="ult-wire" class="mono" style="margin:0;font-size:10.5px;line-height:1.4;background:#F2E7C9;color:#1C170D;border-top:3px dashed #070A12;padding:6px 8px"></p>
                  <div class="mono" style="display:flex;align-items:center;gap:5px;font-size:10px">
                    <span style="flex:1;color:#9AA3B8">STAKE CRED.</span>
                    ${[5,10,15].map(v => `<button class="pill-btn" data-stake="${v}" style="width:38px;height:30px;text-align:center;border:1px solid #35405C">${v}</button>`).join('')}
                  </div>
                  <div class="mono" style="display:flex;align-items:center;gap:5px;font-size:10px">
                    <span style="flex:1;color:#9AA3B8">SECRET INTENT</span>
                    ${['HONOUR','BLUFF'].map(v => `<button class="pill-btn" data-intent="${v}" style="width:66px;height:30px;text-align:center;border:1px solid #35405C">${v}</button>`).join('')}
                  </div>
                </div>
              </div>
            </div>

            <div id="slip-pane-STAGED" style="display:none;flex-direction:column;gap:6px;overflow-y:auto">
              <div id="p1-staged-slot"></div>
            </div>
          </div>

          <div style="margin-top:auto;display:flex;flex-direction:column;gap:5px;flex:none;padding-top:6px;border-top:1px solid #1E263A">
            <button data-act="seal-transmit" ${UI.coachActive ? 'data-coach-focus="true"' : ''} class="cta-btn" style="height:46px;background:#FF5436;color:#070A12"><span>${UI.coachActive?'Confirm end turn':'Review all decisions'}</span><span aria-hidden="true">→</span></button>
            <span class="mono" style="font-size:9.5px;color:#9AA3B8;display:flex;justify-content:space-between"><span>SEED ${s.seed}</span><span>GRAPH ${s.decisionGraph.length} NODES</span></span>
          </div>
        </aside>
      </div>
      ${turnBar()}
    </div>`;
}

function patchTableScreen() {
  const s = UI.state, me = s.blocs[s.humanId];
  const activeDefcon = UI.defconPreview || Engine.getDefcon(s.tension);
  const def = DEFCON_META[activeDefcon];

  const gEl = $('table-defcon-glow');
  gEl.style.borderTopColor = def.color;
  gEl.style.boxShadow = `inset 0 0 105px ${def.color}${activeDefcon < 3 ? '50' : '26'}`;
  const mEl = $('table-defcon-mood'); mEl.textContent = def.mood; mEl.style.color = def.color;
  document.querySelectorAll('[data-defcon]').forEach(b => {
    const n = Number(b.dataset.defcon), on = n === activeDefcon, dc = DEFCON_META[n].color;
    b.setAttribute('aria-pressed', String(on));
    b.style.background = on ? dc : 'transparent'; b.style.color = on ? '#070A12' : dc;
  });

  document.querySelectorAll('.standing-row').forEach(b => {
    const id = b.dataset.pickRival;
    if (id !== s.humanId) {
      const tgt = id === UI.selectedRival;
      b.style.background = tgt ? '#151C30' : 'transparent';
      b.style.borderLeftColor = tgt ? AMBER : 'transparent';
    }
  });
  document.querySelectorAll('[data-map-cap]').forEach(b => { b.setAttribute('data-selected', String(b.dataset.mapCap === UI.selectedRival)); });

  const rival = s.blocs[UI.selectedRival] || Object.values(s.blocs).find(b => b.id !== s.humanId);
  const intel = Engine.getRivalIntel(s, rival.id);
  $('intel-code').textContent = `INTEL · ${rival.code} (GRUDGE ${intel.att.grudge})`;
  const attEl = $('intel-att'); attEl.textContent = intel.att.label; attEl.style.color = intel.att.color;
  $('intel-hdr').textContent = intel.header; $('intel-hdr').style.color = intel.exact ? TEAL : AMBER;
  $('intel-doc').textContent = intel.detail;
  $('intel-conf').textContent = `Signal confidence: ${intel.conf}% · Click any council on map`;

  const stateOf = (st) => st.id === UI.selectedStrait && UI.pickedOrders.includes('blockade') ? 'blockaded'
                        : st.id === UI.selectedStrait && UI.pickedOrders.includes('escort') ? 'escorted' : st.status;
  STRAITS_DEF.forEach(sd => {
    const live = s.straits[sd.id], stKey = stateOf(live), st = STATE_STYLE[stKey], on = sd.id === UI.selectedStrait;
    $('lane-glow-' + sd.id).setAttribute('stroke', SEA_COLORS[stKey]);
    const ll = $('lane-line-' + sd.id);
    ll.setAttribute('stroke', SEA_COLORS[stKey]); ll.setAttribute('stroke-dasharray', st.dash); ll.style.animation = st.anim;
    $('st-halo-' + sd.id).style.borderColor = on ? BONE : 'transparent';
    const nd = $('st-node-' + sd.id);
    nd.style.borderColor = SEA_COLORS[stKey]; nd.style.background = (stKey === 'blockaded' || stKey === 'escorted') ? SEA_COLORS[stKey] : '#070A12';
    nd.style.borderRadius = (stKey === 'open' || stKey === 'escorted') ? '50%' : '0';
    nd.style.transform = stKey === 'contested' ? 'rotate(45deg)' : 'none';
    document.querySelectorAll(`#table-map-stage [data-pick-strait="${sd.id}"]`).forEach(button => {
      button.style.setProperty('--sea', SEA_COLORS[stKey]);
      button.setAttribute('aria-pressed', String(on));
      button.title = `${sd.title} · ${stKey} · ${live.trade} trade`;
      button.setAttribute('aria-label', button.title);
      if (!button.classList.contains('strait-btn')) button.innerHTML = `${sd.name}<b>${live.trade}</b>`;
    });
  });

  const sp = s.straits[UI.selectedStrait] || s.straits.malacca;
  const aimArc = $('aim-arc');
  if ((UI.pickedOrders.includes('escort') || UI.pickedOrders.includes('blockade')) && me.capXY && sp.svgXY) {
    const [x1, y1] = me.capXY, [x2, y2] = sp.svgXY;
    aimArc.setAttribute('d', `M${x1},${y1} Q${(x1+x2)/2},${Math.min(y1,y2)-46} ${x2},${y2}`);
    aimArc.setAttribute('stroke', UI.pickedOrders.includes('blockade') ? RED : BLUE);
    aimArc.setAttribute('opacity', '0.85');
  } else aimArc.setAttribute('opacity', '0');

  const rivalArc = $('rival-arc');
  if (UI.pickedOrders.some(id => ORDER_MAP[id].kind === 'RIVAL') && me.capXY && rival.capXY) {
    const [x1, y1] = me.capXY, [x2, y2] = rival.capXY;
    rivalArc.setAttribute('d', `M${x1},${y1} Q${(x1+x2)/2},${Math.min(y1,y2)-58} ${x2},${y2}`);
    rivalArc.setAttribute('stroke', UI.pickedOrders.includes('proxy') || UI.pickedOrders.includes('espionage') ? VIOLET : UI.pickedOrders.includes('sanction') ? AMBER : TEAL);
    rivalArc.setAttribute('opacity', '0.78');
  } else rivalArc.setAttribute('opacity', '0');

  const fs = stateOf(sp);
  $('focus-bar-col').style.background = SEA_COLORS[fs];
  $('focus-title').textContent = sp.title;
  $('focus-title').dataset.pickStrait = UI.selectedStrait;
  const fSt = $('focus-state');
  fSt.textContent = fs.toUpperCase() + (fs !== sp.status ? ' · PREVIEW OF YOUR ORDER' : '');
  fSt.style.color = SEA_COLORS[fs];
  $('focus-note').textContent = sp.id === me.homeId ? `Trade ${sp.trade}. Home waters — ${me.passive} applies.` : `Trade ${sp.trade} this turn.`;

  document.querySelectorAll('[data-order-card]').forEach(el => {
    const id = el.dataset.orderCard, i = Number(el.dataset.idx), o = ORDER_MAP[id], on = UI.pickedOrders.includes(id);
    const partner = !on && UI.pickedOrders.length === 1 ? Engine.comboFor(UI.pickedOrders[0], id) : null;
    const k = i - 3.5;
    el.setAttribute('aria-pressed', String(on));
    el.setAttribute('data-partner', partner ? 'true' : 'false');
    el.style.borderColor = on ? BONE : partner ? o.color : '#27304A';
    el.style.borderStyle = partner ? 'dashed' : 'solid';
    el.style.setProperty('--ty', on ? '-6px' : partner ? '-2px' : `${Math.round(k * k * 0.45)}px`);
    el.style.setProperty('--rz', on ? '0deg' : partner ? `${(k * 0.45).toFixed(1)}deg` : `${(k * 0.65).toFixed(1)}deg`);
    el.style.boxShadow = on ? '0 10px 22px rgba(0,0,0,0.55), 0 0 0 1px rgba(242,239,230,0.4)' : 'none';
    el.querySelector('[data-card-hint]').textContent = on ? '✓ PLAYED' : partner ? '+ ' + partner.name.toUpperCase() : `−${Engine.orderCost(s,s.humanId,id)} TR`;
  });

  $('slip-ap-left').textContent = `${2 - UI.pickedOrders.length} AP LEFT`;
  [0, 1].forEach(idx => {
    const o = UI.pickedOrders[idx] ? ORDER_MAP[UI.pickedOrders[idx]] : null;
    const box = $('slot-box-' + idx);
    box.style.borderStyle = o ? 'solid' : 'dashed';
    box.style.borderLeftColor = o ? o.color : '#27304A';
    $('slot-name-' + idx).textContent = o ? o.name : 'Empty slot';
    $('slot-tgt-' + idx).textContent = !o ? 'Play a card' : o.kind === 'STRAIT' ? 'At ' + sp.title : o.kind === 'RIVAL' ? 'On ' + rival.name : 'Domestic';
    $('slot-rm-' + idx).style.visibility = o ? 'visible' : 'hidden';
  });

  const combo = UI.pickedOrders.length === 2 ? Engine.comboFor(UI.pickedOrders[0], UI.pickedOrders[1]) : null;
  const cb = $('slip-combo');
  const prevKey = cb.dataset.combo || '', nextKey = combo ? combo.name : (UI.pickedOrders.length === 2 ? 'NONE' : 'WAIT');
  cb.style.background = combo ? `linear-gradient(112deg,${ORDER_MAP[UI.pickedOrders[0]].color} 72%,${ORDER_MAP[UI.pickedOrders[1]].color} 72%)` : '#0C111F';
  cb.style.color = combo ? '#070A12' : BONE;
  cb.style.border = combo ? '1px solid transparent' : '1px dashed #35405C';
  $('combo-kicker').textContent = combo ? 'DOCTRINE FUSED' : 'DOCTRINE SYNERGY';
  $('combo-name').textContent = combo ? combo.name : (UI.pickedOrders.length === 2 ? 'No fusion' : 'Awaiting pair');
  $('combo-text').textContent = combo ? combo.text : (UI.pickedOrders.length === 2 ? 'Both orders resolve on their own.' : 'Dashed cards complete a doctrine.');
  if (combo && prevKey !== nextKey) { cb.classList.remove('fusion-burst'); requestAnimationFrame(() => cb.classList.add('fusion-burst')); }
  cb.dataset.combo = nextKey;

  $('st-tr').textContent = String(me.stats.treasury);
  $('st-sb').textContent = String(me.stats.stability);
  $('rp-status').textContent = s.redPhoneCd > 0 ? `COOLDOWN ${s.redPhoneCd}T` : (UI.redPhonePick ? 'ARMED' : 'READY (1x/3T)');
  $('rp-status').style.color = s.redPhoneCd > 0 ? '#6C7691' : (UI.redPhonePick ? AMBER : TEAL);
  document.querySelectorAll('[data-rp]').forEach(el => {
    const id = el.dataset.rp, on = UI.redPhonePick === id && s.redPhoneCd === 0, comp = s.compromised.includes(id);
    el.style.borderColor = comp ? RED : on ? AMBER : '#27304A';
    el.style.background = on ? '#261E0F' : '#0C111F';
    el.style.opacity = s.redPhoneCd > 0 ? '0.55' : '1';
    $('comp-tag-' + id).textContent = comp ? '⚠ MOLE' : '';
  });
  const pickedMin = UI.redPhonePick ? MINISTER_MAP[s.cabinet[UI.redPhonePick]] : null;
  $('rp-desc').textContent = pickedMin ? `Directive: ${pickedMin.redPhone}` : (s.redPhoneCd > 0 ? 'Red Phone recharging.' : 'Tap a Minister to arm their emergency directive.');
  $('purge-row').style.display = s.compromised.length > 0 ? 'block' : 'none';
  $('cab-alert-chip').textContent = s.compromised.length > 0 ? `⚠ ${s.compromised[0].toUpperCase()} MINISTRY COMPROMISED` : '';

  const uBtn = $('btn-toggle-ult');
  uBtn.setAttribute('aria-pressed', String(UI.ult));
  uBtn.textContent = UI.ult ? 'ARMED' : 'OFF';
  uBtn.style.background = UI.ult ? RED : 'transparent'; uBtn.style.color = UI.ult ? '#070A12' : RED;
  $('ult-drawer').classList.toggle('closed', !UI.ult);
  $('ult-wire').textContent = `${rival.name.toUpperCase()} LEAVES ${sp.name} BY TURN ${s.turn + 1} STOP OR FACES OUR RESPONSE STOP`;
  document.querySelectorAll('[data-stake]').forEach(b => {
    const on = Number(b.dataset.stake) === UI.stake;
    b.style.background = on ? BONE : 'transparent'; b.style.color = on ? '#070A12' : BONE;
  });
  document.querySelectorAll('[data-intent]').forEach(b => {
    const on = b.dataset.intent === UI.intent;
    b.style.background = on ? BONE : 'transparent'; b.style.color = on ? '#070A12' : BONE;
  });

  // Phase 1 map layers, contract arcs, port hubs, operations desk & staged summary
  const lanesLayer = $('p1-lanes-layer');
  if (lanesLayer) lanesLayer.style.opacity = UI.mapLayers.lanes ? '1' : '0';
  document.querySelectorAll('[data-map-layer]').forEach(b => {
    b.setAttribute('aria-pressed', String(Boolean(UI.mapLayers[b.dataset.mapLayer])));
  });
  const contractArcs = $('p1-contract-arcs');
  if (contractArcs) {
    const showDraft = UI.tableTab === 'CONTRACTS' ? UI.draftContract : UI.stagedContract;
    contractArcs.innerHTML = renderContractSvgArcs(s, showDraft, UI.mapLayers.contracts);
  }
  const portPins = $('p1-port-pins');
  if (portPins) portPins.innerHTML = renderPortMapPins(s, UI.mapLayers.ports);

  const ownContracts = (s.contracts || []).filter(c => c.ownerId === s.humanId);
  const conc = Engine.getConcentration(s, s.humanId);
  const myTreaties = Engine.activeTreatiesFor(s, s.humanId);
  const incomingOffers = (s.treatyOffers || []).filter(o => (o.respondent||o.partnerId) === s.humanId);
  const activeHolders = Object.values(s.victory?.holds || {}).filter(h => h.count > 0).length;

  if ($('tab-badge-orders')) $('tab-badge-orders').textContent = String(UI.pickedOrders.length);
  if ($('tab-badge-contracts')) {
    $('tab-badge-contracts').textContent = `${ownContracts.length}/${Engine.maxContractsFor(s, s.humanId)}`;
    $('tab-badge-contracts').classList.toggle('warn', conc.warning);
  }
  if ($('tab-badge-ports')) {
    $('tab-badge-ports').textContent = incomingOffers.length ? `${incomingOffers.length}!` : String(myTreaties.length + (s.ports?.[s.humanId]?.upgrades?.length || 0));
    $('tab-badge-ports').classList.toggle('warn', incomingOffers.length > 0);
  }
  if ($('tab-badge-congress')) {
    const hasVote = Boolean(s.congress?.floorMotion);
    $('tab-badge-congress').textContent = hasVote ? 'VOTE' : String((s.congress?.activeResolutions?.length || 0) + (s.megaproject ? 1 : 0));
    $('tab-badge-congress').classList.toggle('warn', hasVote);
  }
  if ($('tab-badge-doctrine')) {
    const myDoc = s.doctrines?.[s.humanId];
    const mySp = s.softPower?.[s.humanId] || 0;
    $('tab-badge-doctrine').textContent = myDoc?.id ? `SP ${mySp}` : 'NEW';
    $('tab-badge-doctrine').classList.toggle('warn', !myDoc?.id);
  }
  if ($('tab-badge-campaign')) {
    const shockCount = (s.worldShocks || []).length;
    const techCount = s.research?.[s.humanId]?.unlocked?.length || 0;
    const lowSupply = (s.supplyChains?.[s.humanId]?.lastShortages || []).length;
    $('tab-badge-campaign').textContent = shockCount > 0 ? `!${shockCount}` : lowSupply > 0 ? 'LOW' : `T${techCount}`;
    $('tab-badge-campaign').classList.toggle('warn', shockCount > 0 || lowSupply > 0);
  }
  if ($('tab-badge-victory')) {
    $('tab-badge-victory').textContent = activeHolders > 0 ? 'HOLD' : `T${s.turn}`;
    $('tab-badge-victory').classList.toggle('warn', activeHolders > 0);
  }

  // Map projection toggle: 2D Chart vs 3D WebGL Globe
  const is3D = UI.mapViewMode === '3D'&&!UI.light;
  if ($('table-2d-stage')) $('table-2d-stage').style.display = is3D ? 'none' : 'block';
  if ($('table-3d-stage')) $('table-3d-stage').style.display = is3D ? 'block' : 'none';
  const chart = $('table-2d-stage');
  const scroller = $('chart-scroll');
  scroller.hidden = is3D;
  if (!chartObserver) {
    chartObserver = new ResizeObserver(() => syncChart(chart, scroller, UI.selectedStrait));
    chartObserver.observe(chart);
    chartObserver.observe(scroller);
  }
  if (!is3D) syncChart(chart, scroller, UI.selectedStrait);
  document.querySelectorAll('[data-map-view]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.mapView === (is3D?'3D':'2D')));
  });
  if (is3D && UI.tableTab === 'ORDERS') {
    if (!tableGlobe && $('table-globe-host')) {
      tableGlobe = mountTacticalGlobe($('table-globe-host'), {
        compact: false,
        onUnavailable(){UI.mapViewMode='2D';patchTableScreen();},
        autoSpin: false,
        onProject: points => layoutPins($('globe-pins'), points),
        selectedStrait: UI.selectedStrait,
        layers: UI.mapLayers,
        onPickStrait: (sid) => { Sound.click(); UI.selectedStrait = sid; patchTableScreen(); }
      });
    }
    tableGlobe?.setPaused(UI.tableTab !== 'ORDERS');
    tableGlobe?.setLayers(UI.mapLayers);
    $('globe-ports').innerHTML = portPins.innerHTML;
    const capitals=$('globe-capitals');
    if(!capitals.childElementCount){
      chart.querySelectorAll('[data-map-cap]').forEach(pin=>{
        const copy=pin.cloneNode(true);
        copy.style.cssText=colors(copy.dataset.mapCap);
        copy.setAttribute('aria-label',pin.title);
        capitals.append(copy);
      });
    }
    tableGlobe?.updateState(s, UI.selectedStrait, stateOf);
    if (focusedSea !== UI.selectedStrait) tableGlobe?.focusStrait(UI.selectedStrait);
    focusedSea = UI.selectedStrait;
  } else {
    tableGlobe?.setPaused(true);
  }

  // Coach bar update
  if ($('table-coach-slot')) {
    $('table-coach-slot').innerHTML = UI.coachActive ? renderLiveCoachBar(s, UI.tableTab, UI.light?'2D':UI.mapViewMode) : '';
  }

  // Order slip drawer tabs (CABINET | ULTIMATUM | STAGED)
  const stagedCount = [
    UI.stagedContract, UI.stagedPortProject, UI.stagedTreaty, UI.stagedDoctrinePick,
    UI.stagedCongressProposal, UI.stagedAuthorityAction, UI.stagedMegaprojectAction,
    UI.stagedSpecialistAction, UI.stagedResearchAction, UI.stagedSupplyAction,
    UI.stagedTaskforceAction, UI.stagedWorldShockAction, UI.stagedGeoProjectAction,
    UI.stagedLegacyAction, UI.stagedCovertAction
  ].filter(Boolean).length + Object.keys(UI.treatyResponses || {}).length + Number(Boolean(s.congress?.floorMotion));
  if ($('slip-staged-cnt')) $('slip-staged-cnt').textContent = String(stagedCount);
  document.querySelectorAll('[data-slip-tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.slipTab === UI.slipTab));
  });
  for (const st of ['CABINET', 'ULTIMATUM', 'STAGED']) {
    const sp = $('slip-pane-' + st);
    if (sp) sp.style.display = UI.slipTab === st ? 'flex' : 'none';
  }

  document.querySelectorAll('[data-table-tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.tableTab === UI.tableTab));
  });
  for (const tab of ['ORDERS', 'CONTRACTS', 'PORTS', 'CONGRESS', 'DOCTRINE', 'CAMPAIGN', 'VICTORY']) {
    const pane = $('p1-pane-' + tab);
    if (pane) pane.style.display = UI.tableTab === tab ? 'flex' : 'none';
  }
  if (UI.tableTab === 'CONTRACTS' && $('p1-body-CONTRACTS')) {
    $('p1-body-CONTRACTS').innerHTML = renderContractsPane(s, UI.draftContract, UI.stagedContract);
  } else if (UI.tableTab === 'PORTS' && $('p1-body-PORTS')) {
    $('p1-body-PORTS').innerHTML = renderPortsTreatiesPane(s, UI.stagedPortProject, UI.draftTreaty, UI.stagedTreaty, UI.treatyResponses, UI.treatyPanel);
  } else if (UI.tableTab === 'CONGRESS' && $('p1-body-CONGRESS')) {
    $('p1-body-CONGRESS').innerHTML = renderCongressPane(s, UI.draftCongress, UI.stagedCongressProposal, UI.congressVote, UI.stagedAuthorityAction, UI.stagedMegaprojectAction, UI.congressSubTab, UI.ballotReviewed);
  } else if (UI.tableTab === 'DOCTRINE' && $('p1-body-DOCTRINE')) {
    $('p1-body-DOCTRINE').innerHTML = renderDoctrineSpecialistsPane(s, UI.stagedDoctrinePick, UI.stagedSpecialistAction, UI.doctrineSubTab);
  } else if (UI.tableTab === 'CAMPAIGN' && $('p1-pane-CAMPAIGN')) {
    $('p1-pane-CAMPAIGN').innerHTML = renderCampaignPane(s, {
      researchAction: UI.stagedResearchAction,
      supplyAction: UI.stagedSupplyAction,
      taskforceAction: UI.stagedTaskforceAction,
      worldShockAction: UI.stagedWorldShockAction,
      geoProjectAction: UI.stagedGeoProjectAction,
      legacyAction: UI.stagedLegacyAction,
      covertAction: UI.stagedCovertAction,
      covertTargetId: UI.covertTargetId
    }, UI.relayCovertOps, UI.campaignSubTab);
  } else if (UI.tableTab === 'VICTORY' && $('p1-body-VICTORY')) {
    $('p1-body-VICTORY').innerHTML = renderVictoryMandatePane(s);
  }
  if ($('p1-staged-slot')) {
    const stagedHtml = renderStagedEconomicSummary(s, UI.stagedContract, UI.stagedPortProject, UI.stagedTreaty, UI.treatyResponses, {
      doctrinePick: UI.stagedDoctrinePick,
      congressProposal: UI.stagedCongressProposal,
      congressVote: s.congress?.floorMotion ? UI.congressVote : null,
      authorityAction: UI.stagedAuthorityAction,
      megaprojectAction: UI.stagedMegaprojectAction,
      specialistAction: UI.stagedSpecialistAction,
      researchAction: UI.stagedResearchAction,
      supplyAction: UI.stagedSupplyAction,
      taskforceAction: UI.stagedTaskforceAction,
      worldShockAction: UI.stagedWorldShockAction,
      geoProjectAction: UI.stagedGeoProjectAction,
      legacyAction: UI.stagedLegacyAction,
      covertAction: UI.stagedCovertAction
    });
    $('p1-staged-slot').innerHTML = stagedHtml || '<div class="p1-meta-note mono" style="padding:10px;border:1px dashed #27304A">No extra deals staged yet. Visit Contracts, Ports, Congress, Doctrine, or Campaign tabs to add actions to this turn.</div>';
  }
  updateDesk(UI);
}

// =========================================================================
// 7. SCREEN 04 · RESOLUTION (CLEAN 2x2 CABINET + TABBED RIVAL & CAUSAL DOSSIER)
// =========================================================================
function mountResolutionShell() {
  const s=UI.state, res=s.lastResolution, defCol=DEFCON_META[res.defconNow].color;
  const isSummit = getSummitTurns(s.maxTurns || 15).includes(s.turn);
  const nextLabel=s.turn>=s.maxTurns?'FINAL DEBRIEF':isSummit?'ENTER GLOBAL SUMMIT':`CONTINUE TO TURN ${s.turn+1}`;
  const rivals=res.rivalLedger||[], ripples=res.causalRipples||[], allChains=s.consequenceHistory||[];
  $('app').innerHTML=`
    <div class="resolution-page" style="${colors(s.humanId)};--resolution-accent:${defCol}">
      <header class="resolution-header">
        <button data-act="home" class="resolution-brand">${crest(s.humanId)} CHOKEPOINT</button>
        <span class="mono resolution-turn">TURN ${String(res.turn).padStart(2,'0')}<span> / ${s.maxTurns} <span class="resolution-header-label">· SIMULTANEOUS RESOLUTION</span></span></span>
        <div style="display:flex;align-items:center;gap:8px">
          <button data-act="open-tutorial" class="mono pill-btn" style="padding:6px 10px;border:1px solid #35405C;color:#2FD6B5;font-size:10px;font-weight:700">? TUTORIAL</button>
          <span class="mono resolution-defcon">DEFCON ${res.defconPrev} → ${res.defconNow}</span>
        </div>
      </header>
      <main class="resolution-layout">
        <section class="resolution-order" aria-label="Resolution order">
          <h2 class="resolution-section-title">THE CHAIN REACTION</h2>
          <p class="resolution-order-note">Five phases. One shared outcome.</p>
          <div class="resolution-tier-list">
            ${res.tiers.map((t,n)=>`
              <button data-res-tier="${n}" class="tier-btn resolution-tier" aria-label="${t.n} · ${t.name}" style="--tier-color:${t.c}">
                <span class="mono resolution-tier-number">${t.n}</span>
                <span class="resolution-tier-copy">
                  <span class="resolution-tier-name"><span class="resolution-tier-full">${t.name}</span><span class="resolution-tier-short" aria-hidden="true">${t.name==='INTELLIGENCE'?'INTEL':t.name}</span></span>
                  <span data-tier-evt class="resolution-tier-event"></span>
                </span>
                <span class="resolution-tier-indicator" aria-hidden="true">↗</span>
              </button>`).join('')}
          </div>
          <p class="mono resolution-key-hint">SPACE TO ADVANCE A TIER</p>
        </section>

        <section class="resolution-dossier" aria-label="Live map and Resolution Dossier">
          <div class="resolution-headline-block">
            <span id="res-kicker" class="mono resolution-kicker"></span>
            <h1 id="res-headline" class="resolution-headline"></h1>
          </div>
          <div class="resolution-map-card">
            <div class="mono resolution-map-caption"><span>MARITIME SITUATION</span><span id="res-location"></span></div>
            <div class="resolution-map-stage">
              <div class="resolution-map-scene">
                <img src="${MAP_SVG_URI}" alt="World map showing trade routes and the selected resolution phase" />
                <svg viewBox="0 0 1200 578" aria-hidden="true" class="resolution-map-routes">
                  <g fill="none" stroke-width="3" stroke-linecap="round">
                    ${STRAITS_DEF.map(sd=>{const st=STATE_STYLE[s.straits[sd.id].status];return `<path stroke="${st.color}" stroke-dasharray="${st.dash}" style="animation:${st.anim}" d="${sd.path}"></path>`;}).join('')}
                  </g>
                  <g fill="none" stroke-linecap="round">${renderContractSvgArcs(s, null, true)}</g>
                </svg>
                <div id="res-shockwave" class="resolution-shockwave" aria-hidden="true">
                  ${[1,2,3].map((n)=>`<span id="rw-${n}" class="resolution-wave" style="animation-delay:${(n-1)*0.8}s"></span>`).join('')}
                  <span id="rw-core" class="resolution-wave-core"></span>
                </div>
              </div>
            </div>
            <div class="mono resolution-map-legend"><span style="--lane-color:${TEAL}">Open</span><span style="--lane-color:${BLUE}">Escorted</span><span style="--lane-color:${AMBER}">Contested</span><span style="--lane-color:${RED}">Blockaded</span></div>
            <div class="resolution-trade">
              <div class="resolution-trade-title"><h2 class="resolution-section-title">TRADE CASCADE</h2><span class="mono">VOLUME / CHANGE</span></div>
              <div class="resolution-trade-grid">
                ${res.cascade.map(c=>`
                  <div class="resolution-trade-lane">
                    <span class="mono resolution-lane-name">${c.name}</span>
                    <div class="resolution-lane-value"><strong>${c.trade}</strong><span class="mono" style="color:${c.tc}" aria-label="Change ${c.change}">${c.change}</span></div>
                    <span class="resolution-lane-bar"><span style="width:${c.w};background:${c.color}"></span></span>
                  </div>`).join('')}
              </div>
            </div>
          </div>

          ${(res.bluffReport||res.blackSwanLog||res.incidentLog||ripples.length)?`
            <section class="resolution-alerts" aria-label="Turn developments">
              ${ripples.map(r=>`<div class="resolution-alert" style="--alert-color:${r.color}"><span class="mono resolution-alert-label">CAUSAL RIPPLE</span><span><b>${r.from}</b> → ${r.to}</span></div>`).join('')}
              ${res.bluffReport?`<div class="resolution-alert" style="--alert-color:${res.bluffReport.ok?TEAL:RED}"><span class="mono resolution-alert-label">${res.bluffReport.title}</span><span>${res.bluffReport.detail}</span></div>`:''}
              ${res.incidentLog?`<div class="resolution-alert" style="--alert-color:${RED}"><span class="mono resolution-alert-label">CABINET ALERT</span><span>${res.incidentLog}</span></div>`:''}
              ${res.blackSwanLog?`<div class="resolution-alert" style="--alert-color:${AMBER}"><span class="mono resolution-alert-label">GLOBAL EVENT</span><span>${res.blackSwanLog}</span></div>`:''}
            </section>`:''}

          <section class="resolution-reports" aria-label="Resolution reports">
            <div class="resolution-report-tabs" role="tablist" aria-label="Resolution reports">
              <button id="res-tab-BRIEFING" data-res-tab="BRIEFING" role="tab" aria-controls="rtab-BRIEFING" class="mono pill-btn">CABINET <span>${(res.ministryBriefs||[]).length}</span></button>
              <button id="res-tab-ECONOMY" data-res-tab="ECONOMY" role="tab" aria-controls="rtab-ECONOMY" class="mono pill-btn">ECONOMY <span>${(res.economicAftermath||[]).length}</span></button>
              <button id="res-tab-RIVALS" data-res-tab="RIVALS" role="tab" aria-controls="rtab-RIVALS" class="mono pill-btn">RIVAL MOVES <span>${rivals.length}</span></button>
              <button id="res-tab-CAUSAL" data-res-tab="CAUSAL" role="tab" aria-controls="rtab-CAUSAL" class="mono pill-btn">CAUSAL WEB <span>${s.decisionGraph.length}</span></button>
            </div>
            <div id="rtab-BRIEFING" class="resolution-report-grid" role="tabpanel" aria-labelledby="res-tab-BRIEFING">
              ${(res.ministryBriefs||[]).map(mb=>`
                <article class="resolution-report-card" style="--report-color:${mb.col}">
                  <div class="mono resolution-report-meta"><span>${mb.min}</span><span>${mb.who}</span></div>
                  <p>${mb.act}</p>
                </article>`).join('')}
            </div>
            <div id="rtab-ECONOMY" class="resolution-causal-panel" role="tabpanel" aria-labelledby="res-tab-ECONOMY" style="display:none">
              ${renderAftermathLedger(s)}
            </div>
            <div id="rtab-RIVALS" class="resolution-report-grid" role="tabpanel" aria-labelledby="res-tab-RIVALS" style="display:none">
              ${rivals.map(r=>`
                <article class="resolution-rival-card">
                  ${crest(r.id)}
                  <div><div class="resolution-rival-heading"><strong>${r.name}${s.mode==='RELAY'?`<span class="relay-friend-tag" data-relay-player-name="${r.id}"></span>`:''}</strong><span class="mono" style="color:${r.tagCol}">${r.tag}</span></div><p>${r.summary}</p></div>
                </article>`).join('')}
            </div>
            <div id="rtab-CAUSAL" class="resolution-causal-panel" role="tabpanel" aria-labelledby="res-tab-CAUSAL" style="display:none">
              ${allChains.slice(-3).map(c=>`<div class="resolution-alert" style="--alert-color:${c.color}"><span class="mono resolution-alert-label">TURN ${c.turn}</span><span><b>${c.from}</b> → ${c.to}</span></div>`).join('')}
              <div class="resolution-report-grid">
                ${s.decisionGraph.slice(-6).reverse().map(n=>`<div class="resolution-causal-node"><span>${n.label}</span><span class="mono" style="color:${n.fired?TEAL:AMBER}">${n.fired?'FIRED':'LIVE'}</span></div>`).join('')}
              </div>
            </div>
          </section>
        </section>

        <aside class="resolution-dispatch" aria-label="Global Dispatch">
          <div class="resolution-dispatch-masthead"><div>The Global<br>Dispatch</div><span class="mono">TURN ${res.turn} · LATE EDITION</span></div>
          <article class="resolution-dispatch-lead"><span class="mono resolution-front-page">FRONT PAGE</span><h2>${res.dispatch.leadTitle}</h2><p>${res.dispatch.leadBody}</p></article>
          <article class="resolution-dispatch-story"><h3>${res.dispatch.sec1Title}</h3><p>${res.dispatch.sec1Body}</p></article>
          <article class="resolution-dispatch-story"><h3>${res.dispatch.sec2Title}</h3><p>${res.dispatch.sec2Body}</p></article>
          <div class="mono resolution-dispatch-signoff">TWELVE CAPITALS. SIX CHOKEPOINTS.</div>
        </aside>
      </main>
      <footer class="resolution-actions" aria-label="Resolution navigation">
        <div class="resolution-action-inner">
          <div class="resolution-action-note"><span class="resolution-section-title">TURN ${String(res.turn).padStart(2,'0')} RESOLVED</span><span>Review the outcome, then make your next move.</span></div>
          <button id="btn-next-tier" data-act="next-tier" class="mono resolution-next-tier"></button>
          <button data-act="continue-res" class="cta-btn resolution-continue"><span>${nextLabel}</span><span aria-hidden="true">→</span></button>
        </div>
      </footer>
    </div>`;
}

function patchResolutionScreen() {
  const res = UI.state.lastResolution, cur = res.tiers[UI.resTierIdx] || res.tiers[0];
  document.querySelectorAll('[data-res-tier]').forEach(el => {
    const n = Number(el.dataset.resTier), t = res.tiers[n], on = n === UI.resTierIdx;
    el.setAttribute('aria-pressed', String(on));
    el.style.background = on ? t.c : '#121829';
    el.style.color = on ? '#070A12' : n < UI.resTierIdx ? BONE : '#9AA3B8';
    el.querySelector('[data-tier-evt]').textContent = n > UI.resTierIdx ? 'Click to unseal' : t.event;
  });
  const rk = $('res-kicker'); rk.textContent = `TIER ${cur.n} OF V · ${cur.name}`; rk.style.color = cur.c;
  $('res-headline').textContent = cur.event;
  const location=STRAITS_DEF.find(st=>st.x===cur.x&&st.y===cur.y);
  $('res-location').textContent=location?location.title.toUpperCase():'GLOBAL WATERS';
  const sw = $('res-shockwave'); sw.style.left = cur.x; sw.style.top = cur.y;
  ['rw-1','rw-2','rw-3'].forEach(id => { $(id).style.borderColor = cur.c; });
  $('rw-core').style.background = cur.c;
  const nt = $('btn-next-tier'); nt.textContent = UI.resTierIdx === 4 ? 'REPLAY FROM TIER I' : 'NEXT TIER →'; nt.style.borderColor = cur.c;

  // Resolution tabs (zero innerHTML churn!)
  const activeTab = UI.resTab || 'BRIEFING';
  document.querySelectorAll('[data-res-tab]').forEach(b => {
    const on = b.dataset.resTab === activeTab;
    b.setAttribute('aria-selected',String(on));
    b.tabIndex=on?0:-1;
    b.style.color = on ? BONE : '#9AA3B8';
    b.style.borderBottomColor = on ? TEAL : 'transparent';
    b.style.background = on ? '#121829' : 'transparent';
  });
  $('rtab-BRIEFING').style.display = activeTab === 'BRIEFING' ? 'grid' : 'none';
  if ($('rtab-ECONOMY')) $('rtab-ECONOMY').style.display = activeTab === 'ECONOMY' ? 'flex' : 'none';
  $('rtab-RIVALS').style.display   = activeTab === 'RIVALS'   ? 'grid' : 'none';
  $('rtab-CAUSAL').style.display   = activeTab === 'CAUSAL'   ? 'flex' : 'none';
}

// =========================================================================
// 8. SCREEN 05 · GLOBAL SUMMIT
// =========================================================================
function mountSummitShell() {
  const s = UI.state, def = getSummitDef(s.turn, s.maxTurns || 15);
  $('app').innerHTML = `
    <div class="deck-screen session-report summit" style="${colors(s.humanId)}">
      <header style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;height:52px;flex:none;padding:0 20px;border-bottom:1px solid #38342e">
        <button data-act="home" style="font-weight:900;font-stretch:122%;font-size:15px;letter-spacing:0.12em">CHOKEPOINT</button>
        <span class="mono" style="font-size:12px;font-weight:600">TURN ${String(s.turn).padStart(2,'0')}<span style="color:#c5c1ba">/${s.maxTurns} · GLOBAL SUMMIT ${def.num}</span></span>
        <div style="display:flex;align-items:center;gap:8px">
          <button data-act="open-tutorial" class="mono pill-btn" style="padding:5px 10px;border:1px solid #605449;color:#2FD6B5;font-size:10px;font-weight:700">? TUTORIAL</button>
          <span class="mono" style="font-size:11px;font-weight:600;background:#ff6838;color:#0e1214;padding:5px 10px">BINDING VOTE</span>
        </div>
      </header>
      <main class="summit-shell">
        <section aria-label="Chamber" style="min-width:0;min-height:0;padding:18px 28px;display:flex;flex-direction:column;align-items:center;gap:12px;overflow:hidden">
          <div style="text-align:center;display:flex;flex-direction:column;gap:4px;flex:none">
            <span class="mono" style="font-size:10.5px;color:#ffb58a;letter-spacing:0.14em">${def.motion}</span>
            <h1 style="margin:0;font-size:clamp(24px,3vw,36px);line-height:1.04;font-weight:900;font-stretch:118%">${def.title}</h1>
          </div>
          <div id="summit-svg-slot" style="flex:1;min-height:0;width:100%;max-width:640px;display:flex;align-items:center;justify-content:center"></div>
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;flex:none">
            ${[['AYE',TEAL],['NAY',RED],['ABSTAIN',AMBER]].map(([v,c]) => `<button class="pill-btn tilt-3d" data-vote="${v}" data-color="${c}" style="width:136px;height:46px;text-align:center;border:2px solid ${c};font-weight:900;letter-spacing:0.12em">${v}</button>`).join('')}
          </div>
          <div style="width:100%;max-width:720px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;flex:none">
            <div style="border-top:4px solid #2FD6B5;background:#212523;padding:10px 14px;display:flex;flex-direction:column;gap:4px">
              <span class="mono" style="font-size:9.5px;font-weight:600;letter-spacing:0.14em;color:#2FD6B5">IF PASSED · TURNS ${s.turn + 1}–${s.maxTurns || 15}</span>
              <span style="font-size:12.5px;line-height:1.35">${def.passText}</span>
            </div>
            <div style="border-top:4px solid #FF5436;background:#212523;padding:10px 14px;display:flex;flex-direction:column;gap:4px">
              <span class="mono" style="font-size:9.5px;font-weight:600;letter-spacing:0.14em;color:#FF5436">IF DEFEATED</span>
              <span style="font-size:12.5px;line-height:1.35">${def.failText}</span>
            </div>
          </div>
        </section>
        <aside aria-label="Delegations" style="border-left:1px solid #38342e;padding:14px 18px;display:flex;flex-direction:column;gap:6px;min-height:0;overflow:hidden">
          <div class="mono" style="display:flex;justify-content:space-between;font-size:10px;color:#c5c1ba;letter-spacing:0.14em;flex:none"><span>DELEGATIONS</span><span>INFLUENCE</span></div>
          <div id="summit-rows-slot" style="flex:1;min-height:0;display:grid;grid-template-rows:repeat(12,minmax(0,1fr));gap:3px"></div>
          <button data-act="confirm-vote" class="cta-btn" style="height:46px;flex:none;background:#ff6838;color:#0e1214"><span>CONFIRM VOTE</span><span aria-hidden="true">→</span></button>
        </aside>
      </main>
    </div>`;
}

function patchSummitScreen() {
  const s = UI.state, stances = Engine.computeSummitStances(s), COL = { AYE: TEAL, NAY: RED, OPEN: AMBER };
  const all = Object.values(s.blocs).map(b => {
    const you=b.id===s.humanId;
    return {
      id:b.id, code: you ? 'YOU' : b.code, name: you ? b.name.split(' ')[0] + ' · You' : b.name,
      w: Engine.summitWeight(s,b.id),
      st: you ? (UI.summitVote === 'ABSTAIN' ? 'OPEN' : UI.summitVote) : stances[b.id], you
    };
  });
  const total = all.reduce((a, x) => a + x.w, 0);
  const aye = all.filter(a => a.st === 'AYE').reduce((a, x) => a + x.w, 0);
  const nay = all.filter(a => a.st === 'NAY').reduce((a, x) => a + x.w, 0);
  const majority = Math.floor((aye+nay) / 2) + 1, rank = { AYE: 0, OPEN: 1, NAY: 2 };
  const pt = (r, a) => (360 + r * Math.cos(a)).toFixed(1) + ' ' + (330 - r * Math.sin(a)).toFixed(1);
  let used = 0;
  const wedges = [...all].sort((a, b) => rank[a.st] - rank[b.st]).map(item => {
    const a0 = Math.PI * (1 - used / total); used += item.w; const a1 = Math.PI * (1 - used / total), mid = (a0 + a1) / 2;
    return {
      d: `M${pt(320, a0)}A320 320 0 0 1 ${pt(320, a1)}L${pt(170, a1)}A170 170 0 0 0 ${pt(170, a0)}Z`,
      fill: item.st === 'OPEN' ? '#2A2415' : COL[item.st], stroke: item.you ? BONE : '#0e1214', sw: item.you ? 5 : 3,
      x: Math.round(360 + 248 * Math.cos(mid)), y: Math.round(334 - 248 * Math.sin(mid)),
      code: item.code, ink: item.st === 'OPEN' ? AMBER : '#0e1214'
    };
  });
  const verdict = aye >= majority ? 'THE MOTION CARRIES' : nay >= majority ? 'THE MOTION FAILS' : `${majority - aye} MORE TO CARRY · ${total - aye - nay} IN PLAY`;

  $('summit-svg-slot').innerHTML = `
    <svg viewBox="0 0 720 388" role="img" aria-label="Summit chamber" style="width:100%">
      ${wedges.map(w => `<path d="${w.d}" fill="${w.fill}" stroke="${w.stroke}" stroke-width="${w.sw}"></path>`).join('')}
      <g font-family="IBM Plex Mono, monospace" font-size="12" font-weight="600" text-anchor="middle">
        ${wedges.map(w => `<text x="${w.x}" y="${w.y}" fill="${w.ink}">${w.code}</text>`).join('')}
      </g>
      <path d="M360 4V220" stroke="#f7efdb" stroke-width="3" stroke-dasharray="6 5"></path>
      <g text-anchor="middle" fill="#f7efdb" font-family="IBM Plex Mono, monospace">
        <text x="360" y="316" font-size="58">${aye} : ${nay}</text>
        <text x="360" y="344" font-size="12" fill="#e0d8c9">${verdict}</text>
        <text x="360" y="368" font-size="11" fill="#c5c1ba">AYE : NAY · MAJORITY OF VOTES CAST CARRIES</text>
      </g>
    </svg>`;
  document.querySelectorAll('[data-vote]').forEach(el => {
    const on = el.dataset.vote === UI.summitVote, c = el.dataset.color;
    el.setAttribute('aria-pressed', String(on));
    el.style.background = on ? c : 'transparent'; el.style.color = on ? '#0e1214' : c;
  });
  $('summit-rows-slot').innerHTML = all.map(r => `
    <div style="display:flex;align-items:center;gap:8px;min-height:0;padding:0 10px;background:${r.you ? '#463223' : '#191d1d'};border-left:5px solid ${COL[r.st]}">
      ${crest(r.id)}<span class="mono" style="width:30px;font-size:10px;font-weight:600">${r.code}</span>
      <span style="flex:1;min-width:0;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.name}</span>
      <span class="mono" style="font-size:9.5px;font-weight:600;color:${COL[r.st]}">${r.st === 'OPEN' ? (r.you ? 'ABSTAIN' : 'OPEN') : r.st}</span>
      <span class="mono" style="width:22px;text-align:right;font-size:12.5px;font-weight:600">${r.w}</span>
    </div>`).join('');
}

// =========================================================================
// 9. SCREEN 06 · DEBRIEF (INCLUDES CAUSAL CONSEQUENCE TIMELINE!)
// =========================================================================
// The victory-track winner can differ from the power leader. Keep the
// chart, its live legend and the radar on the same two distinct rivals.
function debriefComparison(s) {
  const ranked = Object.values(s.blocs).sort((a,b) => Engine.compareTieBreak(s,a.id,b.id));
  const winner = s.blocs[s.victory?.winnerId] || ranked[0];
  const rivals = ranked.filter(b => b.id !== s.humanId);
  const rival = winner.id === s.humanId ? rivals[0] : winner;
  const rival2 = rivals.find(b => b.id !== rival.id);
  return {winner, rival, rival2, myRank: ranked.findIndex(b => b.id === s.humanId) + 1};
}

function mountDebriefShell() {
  const s = UI.state, me = s.blocs[s.humanId];
  const {winner, rival, rival2, myRank} = debriefComparison(s);
  const youWon = winner.id === me.id;
  const winTrackLabel = s.victory?.winTrack === 'TRADE' ? 'Trade Leadership'
    : s.victory?.winTrack === 'DIPLOMACY' ? 'Diplomatic Leadership'
    : s.victory?.winTrack === 'SECURITY' ? 'Maritime Security'
    : s.victory?.winTrack === 'INFLUENCE' ? 'Coalition Influence' : 'First Chair';
  const totalSteps = Math.max(1, s.straitHistory[0].length), stMap = { o: 'open', e: 'escorted', c: 'contested', b: 'blockaded' };
  UI.debriefTurn=totalSteps;
  const histYou = s.powerHistory[me.id] || [me.power], histRival = s.powerHistory[rival.id] || [rival.power], histR2 = s.powerHistory[rival2.id] || [rival2.power];
  const allVals = [...histYou, ...histRival, ...histR2];
  const minV = Math.min(30, ...allVals) - 5, maxV = Math.max(115, ...allVals) + 5;
  const X = (n) => 32 + (totalSteps <= 1 ? 0 : (n / (totalSteps - 1)) * 420);
  const Y = (v) => 200 - ((v - minV) / Math.max(1, maxV - minV)) * 180;
  const toLine = (arr) => arr.map((v, n) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const hexPts = (b) => [b.stats.treasury/8, b.stats.military/5, b.stats.intel/3, b.stats.influence/4, b.stats.stability/10, 6]
    .map((v, k) => { const clamped = Math.min(10, Math.max(2, v)), a = (Math.PI / 3) * k - Math.PI / 2; return `${Math.round(180 + Math.cos(a) * clamped * 9)},${Math.round(125 + Math.sin(a) * clamped * 9)}`; }).join(' ');

  $('app').innerHTML = `
    <div class="deck-screen session-report debrief" style="${colors(s.humanId)}">
      <header style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;padding:10px 24px;border-bottom:1px solid #38342e;flex:none">
        <div style="display:flex;flex-direction:column;gap:2px">
          <span class="mono" style="font-size:10px;color:#c5c1ba;letter-spacing:0.14em">FINAL · TURN ${s.turn} OF ${s.maxTurns} · SEED ${s.seed} · HASH ${s.hash}</span>
          <h1 style="margin:0;font-size:24px;font-weight:900;font-stretch:116%">${youWon ? `${winTrackLabel}. <span style="color:#2FD6B5">You held the straits.</span>` : `Power rank #${myRank}. <span style="color:#FF5436">${winner.name} claimed ${winTrackLabel}.</span>`}</h1>
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <div class="seg-tabs mono" role="tablist" aria-label="Debrief sections">
            <button data-debrief-tab="REPLAY" role="tab" aria-selected="true" class="seg-tab">MAP REPLAY</button>
            <button data-debrief-tab="CHARTS" role="tab" aria-selected="false" class="seg-tab">POWER &amp; RADAR</button>
            <button data-debrief-tab="CHRONICLE" role="tab" aria-selected="false" class="seg-tab">VICTORY &amp; CHRONICLE</button>
          </div>
          <div class="mono" style="display:flex;gap:6px;font-size:11px;font-weight:600">
            <button data-act="open-tutorial" style="height:36px;padding:0 10px;border:1px solid #2FD6B5;color:#2FD6B5">? GUIDE</button>
            <button data-act="export" style="height:36px;padding:0 12px;border:1px solid #f7efdb">EXPORT</button>
            <button data-act="record" class="relay-copy">RECAP & REMATCH</button>
            <button data-act="copy-seed" style="height:36px;padding:0 12px;border:1px solid #605449">SEED</button>
            <button data-act="home" class="cta-btn" style="width:auto;height:36px;padding:0 14px;background:#ff6838;color:#0e1214">NEW MATCH →</button>
          </div>
        </div>
      </header>

      <main class="debrief-shell">
        <section id="debrief-pane-REPLAY" class="deck-pane-enter" aria-label="Map replay" style="flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden">
          <div class="table-map-box">
            <div class="table-map-frame">
              <img src="${MAP_SVG_URI}" alt="Replay map" style="display:block;width:100%;height:100%" />
              <svg viewBox="0 0 1200 578" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%">
                <g fill="none" stroke-width="3" stroke-linecap="round">
                  ${STRAITS_DEF.map((sd, n) => `<path id="db-lane-${n}" d="${sd.path}" style="transition:stroke 160ms ease"></path>`).join('')}
                </g>
              </svg>
              ${STRAITS_DEF.map((sd, n) => `
                <span id="db-nd-${n}" class="strait-node" style="position:absolute;left:${sd.x};top:${sd.y};margin:-8px"></span>
                <span id="db-lb-${n}" class="mono" style="position:absolute;left:${sd.x};top:${sd.y};transform:${sd.shift};color:#0e1214;padding:2px 6px;font-size:10px;font-weight:600;white-space:nowrap;transition:background-color 160ms ease">${sd.name}</span>`).join('')}
            </div>
          </div>
          <div style="border-top:1px solid #38342e;padding:10px 24px 12px;display:flex;flex-direction:column;gap:8px;flex:none;background:#141817">
            <div style="display:flex;align-items:baseline;gap:14px;flex-wrap:wrap">
              <span id="db-tlabel" class="mono" style="font-size:20px;font-weight:700;color:#FFB627"></span>
              <span id="db-caption" style="font-size:14px;font-weight:700"></span>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <div aria-hidden="true" class="mono" style="width:74px;flex:none;display:flex;flex-direction:column;gap:2px;font-size:9px;line-height:13px;color:#e0d8c9">
                ${STRAITS_DEF.map(sd => `<span>${sd.name}</span>`).join('')}
              </div>
              <div role="group" aria-label="Match tape" style="flex:1;min-width:0;display:flex;gap:1px">
                ${Array.from({ length: totalSteps }, (_, t) => `
                  <button aria-label="Replay turn ${t}" data-tape-turn="${t + 1}" class="mono" style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;padding:1px;border:1px solid transparent;text-align:center;font-size:8px;font-weight:600;line-height:13px;color:#0e1214">
                    ${STRAITS_DEF.map((_, n) => { const [bg, g] = STATE_STYLE[stMap[s.straitHistory[n][t] || 'o']].cell; return `<span style="height:13px;background:${bg}">${totalSteps <= 20 ? g : ''}</span>`; }).join('')}
                  </button>`).join('')}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <label for="scrub" class="mono" style="width:74px;font-size:10px;color:#c5c1ba">SCRUB</label>
              <input id="scrub" type="range" min="1" max="${totalSteps}" step="1" value="${UI.debriefTurn}" style="flex:1;height:28px;margin:0;accent-color:#FFB627" />
            </div>
          </div>
        </section>

        <section id="debrief-pane-CHARTS" class="deck-pane-enter" aria-label="Power trajectory and radar" style="display:none;flex:1;min-height:0;padding:18px 26px;grid-template-columns:1.15fr 0.85fr;gap:20px;overflow:hidden">
          <div class="p1-panel" style="justify-content:center">
            <div class="p1-panel-head">
              <h3>POWER TRAJECTORY</h3>
              <div class="mono" style="display:flex;gap:14px;font-size:10.5px">
                <span style="color:#2FD6B5" id="lg-you"></span>
                <span style="color:#FF5436" id="lg-win"></span>
                <span style="color:#5B8CFF" id="lg-r2"></span>
              </div>
            </div>
            <svg viewBox="0 0 464 220" role="img" aria-label="Power trajectory" style="width:100%;max-height:360px">
              <path d="M32 20H452M32 80H452M32 140H452M32 200H452" stroke="#38342e"></path>
              <g fill="#c5c1ba" font-family="IBM Plex Mono, monospace" font-size="10" text-anchor="end">
                <text x="26" y="23">${Math.round(maxV)}</text><text x="26" y="113">${Math.round((maxV+minV)/2)}</text><text x="26" y="203">${Math.round(minV)}</text>
              </g>
              <line id="db-cursor" x1="32" x2="32" y1="12" y2="200" stroke="#FFB627"></line>
              <polyline points="${toLine(histR2)}" fill="none" stroke="#5B8CFF" stroke-width="2.5" stroke-dasharray="2 4"></polyline>
              <polyline points="${toLine(histRival)}" fill="none" stroke="#FF5436" stroke-width="2.5" stroke-dasharray="8 5"></polyline>
              <polyline points="${toLine(histYou)}" fill="none" stroke="#2FD6B5" stroke-width="3"></polyline>
              <circle id="db-dot" cx="32" cy="100" r="5" fill="#2FD6B5" stroke="#0e1214" stroke-width="2"></circle>
            </svg>
          </div>
          <div class="p1-panel" style="justify-content:center">
            <div class="p1-panel-head">
              <h3>YOU VS ${rival.name.toUpperCase()}</h3>
              <span class="mono p1-meta-note">CAPABILITY RADAR</span>
            </div>
            <svg viewBox="0 0 360 250" role="img" aria-label="Capability comparison radar" style="width:100%;max-height:360px">
              <polygon points="180,35 258,80 258,170 180,215 102,170 102,80" fill="none" stroke="#2C3652"></polygon>
              <polygon points="180,80 219,102.5 219,147.5 180,170 141,147.5 141,102.5" fill="none" stroke="#212A42"></polygon>
              <path d="M180 125V35M180 125L258 80M180 125L258 170M180 125V215M180 125L102 170M180 125L102 80" stroke="#212A42"></path>
              <polygon points="${hexPts(rival)}" fill="none" stroke="#FF5436" stroke-width="2" stroke-dasharray="7 4"></polygon>
              <polygon points="${hexPts(me)}" fill="#2FD6B5" fill-opacity="0.22" stroke="#2FD6B5" stroke-width="2.5"></polygon>
              <g fill="#e0d8c9" font-family="IBM Plex Mono, monospace" font-size="10" text-anchor="middle">
                <text x="180" y="22">ECONOMY</text><text x="296" y="78">MILITARY</text><text x="288" y="184">INTEL</text>
                <text x="180" y="236">INFLUENCE</text><text x="66" y="184">STABILITY</text><text x="66" y="78">REACH</text>
              </g>
            </svg>
          </div>
        </section>

        <section id="debrief-pane-CHRONICLE" class="deck-pane-enter" aria-label="Victory summary and chronicle" style="display:none;flex:1;min-height:0;padding:18px 26px;grid-template-columns:0.9fr 1.1fr;gap:16px;overflow:hidden">
          <div style="display:flex;flex-direction:column;gap:12px;min-height:0;overflow-y:auto">
            ${renderDebriefVictorySummary(s)}
            ${s.consequenceHistory.length > 0 ? `
              <div class="p1-panel">
                <div class="p1-panel-head"><h3>CAUSAL CONSEQUENCE CHAIN</h3></div>
                ${s.consequenceHistory.slice(-6).map(c => `<div class="mono" style="font-size:11px;padding:6px 10px;background:#0e1214;border-left:4px solid ${c.color}">T${c.turn}: <b>${c.from}</b> ──▶ ${c.to}</div>`).join('')}
              </div>` : ''}
          </div>
          <div style="min-height:0;overflow-y:auto">${renderDebriefChronicle(s)}</div>
        </section>
      </main>
    </div>`;
}

function patchDebriefScreen() {
  const s = UI.state, me = s.blocs[s.humanId];
  const {rival, rival2} = debriefComparison(s);
  const totalSteps = Math.max(1, s.straitHistory[0].length), curIdx = Math.min(totalSteps - 1, Math.max(0, UI.debriefTurn - 1));
  const stMap = { o: 'open', e: 'escorted', c: 'contested', b: 'blockaded' };

  document.querySelectorAll('[data-debrief-tab]').forEach(el => {
    el.setAttribute('aria-selected', String(el.dataset.debriefTab === UI.debriefTab));
  });
  if ($('debrief-pane-REPLAY')) $('debrief-pane-REPLAY').style.display = UI.debriefTab === 'REPLAY' ? 'flex' : 'none';
  if ($('debrief-pane-CHARTS')) $('debrief-pane-CHARTS').style.display = UI.debriefTab === 'CHARTS' ? 'grid' : 'none';
  if ($('debrief-pane-CHRONICLE')) $('debrief-pane-CHRONICLE').style.display = UI.debriefTab === 'CHRONICLE' ? 'grid' : 'none';

  STRAITS_DEF.forEach((_, n) => {
    const stKey = stMap[s.straitHistory[n][curIdx] || 'o'], col = STATE_STYLE[stKey].color;
    $('db-lane-' + n).setAttribute('stroke', col);
    const nd = $('db-nd-' + n);
    nd.style.borderColor = col; nd.style.background = (stKey === 'blockaded' || stKey === 'escorted') ? col : '#0e1214';
    nd.style.borderRadius = (stKey === 'open' || stKey === 'escorted') ? '50%' : '0';
    nd.style.transform = stKey === 'contested' ? 'rotate(45deg)' : 'none';
    $('db-lb-' + n).style.background = col;
  });
  $('db-tlabel').textContent = 'T' + String(curIdx).padStart(2, '0');
  $('db-caption').textContent = s.turnCaptions[curIdx] || 'Turn resolved.';
  $('scrub').value = String(curIdx + 1);
  document.querySelectorAll('[data-tape-turn]').forEach(el => {
    el.style.borderColor = Number(el.dataset.tapeTurn) === curIdx + 1 ? BONE : 'transparent';
  });

  const histYou = s.powerHistory[me.id] || [me.power], histRival = s.powerHistory[rival.id] || [rival.power], histR2 = s.powerHistory[rival2.id] || [rival2.power];
  const allVals = [...histYou, ...histRival, ...histR2], minV = Math.min(30, ...allVals) - 5, maxV = Math.max(115, ...allVals) + 5;
  const cx = (32 + (totalSteps <= 1 ? 0 : (curIdx / (totalSteps - 1)) * 420)).toFixed(1);
  const cy = (200 - (((histYou[curIdx] ?? me.power) - minV) / Math.max(1, maxV - minV)) * 180).toFixed(1);
  $('db-cursor').setAttribute('x1', cx); $('db-cursor').setAttribute('x2', cx);
  $('db-dot').setAttribute('cx', cx); $('db-dot').setAttribute('cy', cy);
  $('lg-you').textContent = `You ${histYou[curIdx] ?? me.power}`;
  $('lg-win').textContent = `${rival.code} ${histRival[curIdx] ?? rival.power}`;
  $('lg-r2').textContent  = `${rival2.code} ${histR2[curIdx] ?? rival2.power}`;
}

function renderTourModal() {
  const ov = $('modal-overlay');
  if (!UI.showTutorial) {
    disposeTutorialGlobe();
    ov.innerHTML = '';
    return;
  }
  const tourKey = getTourKeyForContext(UI.state, UI.tableTab, UI.lobbyStep);
  renderTutorialModal(ov, {
    tourKey,
    step: UI.tutorialStep
  });
}

// =========================================================================
// 10. SINGLE DELEGATED EVENT ROUTER + DUAL-LAYER CROSSFADE RENDERER
// =========================================================================
function toggleOrder(id) {
  if (UI.pickedOrders.includes(id)) { Sound.click(); UI.pickedOrders = UI.pickedOrders.filter(x => x !== id); }
  else {
    UI.pickedOrders = [...UI.pickedOrders, id].slice(-2);
    if (UI.pickedOrders.length === 2 && Engine.comboFor(UI.pickedOrders[0], UI.pickedOrders[1])) Sound.fusion();
    else Sound.click();
  }
  patchTableScreen();
}

document.body.addEventListener('click', async (e) => {
  if (e.target.closest?.('.tut-click-shield')) {
    Sound.click(); UI.showTutorial = false; markTutorialSeen(); renderTourModal(); return;
  }
  const btn = e.target.closest('button'); if (!btn || btn.hasAttribute('data-scene')) return;
  const d = btn.dataset;
  if (d.orbit) {
    tableGlobe?.zoom?.(d.orbit);
    if (d.orbit === 'reset') tableGlobe?.focusStrait(UI.selectedStrait);
    return;
  }
  if (d.mapView) {
    if(UI.light&&d.mapView==='3D')return showToast('Turn off lightweight graphics in Settings to use the globe.');
    Sound.click();UI.mapViewMode=d.mapView;
    try{localStorage.setItem('chokepoint-settings',JSON.stringify({still:UI.still,large:UI.large,light:UI.light,mapViewMode:UI.mapViewMode}));}catch{}
    return patchTableScreen();
  }
  if (d.slipTab) { Sound.click(); UI.slipTab = d.slipTab; return patchTableScreen(); }
  if (d.p2Csubtab) { Sound.click(); UI.congressSubTab = d.p2Csubtab; return patchTableScreen(); }
  if (d.p2Dsubtab) { Sound.click(); UI.doctrineSubTab = d.p2Dsubtab; return patchTableScreen(); }
  if (d.p3Subtab) { Sound.click(); UI.campaignSubTab = d.p3Subtab; return patchTableScreen(); }
  if (d.debriefTab) { Sound.click(); UI.debriefTab = d.debriefTab; return patchDebriefScreen(); }
  if (d.tutJump !== undefined) { Sound.click(); UI.tutorialStep = Number(d.tutJump); return renderTourModal(); }
  if (d.resTab) { Sound.click(); UI.resTab = d.resTab; return patchResolutionScreen(); }
  if (d.cableOpt) { Sound.click(); UI.cableOptKey = d.cableOpt; return patchCableScreen(); }
  if (d.defcon) { Sound.click(); UI.defconPreview = Number(d.defcon); return patchTableScreen(); }
  if (d.cycleSea || d.pickStrait) {
    const index = STRAITS_DEF.findIndex(s => s.id === UI.selectedStrait);
    const next = (index + Number(d.cycleSea || 0) + STRAITS_DEF.length) % STRAITS_DEF.length;
    focusedSea = null;
    $('chart-scroll')?.removeAttribute('data-focus');
    Sound.click();
    UI.selectedStrait = d.pickStrait || STRAITS_DEF[next].id;
    return patchTableScreen();
  }
  if (d.pickRival && d.pickRival !== UI.state.humanId) { Sound.click(); UI.selectedRival = d.pickRival; return patchTableScreen(); }
  if (d.orderCard) return toggleOrder(d.orderCard);
  if (d.rmIdx !== undefined) { Sound.click(); UI.pickedOrders.splice(Number(d.rmIdx), 1); return patchTableScreen(); }
  if (d.rp) {
    if (UI.state.redPhoneCd > 0) { Sound.alert(); showToast(`Red Phone on cooldown (${UI.state.redPhoneCd}T)`); return; }
    Sound.click(); UI.redPhonePick = UI.redPhonePick === d.rp ? null : d.rp; return patchTableScreen();
  }
  if (d.stake) { Sound.click(); UI.stake = Number(d.stake); return patchTableScreen(); }
  if (d.intent) { Sound.click(); UI.intent = d.intent; return patchTableScreen(); }
  if (d.treatyPanel) {
    Sound.click();
    UI.treatyPanel=d.treatyPanel;
    patchTableScreen();
    document.querySelector('#app [data-treaty-panel][aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if (d.deskView!==undefined || d.deskNext!==undefined) {
    Sound.click();
    const dest=d.deskView??nextDecision(UI).dest;
    if(d.deskNext!==undefined&&dest==='FLOOR'&&UI.tableTab==='CONGRESS'&&UI.congressSubTab==='FLOOR'&&document.querySelector('#app .assembly[data-view="1"]')){
      UI.ballotReviewed=true;
      return patchTableScreen();
    }
    if(dest==='FLOOR'||dest==='PORTS'||dest==='ORDERS'){
      UI.tableTab=dest==='FLOOR'?'CONGRESS':dest;
      if(dest==='FLOOR')UI.congressSubTab='FLOOR';
      if(dest==='PORTS')UI.treatyPanel='INBOX';
      setDeskView(1);
      patchTableScreen();
      const focus=dest==='PORTS'?'.incoming-deals':dest==='FLOOR'?'.ballot-options':'.table-hand-row';
      const area=document.querySelector('#app '+focus);
      area?.scrollIntoView({block:'nearest'});
      area?.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)area?.animate([{outline:'2px solid #efc27a'},{outline:'2px solid transparent'}],{duration:1200});
    }else{
      if(dest==='2'&&d.review!==undefined){UI.slipTab='STAGED';patchTableScreen()}
      setDeskView(dest);
    }
    return;
  }
  if (d.tableTab) { setDeskView(1);Sound.click(); UI.tableTab = d.tableTab; return patchTableScreen(); }
  if (d.mapLayer) { Sound.click(); UI.mapLayers[d.mapLayer] = !UI.mapLayers[d.mapLayer]; return patchTableScreen(); }
  if (d.pickPort) {
    Sound.click();
    if (d.pickPort !== UI.draftContract.originId) {
      UI.draftContract.destId = d.pickPort;
    } else {
      UI.draftContract.destId = PORTS_DEF.find(p => p.id !== d.pickPort)?.id || UI.draftContract.destId;
    }
    UI.tableTab = 'CONTRACTS';
    return patchTableScreen();
  }
  if (d.p1Cargo) { Sound.click(); UI.draftContract.cargoId = d.p1Cargo; if (UI.stagedContract) UI.stagedContract = { ...UI.draftContract }; return patchTableScreen(); }
  if (d.p1Dur) { Sound.click(); UI.draftContract.duration = Number(d.p1Dur); if (UI.stagedContract) UI.stagedContract = { ...UI.draftContract }; return patchTableScreen(); }
  if (d.p1Cov) { Sound.click(); UI.draftContract.coverage = d.p1Cov; if (UI.stagedContract) UI.stagedContract = { ...UI.draftContract }; return patchTableScreen(); }
  if (d.stagePort) { Sound.click(); UI.stagedPortProject = UI.stagedPortProject === d.stagePort ? null : d.stagePort; return patchTableScreen(); }
  if (d.p1Ttype) {
    Sound.click();
    delete UI.draftTreaty.straitId;delete UI.draftTreaty.duration;UI.draftTreaty.type = d.p1Ttype;
    const def = TREATY_TYPE_MAP[d.p1Ttype];
    if (def && !def.allowedComp.includes(UI.draftTreaty.compensation)) UI.draftTreaty.compensation = def.defaultComp;
    if (UI.stagedTreaty) UI.stagedTreaty = { ...UI.draftTreaty };
    return patchTableScreen();
  }
  if(d.duration){UI.draftTreaty.duration=Number(d.duration);if(UI.stagedTreaty)UI.stagedTreaty={...UI.draftTreaty};return patchTableScreen();}
  if (d.p1Tcomp !== undefined) { Sound.click(); UI.draftTreaty.compensation = Number(d.p1Tcomp); if (UI.stagedTreaty) UI.stagedTreaty = { ...UI.draftTreaty }; return patchTableScreen(); }
  if (d.p1Tstance) { Sound.click(); UI.draftTreaty.stance = d.p1Tstance; if (UI.stagedTreaty) UI.stagedTreaty = { ...UI.draftTreaty }; return patchTableScreen(); }
  if (d.p2Cvote) { Sound.click(); UI.congressVote = d.p2Cvote; UI.ballotReviewed=true;
    patchTableScreen();
    document.querySelector('#app [data-p2-cvote][aria-pressed=true]')?.focus({preventScroll:true});
    return; }
  if (d.p2Ctype) {
    Sound.click();
    UI.draftCongress.type = d.p2Ctype;
    if (d.p2Ctype === 'EMBARGO') UI.draftCongress.targetId = BLOCS_DEF.find(b => b.id !== UI.state.humanId)?.id || 'EAR';
    else if (d.p2Ctype === 'DEMILITARIZED_LANE') UI.draftCongress.targetId = UI.state.blocs[UI.state.humanId].homeId;
    else if (d.p2Ctype === 'REPEAL') UI.draftCongress.targetId = UI.state.congress?.activeResolutions?.[0]?.id || null;
    else UI.draftCongress.targetId = null;
    if (UI.stagedCongressProposal) UI.stagedCongressProposal = { ...UI.draftCongress };
    return patchTableScreen();
  }
  if (d.p2MegaContrib !== undefined) {
    Sound.click();
    const amt = Number(d.p2MegaContrib);
    UI.stagedMegaprojectAction = (UI.stagedMegaprojectAction?.kind === 'CONTRIBUTE' && UI.stagedMegaprojectAction.amount === amt) ? null : { kind: 'CONTRIBUTE', amount: amt };
    return patchTableScreen();
  }
  if (d.p2MegaPropose) {
    Sound.click();
    UI.stagedMegaprojectAction = (UI.stagedMegaprojectAction?.kind === 'PROPOSE' && UI.stagedMegaprojectAction.projectId === d.p2MegaPropose) ? null : { kind: 'PROPOSE', projectId: d.p2MegaPropose };
    return patchTableScreen();
  }
  if (d.p2Auth) {
    Sound.click();
    UI.stagedAuthorityAction = UI.stagedAuthorityAction?.authId === d.p2Auth ? null : { authId: d.p2Auth, kind: 'PATRONAGE' };
    return patchTableScreen();
  }
  if (d.p2Doc) {
    Sound.click();
    UI.stagedDoctrinePick = (UI.stagedDoctrinePick?.doctrineId === d.p2Doc && !UI.stagedDoctrinePick?.branchId) ? null : { doctrineId: d.p2Doc, branchId: null };
    return patchTableScreen();
  }
  if (d.p2Branch) {
    Sound.click();
    const [doctrineId, branchId] = d.p2Branch.split(':');
    UI.stagedDoctrinePick = UI.stagedDoctrinePick?.branchId === branchId ? null : { doctrineId, branchId };
    return patchTableScreen();
  }
  if (d.p2SpecRecruit) {
    Sound.click();
    UI.stagedSpecialistAction = (UI.stagedSpecialistAction?.kind === 'RECRUIT' && UI.stagedSpecialistAction.specialistId === d.p2SpecRecruit) ? null : { kind: 'RECRUIT', specialistId: d.p2SpecRecruit };
    return patchTableScreen();
  }
  if (d.p2SpecIntervene) {
    Sound.click();
    UI.stagedSpecialistAction = UI.stagedSpecialistAction?.kind === 'INTERVENE' ? null : { kind: 'INTERVENE' };
    return patchTableScreen();
  }
  if (d.p3Research) {
    Sound.click();
    UI.stagedResearchAction = UI.stagedResearchAction?.techId === d.p3Research ? null : { techId: d.p3Research };
    return patchTableScreen();
  }
  if (d.p3Supply) {
    Sound.click();
    const [kind, commodity] = d.p3Supply.split(':');
    UI.stagedSupplyAction = (UI.stagedSupplyAction?.kind === kind && UI.stagedSupplyAction?.commodity === commodity) ? null : { kind, commodity };
    return patchTableScreen();
  }
  if (d.p3Shock) {
    Sound.click();
    UI.stagedWorldShockAction = UI.stagedWorldShockAction?.shockId === d.p3Shock ? null : { shockId: d.p3Shock };
    return patchTableScreen();
  }
  if (d.p3Geo) {
    Sound.click();
    const [projectId, amt] = d.p3Geo.split(':');
    const amount = Number(amt) === 7 ? 7 : 4;
    UI.stagedGeoProjectAction = (UI.stagedGeoProjectAction?.projectId === projectId && UI.stagedGeoProjectAction?.amount === amount) ? null : { projectId, amount };
    return patchTableScreen();
  }
  if (d.p3Legacy) {
    Sound.click();
    const [legacyId, choice] = d.p3Legacy.split(':');
    UI.stagedLegacyAction = (UI.stagedLegacyAction?.legacyId === legacyId && UI.stagedLegacyAction?.choice === choice) ? null : { legacyId, choice };
    return patchTableScreen();
  }
  if (d.p3Covert) {
    Sound.click();
    const opType = d.p3Covert;
    UI.stagedCovertAction = UI.stagedCovertAction?.opType === opType ? null : { opType, targetId: opType === 'COUNTERINTEL' ? UI.state.humanId : UI.covertTargetId };
    return patchTableScreen();
  }
  if (d.treatyResp) {
    Sound.click();
    const [oid, choice] = d.treatyResp.split(':');
    if (UI.treatyResponses[oid] === choice) delete UI.treatyResponses[oid];
    else UI.treatyResponses[oid] = choice;
    return patchTableScreen();
  }
  if (d.resTier !== undefined) { Sound.click(); UI.resTierIdx = Number(d.resTier); return patchResolutionScreen(); }
  if (d.vote) { Sound.click(); UI.summitVote = d.vote; return patchSummitScreen(); }
  if (d.tapeTurn) { Sound.click(); UI.debriefTurn = Number(d.tapeTurn); return patchDebriefScreen(); }

  try {
  switch (d.act) {
    case 'home':
      btn.closest('dialog')?.close();saveDraft();
      if(UI.mode==='HOTSEAT'&&Object.keys(UI.matchSubmissions).length&&!await askPlayer('Leave this round?','Only completed rounds are saved. This round will restart when you return.','Leave round'))break;
      UI.privateDrafts=null;UI.coveredView=null;UI.seatNames={};clearTimeout(clockTick);deadline=null;fieldGuide.reset();cinema.home();Sound.click(); relay?.disconnect();relay=null;roomHub.reset();clearTimeout(relayToastTimer);relayToastTimer=null;relayToastQueue=[];$('relay-status')?.remove();UI.room=null;UI.matchState=null;UI.state=null;UI.handover=null;UI.matchSubmissions={};UI.lobbyStep='BLOC';MOUNTED_SCREEN='';UI.savedMeta=Storage.load()?.state;render();break;
    case 'toggle-room-hub':if(!roomHub.open&&relay?.ready)relay.sync();roomHub.toggle();break;
    case 'room-setup':
      relay?.disconnect();relay=null;
      UI.lobbyStep='BLOC';UI.roomPreview=null;cinema.invite();render();
      if(UI.roomIntent==='JOIN')previewRoom();
      break;
    case 'reconnect-room':connectRoom();break;
    case 'new-relay-code':UI.roomCode=newRelayRoomCode();$('relay-room').value=UI.roomCode;showToast('New room code ready.');break;
    case 'create-relay-room': {
      const me=UI.room?.players.find(p=>p.playerId===UI.playerId);
      if(me?.cabinet)UI.cabinetDraft={...me.cabinet};
      UI.roomIntent='HOST';UI.roomCode=newRelayRoomCode();connectRoom();break;
    }
    case 'resume-relay': {const saved=d.code?JSON.parse(localStorage.getItem('chokepoint-recent')||'[]').find(r=>r.roomCode===d.code):JSON.parse(localStorage.getItem('chokepoint-last-room')||'null');if(!saved||!/^[A-Z0-9-]{1,40}$/.test(saved.roomCode)||!BLOC_MAP[saved.nationId])throw new Error('No saved relay seat');UI.roomIntent='JOIN';UI.roomCode=saved.roomCode;UI.lobbyIdx=BLOCS_DEF.findIndex(b=>b.id===saved.nationId);UI.seedInput=String(saved.seed);UI.difficulty=saved.difficulty;UI.cadence=saved.cadence;UI.mode='RELAY';connectRoom();break;}
    case 'room-log':showRoomLog();break;
    case 'flag-chat':{
      const message=roomHub.messages.find(m=>m.sequence===Number(d.seq)&&m.kind==='chat');
      if(!message)break;
      const dlg=showBook('Report a message',`<p>Save this report for the room organizer. It stays on your device until you share it.</p><textarea readonly></textarea><button data-act="download-report">Save report</button>`);
      dlg.querySelector('textarea').value=[message.sentAt,message.name,message.nationId,message.text].join('\n');
      break;
    }
    case 'download-report':{
      const url=URL.createObjectURL(new Blob([btn.closest('dialog').querySelector('textarea').value],{type:'text/plain'}));
      const a=document.createElement('a');a.href=url;a.download='room-report.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;
    }
    case 'retire':
      if(await askPlayer('Retire permanently?','Any sealed action stands. AI takes future turns.','Retire')&&btn.isConnected&&relay?.ready){relay.send({type:'RETIRE'});btn.closest('dialog').close();}
      break;
    case 'record':showResult();break;
    case 'copy-recap':{
      const recap=publicRecap(UI.state);
      const fallback=()=>{const box=document.createElement('textarea');box.readOnly=true;box.value=recap;btn.after(box);box.select();};
      if(navigator.clipboard?.writeText)navigator.clipboard.writeText(recap).then(()=>btn.textContent='Recap copied',fallback);
      else fallback();
      break;
    }
    case 'rematch':relay.send({type:'REMATCH',intent:d.mode}).then(ok=>{if(ok&&UI.state?.phase==='DEBRIEF')showResult();});break;
    case 'new-round':btn.closest('dialog').close();nextGame(d.mode);break;
    case 'manage-seat':{
      const player=UI.room.players.find(p=>p.nationId===d.nation);
      if(!player)break;
      const action=d.command==='TRANSFER_HOST'?'Transfer hosting':'Release seat';
      if(!await askPlayer(action,btn.textContent.trim()+'?',action))break;
      const current=UI.room?.players.find(p=>p.nationId===d.nation);
      if(relay?.ready&&current?.playerId===player.playerId&&current.connected===player.connected)
        relay.send({type:d.command,nationId:d.nation});
      else showToast('The seat changed. Check the lobby and try again.');
      break;
    }
    case 'edit-match':{
      const r=UI.room;
      const choices=(label,id,list,value)=>`<p>${label}</p><game-dropdown id="${id}" aria-label="${label}">${list.map(([k,name])=>`<option value="${k}" ${value===k?'selected':''}>${name}</option>`).join('')}</game-dropdown>`;
      showBook('Match settings',choices('Timer','clock-choice',[['MANUAL','No timer'],['2M','Two minutes'],['1H','One hour'],['24H','24 hours']],r.cadence)+choices('Difficulty','difficulty-choice',['Standard','Hardcore','Chaos'].map(k=>[k,k]),r.difficulty)+`<p><label><input type="checkbox" id="pause-choice" ${r.pauseOnMiss?'checked':''}> Pause after two misses in live rooms</label></p><button data-act="update-match" data-rev="${r.revisionRules}">Save and reset readiness</button>`);
      break;
    }
    case 'update-match':
      relay.send({type:'SET_SETTINGS',revisionRules:Number(d.rev),cadence:$('clock-choice').value,difficulty:$('difficulty-choice').value,pauseOnMiss:$('pause-choice').checked});
      btn.closest('dialog').close();break;
    case 'resume-clock':relay.send({type:'RESUME_CLOCK'});break;
    case 'toggle-ready': {
      const seat=UI.room?.players.find(p=>p.playerId===UI.playerId);
      if(!seat||!relay?.ready||UI.relayStarting)break;
      relay.send({type:'SET_READY',revisionRules:UI.room.revisionRules,ready:!seat.ready});
      break;
    }
    case 'start-room': {
      if(UI.relayStarting)break;
      if(!relay?.ready||!UI.room)throw new Error('Reconnect to your room before starting.');
      const readiness=relayReadiness(UI.room,UI.playerId,UI.relayStatus);
      if(!readiness.canStart)throw new Error(readiness.note);
      UI.relayStarting=true;UI.relayError='';showRelayRoom();
      relay.send({type:'START_GAME',revisionRules:UI.room.revisionRules}).finally(()=>{UI.relayStarting=false;if(UI.room?.status==='WAITING')showRelayRoom();});
      break;
    }
    case 'read-private':handover(seatOrder()[0],'REPORT');break;
    case 'accept-handover': {const h=UI.handover;if(!h)break;UI.handover=null;
      if(h.stage==='CABINET'){UI.lobbyStep='CABINET';cinema.cabinet();render();break;}
      if(h.stage==='RESUME'){UI.state=UI.coveredView;UI.coveredView=null;render();break;}
      setPlayerView(h.id);if(h.stage==='VOTE')UI.state.phase='SUMMIT';render();break;}
    case 'extend-hold':reserveNation();break;
    case 'go-cabinet': {
      if(UI.mode==='RELAY'){UI.displayName=UI.displayName.trim().replace(/\s+/g,' ');if(Array.from(UI.displayName).length<2||Array.from(UI.displayName).length>24||/[\p{Cc}\p{Cf}]/u.test(UI.displayName)){$('relay-name')?.focus();throw new Error('Add your room name first: 2–24 characters.');}try{localStorage.setItem('chokepoint-display-name',UI.displayName);}catch{}}
      if(UI.mode==='RELAY'&&UI.roomIntent==='JOIN'){reserveNation();break;}
      if(UI.mode==='HOTSEAT'){
        UI.seatNames=Object.fromEntries(UI.hotseatIds.map(id=>[id,$('seat-'+id)?.value.trim().replace(/[<>]/g,'')||BLOC_MAP[id].name]));
        UI.privateDrafts=UI.privateCabinets?{}:null;
        if(UI.privateDrafts){cabinetHandoff();break;}
      }
      Sound.confirm(); UI.lobbyStep = 'CABINET'; render(); break;
    }
    case 'back-bloc':
      if(UI.mode==='RELAY'&&UI.roomIntent==='JOIN')new RelayClient(relayConfig).preview(relayURL,UI.roomCode,'RELEASE').catch(()=>{});
      Sound.click(); UI.lobbyStep = 'BLOC'; render(); break;
    case 'rand-cabinet':
      Sound.click();
      MINISTRIES_DEF.forEach(m => { UI.cabinetDraft[m.id] = m.chars[Math.floor(Math.random() * m.chars.length)].id; });
      render(); showToast('Cabinet randomized'); break;
    case 'mute': Sound.toggle(); if ($('btn-mute')) $('btn-mute').textContent = Sound.isMuted() ? 'SFX OFF' : 'SFX ON'; break;
    case 'open-tour':
    case 'open-tutorial': Sound.click(); UI.showTutorial = true; UI.tutorialStep = 0; renderTourModal(); break;
    case 'close-tour':
    case 'close-tutorial': Sound.click(); UI.showTutorial = false; markTutorialSeen(); renderTourModal(); break;
    case 'tut-next': {
      Sound.click();
      const maxIdx = Math.max(0, getSectionSteps(getTourKeyForContext(UI.state, UI.tableTab, UI.lobbyStep)).length - 1);
      UI.tutorialStep = Math.min(maxIdx, UI.tutorialStep + 1);
      renderTourModal(); break;
    }
    case 'tut-prev': Sound.click(); UI.tutorialStep = Math.max(0, UI.tutorialStep - 1); renderTourModal(); break;
    case 'tut-guided-start': {
      Sound.confirm();
      UI.showTutorial = false;
      markTutorialSeen();
      renderTourModal();
      UI.coachActive = true;
      UI.lobbyIdx = 6;
      UI.mode = 'SOLO';
      UI.difficulty = 'Standard';
      UI.campaignTurns = 15;
      UI.scenarioId = 'STANDARD';
      const chosen = BLOCS_DEF[6];
      UI.state = Engine.createInitialState(UI.seedInput, chosen.id, 'Standard', 'SOLO', { ...UI.cabinetDraft }, { maxTurns: 15, scenarioId: 'STANDARD' });
      UI.cableOptKey = 'B'; UI.pickedOrders = ['pact', 'escort']; UI.redPhonePick = null;
      UI.selectedStrait = chosen.homeId; UI.selectedRival = 'EAR';
      UI.tableTab = 'ORDERS'; UI.slipTab = 'CABINET';
      resetPhase1Drafts(UI.state);
      UI.defconPreview = null; Storage.save(UI.state); render(); break;
    }
    case 'dismiss-coach': Sound.click(); UI.coachActive = false; MOUNTED_SCREEN = ''; render(); break;
    case 'rand-seed': Sound.click(); UI.seedInput = String(Math.floor(10000000 + Math.random() * 89999999)); $('input-seed').value = UI.seedInput; showToast('Seed: ' + UI.seedInput); break;
    case 'copy-relay': {
      const field=$('room-invite'),feedback=$('invite-feedback');
      if(!field)break;
      const manual=()=>{
        if(!field.isConnected)return;
        field.focus();
        field.select();
        feedback.textContent='Link selected. Use your device’s Copy command to share it.';
      };
      if(!navigator.clipboard?.writeText)manual();
      else navigator.clipboard.writeText(field.value).then(()=>{
        feedback.textContent='Invite link copied. Paste it into a message to your friends.';
      },manual);
      break;
    }
    case 'import': $('file-import-lobby')?.click(); break;
    case 'load-data-json': $('file-data-json')?.click(); break;
    case 'duplicate':{
      const name=await askPlayer('Save a copy','The autosave stays separate.','Save copy',d.slot?d.slot+' copy':'');
      if(name){Storage.duplicate(name,d.slot);render();}
      break;
    }
    case 'resume': {const saved=Storage.load(d.slot);if(saved)restoreSave(saved);break;}
    case 'launch': {
      Sound.confirm();
      UI.ult=false;
      const chosen = BLOCS_DEF[UI.lobbyIdx];
      const opts = { simulation:2,maxTurns: UI.campaignTurns || 15, scenarioId: UI.scenarioId || 'STANDARD' };
      if(UI.mode==='RELAY'){connectRoom();break;}
      if(UI.mode==='HOTSEAT'){
        if(UI.privateDrafts){
          UI.privateDrafts[chosen.id]={...UI.cabinetDraft};
          if(UI.hotseatIds.some(id=>!UI.privateDrafts[id])){cabinetHandoff();break;}
        }
        UI.matchState=Engine.createMatch(UI.seedInput,UI.hotseatIds.map(nationId=>({nationId,cabinet:{...(UI.privateDrafts?.[nationId]||UI.cabinetDraft)}})),UI.difficulty,'HOTSEAT',opts);
        UI.matchState.seating=[...UI.hotseatIds];UI.matchState.seatNames={...UI.seatNames};UI.privateDrafts=null;
        UI.matchSubmissions={};Storage.save(UI.matchState);handover(seatOrder()[0],'ORDERS');break;
      }
      UI.state = Engine.createInitialState(UI.seedInput, chosen.id, UI.difficulty, 'SOLO', { ...UI.cabinetDraft }, opts);
      UI.cableOptKey = 'B'; UI.pickedOrders = []; UI.redPhonePick = null;
      UI.selectedStrait = chosen.homeId; UI.selectedRival = chosen.id === 'EAR' ? 'NAU' : 'EAR';
      UI.tableTab = 'ORDERS'; resetPhase1Drafts(UI.state);
      UI.defconPreview = null; Storage.save(UI.state); render(); break;
    }
    case 'send-cable': if(UI.state?.phase!=='CABLE')break;Sound.confirm();UI.state=UI.state.mode==='SOLO'?Engine.applyCableChoice(UI.state,UI.cableOptKey):Engine.previewCable(UI.matchState,UI.localNationId,UI.cableOptKey);UI.redPhonePick=null;if(UI.state.mode==='SOLO')Storage.save(UI.state);render();break;
    case 'purge-mole':
      if(UI.state?.mode!=='SOLO'){if(!UI.purgeRequested&&UI.state.compromised.length){UI.state=Engine.purgeCompromisedMinister(UI.state,UI.state.compromised[0]);UI.purgeRequested=true;patchTableScreen();showToast('Purge queued with your sealed orders');}break;}
      if (UI.state.compromised.length > 0) {
        Sound.alert();
        const mId = UI.state.compromised[0];
        UI.state = Engine.purgeCompromisedMinister(UI.state, mId);
        Storage.save(UI.state); patchTableScreen(); showToast(`Purged ${mId.toUpperCase()} mole!`);
      } break;
    case 'toggle-ult': Sound.click(); UI.ult = !UI.ult; patchTableScreen(); break;
    case 'toggle-stage-contract': {
      Sound.click();
      if (UI.stagedContract) { UI.stagedContract = null; }
      else { UI.stagedContract = { ...UI.draftContract }; }
      patchTableScreen(); break;
    }
    case 'toggle-stage-treaty': {
      Sound.click();
      if (UI.stagedTreaty) { UI.stagedTreaty = null; }
      else { UI.stagedTreaty = { ...UI.draftTreaty }; }
      patchTableScreen(); break;
    }
    case 'toggle-stage-congress': {
      Sound.click();
      if (UI.stagedCongressProposal) { UI.stagedCongressProposal = null; }
      else { UI.stagedCongressProposal = { ...UI.draftCongress }; }
      patchTableScreen(); break;
    }
    case 'open-vote-commit': {
      Sound.click();
      UI.draftTreaty.type = 'VOTE_COMMITMENT';
      UI.draftTreaty.compensation = 2;
      UI.draftTreaty.stance = UI.congressVote === 'NAY' ? 'NAY' : 'AYE';
      UI.tableTab = 'PORTS';
      UI.treatyPanel = 'OFFER';
      setDeskView(1);
      patchTableScreen();
      $('p1-treaty-partner')?.scrollIntoView({block:'center'});
      break;
    }
    case 'export': Sound.click();if(UI.state.mode==='RELAY'){showToast('Relay progress is stored by the server; rejoin this room to resume');break;}Storage.exportGzip(UI.matchState||UI.state).then(()=>showToast('Save exported')).catch(e=>showToast(e.message));break;
    case 'copy-seed': Sound.confirm(); copyTextSafe(`CHOKEPOINT SEED ${UI.state.seed} (${UI.state.difficulty}) // HASH ${UI.state.hash}`); showToast('Copied Seed Challenge'); break;
    case 'seal-transmit': {
      if(UI.state?.phase!=='TABLE')break;
      if(!UI.coachActive&&!btn.closest('.film.review')){cinema.review();break;}
      const {upfront,available}=budget(UI);
      if(upfront>available)throw new Error(`Not enough Treasury (${upfront} TR needed)`);
      const plan={
        crisisChoice:UI.cableOptKey,orders:[...UI.pickedOrders],straitId:UI.selectedStrait,rivalId:UI.selectedRival,
        ult:UI.ult,stake:UI.stake,intent:UI.intent,redPhone:UI.redPhonePick,purge:Boolean(UI.purgeRequested)
      };
      if(UI.stagedContract)plan.contract={...UI.stagedContract};
      if(UI.stagedPortProject)plan.portProject=UI.stagedPortProject;
      if(UI.stagedTreaty){
        const tp={...UI.stagedTreaty};
        if(tp.type==='PASSAGE'&&UI.state.simulation===2&&UI.state.humanIds?.includes(tp.partnerId)){
          tp.duration??=2;tp.straitId??=UI.state.blocs[tp.partnerId].homeId;
          if(UI.state.turn+1+tp.duration>UI.state.maxTurns)throw Error('The passage would end after this campaign. Change the duration or remove the offer.');
        }else {delete tp.duration;delete tp.straitId;}
        plan.treatyProposal=tp;
      }
      if(Object.keys(UI.treatyResponses).length)plan.treatyResponses={...UI.treatyResponses};
      if(UI.stagedDoctrinePick)plan.doctrinePick={...UI.stagedDoctrinePick};
      if(UI.stagedCongressProposal)plan.congressProposal={...UI.stagedCongressProposal};
      if(UI.state.congress?.floorMotion)plan.congressVote=UI.congressVote;
      if(UI.stagedAuthorityAction)plan.authorityAction={...UI.stagedAuthorityAction};
      if(UI.stagedMegaprojectAction)plan.megaprojectAction={...UI.stagedMegaprojectAction};
      if(UI.stagedSpecialistAction)plan.specialistAction={...UI.stagedSpecialistAction};
      if(UI.stagedResearchAction)plan.researchAction={...UI.stagedResearchAction};
      if(UI.stagedSupplyAction)plan.supplyAction={...UI.stagedSupplyAction};
      if(UI.stagedTaskforceAction)plan.taskforceAction={...UI.stagedTaskforceAction};
      if(UI.stagedWorldShockAction)plan.worldShockAction={...UI.stagedWorldShockAction};
      if(UI.stagedGeoProjectAction)plan.geoProjectAction={...UI.stagedGeoProjectAction};
      if(UI.stagedLegacyAction)plan.legacyAction={...UI.stagedLegacyAction};
      if(UI.state.mode==='RELAY') {
        if(UI.relayLocked)break;Engine.validatePlan(plan,UI.localNationId);
        submitPhase('ORDERS',plan,UI.stagedCovertAction?{...UI.stagedCovertAction}:undefined);break;
      }
      if(UI.stagedCovertAction)plan.covertAction={...UI.stagedCovertAction};
      if(UI.state.mode==='HOTSEAT'){localSubmit(plan);break;}
      Sound.confirm();UI.state=Engine.resolveTurn(UI.state,plan);resetPhase1Drafts(UI.state);UI.resTierIdx=0;UI.resTab='BRIEFING';UI.defconPreview=null;UI.redPhonePick=null;Storage.save(UI.state);render();break;
    }
    case 'next-tier': Sound.click(); UI.resTierIdx = (UI.resTierIdx + 1) % 5; patchResolutionScreen(); break;
    case 'continue-res': {
      if(UI.state?.phase!=='RESOLUTION')break;
      if(UI.state.mode==='HOTSEAT') {
        const following=seatOrder()[seatOrder().indexOf(UI.localNationId)+1];
        if(following){handover(following,'REPORT');break;}
        if(getSummitTurns(UI.matchState.maxTurns||15).includes(UI.matchState.turn)){handover(seatOrder()[0],'VOTE');break;}
        if(UI.matchState.turn<(UI.matchState.maxTurns||15)){UI.matchState=Engine.beginMatchTurn(UI.matchState);Storage.save(UI.matchState);handover(seatOrder()[0],'ORDERS');break;}
      }
      // Advance the shared world before applying nation-specific information.
      if(UI.state.mode==='RELAY'&&nextOrdersDue(UI.room)){
        UI.matchState=Engine.beginMatchTurn(UI.matchState);
        setPlayerView(UI.localNationId);render();break;
      }
      UI.state=Engine.advanceAfterResolution(UI.state);if(UI.state.phase==='DEBRIEF')UI.debriefTurn=UI.state.turn;
      if(UI.state.mode==='SOLO')Storage.save(UI.state);render();break;
    }
    case 'confirm-vote': {
      if(UI.state?.phase!=='SUMMIT')break;
      if(UI.state.mode==='RELAY'){submitPhase('VOTE',{vote:UI.summitVote==='ABSTAIN'?'OPEN':UI.summitVote});break;}
      if(UI.state.mode==='HOTSEAT'){localSubmit({vote:UI.summitVote==='ABSTAIN'?'OPEN':UI.summitVote},'VOTE');break;}
      UI.state=Engine.confirmSummitVote(UI.state,UI.summitVote);Storage.save(UI.state);render();break;
    }

  }
  }catch(error){showToast(error.message||'Could not complete the action');}
});

$('app').addEventListener('input', (e) => {
  const id = e.target.id;
  if (id === 'input-seed') UI.seedInput = e.target.value;
  else if(id?.startsWith('seat-'))(UI.seatNames??={})[id.slice(5)]=e.target.value;
  else if (id === 'relay-name') { e.target.setCustomValidity(''); UI.displayName=e.target.value; }
  else if (id === 'relay-room') e.target.value = UI.roomCode = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,40);
  else if (id === 'scrub') { UI.debriefTurn = Number(e.target.value); patchDebriefScreen(); }
});

$('app').addEventListener('change', async (e) => {
  if(e.target.id==='passage-lane'){UI.draftTreaty.straitId=e.target.value;if(UI.stagedTreaty)UI.stagedTreaty={...UI.draftTreaty};return patchTableScreen();}
  if(e.target.id==='pause-misses')UI.pauseOnMiss=e.target.checked;
  else if (e.target.id === 'relay-cadence'){UI.cadence=e.target.value;try{localStorage.setItem('chokepoint-cadence',UI.cadence);}catch{}render();}
  else if (e.target.id === 'p1-origin') {
    UI.draftContract.originId = e.target.value;
    if (UI.draftContract.destId === UI.draftContract.originId) {
      UI.draftContract.destId = PORTS_DEF.find(p => p.id !== UI.draftContract.originId)?.id || UI.draftContract.destId;
    }
    if (UI.stagedContract) UI.stagedContract = { ...UI.draftContract };
    patchTableScreen();
  }
  else if (e.target.id === 'p1-dest') {
    UI.draftContract.destId = e.target.value;
    if (UI.stagedContract) UI.stagedContract = { ...UI.draftContract };
    patchTableScreen();
  }
  else if (e.target.id === 'p1-treaty-partner') {
    delete UI.draftTreaty.straitId;UI.draftTreaty.partnerId = e.target.value;
    if (UI.stagedTreaty) UI.stagedTreaty = { ...UI.draftTreaty };
    patchTableScreen();
  }
  else if (e.target.id === 'p2-congress-target') {
    UI.draftCongress.targetId = e.target.value;
    if (UI.stagedCongressProposal) UI.stagedCongressProposal = { ...UI.draftCongress };
    patchTableScreen();
  }
  else if (e.target.id === 'lobby-scenario') {
    UI.scenarioId = e.target.value;
    const sc = SCENARIO_MAP[UI.scenarioId];
    if (sc?.seed) { UI.seedInput = String(sc.seed); if ($('input-seed')) $('input-seed').value = UI.seedInput; }
    if (sc?.defaultTurns) UI.campaignTurns = sc.defaultTurns;
    render();
  }
  else if (e.target.id === 'p3-covert-target') {
    UI.covertTargetId = e.target.value;
    if (UI.stagedCovertAction && UI.stagedCovertAction.opType !== 'COUNTERINTEL') {
      UI.stagedCovertAction = { ...UI.stagedCovertAction, targetId: UI.covertTargetId };
    }
    patchTableScreen();
  }
  else if (e.target.dataset?.p3TfStrait !== undefined || e.target.dataset?.p3TfMission !== undefined) {
    const idx = Number(e.target.dataset.p3TfStrait ?? e.target.dataset.p3TfMission);
    const tf = UI.state?.taskforces?.[UI.state.humanId]?.[idx];
    if (tf) {
      const prev = UI.stagedTaskforceAction?.tfIndex === idx ? UI.stagedTaskforceAction : { tfIndex: idx, straitId: tf.straitId, mission: tf.mission };
      UI.stagedTaskforceAction = {
        tfIndex: idx,
        straitId: e.target.dataset.p3TfStrait !== undefined ? e.target.value : prev.straitId,
        mission: e.target.dataset.p3TfMission !== undefined ? e.target.value : prev.mission
      };
      patchTableScreen();
    }
  }
  else if (e.target.id === 'file-data-json') {
    const f = e.target.files?.[0]; if (!f) return;
    try {
      if(f.size>MAX_SAVE_BYTES)throw new Error('Rules file is too large');
      const cfg = JSON.parse(await f.text());
      if(applyExternalData(cfg)){UI.rulesLabel=Engine.computeStateHash(exportRules())===UI.baseRulesHash?'Standard rules':'Custom rules';repairCabinetDraft();MOUNTED_SCREEN="";render();showToast(`Loaded external JSON (${CRISIS_DECK.length} crises)`);}
    } catch(error) { showToast(error.message||'Invalid chokepoint-data.json'); }
  }
  else if (e.target.id === 'file-import-lobby') {
    const f = e.target.files?.[0]; if (!f) return;
    try { const saved=await Storage.importGzip(f);restoreSave(saved);Storage.save(saved.state);showToast('Loaded save'); }
    catch(error) { showToast(error.message||'Invalid save file'); }
  }
});

window.addEventListener('keydown', (e) => {
  if(document.querySelector('dialog[open]')||fieldGuide.open||cinema.key(e))return;
  if(e.key==='Escape'&&!UI.showTutorial&&UI.state?.phase==='TABLE'&&document.querySelector('#app .strategy')){
    setDeskView(1);return;
  }
  const reportTab=e.target.closest?.('[data-res-tab]');
  if(reportTab&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
    e.preventDefault();
    const tabs=[...document.querySelectorAll('[data-res-tab]')],index=tabs.indexOf(reportTab);
    const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
    UI.resTab=tabs[next].dataset.resTab;patchResolutionScreen();tabs[next].focus();return;
  }
  if(UI.state?.phase==='RESOLUTION'&&e.target.closest?.('button'))return;

  if (!UI.state || (e.target && ['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))) return;
  if (UI.state.phase === 'CABLE' && ['a','b','c'].includes(e.key.toLowerCase())) { Sound.click(); UI.cableOptKey = e.key.toUpperCase(); patchCableScreen(); }
  else if (UI.state.phase === 'TABLE') { const i = Number(e.key) - 1; if (i >= 0 && i < ORDERS_DEF.length) toggleOrder(ORDERS_DEF[i].id); }
  else if (UI.state.phase === 'RESOLUTION' && e.code === 'Space') { e.preventDefault(); Sound.click(); UI.resTierIdx = (UI.resTierIdx + 1) % 5; patchResolutionScreen(); }
});

function render() {
  if(UI.handover)return;
  if(cinema.draw()){
    MOUNTED_SCREEN='';
    fieldGuide.sync();
    syncRelayControls();
    if(UI.room)syncRelaySocial();
    return;
  }
  const key = `${UI.state.phase}:${UI.state.turn}`;
  const pair = UI.state.phase === 'CABLE' ? [mountCableShell, patchCableScreen]
             : UI.state.phase === 'TABLE' ? [mountTableShell, patchTableScreen]
             : UI.state.phase === 'RESOLUTION' ? [mountResolutionShell, patchResolutionScreen]
             : UI.state.phase === 'SUMMIT' ? [mountSummitShell, patchSummitScreen]
             : [mountDebriefShell, patchDebriefScreen];
  if (MOUNTED_SCREEN !== key) {
    MOUNTED_SCREEN = key;
    transitionScreen(pair[0], pair[1]);
    cinema.decorate();
    fieldGuide.sync();
  } else {
    pair[1]();
  }
  syncRelayControls();
  if(UI.room)syncRelaySocial();
}

function repairCabinetDraft(){
  for(const m of MINISTRIES_DEF)if(!m.chars.some(c=>c.id===UI.cabinetDraft[m.id]))UI.cabinetDraft[m.id]=m.chars[0].id;
}

window.addEventListener('DOMContentLoaded', async () => {
  UI.still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  try{
    const settings=JSON.parse(localStorage.getItem('chokepoint-settings')||'{}');
    for(const k of ['still','light','large'])if(typeof settings[k]==='boolean')UI[k]=settings[k];
    if(settings.mapViewMode==='2D')UI.mapViewMode='2D';
  }catch{}
  try{UI.cadence=localStorage.getItem('chokepoint-cadence')||'24H';UI.displayName=localStorage.getItem('chokepoint-display-name')||'';}catch{}
  const roomParam=new URLSearchParams(location.search).get('room');if(roomParam&&/^[A-Z0-9-]{1,40}$/.test(roomParam)){UI.roomIntent='JOIN';UI.roomCode=roomParam;UI.mode='RELAY';}
  try {
    const cfg=await window.chokepointRules;
    delete window.chokepointRules;
    if(cfg)applyExternalData(cfg);
  } catch {}
  repairCabinetDraft();
  UI.baseRulesHash=Engine.computeStateHash(exportRules());
  const sv = Storage.load();
  if (sv && sv.state) UI.savedMeta = sv.state;
  if(UI.mode==='RELAY')cinema.invite();
  render();
  if(UI.mode==='RELAY')previewRoom();

  // Delegated 3D tactile card tilt with specular sheen (respects reduced motion)
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    let activeTilt = null;
    document.body.addEventListener('pointermove', (e) => {
      const card = e.target.closest?.('.tilt-3d');
      if (activeTilt && activeTilt !== card) {
        activeTilt.style.setProperty('--rx', '0deg');
        activeTilt.style.setProperty('--ry', '0deg');
        activeTilt = null;
      }
      if (!card) return;
      activeTilt = card;
      const r = card.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      card.style.setProperty('--rx', ((0.5 - py) * 7).toFixed(2) + 'deg');
      card.style.setProperty('--ry', ((px - 0.5) * 9).toFixed(2) + 'deg');
      card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
    });
    document.body.addEventListener('pointerleave', () => {
      if (activeTilt) {
        activeTilt.style.setProperty('--rx', '0deg');
        activeTilt.style.setProperty('--ry', '0deg');
        activeTilt = null;
      }
    });
  }
  window.addEventListener('resize', () => { if (UI.showTutorial) renderTourModal(); });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && UI.showTutorial) {
      UI.showTutorial = false; markTutorialSeen(); renderTourModal();
    }
  });
});
