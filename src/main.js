import './styles/resolution.css';
import './styles/relay.css';
import './styles/social.css';
import './styles/phase1.css';
import {RoomHub, playerName, friendStandings, turnStandingsView} from './ui/room-hub.js';
import {escapeHTML, connectionLabel, relayReadiness, relayRoomView, relayConnectionView} from './ui/relay-room.js';
import {
  renderContractSvgArcs, renderPortMapPins, renderContractsPane, renderPortsTreatiesPane,
  renderVictoryMandatePane, renderStagedEconomicSummary, renderAftermathLedger, renderDebriefVictorySummary
} from './ui/phase1-panels.js';
import { renderCongressPane, renderDoctrineSpecialistsPane } from './ui/phase2-panels.js';
import { renderCampaignPane, renderDebriefChronicle } from './ui/phase3-panels.js';
import { createStorage, MAX_SAVE_BYTES } from "./game/storage.js";
import { RelayClient } from "./net/relay.js";
import {
  MAP_SVG_URI, BLOCS_DEF, BLOC_MAP, MINISTRIES_DEF, MINISTER_MAP, STRAITS_DEF, STRAIT_MAP,
  ORDERS_DEF, ORDER_MAP, COMBOS_DEF, STATE_STYLE, DEFCON_META, CRISIS_DECK, BLACK_SWANS,
  AI_CONFIG, CABLE_TWISTS, CAUSAL_RULES, SYNERGIES, SUMMIT_DEFS,
  CAMPAIGN_PRESETS_DEF, SCENARIOS_DEF, SCENARIO_MAP, getSummitTurns, getSummitDef, COVERT_OP_MAP,
  PORTS_DEF, TREATY_TYPE_MAP, CONGRESS_RESOLUTION_MAP, SPECIALIST_MAP,
  TEAL, RED, BLUE, AMBER, VIOLET, BONE, exportRules, applyExternalData
} from "./game/data.js";
import { Engine } from "./game/engine.js";
// =========================================================================
// 3. SOUND + STORAGE + DUAL-LAYER BUTTER-SMOOTH TRANSITION ENGINE
// =========================================================================
const Sound = (() => {
  let ctx = null, muted = false;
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
    click: () => tone(520, 0.045, 'triangle', 0.028),
    fusion: () => { tone(523, 0.08, 'sine', 0.04); setTimeout(() => tone(659, 0.09, 'sine', 0.04), 55); setTimeout(() => tone(784, 0.13, 'sine', 0.04), 110); },
    confirm: () => { tone(440, 0.065, 'sine', 0.035); setTimeout(() => tone(660, 0.09, 'sine', 0.035), 55); },
    alert: () => { tone(320, 0.1, 'sawtooth', 0.03); setTimeout(() => tone(260, 0.14, 'sawtooth', 0.03), 90); },
    toggle: () => { muted = !muted; },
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
  roomCode: newRelayRoomCode(), displayName:'', cadence: '24H', savedMeta: null, state: null, showTour: false,
  cableOptKey: 'B', pickedOrders: ['pact', 'escort'], selectedStrait: 'malacca', selectedRival: 'EAR',
  redPhonePick: null, ult: true, stake: 10, intent: 'HONOUR', defconPreview: null, resTierIdx: 0, summitVote: 'AYE', debriefTurn: 1,
  tableTab: 'ORDERS',
  mapLayers: { lanes: true, contracts: true, ports: true },
  draftContract: { originId: 'SIN', destId: 'ROT', cargoId: 'containers', duration: 3, coverage: 'INSURED' },
  stagedContract: null,
  stagedPortProject: null,
  draftTreaty: { partnerId: 'EUF', type: 'PASSAGE', compensation: 3, stance: 'AYE' },
  stagedTreaty: null,
  treatyResponses: {},
  draftCongress: { type: 'DEMILITARIZED_LANE', targetId: 'hormuz' },
  stagedCongressProposal: null,
  congressVote: 'AYE',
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
  covertTargetId: 'EAR'
};

function resetPhase1Drafts(state) {
  if (!state) return;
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
  UI.draftCongress = { type: 'DEMILITARIZED_LANE', targetId: me?.homeId || 'hormuz' };
  UI.stagedCongressProposal = null;
  UI.congressVote = 'AYE';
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
let MOUNTED_SCREEN = '', RADAR_CUR = [...BLOCS_DEF[6].radar], RADAR_RAF = null, TOAST_T = null;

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
  UI.localNationId=id;UI.state=Engine.viewFor(state,id);
  UI.selectedStrait=UI.state.blocs[id].homeId;UI.selectedRival=id==='EAR'?'NAU':'EAR';
  UI.pickedOrders=['pact','escort'];UI.cableOptKey='B';UI.redPhonePick=null;UI.purgeRequested=false;
  resetPhase1Drafts(UI.state);
}
function applyEntry(entry) {
  if(!UI.matchState)throw new Error('Match is not initialized');
  UI.matchState=entry.phase==='VOTE'?Engine.resolveMatchVote(UI.matchState,entry.submissions):Engine.resolveMatch(UI.matchState,entry.submissions);
}
function initialiseRoomMatch(room) {
  UI.matchState=Engine.createMatch(room.seed,room.players,room.difficulty,'RELAY',{maxTurns:room.maxTurns||15,scenarioId:room.scenarioId||'STANDARD'});
}
function showRelayRoom() {
  const room=UI.room;if(!room)return;
  const markup=relayRoomView(room,{playerId:UI.playerId,status:UI.relayStatus,starting:UI.relayStarting,error:UI.relayError});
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
  const retry=$('relay-retry');if(retry)retry.hidden=UI.relayStatus!=='DISCONNECTED';
}
function connectRoom() {
  if(import.meta.env.PROD&&!import.meta.env.VITE_RELAY_URL)throw new Error('Set VITE_RELAY_URL to your Go API HTTPS URL in the frontend build environment.');
  const nationId=BLOCS_DEF[UI.lobbyIdx].id;
  if(!/^[A-Z0-9-]{1,40}$/.test(UI.roomCode))throw new Error('Use 1–40 letters, numbers, or hyphens for the room code');
  UI.localNationId=nationId;UI.state=null;UI.room=null;UI.matchState=null;UI.relayError='';UI.relayStarting=false;
  if(roomHub.room?.roomId!==UI.roomCode)roomHub.reset();
  const key='chokepoint-seat:'+UI.roomCode+':'+nationId;
  let token='';try{token=localStorage.getItem(key)||'';}catch{}
  relay?.disconnect();
  relay=new RelayClient({
    supabaseURL:import.meta.env.VITE_SUPABASE_URL,supabaseKey:import.meta.env.VITE_SUPABASE_ANON_KEY,captchaSiteKey:import.meta.env.VITE_TURNSTILE_SITE_KEY,
    onStatus(status){UI.relayStatus=status;roomHub.setStatus(status);if(status==='CONNECTED')UI.relayError='';if(UI.room?.status==='WAITING')showRelayRoom();else patchRelayConnection();syncRelayControls();},
    onError(message){UI.relayError=message;showToast(message);if(UI.room?.status==='WAITING')showRelayRoom();else patchRelayConnection();},
    onMessage(msg){
      if(msg.type==='WELCOME') {
        UI.matchState=null;
        UI.displayName=msg.room.players.find(p=>p.playerId===msg.playerId)?.displayName||UI.displayName;
        try{localStorage.setItem('chokepoint-display-name',UI.displayName);localStorage.setItem(key,msg.token);localStorage.setItem('chokepoint-last-room',JSON.stringify({roomCode:UI.roomCode,nationId,seed:msg.room.seed,difficulty:msg.room.difficulty,cadence:msg.room.cadence}));}catch{showToast('Reconnect credentials could not be saved; keep this tab open');}
        applyExternalData(msg.rules);UI.playerId=msg.playerId;UI.room=msg.room;
        roomHub.setRoom(msg.room,msg.playerId,null);roomHub.addMessages(msg.chat||[],{initial:true});
        if(msg.room.status!=='WAITING') {
          initialiseRoomMatch(msg.room);for(const entry of msg.history)applyEntry(entry);
          if(UI.matchState.phase==='RESOLUTION'&&msg.room.phase==='ORDERS'&&msg.room.currentTurn>UI.matchState.turn)UI.matchState=Engine.beginMatchTurn(UI.matchState);
          setPlayerView(nationId);UI.relayLocked=msg.room.players.find(p=>p.nationId===nationId)?.submitted||false;
          render();syncRelayControls();
        }else showRelayRoom();
      }else if(msg.type==='ROOM_STATE') {
        UI.room=msg;
        if(msg.status==='WAITING'){showRelayRoom();return;}
        if(!UI.matchState){initialiseRoomMatch(msg);setPlayerView(nationId);render();}
        UI.relayLocked=msg.players.find(p=>p.nationId===nationId)?.submitted||false;syncRelayControls();syncRelaySocial();
      }else if(msg.type==='TURN_READY') {
        applyEntry(msg.entry);setPlayerView(nationId);UI.relayLocked=false;UI.resTierIdx=0;UI.resTab='BRIEFING';render();
        if(msg.entry.phase==='ORDERS'){const leaders=friendStandings(UI.room,UI.matchState).filter(p=>p.rank===1);queueRelayToast(`Turn ${msg.entry.turn}: ${leaders.map(p=>p.name).join(' & ')} ${leaders.length>1?'share the crown':'leads the friends’ table'}. ${Math.round(leaders[0]?.power||0)} power.`);}
        relay.send({type:'HASH_ACK',turn:msg.entry.turn,phase:msg.entry.phase,nationId,stateHash:Engine.computeStateHash(UI.matchState)});
      }else if(msg.type==='ROOM_CHAT') {
        roomHub.addMessages(msg.messages);
      }else if(msg.type==='COVERT_VIEW') {
        UI.relayCovertOps=msg.ops;
        if(UI.state?.phase==='TABLE'&&UI.tableTab==='CAMPAIGN')patchTableScreen();
      }else if(msg.type==='DESYNC_ALERT') {
        showToast(msg.message);relay.disconnect();showRelayRecovery();
      }
    }
  });
  UI.relayStatus='CONNECTING';showRelayConnection();
  relay.connect(import.meta.env.VITE_RELAY_URL||'http://localhost:8080',{roomId:UI.roomCode,preferredNationId:nationId,displayName:UI.displayName,token,seed:Number(UI.seedInput)||20261208,cadence:UI.cadence,difficulty:UI.difficulty,maxTurns:UI.campaignTurns,scenarioId:UI.scenarioId,cabinet:{...UI.cabinetDraft},rules:exportRules(),rulesHash:Engine.computeStateHash(exportRules())});
}
function showRelayRecovery() {
  showRelayConnection(true);
}
function syncRelayControls() {
  if(UI.state?.mode!=='RELAY')return;
  const room=UI.room,pending=UI.relayLocked||UI.relayStatus!=='CONNECTED';
  for(const action of ['seal-transmit','confirm-vote']) {
    const button=document.querySelector(`[data-act="${action}"]`);
    if(button){button.disabled=pending;button.textContent=pending?(UI.relayLocked?'ORDERS LOCKED · WAITING FOR PLAYERS':'RECONNECTING…'):(action==='seal-transmit'?'SEAL AND TRANSMIT':'CONFIRM VOTE');}
  }
  const header=$('app').querySelector('header');if(!header)return;
  let status=$('relay-status');if(!status){status=document.createElement('div');status.id='relay-status';status.className='relay-match-status mono';status.setAttribute('role','status');header.insertAdjacentElement('afterend',status);}
  const waiting=(room?.players||[]).filter(p=>!p.submitted).map(playerName);
  const markup=`<span class="relay-match-room"><span class="relay-connection" data-connection="${connectionLabel(UI.relayStatus)}"><i aria-hidden="true"></i>RELAY ${connectionLabel(UI.relayStatus)}</span><span>ROOM ${escapeHTML(UI.roomCode)}</span></span><span class="relay-match-locks">${room?.phase==='VOTE'?'SUMMIT':'TURN '+(room?.currentTurn||1)} · ${room?.players.filter(p=>p.submitted).length||0} / ${room?.players.length||0} LOCKED${room?.status==='ACTIVE'&&waiting.length?' · WAITING ON '+escapeHTML(waiting.join(', ')):''}</span><button data-act="toggle-room-hub" class="social-trigger mono" aria-controls="room-hub" aria-expanded="false">CHAT & PLAYERS <span data-hub-unread hidden></span></button>`;
  if(status.innerHTML!==markup)status.innerHTML=markup;
  roomHub.refreshTriggers();
}
function handover(id,stage) {
  UI.handover={id,stage};UI.state=null;MOUNTED_SCREEN='HANDOVER';
  $('app').innerHTML=`<main style="max-width:640px;margin:100px auto;padding:32px;background:#0C111F"><h1>Pass to ${escapeHTML(BLOC_MAP[id].name)}</h1><p>The previous chair's orders are sealed.</p><button data-act="accept-handover" class="cta-btn">TAKE THE CHAIR</button></main>`;
}
function localSubmit(plan,phase='ORDERS') {
  UI.matchSubmissions[UI.localNationId]=plan;
  const next=UI.matchState.humanIds.find(id=>!UI.matchSubmissions[id]);
  if(next){handover(next,phase);return;}
  UI.matchState=phase==='VOTE'?Engine.resolveMatchVote(UI.matchState,UI.matchSubmissions):Engine.resolveMatch(UI.matchState,UI.matchSubmissions);
  UI.matchSubmissions={};setPlayerView(UI.matchState.humanIds[0]);UI.resTierIdx=0;UI.resTab='BRIEFING';Storage.save(UI.matchState);if(phase==='VOTE'){handover(UI.matchState.humanIds[0],'ORDERS');return;}render();
}
function restoreSave(saved) {
  Storage.applyRules(saved.rules);UI.state=saved.state;UI.mode=UI.state.mode;UI.matchSubmissions={};
  if(UI.mode==='HOTSEAT'){UI.matchState=saved.state;setPlayerView(saved.state.humanIds[0]);}
  UI.selectedStrait=UI.state.blocs[UI.state.humanId].homeId;UI.selectedRival=UI.state.humanId==='EAR'?'NAU':'EAR';resetPhase1Drafts(UI.state);MOUNTED_SCREEN='';render();
}

const radarPts = (vals) => vals.map((v, k) => {
  const a = (Math.PI / 3) * k - Math.PI / 2;
  return Math.round(160 + Math.cos(a) * v * 9) + ',' + Math.round(125 + Math.sin(a) * v * 9);
}).join(' ');

function morphLobbyRadar(target) {
  if (RADAR_RAF) cancelAnimationFrame(RADAR_RAF);
  const start = [...RADAR_CUR], t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / 220), e = 1 - Math.pow(1 - p, 3);
    RADAR_CUR = start.map((s, i) => s + (target[i] - s) * e);
    const el = $('select-radar-poly'); if (el) el.setAttribute('points', radarPts(RADAR_CUR));
    if (p < 1) RADAR_RAF = requestAnimationFrame(step);
  };
  RADAR_RAF = requestAnimationFrame(step);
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
    const sy = window.scrollY;
    ghost = document.createElement('div');
    ghost.className = 'transition-ghost';
    ghost.style.top = (-sy) + 'px';
    ghost.style.opacity = '1';
    ghost.style.transform = 'scale(1)';
    ghost.innerHTML = app.innerHTML;
    const resolutionScroll=app.querySelector('.resolution-layout')?.scrollTop;
    if(resolutionScroll!==undefined)ghost.querySelector('.resolution-layout').scrollTop=resolutionScroll;
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    document.body.appendChild(ghost);
  }
  app.style.transition = 'none';
  app.style.opacity = hadContent ? '0' : '1';
  app.style.transform = hadContent ? 'translateY(4px)' : 'none';
  mountFn();
  patchFn();
  if (hadContent && window.scrollY !== 0) window.scrollTo(0, 0);
  if (hadContent) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        app.style.transition = '';
        app.style.opacity = '1';
        app.style.transform = 'translateY(0)';
        if (ghost) {
          ghost.style.opacity = '0';
          ghost.style.transform = 'scale(0.994)';
          setTimeout(() => ghost.remove(), 200);
        }
      });
    });
  }
}

