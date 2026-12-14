import { colors, crest } from './identity.js';
import { SCENARIO_MAP, BLOC_MAP, MINISTRIES_DEF, MINISTER_MAP, MAP_SVG_URI } from '../game/data.js';

export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const connectionLabel = status => status === 'CONNECTED' ? 'CONNECTED' : status === 'CONNECTING' ? 'CONNECTING' : 'DISCONNECTED';
export const cadenceLabel = value => ({ MANUAL: 'No timer', '2M': '2 minutes / turn', '1H': '1 hour / turn', '24H': '24 hours / turn' }[value] || value);

// Anchor the remaining duration to the server clock. A player's system
// clock and time zone only affect the presentation of the local cutoff.
export function relayDeadline(room, receivedAt=performance.now()) {
  if(room.status!=='ACTIVE'||!room.turnDeadlineMs)return null;
  const duration=room.turnDeadlineMs-(room.serverNowMs??Date.now());
  const endsAt=receivedAt+Math.max(0,duration);
  const local=new Date(room.turnDeadlineMs).toLocaleString(undefined,{weekday:'short',hour:'2-digit',minute:'2-digit'});
  return {endsAt,local};
}

export function countdownLabel(milliseconds) {
  const seconds=Math.ceil(Math.max(0,milliseconds)/1000);
  const parts=[Math.floor(seconds/60)%60,seconds%60];
  if(seconds>=3600)parts.unshift(Math.floor(seconds/3600));
  return parts.map(n=>String(n).padStart(2,'0')).join(':');
}

export function relayReadiness(room, playerId, status) {
  const isHost = room.hostId === playerId;
  const host = room.players.find(p => p.playerId === room.hostId);
  const hostName = host?.displayName || BLOC_MAP[host?.nationId]?.name || 'the host';
  const connected = room.players.filter(p => p.connected).length;
  if (status !== 'CONNECTED') return { isHost, canStart: false, title: 'Connection interrupted', note: 'Reconnect to the room before the match can begin.' };
  if(room.reservations?.length)return {isHost,canStart:false,title:'Choosing cabinets',note:room.reservations.map(id=>BLOC_MAP[id]?.name).join(' · ')+' reserved for up to 90 seconds.'};
  const waiting = room.players.filter(p => !p.ready);
  if (room.requireReady && waiting.length && connected === room.players.length && room.players.length >= 2) {
    const names = waiting.map(p => p.displayName || BLOC_MAP[p.nationId]?.name).join(', ');
    return { isHost, canStart: false, title: 'Ready check', note: `Waiting for ${names} to mark ready.` };
  }
  if (!isHost) return { isHost, canStart: false, title: 'Waiting for the host', note: `${hostName} starts the match.${host?.connected ? ' You are connected.' : ' The host is currently offline.'}` };
  if (room.players.length < 2) return { isHost, canStart: false, title: 'Invite another player', note: 'At least two players must join before you can start. Share your room’s invite link.' };
  if (connected < room.players.length) return { isHost, canStart: false, title: 'Waiting for players to reconnect', note: `${room.players.length - connected} ${room.players.length - connected === 1 ? 'player is' : 'players are'} offline. Every joined player must be connected to start.` };
  return { isHost, canStart: room.status === 'WAITING', title: 'All capitals connected', note: 'Ready when you are. Starting locks the roster for this match.' };
}

function header(status, label = 'MULTIPLAYER · ONLINE ROOM', social = false) {
  return `<header class="relay-header">
    <button data-act="home" class="relay-brand" aria-label="Chokepoint home">CHOKEPOINT</button>
    <span class="relay-step mono">${label}</span>
    <div class="relay-header-actions">
      ${social ? '<button data-act="toggle-room-hub" class="social-trigger mono" aria-controls="room-hub" aria-expanded="false">CHAT & PLAYERS <span data-hub-unread hidden></span></button>' : ''}
      <span class="relay-connection mono" data-connection="${connectionLabel(status)}" role="status"><i aria-hidden="true"></i><span id="room-connection">${connectionLabel(status)}</span></span>
      <button data-act="home" class="relay-leave mono">LEAVE ROOM <span aria-hidden="true">↗</span></button>
    </div>
  </header>`;
}