// =========================================================================
// 4A. SCREEN 01A · SELECT BLOC
// =========================================================================
function mountSelectShell() {
  const levels = [['Standard', TEAL], ['Hardcore', AMBER], ['Chaos', RED]];
  $('app').innerHTML = `
    <div style="min-height:100vh;display:flex;flex-wrap:wrap">
      <main style="flex:999 1 640px;min-width:0;padding:36px 40px 32px;display:flex;flex-direction:column;gap:24px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
          <span style="font-weight:900;font-stretch:122%;font-size:16px;letter-spacing:0.12em">CHOKEPOINT</span>
          <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
            <span id="lobby-turns-meta" class="mono" style="font-size:11px;font-weight:500;color:#9AA3B8">${UI.campaignTurns} TURNS · 6 STRAITS · 12 CAPITALS</span>
            <div class="mono" style="display:inline-flex;border:1px solid #27304A;background:#0C111F;font-size:10px;font-weight:600">
              ${['SOLO','HOTSEAT','RELAY'].map(m => `<button class="pill-btn" data-mode="${m}" style="padding:5px 10px">${m}</button>`).join('')}
            </div>
          </div>
        </div>
        <p id="mode-note" style="color:#9AA3B8;margin:0"></p><h1 style="margin:0;font-size:clamp(42px,5vw,60px);line-height:0.98;font-weight:900;font-stretch:122%;letter-spacing:-0.01em">Raise your<br><span style="color:#2FD6B5">colours.</span></h1>
        <div id="relay-bar" class="ult-drawer closed">
          <div>
            <div class="mono" style="padding:12px 16px;border:1px solid #2FD6B5;background:#0C111F;font-size:11px;display:flex;flex-wrap:wrap;align-items:center;gap:12px;justify-content:space-between">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <div class="relay-name-field"><label for="relay-name">YOUR NAME</label><input id="relay-name" value="${escapeHTML(UI.displayName)}" minlength="2" maxlength="48" autocomplete="nickname" placeholder="e.g. Rohit" /></div>
                <span style="color:#2FD6B5;font-weight:600">RELAY ROOM</span>
                <input id="relay-room" aria-label="Relay room code" value="${escapeHTML(UI.roomCode)}" class="mono" style="width:146px;height:34px;background:#070A12;color:#F2EFE6;border:1px solid #35405C;padding:0 8px;font-size:12px" />
                <button data-act="new-relay-code" class="relay-new-code mono">NEW ROOM ↻</button>
                <select id="relay-cadence" aria-label="Turn timer" class="mono" style="height:34px;background:#070A12;color:#F2EFE6;border:1px solid #35405C;padding:0 8px;font-size:11px">
                  <option value="MANUAL">NO TIMER</option><option value="2M" ${UI.cadence === '2M' ? 'selected' : ''}>2 MIN / TURN</option>
                  <option value="1H" ${UI.cadence === '1H' ? 'selected' : ''}>1 HR / TURN</option>
                  <option value="24H" ${UI.cadence === '24H' ? 'selected' : ''}>24 HR / TURN</option>
                </select>
              </div>
              <button data-act="copy-relay" style="padding:7px 12px;border:1px solid #2FD6B5;color:#2FD6B5;font-size:10px">COPY INVITE</button>
            </div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">
          ${BLOCS_DEF.map((b, n) => `
            <button data-pick-bloc="${n}" aria-pressed="false" class="bloc-tile" style="background:#0C111F;color:#F2EFE6;border:1px solid #27304A">
              <span aria-hidden="true" style="height:64px;width:100%;background:${b.flag};flex-shrink:0"></span>
              <span style="flex:1;display:flex;flex-direction:column;gap:5px;padding:12px 14px;width:100%">
                <span class="mono" style="font-size:10px;font-weight:500;letter-spacing:0.1em;opacity:0.75">${b.home}</span>
                <span style="font-size:17px;font-weight:800;line-height:1.15">${b.name}</span>
                <span class="mono" style="margin-top:auto;font-size:11px;font-weight:600">${b.passive}</span>
              </span>
            </button>`).join('')}
        </div>
      </main>

      <aside aria-label="Selected bloc" style="flex:1 1 400px;max-width:100%;background:#0C111F;border-left:1px solid #1E263A;display:flex;flex-direction:column">
        <div id="sel-flag" aria-hidden="true" style="height:120px"></div>
        <div style="flex:1;display:flex;flex-direction:column;gap:14px;padding:22px 32px 24px">
          <span id="sel-home" class="mono" style="font-size:11px;font-weight:500;color:#9AA3B8;letter-spacing:0.14em"></span>
          <h2 id="sel-name" style="margin:0;font-size:30px;font-weight:900;font-stretch:112%;line-height:1.05"></h2>
          <div style="border-left:6px solid #FFB627;background:#151C30;padding:12px 16px;display:flex;flex-direction:column;gap:4px">
            <span class="mono" style="font-size:10px;font-weight:600;letter-spacing:0.16em;color:#FFB627">SIGNATURE PASSIVE</span>
            <span id="sel-passive" style="font-size:20px;font-weight:900"></span>
            <span id="sel-text" style="font-size:13px;line-height:1.4;color:#C3CADB"></span>
          </div>
          <div class="p1-mandate-box">
            <div class="p1-mandate-head">
              <span class="mono p1-mandate-kicker">NATIONAL MANDATE</span>
              <span id="sel-mandate-title" class="p1-mandate-title"></span>
            </div>
            <span id="sel-mandate-adv" class="p1-mandate-adv"></span>
            <span id="sel-mandate-draw" class="p1-mandate-draw"></span>
          </div>
          <svg viewBox="0 0 320 250" role="img" aria-label="Starting capability radar" style="width:100%;max-width:270px;align-self:center">
            <polygon points="160,35 238,80 238,170 160,215 82,170 82,80" fill="none" stroke="#2C3652"></polygon>
            <polygon points="160,80 199,102.5 199,147.5 160,170 121,147.5 121,102.5" fill="none" stroke="#212A42"></polygon>
            <path d="M160 125V35M160 125L238 80M160 125L238 170M160 125V215M160 125L82 170M160 125L82 80" stroke="#212A42"></path>
            <polygon id="select-radar-poly" points="${radarPts(RADAR_CUR)}" fill="#2FD6B5" fill-opacity="0.22" stroke="#2FD6B5" stroke-width="2.5"></polygon>
            <g fill="#C3CADB" font-family="IBM Plex Mono, monospace" font-size="11" text-anchor="middle">
              <text x="160" y="22">ECONOMY</text><text x="276" y="78">MILITARY</text><text x="268" y="186">INTEL</text>
              <text x="160" y="238">INFLUENCE</text><text x="48" y="186">STABILITY</text><text x="48" y="78">REACH</text>
            </g>
          </svg>
          <span class="mono" style="font-size:11px;font-weight:500;color:#9AA3B8;letter-spacing:0.14em">OPPOSITION</span>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">
            ${levels.map(([v, c]) => `<button class="pill-btn mono" data-diff="${v}" data-color="${c}" style="height:44px;text-align:center;border:1px solid ${c};font-size:12px;font-weight:600">${v}</button>`).join('')}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <span class="mono" style="font-size:11px;font-weight:500;color:#9AA3B8;letter-spacing:0.14em">CAMPAIGN LENGTH &amp; SCENARIO</span>
            <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">
              ${CAMPAIGN_PRESETS_DEF.map(p => `<button class="pill-btn mono" data-campaign-turns="${p.maxTurns}" style="height:38px;text-align:center;border:1px solid #35405C;font-size:11px;font-weight:600">${p.maxTurns} TURNS</button>`).join('')}
            </div>
            <select id="lobby-scenario" class="p1-select" aria-label="Scenario preset">
              ${SCENARIOS_DEF.map(sc => `<option value="${sc.id}" ${UI.scenarioId === sc.id ? 'selected' : ''}>${sc.name}${sc.seed ? ` (Seed ${sc.seed})` : ''}</option>`).join('')}
            </select>
            <span id="lobby-scenario-note" style="font-size:11px;color:#9AA3B8;line-height:1.4"></span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <div style="display:flex;align-items:center;gap:8px">
              <label for="input-seed" class="mono" style="font-size:11px;font-weight:500;color:#9AA3B8;letter-spacing:0.14em">SEED</label>
              <input id="input-seed" type="text" value="${UI.seedInput}" class="mono" style="flex:1;min-width:0;height:44px;background:#070A12;color:#F2EFE6;border:1px solid #35405C;padding:0 12px;font-size:14px" />
              <button data-act="rand-seed" title="Randomize seed" class="mono" style="height:44px;padding:0 12px;background:#151C30;border:1px solid #35405C;color:#2FD6B5;font-size:14px;font-weight:600">↻</button>
            </div>
            <p style="margin:0;font-size:11.5px;line-height:1.45;color:#9AA3B8">
              <strong style="color:#C3CADB;font-weight:600">What is a Seed?</strong> Locks your theater-weighted ${CRISIS_DECK.length}-crisis deck, Black Swans, and causal consequences. Share it to compare runs.
            </p>
          </div>
          <div style="margin-top:auto;display:flex;flex-direction:column;gap:4px">
            <button data-act="go-cabinet" class="cta-btn" style="background:#2FD6B5;color:#070A12"><span>ASSEMBLE CABINET</span><span aria-hidden="true">→</span></button>
            <div class="mono" style="display:flex;flex-wrap:wrap;gap:14px;font-size:11px;color:#9AA3B8">
              ${UI.savedMeta ? `<button data-act="resume" style="min-height:40px;text-decoration:underline;color:#2FD6B5">Resume autosave · Turn ${UI.savedMeta.turn}</button>` : ''}
              <button data-act="import" style="min-height:40px;text-decoration:underline">Import .json.gz</button>
              <button data-act="load-data-json" style="min-height:40px;text-decoration:underline;color:#FFB627">Load data.json</button>
              <input id="file-data-json" type="file" accept=".json" style="display:none" />
              <input id="file-import-lobby" type="file" accept=".gz,.json" style="display:none" />
            </div>
          </div>
        </div>
      </aside>
    </div>`;
}

function patchSelectScreen() {
  const sel = BLOCS_DEF[UI.lobbyIdx];
  if($('mode-note'))$('mode-note').textContent=UI.mode==='HOTSEAT'?`Select 2–4 nations (${UI.hotseatIds.length} selected). Each chair uses the cabinet you appoint. Autosaves after every completed turn.`:UI.mode==='RELAY'?'The first player hosts. Share your invite link, or enter a friend’s room code to join.':'One chair against eleven AI rivals.';
  document.querySelectorAll('[data-pick-bloc]').forEach(el => {
    const on = UI.mode==='HOTSEAT'? UI.hotseatIds.includes(BLOCS_DEF[Number(el.dataset.pickBloc)].id) : Number(el.dataset.pickBloc) === UI.lobbyIdx;
    el.setAttribute('aria-pressed', String(on));
    el.style.background = on ? BONE : '#0C111F';
    el.style.color = on ? '#070A12' : BONE;
    el.style.borderColor = on ? BONE : '#27304A';
  });
  document.querySelectorAll('[data-diff]').forEach(el => {
    const on = el.dataset.diff === UI.difficulty, c = el.dataset.color;
    el.setAttribute('aria-pressed', String(on));
    el.style.background = on ? c : 'transparent'; el.style.color = on ? '#070A12' : c;
  });
  document.querySelectorAll('[data-campaign-turns]').forEach(el => {
    const on = Number(el.dataset.campaignTurns) === UI.campaignTurns;
    el.setAttribute('aria-pressed', String(on));
    el.style.background = on ? TEAL : 'transparent'; el.style.color = on ? '#070A12' : '#C3CADB';
    el.style.borderColor = on ? TEAL : '#35405C';
  });
  if ($('lobby-turns-meta')) {
    $('lobby-turns-meta').textContent = `${UI.campaignTurns} TURNS · 6 STRAITS · 12 CAPITALS`;
  }
  if ($('lobby-scenario-note')) {
    const sc = SCENARIO_MAP[UI.scenarioId] || SCENARIO_MAP.STANDARD;
    $('lobby-scenario-note').textContent = sc.summary;
  }
  document.querySelectorAll('[data-mode]').forEach(el => {
    const on = el.dataset.mode === UI.mode;
    el.style.background = on ? TEAL : 'transparent'; el.style.color = on ? '#070A12' : '#9AA3B8';
  });
  $('relay-bar')?.classList.toggle('closed', UI.mode !== 'RELAY');
  $('sel-flag').style.background = sel.flag;
  $('sel-home').textContent = `HOME WATERS · ${sel.home} · THEATER DECK`;
  $('sel-name').textContent = sel.name;
  $('sel-passive').textContent = sel.passive;
  $('sel-text').textContent = sel.text;
  if ($('sel-mandate-title') && sel.mandate) {
    $('sel-mandate-title').textContent = sel.mandate.title;
    $('sel-mandate-adv').textContent = '+ ' + sel.mandate.advantage;
    $('sel-mandate-draw').textContent = '− ' + sel.mandate.drawback;
  }
  morphLobbyRadar(sel.radar);
}