function mapBackdrop() {
  return `<div class="relay-world" aria-hidden="true"><img src="${MAP_SVG_URI}" alt=""/><span></span></div>`;
}

function seatCard(player, index, room, playerId) {
  const reserved=room.reservations?.[index-room.players.length];
  if (!player&&reserved)return `<li class="relay-seat"><strong>${escapeHTML(BLOC_MAP[reserved].name)}</strong><p>Choosing a cabinet · reserved</p></li>`;
  if (!player) return `<li class="relay-seat relay-seat-empty">
    <div class="relay-seat-top mono"><span>CAPITAL 0${index + 1}</span><span class="relay-empty-mark" aria-hidden="true">+</span></div>
    <div class="relay-empty-copy"><h3>Open seat</h3><p>Share the room link to invite a player.</p></div>
    <span class="relay-seat-status mono">AWAITING A PLAYER</span>
  </li>`;
  const bloc = BLOC_MAP[player.nationId];
  return `<li style="${colors(player.nationId)}" class="relay-seat ${player.playerId === playerId ? 'relay-seat-you' : ''}">
    <div class="relay-seat-top mono"><span>CAPITAL 0${index + 1}</span><div class="relay-seat-tags">${player.playerId === room.hostId ? '<span>HOST</span>' : ''}${player.playerId === playerId ? '<span class="relay-you-tag">YOU</span>' : ''}</div></div>
    <div class="relay-seat-identity">${crest(player.nationId)}<div><span class="relay-seat-home mono">${escapeHTML(bloc?.home || 'HOME WATERS')}</span><h3>${escapeHTML(player.displayName || 'Captain ' + player.nationId)}</h3><p class="relay-player-country">${escapeHTML(bloc?.name || player.nationId)}</p></div></div>
    <div class="relay-seat-bottom"><span class="relay-seat-status mono" data-online="${!!player.connected}"><i aria-hidden="true"></i>${!player.connected ? 'RECONNECTING' : !room.requireReady ? 'CONNECTED' : player.ready ? 'READY' : 'DECIDING'}</span><span class="relay-passive">${escapeHTML(bloc?.passive || '')}</span></div>
  </li>`;
}

function cabinetCard(nationId, cabinet) {
  const bloc = BLOC_MAP[nationId];
  return `<section class="relay-cabinet" aria-labelledby="relay-cabinet-heading">
    <h2 id="relay-cabinet-heading" class="relay-label mono">YOUR DELEGATION</h2>
    <div class="relay-your-nation" style="${colors(nationId)}">${crest(nationId)}<strong>${escapeHTML(bloc?.name || nationId)}</strong></div>
    <ul>${MINISTRIES_DEF.map(m => `<li style="--ministry-color:${m.color}"><span class="mono">${escapeHTML(m.id.toUpperCase())}</span><span>${escapeHTML(MINISTER_MAP[cabinet?.[m.id]]?.name || 'Appointed')}</span></li>`).join('')}</ul>
  </section>`;
}

export function inviteLink(roomId, page = globalThis.location?.href) {
  const path = '?room=' + encodeURIComponent(roomId);
  return page ? new URL(path, page).href : path;
}

export function relayRoomView(room, { playerId, status, starting = false, error = '' }) {
  const readiness = relayReadiness(room, playerId, status);
  const me = room.players.find(p => p.playerId === playerId);
  const online = room.players.filter(p => p.connected).length;
  return `<div class="relay-page">
    ${header(status, undefined, true)}
    <div class="relay-layout">
      <main class="relay-main">
        <div class="relay-hero">${mapBackdrop()}
          <p class="relay-eyebrow mono">MULTIPLAYER · ROOM LOBBY</p>
          <h1>World <span>table</span></h1>
          <p class="relay-intro">${escapeHTML(SCENARIO_MAP[room.scenarioId]?.name || SCENARIO_MAP.STANDARD.name)} · ${escapeHTML(room.maxTurns || 15)} turns</p>
        </div>
        <section class="relay-share" aria-labelledby="invite-title">
          <div class="relay-share-heading">
            <label id="invite-title" for="room-invite" class="relay-label mono">INVITE PLAYERS</label>
            <span class="mono">ROOM CODE · <strong>${escapeHTML(room.roomId)}</strong></span>
          </div>
          <div class="relay-share-controls">
            <input id="room-invite" class="mono" readonly value="${escapeHTML(inviteLink(room.roomId))}" aria-describedby="invite-feedback">
            <button data-act="copy-relay" class="relay-copy mono">COPY INVITE LINK <span aria-hidden="true">↗</span></button>
          </div>
          <p id="invite-feedback" role="status">Share this link with friends to join your table.</p>
        </section>
        <section class="relay-roster" aria-labelledby="relay-roster-heading">
          <div class="relay-section-heading"><h2 id="relay-roster-heading" class="relay-label mono">THE WORLD TABLE <span>${room.players.length} / 4</span></h2><span class="mono">${online} ${online === 1 ? 'CAPITAL' : 'CAPITALS'} CONNECTED</span></div>
          <ol class="relay-seats">${Array.from({ length: 4 }, (_, i) => seatCard(room.players[i], i, room, playerId)).join('')}</ol>
          <p class="relay-roster-note"><span aria-hidden="true">↳</span> 2–4 players at the table. AI controls the remaining nations.</p>
        </section>
        <div class="relay-rules-strip mono"><span>${escapeHTML(room.maxTurns || 15)} TURNS</span><span>6 STRAITS</span><span>12 CAPITALS</span><span>${escapeHTML(SCENARIO_MAP[room.scenarioId]?.name || SCENARIO_MAP.STANDARD.name)}</span></div>
      </main>
      <aside class="relay-briefing" aria-label="Room briefing">
        <section class="relay-launch" aria-label="Match readiness">
          ${room.change?`<p role="status">Settings changed · ${escapeHTML(room.change)}. Confirm readiness again.</p>`:''}
          ${room.simulation===2&&readiness.isHost?'<button class="relay-copy mono" data-act="edit-match">Change timer or difficulty</button>':''}
          <div class="relay-readiness" data-ready="${readiness.canStart}" role="status"><span class="relay-readiness-icon" aria-hidden="true">${readiness.canStart ? '✓' : '○'}</span><div><strong>${escapeHTML(readiness.title)}</strong><p id="relay-readiness-note">${escapeHTML(readiness.note)}</p></div></div>
          ${room.requireReady?`<p>${room.simulation===2?'Simulation v2 · ':''}${room.cadence==='MANUAL'?'Untimed':`Missed orders and ballots use AI choices. ${room.simulation===2?'An unattended phase pauses the clock. Any active player may resume with a full clock.':''} ${room.pauseOnMiss?'Two consecutive misses also pause play.':''}`} ${room.expiresAt>0?'Inactive rooms expire '+escapeHTML(new Date(room.expiresAt).toLocaleString())+'.':''}</p>
          ${room.players.filter(p=>p.playerId!==playerId).map(p=>readiness.isHost&&(p.connected||room.serverNowMs-p.offlineAt>=60000)?`<button class="relay-copy mono" data-act="manage-seat" data-nation="${p.nationId}" data-command="${p.connected?'TRANSFER_HOST':'RELEASE_SEAT'}">${p.connected?'Pass host to':'Release offline seat of'} ${escapeHTML(p.displayName)}</button>`:'').join('')}
          ${!room.players.find(p=>p.playerId===room.hostId)?.connected?'<p>After 60 seconds the longest connected ready player takes over. The new host can release absent seats.</p>':''}`:''}
          <p id="relay-error" class="relay-error" role="alert" ${error ? '' : 'hidden'}>${escapeHTML(error)}</p>
          ${status === 'DISCONNECTED' ? '<button data-act="reconnect-room" class="relay-copy mono">RECONNECT TO ROOM <span aria-hidden="true">↻</span></button>' : ''}
          ${room.requireReady && me ? `<button data-act="toggle-ready" aria-pressed="${!!me.ready}" class="relay-copy mono" ${status !== 'CONNECTED' || starting ? 'disabled' : ''}>${me.ready ? '✓ READY · UNDO' : 'MARK READY'}</button>` : ''}
          <button data-act="start-room" class="cta-btn relay-start" aria-describedby="relay-readiness-note relay-start-note" ${!readiness.canStart || starting ? 'disabled' : ''} ${starting ? 'aria-busy="true"' : ''}><span>${starting ? 'STARTING MATCH…' : readiness.isHost ? 'START MATCH' : 'WAITING FOR HOST'}</span><span aria-hidden="true">→</span></button>
          <p id="relay-start-note" class="relay-start-note mono">${readiness.isHost ? 'YOU ARE THE HOST · YOU START THE MATCH' : 'ONLY THE HOST CAN START THE MATCH'}</p>
          ${!readiness.isHost && !room.players.find(p => p.playerId === room.hostId)?.connected ? '<button data-act="create-relay-room" class="relay-host-new mono">HOST A NEW ROOM <span aria-hidden="true">↗</span></button>' : ''}
        </section>
        <dl class="relay-settings"><div><dt>${escapeHTML(room.packLabel||'RULES')}</dt><dd>${escapeHTML(room.rulesHash||'Legacy')}</dd></div><div><dt>TURN TIMER</dt><dd>${escapeHTML(cadenceLabel(room.cadence))}</dd></div><div><dt>OPPOSITION</dt><dd>${escapeHTML(room.difficulty)}</dd></div><div><dt>WORLD SEED</dt><dd class="mono">${escapeHTML(room.seed)}</dd></div></dl>
        ${cabinetCard(me?.nationId, me?.cabinet)}
      </aside>
    </div>
  </div>`;
}