// =========================================================================
// 4B. SCREEN 01B · APPOINT YOUR CABINET (2-PANE SITUATION ROOM DESIGN)
// =========================================================================
function mountCabinetShell() {
  const bloc = BLOCS_DEF[UI.lobbyIdx];
  $('app').innerHTML = `
    <div style="min-height:100vh;display:flex;flex-wrap:wrap;border-top:4px solid #FFB627">
      <main style="flex:999 1 640px;min-width:0;padding:30px 38px 32px;display:flex;flex-direction:column;gap:22px">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
          <div style="display:flex;align-items:center;gap:12px">
            <button data-act="back-bloc" class="mono pill-btn" style="padding:6px 12px;border:1px solid #35405C;font-size:11px;color:#C3CADB">← BLOC</button>
            <span style="width:22px;height:15px;background:${bloc.flag};display:inline-block"></span>
            <span style="font-weight:900;font-size:15px;letter-spacing:0.04em">${bloc.name}</span>
          </div>
          <div style="display:flex;align-items:center;gap:12px">
            <span class="mono" style="font-size:11px;color:#9AA3B8">STEP 02 / ${UI.mode==='RELAY'?'03':'02'} · CABINET</span>
            <button data-act="rand-cabinet" class="mono pill-btn" style="padding:6px 12px;border:1px solid #2FD6B5;color:#2FD6B5;font-size:10.5px;font-weight:600">↻ RANDOMIZE</button>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px">
          <h1 style="margin:0;font-size:clamp(36px,4.2vw,52px);line-height:0.98;font-weight:900;font-stretch:120%;letter-spacing:-0.01em">Appoint your<br><span style="color:#FFB627">cabinet.</span></h1>
          <span class="mono" style="font-size:11px;color:#9AA3B8;max-width:340px;line-height:1.45">Each Minister acts autonomously every turn, adds a Red Phone directive, and carries a compromise risk.</span>
        </div>

        <!-- 4 MINISTRY TABS (CLEAN 4-COLUMN HORIZONTAL SWITCHER) -->
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">
          ${MINISTRIES_DEF.map((m, idx) => `
            <button data-min-tab="${m.id}" class="pill-btn" style="padding:12px 14px;background:#0C111F;border:1px solid #27304A;border-top:4px solid ${m.color};display:flex;flex-direction:column;gap:4px">
              <span class="mono" style="font-size:9.5px;color:${m.color};font-weight:600;letter-spacing:0.1em">0${idx + 1} · ${m.skill}</span>
              <span style="font-size:13.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${m.name}</span>
              <span id="mtab-pick-${m.id}" class="mono" style="font-size:10.5px;color:#C3CADB;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></span>
            </button>`).join('')}
        </div>

        <!-- Candidates for the active ministry -->
        <div style="display:flex;flex-direction:column;gap:10px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span id="cab-active-label" class="mono" style="font-size:11px;font-weight:600;letter-spacing:0.14em;color:#9AA3B8"></span>
            <span id="cab-candidate-count" class="mono" style="font-size:10.5px;color:#9AA3B8"></span>
          </div>
          ${MINISTRIES_DEF.map(m => `
            <div id="min-pane-${m.id}" style="display:none;flex-direction:column;gap:10px">
              ${m.chars.map(c => {
                const initials = c.name.split(' ').filter(w => !w.endsWith('.')).slice(0, 2).map(w => w[0]).join('');
                return `
                  <button data-min-id="${m.id}" data-char-id="${c.id}" aria-pressed="false" class="min-card" style="flex-direction:row;align-items:center;gap:16px;padding:14px 18px">
                    <span class="mono" style="width:46px;height:46px;flex:none;display:flex;align-items:center;justify-content:center;background:#151C30;border:2px solid ${m.color};color:${m.color};font-size:15px;font-weight:700">${initials}</span>
                    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
                      <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap">
                        <span style="font-size:16px;font-weight:800">${c.name}</span>
                        <span class="mono" style="font-size:10px;color:#9AA3B8;letter-spacing:0.08em">${c.tag.toUpperCase()}</span>
                      </div>
                      <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px;line-height:1.35">
                        <span style="color:#F2EFE6"><b style="color:#2FD6B5">+</b> ${c.perk}</span>
                      </div>
                      <span style="font-size:11.5px;color:#FF8A70"><b>−</b> ${c.flaw}</span>
                    </div>
                    <div class="mono" style="flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                      <span style="padding:3px 7px;background:#070A12;border:1px solid ${c.risk >= 20 ? RED : c.risk >= 14 ? AMBER : TEAL};color:${c.risk >= 20 ? RED : c.risk >= 14 ? AMBER : TEAL};font-size:10px;font-weight:600">${c.risk}% RISK</span>
                      <span style="font-size:9.5px;color:#FFB627">☎ DIRECTIVE</span>
                    </div>
                  </button>`;
              }).join('')}
            </div>`).join('')}
        </div>
      </main>

      <!-- RIGHT DOSSIER RAIL (MATCHES SCREEN 01 EXACTLY!) -->
      <aside aria-label="Cabinet Dossier" style="flex:1 1 390px;max-width:100%;background:#0C111F;border-left:1px solid #1E263A;display:flex;flex-direction:column">
        <div id="cab-spot-bar" style="height:10px;background:#2FD6B5;transition:background-color 180ms ease"></div>
        <div style="flex:1;display:flex;flex-direction:column;gap:16px;padding:24px 28px">
          <div style="display:flex;flex-direction:column;gap:4px">
            <span id="cab-spot-min" class="mono" style="font-size:10.5px;letter-spacing:0.14em;color:#9AA3B8"></span>
            <h2 id="cab-spot-name" style="margin:0;font-size:28px;font-weight:900;font-stretch:112%;line-height:1.05"></h2>
            <span id="cab-spot-tag" class="mono" style="font-size:11px;color:#2FD6B5"></span>
          </div>

          <div style="border-left:6px solid #2FD6B5;background:#151C30;padding:12px 14px;display:flex;flex-direction:column;gap:4px">
            <span class="mono" style="font-size:9.5px;font-weight:600;letter-spacing:0.14em;color:#2FD6B5">MINISTRY PERK</span>
            <span id="cab-spot-perk" style="font-size:13px;line-height:1.45;color:#F2EFE6"></span>
          </div>

          <div style="border-left:6px solid #FF5436;background:#1A141E;padding:12px 14px;display:flex;flex-direction:column;gap:4px">
            <div class="mono" style="display:flex;justify-content:space-between;font-size:9.5px;font-weight:600;letter-spacing:0.14em;color:#FF5436">
              <span>VULNERABILITY &amp; FLAW</span><span id="cab-spot-risk"></span>
            </div>
            <span id="cab-spot-flaw" style="font-size:12.5px;line-height:1.45;color:#FFD6CE"></span>
          </div>

          <div style="border-left:6px solid #FFB627;background:#1A1914;padding:12px 14px;display:flex;flex-direction:column;gap:4px">
            <span class="mono" style="font-size:9.5px;font-weight:600;letter-spacing:0.14em;color:#FFB627">☎ RED PHONE DIRECTIVE (1x / 3 TURNS)</span>
            <span id="cab-spot-rp" class="mono" style="font-size:12px;color:#F2EFE6"></span>
          </div>

          <!-- YOUR 4-SEAT ROSTER SUMMARY -->
          <div style="border-top:1px solid #1E263A;padding-top:14px;display:flex;flex-direction:column;gap:8px">
            <div class="mono" style="display:flex;justify-content:space-between;font-size:10.5px;color:#9AA3B8;letter-spacing:0.12em">
              <span>YOUR 4-SEAT CABINET</span>
              <span>AVG RISK <b id="cab-avg-risk">15%</b></span>
            </div>
            <div style="display:flex;flex-direction:column;gap:5px">
              ${MINISTRIES_DEF.map(m => `
                <button data-min-tab="${m.id}" class="pill-btn" style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#070A12;border:1px solid #1E263A;border-left:4px solid ${m.color}">
                  <span class="mono" style="font-size:10px;color:${m.color};font-weight:600;width:74px">${m.id.toUpperCase()}</span>
                  <span id="roster-nm-${m.id}" style="flex:1;font-size:12.5px;font-weight:700"></span>
                  <span id="roster-rk-${m.id}" class="mono" style="font-size:10px;color:#9AA3B8"></span>
                </button>`).join('')}
            </div>
            <div id="cab-synergy-note" class="mono" style="font-size:10.5px;color:#2FD6B5;min-height:16px"></div>
          </div>

          <div style="margin-top:auto;display:flex;flex-direction:column;gap:6px">
            <button data-act="launch" class="cta-btn" style="background:#2FD6B5;color:#070A12"><span>TAKE THE CHAIR</span><span aria-hidden="true">→</span></button>
            <span class="mono" style="font-size:10px;color:#9AA3B8;text-align:center">OPENING THEATER: ${bloc.home} · SEED ${UI.seedInput}</span>
          </div>
        </div>
      </aside>
    </div>`;
}