export function relayConnectionView({ roomId, nationId, cabinet, status, recovery = false, error = '' }) {
  return `<div class="relay-page relay-connection-page">${header(status)}
    <div class="relay-layout"><main class="relay-main">
      <div class="relay-hero">${mapBackdrop()}<p class="relay-eyebrow mono">${recovery ? 'YOUR PLACE AT THE TABLE IS SAVED.' : 'ESTABLISHING CONTACT.'}</p><h1>${recovery ? 'Restore your<br><span>seat.</span>' : 'Opening the<br><span>channel.</span>'}</h1><p class="relay-intro">${recovery ? 'Reconnect to recover the match and your completed turns.' : 'Bringing your delegation into the room.<br>Your cabinet is ready to take the world stage.'}</p></div>
      <section class="relay-link-panel" aria-label="Connection status"><span class="relay-link-symbol" aria-hidden="true">${recovery ? '↻' : '↗'}</span><div><h2>${recovery ? 'Reconnect to your room' : 'Connecting to your room'}</h2><p>${recovery ? 'Your completed turns will be restored when you reconnect.' : 'Signing you in and reserving your chosen capital.'}</p><p id="relay-error" class="relay-error" role="alert" ${error ? '' : 'hidden'}>${escapeHTML(error)}</p></div></section>
      <div class="relay-connection-actions">${recovery ? '<button data-act="reconnect-room" class="cta-btn relay-start"><span>RECONNECT TO ROOM</span><span aria-hidden="true">→</span></button>' : '<button id="relay-retry" data-act="reconnect-room" class="relay-copy mono" hidden>TRY AGAIN <span aria-hidden="true">↻</span></button>'}${recovery?'':'<button data-act="room-setup" id="relay-edit" class="relay-back mono" hidden>EDIT ROOM SETUP</button>'}<button data-act="home" class="relay-back mono">← RETURN TO LOBBY</button></div>
    </main><aside class="relay-briefing" aria-label="Your delegation"><section class="relay-invite"><h2 class="relay-label mono">DESTINATION</h2><p class="relay-room-code mono">${escapeHTML(roomId)}</p><p>Your seat stays tied to this browser. You can rejoin from the lobby after a reload.</p></section>${cabinetCard(nationId, cabinet)}<div class="relay-briefing-foot mono">2–4 PLAYERS · 6 STRAITS · 12 CAPITALS</div></aside></div>
  </div>`;
}