function patchCabinetScreen() {
  const activeTab = UI.activeMinistryTab || 'treasury';
  const activeMin = MINISTRIES_DEF.find(m => m.id === activeTab) || MINISTRIES_DEF[0];
  const spotChar = MINISTER_MAP[UI.cabinetDraft[activeTab]] || MINISTER_MAP[activeMin.chars[0].id];

  $('cab-candidate-count').textContent=`SELECT 1 OF ${activeMin.chars.length} CANDIDATES`;
  // Show only the active ministry's candidates
  MINISTRIES_DEF.forEach(m => {
    const pane = $('min-pane-' + m.id);
    if (pane) pane.style.display = m.id === activeTab ? 'flex' : 'none';
    const picked = MINISTER_MAP[UI.cabinetDraft[m.id]];
    if ($('mtab-pick-' + m.id) && picked) $('mtab-pick-' + m.id).textContent = picked.name;
    if ($('roster-nm-' + m.id) && picked) $('roster-nm-' + m.id).textContent = picked.name;
    if ($('roster-rk-' + m.id) && picked) {
      const rk = $('roster-rk-' + m.id);
      rk.textContent = picked.risk + '%';
      rk.style.color = picked.risk >= 20 ? RED : picked.risk >= 14 ? AMBER : TEAL;
    }
  });

  document.querySelectorAll('[data-min-tab]').forEach(el => {
    const on = el.dataset.minTab === activeTab;
    if (el.querySelector('[id^="mtab-pick-"]')) {
      el.style.background = on ? '#151C30' : '#0C111F';
      el.style.borderColor = on ? BONE : '#27304A';
      el.style.borderTopColor = MINISTRIES_DEF.find(m => m.id === el.dataset.minTab).color;
    }
  });

  let riskSum = 0;
  document.querySelectorAll('[data-char-id]').forEach(el => {
    const on = UI.cabinetDraft[el.dataset.minId] === el.dataset.charId;
    el.setAttribute('aria-pressed', String(on));
    if (on) riskSum += MINISTER_MAP[el.dataset.charId].risk;
  });

  $('cab-active-label').textContent = `${activeMin.name.toUpperCase()} · ${activeMin.skill}`;
  $('cab-spot-bar').style.background = activeMin.color;
  $('cab-spot-min').textContent = activeMin.name.toUpperCase();
  $('cab-spot-name').textContent = spotChar.name;
  $('cab-spot-tag').textContent = spotChar.tag.toUpperCase();
  $('cab-spot-tag').style.color = activeMin.color;
  $('cab-spot-perk').textContent = spotChar.perk;
  $('cab-spot-flaw').textContent = spotChar.flaw;
  $('cab-spot-risk').textContent = spotChar.risk + '% RISK/TURN';
  $('cab-spot-rp').textContent = spotChar.redPhone;

  const avg = Math.round(riskSum / 4), rEl = $('cab-avg-risk');
  if (rEl) { rEl.textContent = avg + '%'; rEl.style.color = avg >= 18 ? RED : avg >= 13 ? AMBER : TEAL; }

  const syn = [];
  for(const synergy of SYNERGIES)if(synergy.ministers.every(id=>Object.values(UI.cabinetDraft).includes(id)))syn.push('✓ SYNERGY: '+synergy.text);
  const shield=Object.values(UI.cabinetDraft).map(id=>MINISTER_MAP[id]).find(m=>(m?.modifiers.compromiseRiskMultiplier??1)<1);
  if(shield)syn.push('✓ SHIELD: '+shield.name+' reduces cabinet compromise risk');
  $('cab-synergy-note').textContent=syn.join(' · ')||'Choose ministers whose abilities fit your strategy.';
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
    <div style="min-height:100vh;display:flex;flex-direction:column;border-top:4px solid ${def.color}">
      <header style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;min-height:60px;padding:0 20px;border-bottom:1px solid #1E263A">
        <button data-act="home" style="font-weight:900;font-stretch:122%;font-size:15px;letter-spacing:0.12em">CHOKEPOINT</button>
        <span class="mono" style="font-size:12px;font-weight:600">TURN ${String(s.turn).padStart(2,'0')}<span style="color:#9AA3B8">/${s.maxTurns} · MORNING CABLE</span></span>
        <div style="display:flex;align-items:center;gap:10px">
          <button id="btn-mute" data-act="mute" class="mono pill-btn" style="font-size:11px;color:#9AA3B8;padding:6px 10px;border:1px solid #27304A">${Sound.isMuted() ? 'SFX OFF' : 'SFX ON'}</button>
          <span class="mono" style="font-size:12px;font-weight:600;background:${def.color};color:#070A12;padding:6px 10px">${def.label}</span>
        </div>
      </header>

      <main style="flex:1;display:flex;flex-wrap:wrap;align-items:stretch">
        <section aria-label="Intelligence dossier" style="flex:1 1 720px;min-width:0;padding:40px 36px 32px;display:flex;flex-direction:column">
          <div class="mono" style="align-self:flex-start;margin-left:28px;background:#D9BE7E;color:#2A2010;padding:8px 28px;font-size:11px;font-weight:600;letter-spacing:0.14em;border-radius:8px 8px 0 0">FILE ${String(s.turn).padStart(2,'0')} · ${st.name}</div>
          <article style="flex:1;position:relative;background:#D9BE7E;padding:18px;display:flex">
            <div style="flex:1;background:#F5ECD6;color:#1C170D;padding:34px 36px;box-shadow:0 8px 24px rgba(0,0,0,0.35);transform:rotate(-0.6deg);display:flex;flex-direction:column;gap:20px">
              <div class="mono" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px;font-size:11px;font-weight:500;letter-spacing:0.12em;border-bottom:2px solid #1C170D;padding-bottom:10px">
                <span>FLASH</span><span>FROM: ${crisis.station}</span><span>${crisis.time}</span>
              </div>
              <h1 style="margin:0;font-size:clamp(32px,3.8vw,44px);line-height:1.02;font-weight:900;font-stretch:112%">${crisis.title}</h1>
              <div style="display:flex;flex-wrap:wrap;gap:28px">
                <div class="mono" style="flex:1 1 260px;display:flex;flex-direction:column;gap:14px;font-size:14px;line-height:1.7">
                  <p style="margin:0">${crisis.p1}</p>
                  <p style="margin:0">${crisis.p2Pre}<span style="background:#1C170D;color:#F5ECD6;padding:0 4px">${suspect.name}</span>${crisis.p2Post} Confidence: <strong style="color:#A3200F">${crisis.conf}</strong>.</p>
                  <p style="margin:0">${crisis.p3}</p>
                </div>
                <figure style="flex:0 1 270px;margin:0;background:#fff;padding:10px 10px 12px;transform:rotate(2.4deg);box-shadow:0 6px 16px rgba(28,23,13,0.3);display:flex;flex-direction:column;gap:8px;align-self:flex-start">
                  <div style="position:relative;height:220px;width:250px;max-width:100%;overflow:hidden;background:#0C111F">
                    <img src="${MAP_SVG_URI}" alt="Chart of ${st.title}" style="position:absolute;width:1200px;height:578px;max-width:none;left:${st.cropLeft}px;top:${st.cropTop}px" />
                    <span aria-hidden="true" class="strait-ping" style="position:absolute;left:80px;top:66px;width:90px;height:90px;border:3px solid #FF5436;border-radius:50%"></span>
                    <span aria-hidden="true" style="position:absolute;left:118px;top:104px;width:14px;height:14px;background:#FF5436;transform:rotate(45deg)"></span>
                  </div>
                  <figcaption class="mono" style="font-size:10px;color:#1C170D">PLATE A · STRIKE POSITION (${st.name})</figcaption>
                </figure>
              </div>
              ${activeNodes.length > 0 ? `
                <div class="mono" style="padding:10px 12px;background:rgba(28,23,13,0.08);border-left:4px solid #A3200F;font-size:11px">
                  <strong>LIVE CAUSAL THREADS IN PLAY:</strong> ${activeNodes.map(n => n.label).join(' · ')}
                </div>` : ''}
              <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap">
                <span class="mono" style="font-size:11px">${me.passive.toUpperCase()} · DECISIONS FEED THE DEPENDENCY GRAPH</span>
                <span class="stamp-anim" style="border:4px double #A3200F;color:#A3200F;padding:6px 16px;font-weight:900;font-stretch:122%;font-size:24px;letter-spacing:0.12em;transform:rotate(-8deg)">EYES ONLY</span>
              </div>
            </div>
          </article>
        </section>

        <section aria-label="Your response" style="flex:1 1 480px;padding:40px 36px 32px 12px;display:flex;flex-direction:column;gap:12px">
          <h2 style="margin:0 0 4px 24px;font-size:13px;letter-spacing:0.14em">HOW DO YOU ANSWER?</h2>
          <div style="display:flex;flex-direction:column;gap:12px;padding-left:24px">
            ${crisis.options.map(o => `
              <button data-cable-opt="${o.key}" data-color="${o.c}" aria-pressed="false" class="cable-opt" style="border:2px solid ${o.c}">
                <span data-opt-key class="mono" style="font-size:30px;font-weight:600;line-height:1">${o.key}</span>
                <span style="flex:1;display:flex;flex-direction:column;gap:6px">
                  <span style="font-size:19px;font-weight:800">${o.title}</span>
                  <span style="font-size:13px;line-height:1.4">${o.text}</span>
                  <span class="mono" style="font-size:11px;font-weight:600">${o.cost}</span>
                </span>
              </button>`).join('')}
          </div>
          <div style="padding-left:24px;display:flex;flex-direction:column;gap:10px;margin-top:8px">
            <span class="mono" style="font-size:11px;color:#9AA3B8;letter-spacing:0.14em">EXPECTED IMPACT (+ FUTURE RIPPLE WEIGHT)</span>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:8px">
              ${['TREASURY','INFLUENCE','CREDIBILITY','STABILITY'].map((nm, i) => `
                <div id="cs-card-${i}" class="mono" style="background:#121829;border-bottom:4px solid #6C7691;padding:10px;display:flex;flex-direction:column;gap:4px;transition:border-color 160ms ease">
                  <span style="font-size:10px;color:#C3CADB">${nm}</span>
                  <span id="cs-val-${i}" style="font-size:24px;font-weight:500"></span>
                  <span id="cs-del-${i}" style="font-size:11px"></span>
                </div>`).join('')}
            </div>
            <span id="cable-branch-txt" style="font-size:12px;color:#C3CADB;line-height:1.5"></span>
          </div>
          <button data-act="send-cable" class="cta-btn" style="margin:auto 0 0 24px;width:auto;background:#FFB627;color:#070A12">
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
    el.style.color = on ? '#070A12' : BONE;
    el.style.transform = on ? 'translateX(-24px)' : 'none';
    el.querySelector('[data-opt-key]').style.color = on ? '#070A12' : c;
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
    <div style="position:relative;min-height:100vh;display:flex;flex-direction:column">
      <div id="table-defcon-glow" class="defcon-glow" aria-hidden="true" style="position:absolute;inset:0;pointer-events:none;z-index:5;border-top:4px solid #FFB627"></div>

      <header style="display:flex;flex-wrap:wrap;align-items:stretch;border-bottom:1px solid #1E263A;min-height:64px">
        <div style="width:232px;padding:0 18px;display:flex;align-items:center;gap:10px;border-right:1px solid #1E263A">
          <span aria-hidden="true" style="width:22px;height:22px;background:conic-gradient(#FF5436 25%,#FFB627 0 50%,#2FD6B5 0 75%,#5B8CFF 0);transform:rotate(45deg)"></span>
          <button data-act="home" style="font-weight:900;font-stretch:122%;font-size:15px;letter-spacing:0.12em">CHOKEPOINT</button>
        </div>
        <div style="flex:1 1 340px;display:flex;align-items:center;gap:16px;padding:0 20px">
          <span class="mono" style="font-size:12px;font-weight:600;white-space:nowrap">TURN ${String(s.turn).padStart(2,'0')}<span style="color:#9AA3B8">/${s.maxTurns}</span></span>
          <div role="img" aria-label="Turn timeline" style="display:flex;gap:2px;align-items:flex-end;flex:1 1 0;max-width:300px">
            ${Array.from({ length: s.maxTurns || 15 }, (_, i) => {
              const n = i + 1, sum = summitTurns.includes(n);
              return `<span style="flex:1 1 0;height:${sum ? '18px' : '10px'};background:${n === s.turn ? BONE : sum ? VIOLET : n < s.turn ? '#6C7691' : '#27304A'}"></span>`;
            }).join('')}
          </div>
          <span class="mono" style="font-size:11px;color:#B58CFF;white-space:nowrap">${nextSummitIn > 0 ? 'SUMMIT IN ' + nextSummitIn : 'FINAL STRETCH'}</span>
        </div>
        <nav aria-label="Turn phase" style="display:flex;align-items:center;gap:4px;padding:0 12px;font-size:12px;font-weight:700;letter-spacing:0.08em">
          <span style="padding:12px 10px;color:#9AA3B8">CABLE</span>
          <span aria-current="step" style="padding:12px 14px;background:#F2EFE6;color:#070A12">TABLE</span>
          <span style="padding:12px 10px;color:#9AA3B8">RESOLVE</span>
          <button data-act="open-tour" class="mono pill-btn" style="padding:8px 10px;margin-left:6px;border:1px solid #27304A;font-size:10px;color:#9AA3B8">? HELP</button>
          <button data-act="export" class="mono pill-btn" style="padding:8px 10px;border:1px solid #27304A;font-size:10px;color:#9AA3B8">EXPORT</button>
        </nav>
        <div style="width:352px;padding:0 20px;display:flex;align-items:center;justify-content:space-between">
          <span class="mono" style="display:flex;flex-direction:column;gap:3px;font-size:11px;font-weight:600;letter-spacing:0.14em"><span>DEFCON</span><span id="table-defcon-mood">ALERT</span></span>
          <div role="group" aria-label="DEFCON lighting" class="mono" style="display:flex;gap:4px;font-size:15px;font-weight:600">
            ${[4,3,2,1].map(n => `<button class="pill-btn" data-defcon="${n}" style="width:44px;height:44px;text-align:center;border:2px solid ${DEFCON_META[n].color}">${n}</button>`).join('')}
          </div>
        </div>
      </header>

      <div style="display:flex;flex-wrap:wrap;flex:1 1 auto;align-items:stretch">
        <aside aria-label="Standings" style="flex:1 1 240px;max-width:100%;border-right:1px solid #1E263A;display:flex;flex-direction:column">
          <div class="mono" style="display:flex;justify-content:space-between;padding:12px 18px 6px;font-size:11px;color:#9AA3B8;letter-spacing:0.1em"><span>12 COUNCILS</span><span>POWER</span></div>
          ${ranked.map((b, i) => {
            const you = b.id === s.humanId;
            return `
              <button data-pick-rival="${b.id}" data-you="${you}" class="standing-row" style="background:${you ? BONE : 'transparent'};color:${you ? '#070A12' : BONE}">
                <span class="mono" style="width:16px;font-size:11px">${i + 1}</span>
                <span aria-hidden="true" style="width:20px;height:14px;flex:none;background:${b.flag}"></span>
                <span style="flex:1;min-width:0;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${you ? 'You · ' + b.code : b.name}${s.mode==='RELAY'?`<span class="relay-friend-tag" data-relay-player-name="${b.id}"></span>`:''}</span>
                <span class="mono" style="font-size:13px;font-weight:600">${b.power}</span>
              </button>`;
          }).join('')}
          <div style="margin-top:auto;border-top:1px solid #1E263A;padding:12px 16px 16px;display:flex;flex-direction:column;gap:8px">
            <div class="mono" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;font-size:11px">
              <span>TR <b id="st-tr">${me.stats.treasury}</b></span><span>MIL <b>${me.stats.military}</b></span>
              <span>STAB <b id="st-sb">${me.stats.stability}</b></span><span>INF <b>${me.stats.influence}</b></span>
              <span>INT <b>${me.stats.intel}</b></span><span>CRED <b>${me.stats.cred}</b></span>
            </div>
            <div style="border-top:1px solid #1E263A;padding-top:8px;display:flex;flex-direction:column;gap:4px">
              <div class="mono" style="display:flex;justify-content:space-between;font-size:10px;font-weight:600">
                <span id="intel-code" style="color:#FFB627"></span>
                <span id="intel-att"></span>
              </div>
              <div id="intel-hdr" class="mono" style="font-size:9.5px;color:#2FD6B5;letter-spacing:0.08em"></div>
              <div id="intel-doc" style="font-size:12px;font-weight:700;line-height:1.35"></div>
              <div id="intel-conf" class="mono" style="font-size:10px;color:#9AA3B8"></div>
            </div>
          </div>
        </aside>

        <main style="flex:999 1 640px;min-width:0;display:flex;flex-direction:column">
          ${s.lastCableTwist ? `<div class="mono" style="padding:7px 18px;background:#151C30;border-bottom:1px solid #27304A;font-size:11px;color:#FFB627">${s.lastCableTwist}</div>` : ''}
          <div class="mono" style="padding:6px 18px;background:#0C111F;border-bottom:1px solid #1E263A;font-size:10.5px;color:#C3CADB;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <span>${s.rumorWire}</span>
            <span id="cab-alert-chip" style="color:#FF5436;font-weight:600"></span>
          </div>

          <section aria-label="World map with councils and trade lanes" style="position:relative">
            <img src="${MAP_SVG_URI}" alt="World map with 12 councils and 6 chokepoints" style="display:block;width:100%;aspect-ratio:1200/578" />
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

            <div class="p1-layer-bar mono" role="group" aria-label="Map layers">
              <button data-map-layer="lanes" aria-pressed="true" class="p1-layer-btn">LANES</button>
              <button data-map-layer="contracts" aria-pressed="true" class="p1-layer-btn">ROUTES</button>
              <button data-map-layer="ports" aria-pressed="true" class="p1-layer-btn">PORTS</button>
            </div>

            <div id="p1-port-pins"></div>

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
              <button data-pick-strait="${sd.id}" class="strait-btn" style="position:absolute;left:${sd.x};top:${sd.y};width:40px;height:40px;margin:-20px 0 0 -20px;display:flex;align-items:center;justify-content:center;z-index:4">
                <span id="st-halo-${sd.id}" style="position:absolute;inset:2px;border:1px solid transparent;border-radius:50%;transition:border-color 160ms ease"></span>
                <span id="st-node-${sd.id}" class="strait-node"></span>
              </button>
              <span id="st-lbl-${sd.id}" class="mono" style="position:absolute;left:${sd.x};top:${sd.y};transform:${sd.shift};color:#070A12;padding:2px 6px;font-size:9.5px;font-weight:600;letter-spacing:0.08em;white-space:nowrap;pointer-events:none;z-index:4;transition:background-color 180ms ease"></span>`).join('')}

            <div class="mono" style="position:absolute;left:16px;bottom:8px;display:flex;flex-wrap:wrap;gap:12px;font-size:10px;letter-spacing:0.08em;background:rgba(7,10,18,0.7);padding:4px 8px">
              <span style="color:#2FD6B5">○ OPEN</span><span style="color:#5B8CFF">● ESCORTED</span><span style="color:#FFB627">◇ CONTESTED</span><span style="color:#FF5436">■ BLOCKADED</span>
              <span style="color:#C3CADB">· CLICK ANY COUNCIL OR STRAIT</span>
            </div>
          </section>

          <div style="min-height:48px;display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding:0 20px;border-top:1px solid #1E263A;border-bottom:1px solid #1E263A;background:#0C111F">
            <span id="focus-bar-col" style="width:10px;height:26px;transition:background-color 180ms ease"></span>
            <span id="focus-title" style="font-size:15px;font-weight:800;font-stretch:110%"></span>
            <span id="focus-state" class="mono" style="font-size:11px;font-weight:600"></span>
            <span id="focus-note" class="mono" style="font-size:11px;color:#9AA3B8"></span>
          </div>

          <div class="p1-desk-tabs" role="tablist" aria-label="Table operations">
            <button data-table-tab="ORDERS" role="tab" aria-selected="true" class="p1-desk-tab">Orders <span id="tab-badge-orders" class="mono p1-tab-pill">2</span></button>
            <button data-table-tab="CONTRACTS" role="tab" aria-selected="false" class="p1-desk-tab">Contracts <span id="tab-badge-contracts" class="mono p1-tab-pill">0</span></button>
            <button data-table-tab="PORTS" role="tab" aria-selected="false" class="p1-desk-tab">Ports &amp; Treaties <span id="tab-badge-ports" class="mono p1-tab-pill">0</span></button>
            <button data-table-tab="CONGRESS" role="tab" aria-selected="false" class="p1-desk-tab">Congress <span id="tab-badge-congress" class="mono p1-tab-pill">0</span></button>
            <button data-table-tab="DOCTRINE" role="tab" aria-selected="false" class="p1-desk-tab">Doctrine <span id="tab-badge-doctrine" class="mono p1-tab-pill">0</span></button>
            <button data-table-tab="CAMPAIGN" role="tab" aria-selected="false" class="p1-desk-tab">Campaign <span id="tab-badge-campaign" class="mono p1-tab-pill">0</span></button>
            <button data-table-tab="VICTORY" role="tab" aria-selected="false" class="p1-desk-tab">Victory <span id="tab-badge-victory" class="mono p1-tab-pill">4</span></button>
          </div>

          <section id="p1-pane-ORDERS" aria-label="Orders" style="padding:14px 20px 20px;display:flex;flex-direction:column;gap:18px">
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:baseline">
              <h2 style="margin:0;font-size:13px;letter-spacing:0.14em;font-weight:800">YOUR HAND</h2>
              <span class="mono" style="font-size:11px;color:#9AA3B8">Play two cards (keys 1–8). Dashed cards fuse a Doctrine.</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;align-items:flex-start;gap:6px;min-height:236px">
              ${ORDERS_DEF.map((o, i) => `
                <button data-order-card="${o.id}" data-idx="${i}" aria-pressed="false" class="hand-card">
                  <span style="height:66px;flex:none;width:100%;background:${o.color};display:flex;align-items:center;justify-content:center">
                    <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#070A12" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${o.icon}"></path></svg>
                  </span>
                  <span style="flex:1;display:flex;flex-direction:column;gap:6px;padding:10px 8px;width:100%">
                    <span style="font-size:14px;font-weight:800;line-height:1.1">${o.name}</span>
                    <span style="font-size:11px;line-height:1.35;color:#C3CADB">${o.effect}</span>
                    <span data-card-hint class="mono" style="margin-top:auto;font-size:9px;font-weight:600;line-height:1.4;color:${o.color}"></span>
                  </span>
                </button>`).join('')}
            </div>
          </section>
          <section id="p1-pane-CONTRACTS" class="p1-pane" aria-label="Shipping contracts" style="display:none"></section>
          <section id="p1-pane-PORTS" class="p1-pane" aria-label="Ports and treaties" style="display:none"></section>
          <section id="p1-pane-CONGRESS" class="p1-pane" aria-label="Maritime Congress and megaprojects" style="display:none"></section>
          <section id="p1-pane-DOCTRINE" class="p1-pane" aria-label="Policy doctrines and specialist careers" style="display:none"></section>
          <section id="p1-pane-CAMPAIGN" class="p1-pane" aria-label="Campaign tech, supply chains, fleets, and covert operations" style="display:none"></section>
          <section id="p1-pane-VICTORY" class="p1-pane" aria-label="Victory tracks and mandate" style="display:none"></section>
        </main>

        <aside aria-label="Order slip and Cabinet" style="flex:1 1 352px;max-width:100%;border-left:1px solid #1E263A;padding:16px 20px;display:flex;flex-direction:column;gap:11px">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <h2 style="margin:0;font-size:13px;letter-spacing:0.14em;font-weight:800">ORDER SLIP</h2>
            <span id="slip-ap-left" class="mono" style="font-size:12px;font-weight:600;color:#FFB627"></span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">
            ${[0,1].map(idx => `
              <div id="slot-box-${idx}" style="border:1px solid #35405C;border-left:8px solid #27304A;padding:7px 12px;min-height:60px;display:flex;align-items:center;gap:12px;transition:border-color 160ms ease">
                <div style="flex:1;display:flex;flex-direction:column;gap:3px">
                  <span id="slot-name-${idx}" style="font-size:15px;font-weight:800"></span>
                  <span id="slot-tgt-${idx}" class="mono" style="font-size:10.5px;color:#9AA3B8"></span>
                </div>
                <button id="slot-rm-${idx}" data-rm-idx="${idx}" aria-label="Remove order" style="width:40px;height:40px;text-align:center;font-size:20px;color:#9AA3B8">×</button>
              </div>`).join('')}
          </div>
          <div id="slip-combo" style="padding:14px;display:flex;flex-direction:column;gap:6px;min-height:110px;transition:background-color 200ms ease,color 160ms ease,border-color 160ms ease">
            <span id="combo-kicker" class="mono" style="font-size:10px;font-weight:600;letter-spacing:0.16em"></span>
            <span id="combo-name" style="font-size:24px;font-weight:900;font-stretch:118%;line-height:1.02"></span>
            <span id="combo-text" style="font-size:11.5px;font-weight:600;line-height:1.4"></span>
          </div>

          <div style="border-top:1px solid #1E263A;padding-top:10px;display:flex;flex-direction:column;gap:6px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="mono" style="font-size:10.5px;font-weight:600;letter-spacing:0.12em;color:#FFB627">☎ CABINET RED PHONE</span>
              <span id="rp-status" class="mono" style="font-size:10px;color:#9AA3B8"></span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px">
              ${MINISTRIES_DEF.map(m => {
                const ch = MINISTER_MAP[s.cabinet[m.id]];
                return `<button data-rp="${m.id}" class="pill-btn" style="padding:7px 8px;border:1px solid #27304A;background:#0C111F;display:flex;flex-direction:column;gap:2px">
                  <span class="mono" style="font-size:9px;color:${m.color};font-weight:600">${m.id.toUpperCase()} <span id="comp-tag-${m.id}" style="color:#FF5436"></span></span>
                  <span style="font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${ch ? ch.name : m.name}</span>
                </button>`;
              }).join('')}
            </div>
            <div id="rp-desc" class="mono" style="font-size:10px;color:#C3CADB;min-height:15px"></div>
            <div id="purge-row" style="display:none">
              <button data-act="purge-mole" class="mono pill-btn" style="width:100%;padding:7px 10px;border:1px solid #FF5436;color:#FF5436;font-size:10.5px;font-weight:600;text-align:center">PURGE COMPROMISED MINISTER (−4 TR, −2 STAB)</button>
            </div>
          </div>

          <div style="border-top:1px solid #1E263A;padding-top:10px;display:flex;flex-direction:column;gap:8px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <h3 style="margin:0;font-size:12px;letter-spacing:0.14em">PUBLIC ULTIMATUM</h3>
              <button id="btn-toggle-ult" data-act="toggle-ult" class="pill-btn mono" style="min-width:74px;height:38px;text-align:center;border:1px solid #FF5436;font-size:11px;font-weight:600"></button>
            </div>
            <div id="ult-drawer" class="ult-drawer">
              <div>
                <p id="ult-wire" class="mono" style="margin:0;font-size:11.5px;line-height:1.5;background:#F2E7C9;color:#1C170D;border-top:3px dashed #070A12;padding:7px 10px"></p>
                <div class="mono" style="display:flex;align-items:center;gap:6px;font-size:11px">
                  <span style="flex:1;color:#9AA3B8">STAKE CRED.</span>
                  ${[5,10,15].map(v => `<button class="pill-btn" data-stake="${v}" style="width:44px;height:38px;text-align:center;border:1px solid #35405C">${v}</button>`).join('')}
                </div>
                <div class="mono" style="display:flex;align-items:center;gap:6px;font-size:11px">
                  <span style="flex:1;color:#9AA3B8">SECRET INTENT</span>
                  ${['HONOUR','BLUFF'].map(v => `<button class="pill-btn" data-intent="${v}" style="width:72px;height:38px;text-align:center;border:1px solid #35405C">${v}</button>`).join('')}
                </div>
              </div>
            </div>
          </div>

          <div style="margin-top:auto;display:flex;flex-direction:column;gap:8px">
            <div id="p1-staged-slot"></div>
            <button data-act="seal-transmit" class="cta-btn" style="background:#FF5436;color:#070A12"><span>SEAL AND TRANSMIT</span><span aria-hidden="true">→</span></button>
            <span class="mono" style="font-size:10px;color:#9AA3B8">SEED ${s.seed} · GRAPH ${s.decisionGraph.length} NODES</span>
          </div>
        </aside>
      </div>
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
    $('lane-glow-' + sd.id).setAttribute('stroke', st.color);
    const ll = $('lane-line-' + sd.id);
    ll.setAttribute('stroke', st.color); ll.setAttribute('stroke-dasharray', st.dash); ll.style.animation = st.anim;
    $('st-halo-' + sd.id).style.borderColor = on ? BONE : 'transparent';
    const nd = $('st-node-' + sd.id);
    nd.style.borderColor = st.color; nd.style.background = (stKey === 'blockaded' || stKey === 'escorted') ? st.color : '#070A12';
    nd.style.borderRadius = (stKey === 'open' || stKey === 'escorted') ? '50%' : '0';
    nd.style.transform = stKey === 'contested' ? 'rotate(45deg)' : 'none';
    const lb = $('st-lbl-' + sd.id); lb.textContent = `${sd.name} ${live.trade}`; lb.style.background = st.color;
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
  $('focus-bar-col').style.background = STATE_STYLE[fs].color;
  $('focus-title').textContent = sp.title;
  const fSt = $('focus-state');
  fSt.textContent = fs.toUpperCase() + (fs !== sp.status ? ' · PREVIEW OF YOUR ORDER' : '');
  fSt.style.color = STATE_STYLE[fs].color;
  $('focus-note').textContent = sp.id === me.homeId ? `Trade ${sp.trade}. Home waters — ${me.passive} applies.` : `Trade ${sp.trade} this turn.`;

  document.querySelectorAll('[data-order-card]').forEach(el => {
    const id = el.dataset.orderCard, i = Number(el.dataset.idx), o = ORDER_MAP[id], on = UI.pickedOrders.includes(id);
    const partner = !on && UI.pickedOrders.length === 1 ? Engine.comboFor(UI.pickedOrders[0], id) : null;
    const k = i - 3.5;
    el.setAttribute('aria-pressed', String(on));
    el.setAttribute('data-partner', partner ? 'true' : 'false');
    el.style.borderColor = on ? BONE : partner ? o.color : '#27304A';
    el.style.borderStyle = partner ? 'dashed' : 'solid';
    el.style.transform = on ? 'translateY(-14px)' : partner ? `translateY(-6px) rotate(${(k * 0.75).toFixed(1)}deg)` : `translateY(${Math.round(k * k * 0.85)}px) rotate(${(k * 1.1).toFixed(1)}deg)`;
    el.style.boxShadow = on ? '0 14px 28px rgba(0,0,0,0.55)' : 'none';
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
  if (lanesLayer) lanesLayer.style.opacity = UI.mapLayers.lanes ? '1' : '0.18';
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
  const incomingOffers = (s.treatyOffers || []).filter(o => o.partnerId === s.humanId);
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

  document.querySelectorAll('[data-table-tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.tableTab === UI.tableTab));
  });
  for (const tab of ['ORDERS', 'CONTRACTS', 'PORTS', 'CONGRESS', 'DOCTRINE', 'CAMPAIGN', 'VICTORY']) {
    const pane = $('p1-pane-' + tab);
    if (pane) pane.style.display = UI.tableTab === tab ? 'flex' : 'none';
  }
  if (UI.tableTab === 'CONTRACTS' && $('p1-pane-CONTRACTS')) {
    $('p1-pane-CONTRACTS').innerHTML = renderContractsPane(s, UI.draftContract, UI.stagedContract);
  } else if (UI.tableTab === 'PORTS' && $('p1-pane-PORTS')) {
    $('p1-pane-PORTS').innerHTML = renderPortsTreatiesPane(s, UI.stagedPortProject, UI.draftTreaty, UI.stagedTreaty, UI.treatyResponses);
  } else if (UI.tableTab === 'CONGRESS' && $('p1-pane-CONGRESS')) {
    $('p1-pane-CONGRESS').innerHTML = renderCongressPane(s, UI.draftCongress, UI.stagedCongressProposal, UI.congressVote, UI.stagedAuthorityAction, UI.stagedMegaprojectAction);
  } else if (UI.tableTab === 'DOCTRINE' && $('p1-pane-DOCTRINE')) {
    $('p1-pane-DOCTRINE').innerHTML = renderDoctrineSpecialistsPane(s, UI.stagedDoctrinePick, UI.stagedSpecialistAction);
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
    }, UI.relayCovertOps);
  } else if (UI.tableTab === 'VICTORY' && $('p1-pane-VICTORY')) {
    $('p1-pane-VICTORY').innerHTML = renderVictoryMandatePane(s);
  }
  if ($('p1-staged-slot')) {
    $('p1-staged-slot').innerHTML = renderStagedEconomicSummary(s, UI.stagedContract, UI.stagedPortProject, UI.stagedTreaty, UI.treatyResponses, {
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
  }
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
    <div class="resolution-page" style="--resolution-accent:${defCol}">
      <header class="resolution-header">
        <button data-act="home" class="resolution-brand">CHOKEPOINT</button>
        <span class="mono resolution-turn">TURN ${String(res.turn).padStart(2,'0')}<span> / ${s.maxTurns} <span class="resolution-header-label">· SIMULTANEOUS RESOLUTION</span></span></span>
        <span class="mono resolution-defcon">DEFCON ${res.defconPrev} → ${res.defconNow}</span>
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
                  <span class="resolution-rival-flag" style="background:${r.flag}" aria-hidden="true"></span>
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
    <div style="min-height:100vh;display:flex;flex-direction:column;border-top:4px solid #B58CFF">
      <header style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;min-height:60px;padding:0 20px;border-bottom:1px solid #1E263A">
        <button data-act="home" style="font-weight:900;font-stretch:122%;font-size:15px;letter-spacing:0.12em">CHOKEPOINT</button>
        <span class="mono" style="font-size:12px;font-weight:600">TURN ${String(s.turn).padStart(2,'0')}<span style="color:#9AA3B8">/${s.maxTurns} · GLOBAL SUMMIT ${def.num}</span></span>
        <span class="mono" style="font-size:12px;font-weight:600;background:#B58CFF;color:#070A12;padding:6px 10px">BINDING VOTE</span>
      </header>
      <main style="flex:1;display:flex;flex-wrap:wrap;align-items:stretch">
        <section aria-label="Chamber" style="flex:999 1 760px;min-width:0;padding:32px 40px;display:flex;flex-direction:column;align-items:center;gap:20px">
          <div style="text-align:center;display:flex;flex-direction:column;gap:10px">
            <span class="mono" style="font-size:11px;color:#B58CFF;letter-spacing:0.14em">${def.motion}</span>
            <h1 style="margin:0;font-size:clamp(32px,4vw,46px);line-height:1.05;font-weight:900;font-stretch:118%">${def.title}</h1>
          </div>
          <div id="summit-svg-slot" style="width:100%;max-width:780px"></div>
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px">
            ${[['AYE',TEAL],['NAY',RED],['ABSTAIN',AMBER]].map(([v,c]) => `<button class="pill-btn" data-vote="${v}" data-color="${c}" style="width:150px;height:60px;text-align:center;border:2px solid ${c};font-weight:900;letter-spacing:0.12em">${v}</button>`).join('')}
          </div>
          <div style="width:100%;max-width:780px;display:flex;flex-wrap:wrap;gap:8px;margin-top:auto">
            <div style="flex:1 1 300px;border-top:4px solid #2FD6B5;background:#121829;padding:14px 16px;display:flex;flex-direction:column;gap:6px">
              <span class="mono" style="font-size:10px;font-weight:600;letter-spacing:0.14em;color:#2FD6B5">IF PASSED · TURNS ${s.turn + 1}–${s.maxTurns || 15}</span>
              <span style="font-size:14px;line-height:1.4">${def.passText}</span>
            </div>
            <div style="flex:1 1 300px;border-top:4px solid #FF5436;background:#121829;padding:14px 16px;display:flex;flex-direction:column;gap:6px">
              <span class="mono" style="font-size:10px;font-weight:600;letter-spacing:0.14em;color:#FF5436">IF DEFEATED</span>
              <span style="font-size:14px;line-height:1.4">${def.failText}</span>
            </div>
          </div>
        </section>
        <aside aria-label="Delegations" style="flex:1 1 360px;border-left:1px solid #1E263A;padding:24px;display:flex;flex-direction:column;gap:4px">
          <div class="mono" style="display:flex;justify-content:space-between;font-size:11px;color:#9AA3B8;letter-spacing:0.14em;margin-bottom:8px"><span>DELEGATIONS</span><span>INFLUENCE</span></div>
          <div id="summit-rows-slot" style="display:flex;flex-direction:column;gap:4px"></div>
          <button data-act="confirm-vote" class="cta-btn" style="margin-top:auto;background:#B58CFF;color:#070A12"><span>CONFIRM VOTE</span><span aria-hidden="true">→</span></button>
        </aside>
      </main>
    </div>`;
}

function patchSummitScreen() {
  const s = UI.state, stances = Engine.computeSummitStances(s), COL = { AYE: TEAL, NAY: RED, OPEN: AMBER };
  const all = Object.values(s.blocs).map(b => {
    const you=b.id===s.humanId;
    return {
      code: you ? 'YOU' : b.code, name: you ? b.name.split(' ')[0] + ' · You' : b.name,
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
      fill: item.st === 'OPEN' ? '#2A2415' : COL[item.st], stroke: item.you ? BONE : '#070A12', sw: item.you ? 5 : 3,
      x: Math.round(360 + 248 * Math.cos(mid)), y: Math.round(334 - 248 * Math.sin(mid)),
      code: item.code, ink: item.st === 'OPEN' ? AMBER : '#070A12'
    };
  });
  const verdict = aye >= majority ? 'THE MOTION CARRIES' : nay >= majority ? 'THE MOTION FAILS' : `${majority - aye} MORE TO CARRY · ${total - aye - nay} IN PLAY`;

  $('summit-svg-slot').innerHTML = `
    <svg viewBox="0 0 720 388" role="img" aria-label="Summit chamber" style="width:100%">
      ${wedges.map(w => `<path d="${w.d}" fill="${w.fill}" stroke="${w.stroke}" stroke-width="${w.sw}"></path>`).join('')}
      <g font-family="IBM Plex Mono, monospace" font-size="12" font-weight="600" text-anchor="middle">
        ${wedges.map(w => `<text x="${w.x}" y="${w.y}" fill="${w.ink}">${w.code}</text>`).join('')}
      </g>
      <path d="M360 4V220" stroke="#F2EFE6" stroke-width="3" stroke-dasharray="6 5"></path>
      <g text-anchor="middle" fill="#F2EFE6" font-family="IBM Plex Mono, monospace">
        <text x="360" y="316" font-size="58">${aye} : ${nay}</text>
        <text x="360" y="344" font-size="12" fill="#C3CADB">${verdict}</text>
        <text x="360" y="368" font-size="11" fill="#9AA3B8">AYE : NAY · MAJORITY OF VOTES CAST CARRIES</text>
      </g>
    </svg>`;
  document.querySelectorAll('[data-vote]').forEach(el => {
    const on = el.dataset.vote === UI.summitVote, c = el.dataset.color;
    el.setAttribute('aria-pressed', String(on));
    el.style.background = on ? c : 'transparent'; el.style.color = on ? '#070A12' : c;
  });
  $('summit-rows-slot').innerHTML = all.map(r => `
    <div style="display:flex;align-items:center;gap:10px;height:44px;padding:0 10px;background:${r.you ? '#1D2640' : '#0F1525'};border-left:6px solid ${COL[r.st]}">
      <span class="mono" style="width:32px;font-size:11px;font-weight:600">${r.code}</span>
      <span style="flex:1;min-width:0;font-size:13px;font-weight:600">${r.name}</span>
      <span class="mono" style="font-size:10px;font-weight:600;color:${COL[r.st]}">${r.st === 'OPEN' ? (r.you ? 'ABSTAIN' : 'UNDECIDED') : r.st}</span>
      <span class="mono" style="width:26px;text-align:right;font-size:14px;font-weight:600">${r.w}</span>
    </div>`).join('');
}

// =========================================================================
// 9. SCREEN 06 · DEBRIEF (INCLUDES CAUSAL CONSEQUENCE TIMELINE!)
// =========================================================================
function mountDebriefShell() {
  const s = UI.state, me = s.blocs[s.humanId];
  const ranked = Object.values(s.blocs).sort((a, b) => Engine.compareTieBreak(s, a.id, b.id));
  const myRank = ranked.findIndex(b => b.id === s.humanId) + 1;
  const winner = (s.victory?.winnerId && s.blocs[s.victory.winnerId]) ? s.blocs[s.victory.winnerId] : ranked[0];
  const rival2 = ranked[0]?.id === s.humanId ? ranked[1] : (ranked[1]?.id === s.humanId ? ranked[2] : ranked[1]);
  const youWon = winner.id === me.id;
  const winTrackLabel = s.victory?.winTrack === 'TRADE' ? 'Trade Leadership'
    : s.victory?.winTrack === 'DIPLOMACY' ? 'Diplomatic Leadership'
    : s.victory?.winTrack === 'SECURITY' ? 'Maritime Security'
    : s.victory?.winTrack === 'INFLUENCE' ? 'Coalition Influence' : 'First Chair';
  const totalSteps = Math.max(1, s.straitHistory[0].length), stMap = { o: 'open', e: 'escorted', c: 'contested', b: 'blockaded' };
  UI.debriefTurn=totalSteps;
  const histYou = s.powerHistory[me.id] || [me.power], histWin = s.powerHistory[winner.id] || [winner.power], histR2 = s.powerHistory[rival2.id] || [rival2.power];
  const allVals = [...histYou, ...histWin, ...histR2];
  const minV = Math.min(30, ...allVals) - 5, maxV = Math.max(115, ...allVals) + 5;
  const X = (n) => 32 + (totalSteps <= 1 ? 0 : (n / (totalSteps - 1)) * 420);
  const Y = (v) => 200 - ((v - minV) / Math.max(1, maxV - minV)) * 180;
  const toLine = (arr) => arr.map((v, n) => `${X(n).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const hexPts = (b) => [b.stats.treasury/8, b.stats.military/5, b.stats.intel/3, b.stats.influence/4, b.stats.stability/10, 6]
    .map((v, k) => { const clamped = Math.min(10, Math.max(2, v)), a = (Math.PI / 3) * k - Math.PI / 2; return `${Math.round(180 + Math.cos(a) * clamped * 9)},${Math.round(125 + Math.sin(a) * clamped * 9)}`; }).join(' ');

  $('app').innerHTML = `
    <div style="min-height:100vh;display:flex;flex-direction:column;border-top:4px solid #2FD6B5">
      <header style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;padding:16px 28px;border-bottom:1px solid #1E263A">
        <div style="display:flex;flex-direction:column;gap:6px">
          <span class="mono" style="font-size:11px;color:#9AA3B8;letter-spacing:0.14em">FINAL · TURN ${s.turn} OF ${s.maxTurns} · ${s.decisionGraph.length} CAUSAL NODES</span>
          <h1 style="margin:0;font-size:32px;font-weight:900;font-stretch:116%">${youWon ? `${winTrackLabel}. <span style="color:#2FD6B5">You held the straits.</span>` : `Rank #${myRank}. <span style="color:#FF5436">${winner.name} claimed ${winTrackLabel}.</span>`}</h1>
        </div>
        <div class="mono" style="display:flex;flex-wrap:wrap;gap:8px;font-size:12px;font-weight:600">
          <button data-act="export" style="height:48px;padding:0 18px;border:1px solid #F2EFE6">EXPORT .JSON.GZ</button>
          <button data-act="copy-seed" style="height:48px;padding:0 18px;border:1px solid #35405C">COPY SEED</button>
          <button data-act="home" class="cta-btn" style="width:auto;height:48px;background:#2FD6B5;color:#070A12">NEW MATCH →</button>
        </div>
      </header>

      <main style="flex:1;display:flex;flex-wrap:wrap;align-items:stretch">
        <section aria-label="Map replay" style="flex:999 1 720px;min-width:0;display:flex;flex-direction:column;border-right:1px solid #1E263A">
          <div style="position:relative">
            <img src="${MAP_SVG_URI}" alt="Replay map" style="display:block;width:100%;aspect-ratio:1200/578" />
            <svg viewBox="0 0 1200 578" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%">
              <g fill="none" stroke-width="3" stroke-linecap="round">
                ${STRAITS_DEF.map((sd, n) => `<path id="db-lane-${n}" d="${sd.path}" style="transition:stroke 160ms ease"></path>`).join('')}
              </g>
            </svg>
            ${STRAITS_DEF.map((sd, n) => `
              <span id="db-nd-${n}" class="strait-node" style="position:absolute;left:${sd.x};top:${sd.y};margin:-8px"></span>
              <span id="db-lb-${n}" class="mono" style="position:absolute;left:${sd.x};top:${sd.y};transform:${sd.shift};color:#070A12;padding:2px 6px;font-size:10px;font-weight:600;white-space:nowrap;transition:background-color 160ms ease">${sd.name}</span>`).join('')}
          </div>

          <div style="border-top:1px solid #1E263A;padding:14px 28px;display:flex;flex-direction:column;gap:10px">
            <div style="display:flex;align-items:baseline;gap:16px;flex-wrap:wrap">
              <span id="db-tlabel" class="mono" style="font-size:26px;font-weight:600;color:#FFB627"></span>
              <span id="db-caption" style="font-size:16px;font-weight:700"></span>
            </div>
            <div style="display:flex;gap:8px;overflow-x:auto">
              <div aria-hidden="true" class="mono" style="width:84px;flex:none;display:flex;flex-direction:column;gap:3px;padding-top:3px;font-size:10px;line-height:16px;color:#C3CADB">
                ${STRAITS_DEF.map(sd => `<span>${sd.name}</span>`).join('')}
              </div>
              <div role="group" aria-label="Match tape" style="flex:1;min-width:420px;display:flex;gap:2px">
                ${Array.from({ length: totalSteps }, (_, t) => `
                  <button data-tape-turn="${t + 1}" class="mono" style="flex:1;display:flex;flex-direction:column;gap:3px;padding:2px;border:1px solid transparent;text-align:center;font-size:9px;font-weight:600;line-height:16px;color:#070A12">
                    ${STRAITS_DEF.map((_, n) => { const [bg, g] = STATE_STYLE[stMap[s.straitHistory[n][t] || 'o']].cell; return `<span style="height:16px;background:${bg}">${g}</span>`; }).join('')}
                  </button>`).join('')}
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:12px">
              <label for="scrub" class="mono" style="width:80px;font-size:10px;color:#9AA3B8">SCRUB</label>
              <input id="scrub" type="range" min="1" max="${totalSteps}" step="1" value="${UI.debriefTurn}" style="flex:1;height:44px;margin:0;accent-color:#FFB627" />
            </div>
            ${s.consequenceHistory.length > 0 ? `
              <div style="border-top:1px solid #1E263A;padding-top:10px;display:flex;flex-direction:column;gap:6px">
                <span class="mono" style="font-size:10.5px;color:#FFB627;letter-spacing:0.14em">CAUSAL CONSEQUENCE CHAIN</span>
                ${s.consequenceHistory.slice(-4).map(c => `<div class="mono" style="font-size:11px;padding:6px 10px;background:#0C111F;border-left:4px solid ${c.color}">T${c.turn}: <b>${c.from}</b> ──▶ ${c.to}</div>`).join('')}
              </div>` : ''}
          </div>
        </section>

        <aside style="flex:1 1 500px;padding:20px 28px;display:flex;flex-direction:column;gap:12px">
          <h2 style="margin:0;font-size:13px;letter-spacing:0.14em">POWER TRAJECTORY</h2>
          <div class="mono" style="display:flex;flex-wrap:wrap;gap:18px;font-size:11px">
            <span style="display:flex;align-items:center;gap:8px"><i style="width:22px;height:3px;background:#2FD6B5;display:inline-block"></i><span id="lg-you"></span></span>
            <span style="display:flex;align-items:center;gap:8px"><i style="width:22px;border-top:2px dashed #FF5436;display:inline-block"></i><span id="lg-win"></span></span>
            <span style="display:flex;align-items:center;gap:8px"><i style="width:22px;border-top:3px dotted #5B8CFF;display:inline-block"></i><span id="lg-r2"></span></span>
          </div>
          <svg viewBox="0 0 464 220" role="img" aria-label="Power trajectory" style="width:100%">
            <path d="M32 20H452M32 80H452M32 140H452M32 200H452" stroke="#1E263A"></path>
            <g fill="#9AA3B8" font-family="IBM Plex Mono, monospace" font-size="10" text-anchor="end">
              <text x="26" y="23">${Math.round(maxV)}</text><text x="26" y="113">${Math.round((maxV+minV)/2)}</text><text x="26" y="203">${Math.round(minV)}</text>
            </g>
            <line id="db-cursor" x1="32" x2="32" y1="12" y2="200" stroke="#FFB627"></line>
            <polyline points="${toLine(histR2)}" fill="none" stroke="#5B8CFF" stroke-width="2.5" stroke-dasharray="2 4"></polyline>
            <polyline points="${toLine(histWin)}" fill="none" stroke="#FF5436" stroke-width="2.5" stroke-dasharray="8 5"></polyline>
            <polyline points="${toLine(histYou)}" fill="none" stroke="#2FD6B5" stroke-width="3"></polyline>
            <circle id="db-dot" cx="32" cy="100" r="5" fill="#2FD6B5" stroke="#070A12" stroke-width="2"></circle>
          </svg>
          <h2 style="margin:8px 0 0;font-size:13px;letter-spacing:0.14em;border-top:1px solid #1E263A;padding-top:16px">YOU AGAINST ${winner.id === me.id ? rival2.name.toUpperCase() : winner.name.toUpperCase()}</h2>
          <svg viewBox="0 0 360 250" role="img" aria-label="Capability comparison radar" style="width:100%;max-width:340px;align-self:center">
            <polygon points="180,35 258,80 258,170 180,215 102,170 102,80" fill="none" stroke="#2C3652"></polygon>
            <polygon points="180,80 219,102.5 219,147.5 180,170 141,147.5 141,102.5" fill="none" stroke="#212A42"></polygon>
            <path d="M180 125V35M180 125L258 80M180 125L258 170M180 125V215M180 125L102 170M180 125L102 80" stroke="#212A42"></path>
            <polygon points="${hexPts(winner.id === me.id ? rival2 : winner)}" fill="none" stroke="#FF5436" stroke-width="2" stroke-dasharray="7 4"></polygon>
            <polygon points="${hexPts(me)}" fill="#2FD6B5" fill-opacity="0.22" stroke="#2FD6B5" stroke-width="2.5"></polygon>
            <g fill="#C3CADB" font-family="IBM Plex Mono, monospace" font-size="10" text-anchor="middle">
              <text x="180" y="22">ECONOMY</text><text x="296" y="78">MILITARY</text><text x="288" y="184">INTEL</text>
              <text x="180" y="236">INFLUENCE</text><text x="66" y="184">STABILITY</text><text x="66" y="78">REACH</text>
            </g>
          </svg>
          ${renderDebriefVictorySummary(s)}
          ${renderDebriefChronicle(s)}
          <span class="mono" style="margin-top:auto;font-size:10px;color:#9AA3B8">SEED ${s.seed} · FINAL STATE ${s.hash} · AUTOSAVED</span>
        </aside>
      </main>
    </div>`;
}

function patchDebriefScreen() {
  const s = UI.state, me = s.blocs[s.humanId];
  const ranked = Object.values(s.blocs).sort((a, b) => b.power - a.power);
  const winner = ranked[0], rival2 = ranked[1]?.id === s.humanId ? ranked[2] : ranked[1];
  const totalSteps = Math.max(1, s.straitHistory[0].length), curIdx = Math.min(totalSteps - 1, Math.max(0, UI.debriefTurn - 1));
  const stMap = { o: 'open', e: 'escorted', c: 'contested', b: 'blockaded' };

  STRAITS_DEF.forEach((_, n) => {
    const stKey = stMap[s.straitHistory[n][curIdx] || 'o'], col = STATE_STYLE[stKey].color;
    $('db-lane-' + n).setAttribute('stroke', col);
    const nd = $('db-nd-' + n);
    nd.style.borderColor = col; nd.style.background = (stKey === 'blockaded' || stKey === 'escorted') ? col : '#070A12';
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

  const histYou = s.powerHistory[me.id] || [me.power], histWin = s.powerHistory[winner.id] || [winner.power], histR2 = s.powerHistory[rival2.id] || [rival2.power];
  const allVals = [...histYou, ...histWin, ...histR2], minV = Math.min(30, ...allVals) - 5, maxV = Math.max(115, ...allVals) + 5;
  const cx = (32 + (totalSteps <= 1 ? 0 : (curIdx / (totalSteps - 1)) * 420)).toFixed(1);
  const cy = (200 - (((histYou[curIdx] ?? me.power) - minV) / Math.max(1, maxV - minV)) * 180).toFixed(1);
  $('db-cursor').setAttribute('x1', cx); $('db-cursor').setAttribute('x2', cx);
  $('db-dot').setAttribute('cx', cx); $('db-dot').setAttribute('cy', cy);
  $('lg-you').textContent = `You ${histYou[curIdx] ?? me.power}`;
  $('lg-win').textContent = `${winner.code} ${histWin[curIdx] ?? winner.power}`;
  $('lg-r2').textContent  = `${rival2.code} ${histR2[curIdx] ?? rival2.power}`;
}

function renderTourModal() {
  const ov = $('modal-overlay');
  if (!UI.showTour) { ov.innerHTML = ''; return; }
  ov.innerHTML = `
    <div style="position:fixed;inset:0;z-index:100;background:rgba(7,10,18,0.84);display:flex;align-items:center;justify-content:center;padding:20px">
      <div class="modal-card" style="width:100%;max-width:640px;background:#0C111F;border:1px solid #2FD6B5;padding:28px 32px;display:flex;flex-direction:column;gap:16px">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span class="mono" style="font-size:11px;font-weight:600;color:#2FD6B5;letter-spacing:0.14em">SITUATION ROOM BRIEFING</span>
          <button data-act="close-tour" class="mono" style="font-size:14px;font-weight:600;color:#9AA3B8">CLOSE ×</button>
        </div>
        <h2 style="margin:0;font-size:28px;font-weight:900;font-stretch:114%">Causal Web &amp; Ministries</h2>
        <div style="border-left:6px solid #2FD6B5;background:#151C30;padding:12px 16px;font-size:13px;line-height:1.5">
          <strong>THEATER DECK &amp; CAUSAL GRAPH:</strong> Your opening crises match your home waters. Every strike, pact, or cover-up logs a node in the dependency graph—if a council you attacked early rises into the Top 3 Superpowers, they will trigger a retaliatory reckoning!
        </div>
        <div style="border-left:6px solid #FFB627;background:#151C30;padding:12px 16px;font-size:13px;line-height:1.5;color:#C3CADB">
          <strong>AUTONOMOUS MINISTRIES:</strong> All 4 Ministers act every turn—hedging markets, running drills, cracking ciphers, or lobbying Summits—and brief you on Resolution. Pairings like Vance + Al-Mansoor unlock cross-ministry synergies!
        </div>
        <button data-act="close-tour" class="cta-btn" style="height:48px;background:#2FD6B5;color:#070A12;justify-content:center">RETURN TO TABLE →</button>
      </div>
    </div>`;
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

document.body.addEventListener('click', (e) => {
  const btn = e.target.closest('button'); if (!btn) return;
  const d = btn.dataset;
  if (d.pickBloc !== undefined) { Sound.click(); UI.lobbyIdx = Number(d.pickBloc); if(UI.mode==='HOTSEAT'){const id=BLOCS_DEF[UI.lobbyIdx].id;if(UI.hotseatIds.includes(id)){if(UI.hotseatIds.length>2)UI.hotseatIds=UI.hotseatIds.filter(x=>x!==id);}else if(UI.hotseatIds.length<4)UI.hotseatIds.push(id);} return patchSelectScreen(); }
  if (d.minTab) { Sound.click(); UI.activeMinistryTab = d.minTab; return patchCabinetScreen(); }
  if (d.charId && d.minId) { Sound.click(); UI.cabinetDraft[d.minId] = d.charId; return patchCabinetScreen(); }
  if (d.resTab) { Sound.click(); UI.resTab = d.resTab; return patchResolutionScreen(); }
  if (d.diff) { Sound.click(); UI.difficulty = d.diff; return patchSelectScreen(); }
  if (d.mode) { Sound.click(); UI.mode = d.mode; return patchSelectScreen(); }
  if (d.cableOpt) { Sound.click(); UI.cableOptKey = d.cableOpt; return patchCableScreen(); }
  if (d.defcon) { Sound.click(); UI.defconPreview = Number(d.defcon); return patchTableScreen(); }
  if (d.pickStrait) { Sound.click(); UI.selectedStrait = d.pickStrait; return patchTableScreen(); }
  if (d.pickRival && d.pickRival !== UI.state.humanId) { Sound.click(); UI.selectedRival = d.pickRival; return patchTableScreen(); }
  if (d.orderCard) return toggleOrder(d.orderCard);
  if (d.rmIdx !== undefined) { Sound.click(); UI.pickedOrders.splice(Number(d.rmIdx), 1); return patchTableScreen(); }
  if (d.rp) {
    if (UI.state.redPhoneCd > 0) { Sound.alert(); showToast(`Red Phone on cooldown (${UI.state.redPhoneCd}T)`); return; }
    Sound.click(); UI.redPhonePick = UI.redPhonePick === d.rp ? null : d.rp; return patchTableScreen();
  }
  if (d.stake) { Sound.click(); UI.stake = Number(d.stake); return patchTableScreen(); }
  if (d.intent) { Sound.click(); UI.intent = d.intent; return patchTableScreen(); }
  if (d.tableTab) { Sound.click(); UI.tableTab = d.tableTab; return patchTableScreen(); }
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
    UI.draftTreaty.type = d.p1Ttype;
    const def = TREATY_TYPE_MAP[d.p1Ttype];
    if (def && !def.allowedComp.includes(UI.draftTreaty.compensation)) UI.draftTreaty.compensation = def.defaultComp;
    if (UI.stagedTreaty) UI.stagedTreaty = { ...UI.draftTreaty };
    return patchTableScreen();
  }
  if (d.p1Tcomp !== undefined) { Sound.click(); UI.draftTreaty.compensation = Number(d.p1Tcomp); if (UI.stagedTreaty) UI.stagedTreaty = { ...UI.draftTreaty }; return patchTableScreen(); }
  if (d.p1Tstance) { Sound.click(); UI.draftTreaty.stance = d.p1Tstance; if (UI.stagedTreaty) UI.stagedTreaty = { ...UI.draftTreaty }; return patchTableScreen(); }
  if (d.p2Cvote) { Sound.click(); UI.congressVote = d.p2Cvote; return patchTableScreen(); }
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
  if (d.campaignTurns) {
    Sound.click();
    UI.campaignTurns = Number(d.campaignTurns) || 15;
    return patchSelectScreen();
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
    case 'home': Sound.click(); relay?.disconnect();relay=null;roomHub.reset();clearTimeout(relayToastTimer);relayToastTimer=null;relayToastQueue=[];$('relay-status')?.remove();UI.room=null;UI.matchState=null;UI.state=null;UI.handover=null;UI.matchSubmissions={};UI.lobbyStep='BLOC';MOUNTED_SCREEN='';UI.savedMeta=Storage.load()?.state;render();break;
    case 'toggle-room-hub':if(!roomHub.open&&relay?.ready)relay.sync();roomHub.toggle();break;
    case 'reconnect-room':connectRoom();break;
    case 'new-relay-code':UI.roomCode=newRelayRoomCode();$('relay-room').value=UI.roomCode;showToast('New room code ready. Share the invite to gather your players.');break;
    case 'create-relay-room': {
      const me=UI.room?.players.find(p=>p.playerId===UI.playerId);
      if(me?.cabinet)UI.cabinetDraft={...me.cabinet};
      UI.roomCode=newRelayRoomCode();connectRoom();break;
    }
    case 'resume-relay': {const saved=JSON.parse(localStorage.getItem('chokepoint-last-room')||'null');if(!saved||!/^[A-Z0-9-]{1,40}$/.test(saved.roomCode)||!BLOC_MAP[saved.nationId])throw new Error('No saved relay seat');UI.roomCode=saved.roomCode;UI.lobbyIdx=BLOCS_DEF.findIndex(b=>b.id===saved.nationId);UI.seedInput=String(saved.seed);UI.difficulty=saved.difficulty;UI.cadence=saved.cadence;UI.mode='RELAY';connectRoom();break;}
    case 'start-room': {
      if(UI.relayStarting)break;
      if(!relay?.ready||!UI.room)throw new Error('Reconnect to your room before starting.');
      const readiness=relayReadiness(UI.room,UI.playerId,UI.relayStatus);
      if(!readiness.canStart)throw new Error(readiness.note);
      UI.relayStarting=true;UI.relayError='';showRelayRoom();
      relay.send({type:'START_GAME'}).finally(()=>{UI.relayStarting=false;if(UI.room?.status==='WAITING')showRelayRoom();});
      break;
    }
    case 'accept-handover': {const h=UI.handover;if(!h)break;UI.handover=null;setPlayerView(h.id);if(h.stage==='VOTE')UI.state.phase='SUMMIT';render();break;}
    case 'go-cabinet': {
      if(UI.mode==='RELAY'){UI.displayName=UI.displayName.trim().replace(/\s+/g,' ');if(Array.from(UI.displayName).length<2||Array.from(UI.displayName).length>24||/[\p{Cc}\p{Cf}]/u.test(UI.displayName)){$('relay-name')?.focus();throw new Error('Add your room name first: 2–24 characters.');}try{localStorage.setItem('chokepoint-display-name',UI.displayName);}catch{}}
      Sound.confirm(); UI.lobbyStep = 'CABINET'; render(); break;
    }
    case 'back-bloc': Sound.click(); UI.lobbyStep = 'BLOC'; render(); break;
    case 'rand-cabinet':
      Sound.click();
      MINISTRIES_DEF.forEach(m => { UI.cabinetDraft[m.id] = m.chars[Math.floor(Math.random() * m.chars.length)].id; });
      patchCabinetScreen(); showToast('Randomized Cabinet!'); break;
    case 'mute': Sound.toggle(); if ($('btn-mute')) $('btn-mute').textContent = Sound.isMuted() ? 'SFX OFF' : 'SFX ON'; break;
    case 'open-tour': Sound.click(); UI.showTour = true; renderTourModal(); break;
    case 'close-tour': Sound.click(); UI.showTour = false; renderTourModal(); break;
    case 'rand-seed': Sound.click(); UI.seedInput = String(Math.floor(10000000 + Math.random() * 89999999)); $('input-seed').value = UI.seedInput; showToast('Seed: ' + UI.seedInput); break;
    case 'copy-relay': {const invite=new URL(location.href);invite.search='';invite.searchParams.set('room',UI.roomCode);copyTextSafe(invite.href);showToast('Copied relay room link');break;}
    case 'import': $('file-import-lobby')?.click(); break;
    case 'load-data-json': $('file-data-json')?.click(); break;
    case 'resume': {const saved=Storage.load();if(saved)restoreSave(saved);break;}
    case 'launch': {
      Sound.confirm();
      const chosen = BLOCS_DEF[UI.lobbyIdx];
      const opts = { maxTurns: UI.campaignTurns || 15, scenarioId: UI.scenarioId || 'STANDARD' };
      if(UI.mode==='RELAY'){connectRoom();break;}
      if(UI.mode==='HOTSEAT'){UI.matchState=Engine.createMatch(UI.seedInput,UI.hotseatIds.map(nationId=>({nationId,cabinet:{...UI.cabinetDraft}})),UI.difficulty,'HOTSEAT',opts);UI.matchSubmissions={};setPlayerView(UI.matchState.humanIds[0]);Storage.save(UI.matchState);handover(UI.matchState.humanIds[0],'ORDERS');break;}
      UI.state = Engine.createInitialState(UI.seedInput, chosen.id, UI.difficulty, 'SOLO', { ...UI.cabinetDraft }, opts);
      UI.cableOptKey = 'B'; UI.pickedOrders = ['pact', 'escort']; UI.redPhonePick = null;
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
      patchTableScreen(); break;
    }
    case 'export': Sound.click();if(UI.state.mode==='RELAY'){showToast('Relay progress is stored by the server; rejoin this room to resume');break;}Storage.exportGzip(UI.matchState||UI.state).then(()=>showToast('Save exported')).catch(e=>showToast(e.message));break;
    case 'copy-seed': Sound.confirm(); copyTextSafe(`CHOKEPOINT SEED ${UI.state.seed} (${UI.state.difficulty}) // HASH ${UI.state.hash}`); showToast('Copied Seed Challenge'); break;
    case 'seal-transmit': {
      if(UI.state?.phase!=='TABLE')break;
      const orderCostTotal=UI.pickedOrders.reduce((n,order)=>n+Engine.orderCost(UI.state,UI.state.humanId,order),0);
      const contractCost=UI.stagedContract?(Engine.previewContract(UI.state,UI.state.humanId,UI.stagedContract)?.upfrontCost||0):0;
      const portCost=UI.stagedPortProject?Engine.portUpgradeCost(UI.state,UI.state.humanId,UI.stagedPortProject):0;
      const treatyCost=UI.stagedTreaty?UI.stagedTreaty.compensation:0;
      const congressCost=UI.stagedCongressProposal?(CONGRESS_RESOLUTION_MAP[UI.stagedCongressProposal.type]?.cost||0):0;
      const authCost=UI.stagedAuthorityAction?4:0;
      const megaCost=UI.stagedMegaprojectAction?.kind==='CONTRIBUTE'?UI.stagedMegaprojectAction.amount:0;
      const specCost=UI.stagedSpecialistAction?.kind==='RECRUIT'?(SPECIALIST_MAP[UI.stagedSpecialistAction.specialistId]?.recruitCost||4):0;
      const researchCost=UI.stagedResearchAction?4:0;
      const supplyCost=UI.stagedSupplyAction?.kind==='STOCKPILE'?3:0;
      const shockCost=UI.stagedWorldShockAction?4:0;
      const geoCost=UI.stagedGeoProjectAction?UI.stagedGeoProjectAction.amount:0;
      const covertCost=(UI.stagedCovertAction&&UI.state.mode!=='RELAY')?(COVERT_OP_MAP[UI.stagedCovertAction.opType]?.cost||3):0;
      const totalUpfront=orderCostTotal+contractCost+portCost+treatyCost+congressCost+authCost+megaCost+specCost+researchCost+supplyCost+shockCost+geoCost+covertCost;
      if(totalUpfront>UI.state.blocs[UI.state.humanId].stats.treasury)throw new Error(`Not enough Treasury (${totalUpfront} TR needed for orders and staged deals)`);
      const plan={
        crisisChoice:UI.cableOptKey,orders:[...UI.pickedOrders],straitId:UI.selectedStrait,rivalId:UI.selectedRival,
        ult:UI.ult,stake:UI.stake,intent:UI.intent,redPhone:UI.redPhonePick,purge:Boolean(UI.purgeRequested)
      };
      if(UI.stagedContract)plan.contract={...UI.stagedContract};
      if(UI.stagedPortProject)plan.portProject=UI.stagedPortProject;
      if(UI.stagedTreaty)plan.treatyProposal={...UI.stagedTreaty};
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
        // In Relay mode, covert ops go exclusively through the private server-sealed channel!
        if(UI.stagedCovertAction)relay.send({type:'SUBMIT_COVERT',covertOp:{...UI.stagedCovertAction}});
        relay.send({type:'SUBMIT_TURN',turn:UI.room.currentTurn,phase:'ORDERS',nationId:UI.localNationId,submission:plan});UI.relayLocked=true;syncRelayControls();break;
      }
      if(UI.stagedCovertAction)plan.covertAction={...UI.stagedCovertAction};
      if(UI.state.mode==='HOTSEAT'){localSubmit(plan);break;}
      Sound.confirm();UI.state=Engine.resolveTurn(UI.state,plan);resetPhase1Drafts(UI.state);UI.resTierIdx=0;UI.resTab='BRIEFING';UI.defconPreview=null;UI.redPhonePick=null;Storage.save(UI.state);render();break;
    }
    case 'next-tier': Sound.click(); UI.resTierIdx = (UI.resTierIdx + 1) % 5; patchResolutionScreen(); break;
    case 'continue-res': {
      if(UI.state?.phase!=='RESOLUTION')break;
      if(UI.state.mode==='HOTSEAT') {
        if(getSummitTurns(UI.matchState.maxTurns||15).includes(UI.matchState.turn)){handover(UI.matchState.humanIds[0],'VOTE');break;}
        if(UI.matchState.turn<(UI.matchState.maxTurns||15)){UI.matchState=Engine.beginMatchTurn(UI.matchState);Storage.save(UI.matchState);handover(UI.matchState.humanIds[0],'ORDERS');break;}
      }
      UI.state=Engine.advanceAfterResolution(UI.state);if(UI.state.phase==='DEBRIEF')UI.debriefTurn=UI.state.turn;
      if(UI.state.mode==='SOLO')Storage.save(UI.state);render();break;
    }
    case 'confirm-vote': {
      if(UI.state?.phase!=='SUMMIT')break;
      if(UI.state.mode==='RELAY'){if(UI.relayLocked)break;relay.send({type:'SUBMIT_TURN',turn:UI.room.currentTurn,phase:'VOTE',nationId:UI.localNationId,submission:{vote:UI.summitVote==='ABSTAIN'?'OPEN':UI.summitVote}});UI.relayLocked=true;syncRelayControls();break;}
      if(UI.state.mode==='HOTSEAT'){localSubmit({vote:UI.summitVote==='ABSTAIN'?'OPEN':UI.summitVote},'VOTE');break;}
      UI.state=Engine.confirmSummitVote(UI.state,UI.summitVote);Storage.save(UI.state);render();break;
    }

  }
  }catch(error){showToast(error.message||'Could not complete the action');}
});

$('app').addEventListener('input', (e) => {
  const id = e.target.id;
  if (id === 'input-seed') UI.seedInput = e.target.value;
  else if (id === 'relay-name') UI.displayName=e.target.value;
  else if (id === 'relay-room') UI.roomCode = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g,'').slice(0,40);
  else if (id === 'scrub') { UI.debriefTurn = Number(e.target.value); patchDebriefScreen(); }
});

$('app').addEventListener('change', async (e) => {
  if (e.target.id === 'relay-cadence') UI.cadence = e.target.value;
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
    UI.draftTreaty.partnerId = e.target.value;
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
    patchSelectScreen();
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
      if(applyExternalData(cfg)){repairCabinetDraft();MOUNTED_SCREEN="";render();showToast(`Loaded external JSON (${CRISIS_DECK.length} crises)`);}
    } catch(error) { showToast(error.message||'Invalid chokepoint-data.json'); }
  }
  else if (e.target.id === 'file-import-lobby') {
    const f = e.target.files?.[0]; if (!f) return;
    try { const saved=await Storage.importGzip(f);restoreSave(saved);Storage.save(saved.state);showToast('Loaded save'); }
    catch(error) { showToast(error.message||'Invalid save file'); }
  }
});

window.addEventListener('keydown', (e) => {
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
  const key = !UI.state ? ('LOBBY:' + UI.lobbyStep) : `${UI.state.phase}:${UI.state.turn}`;
  const pair = !UI.state ? (UI.lobbyStep === 'CABINET' ? [mountCabinetShell, patchCabinetScreen] : [mountSelectShell, patchSelectScreen])
             : UI.state.phase === 'CABLE' ? [mountCableShell, patchCableScreen]
             : UI.state.phase === 'TABLE' ? [mountTableShell, patchTableScreen]
             : UI.state.phase === 'RESOLUTION' ? [mountResolutionShell, patchResolutionScreen]
             : UI.state.phase === 'SUMMIT' ? [mountSummitShell, patchSummitScreen]
             : [mountDebriefShell, patchDebriefScreen];
  if (MOUNTED_SCREEN !== key) {
    MOUNTED_SCREEN = key;
    transitionScreen(pair[0], pair[1]);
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
  try{UI.displayName=localStorage.getItem('chokepoint-display-name')||'';}catch{}
  const roomParam=new URLSearchParams(location.search).get('room');if(roomParam&&/^[A-Z0-9-]{1,40}$/.test(roomParam)){UI.roomCode=roomParam;UI.mode='RELAY';}
  try {
    const resp = await fetch('./chokepoint-data.json', { cache: 'no-store',signal:AbortSignal.timeout(3000) });
    if (resp.ok) { const cfg = await resp.json(); if (applyExternalData(cfg)) showToast(`Loaded local chokepoint-data.json (${CRISIS_DECK.length} crises)`); }
  } catch {}
  repairCabinetDraft();
  const sv = Storage.load();
  if (sv && sv.state) UI.savedMeta = { turn: sv.state.turn };
  render();
  try{if(localStorage.getItem('chokepoint-last-room')){const b=document.createElement('button');b.dataset.act='resume-relay';b.textContent='Rejoin last relay room';b.style.cssText='padding:12px;text-decoration:underline;color:#2FD6B5';document.querySelector('aside')?.appendChild(b);}}catch{}
});
