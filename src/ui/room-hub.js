import { colors, crest } from './identity.js';
import { BLOC_MAP } from '../game/data.js';
import { escapeHTML } from './relay-room.js';

export const playerName = player => player?.displayName || `Captain ${player?.nationId || 'Unknown'}`;

export function friendStandings(room, state) {
  if (!state?.blocs) return [];
  const global = Object.values(state.blocs).sort((a, b) => b.power - a.power || a.id.localeCompare(b.id));
  const rows = (room?.players || []).map(player => {
    const bloc = state.blocs[player.nationId], history = state.powerHistory?.[player.nationId] || [];
    if (!bloc) return null;
    return { ...player, name: playerName(player), country: bloc.name, power: bloc.power, delta: history.length > 1 ? bloc.power - history.at(-2) : 0, worldRank: global.filter(b => b.power > bloc.power).length + 1 };
  }).filter(Boolean).sort((a, b) => b.power - a.power || a.nationId.localeCompare(b.nationId));
  return rows.map(row => ({ ...row, rank: rows.filter(other => other.power > row.power).length + 1 }));
}

export function activityNotice(message) {
  const name = message.name || 'A captain', pick = (lines) => lines[Math.abs(message.sequence || 0) % lines.length];
  switch (message.kind) {
    case 'join': return pick([`${name} arrived. Hide the secret maps.`, `${name} has taken a seat. Diplomacy just got personal.`, `${name} joined. Another opinion at the world table.`]);
    case 'retire': return `${name} retired. AI will supply missing orders.`;
    case 'leave': return pick([`${name} left the room. The snacks are mysteriously gone.`, `${name} stepped out. Their country is holding the fort.`, `${name} left. Probably negotiating with the fridge.`]);
    case 'disconnect': return pick([`${name}'s line went quiet. Suspected coffee coup.`, `${name} lost the signal. Their seat is keeping warm.`, `${name} went off the radar. The Wi-Fi has entered negotiations.`]);
    case 'return': return pick([`${name} is back. Cancel the emergency biscuit meeting.`, `${name} returned. Their chair has survived the coup.`]);
    case 'rename': return `${message.text || 'A captain'} is now ${name}. Same country, fresh stationery.`;
    default: return '';
  }
}

export function turnStandingsView(room, state) {
  const rows = friendStandings(room, state); if (!rows.length) return '';
  const leaders = rows.filter(p => p.rank === 1);
  return `<div class="social-turn-heading"><span class="mono">FRIENDS AT THE TABLE</span><strong>${escapeHTML(leaders.map(p => p.name).join(' & '))} ${leaders.length > 1 ? 'share the lead' : 'leads'}</strong></div><div class="social-turn-scores">${rows.map(p => `<div><span class="mono">${p.rank === 1 ? '♛' : '#' + p.rank} ${escapeHTML(p.name)}</span><strong>${Math.round(p.power)} <small class="${p.delta >= 0 ? 'social-up' : 'social-down'}">${p.delta >= 0 ? '+' : ''}${Math.round(p.delta)}</small></strong><span>${escapeHTML(p.country)}</span></div>`).join('')}</div>`;
}

export class RoomHub {
  constructor({ onSend, onRename, onNotice }) {
    Object.assign(this, { onSend, onRename, onNotice }); this.messages = []; this.unread = 0; this.open = false; this.tab = 'chat'; this.status = 'DISCONNECTED';
  }
  mount() {
    if (this.root?.isConnected) return;
    this.root = document.createElement('aside'); this.root.id = 'room-hub'; this.root.className = 'social-hub'; this.root.hidden = true; this.root.setAttribute('aria-label', 'Room chat and players');
    this.root.innerHTML = `<header class="social-hub-header"><div><span class="mono">ROOM HUB</span><strong id="hub-room-code" class="mono"></strong></div><button type="button" data-hub-close aria-label="Close room hub">×</button></header>
      <div class="social-tabs mono" role="tablist" aria-label="Room hub"><button type="button" role="tab" id="hub-tab-chat" aria-controls="hub-chat-panel" data-hub-tab="chat">CHAT <span id="hub-unread"></span></button><button type="button" role="tab" id="hub-tab-players" aria-controls="hub-players-panel" data-hub-tab="players">PLAYERS & STANDINGS</button></div>
      <section id="hub-chat-panel" class="social-chat-panel" role="tabpanel" aria-labelledby="hub-tab-chat"><p class="social-history-note mono"><button type="button" data-mute-chat>Mute chat</button> · <button type="button" data-link-lane>Passage</button> · <button type="button" data-link-vote>Vote</button> · <button type="button" data-link-deal>Treaty</button></p><ol id="hub-messages" class="social-messages" role="log" aria-label="Room messages" aria-live="polite" aria-relevant="additions"></ol><p id="hub-chat-empty" class="social-empty">Break the ice. Or negotiate a very suspicious trade pact.</p><form id="hub-chat-form" class="social-composer"><label for="hub-chat-input" class="mono">MESSAGE YOUR ROOM</label><textarea id="hub-chat-input" maxlength="560" rows="2" placeholder="Diplomacy, threats over biscuits…" aria-describedby="hub-chat-help"></textarea><div><span id="hub-chat-help" class="mono">0 / 280</span><button type="submit" id="hub-send" class="mono">SEND ↗</button></div></form></section>
      <section id="hub-players-panel" class="social-players-panel" role="tabpanel" aria-labelledby="hub-tab-players" hidden><div id="hub-players"></div><form id="hub-name-form" class="social-name-form"><label for="hub-name-input" class="mono">YOUR ROOM NAME</label><div><input id="hub-name-input" minlength="2" maxlength="48" autocomplete="nickname" placeholder="Your name"/><button type="submit" class="mono">SAVE</button></div><p>2–24 characters. Pick a different name from your friends.</p></form><section class="social-standings"><h3 class="mono">FRIEND STANDINGS</h3><p id="hub-standing-note"></p><ol id="hub-standings"></ol></section></section>
      <p id="hub-error" class="social-error" role="alert" hidden></p>`;
    document.body.appendChild(this.root);
    this.root.addEventListener('click',event=>{
      const mute=event.target.closest('[data-mute-chat]');
      if(mute){
        this.muted=!this.muted;mute.textContent=this.muted?'Unmute chat':'Mute chat';
        this.root.classList.toggle('muted',this.muted);
      }
      if(event.target.closest('[data-hide-chat]'))event.target.closest('li').hidden=true;
      if(event.target.closest('[data-link-vote],[data-link-deal]')){
        const vote=event.target.closest('[data-link-vote]');
        const record=vote?this.state?.publicVotes?.at(-1):this.state?.passageHistory?.filter(e=>e.result.startsWith('Accepted')).at(-1);
        if(!record){this.setError('No published record yet.');return;}
        const field=this.root.querySelector('#hub-chat-input');
        field.value+=vote?` [Vote T${record.turn}] `:` [Treaty ${record.id}] `;
        field.focus();this.patchComposer();
      }
      if(event.target.closest('[data-link-lane]')&&this.context){
        const field=this.root.querySelector('#hub-chat-input');
        field.value+=` [T${this.context.turn} · ${this.context.lane}] `;
        field.focus();this.patchComposer();
      }
      const ref=event.target.closest('[data-chat-ref]');
      if(ref)this.openRecord?.(ref.dataset.chatRef);
      const link=event.target.closest('[data-chat-route]');
      if(link)this.openRoute?.(link.dataset.chatRoute,Number(link.dataset.turn));
    });
    this.root.addEventListener('click', event => { if (event.target.closest('[data-hub-close]')) this.toggle(false); const tab = event.target.closest('[data-hub-tab]'); if (tab) this.selectTab(tab.dataset.hubTab); });
    this.root.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); this.toggle(false); }
      if (event.target.closest('[role="tab"]') && ['ArrowLeft', 'ArrowRight'].includes(event.key)) { event.preventDefault(); this.selectTab(this.tab === 'chat' ? 'players' : 'chat'); this.root.querySelector(`#hub-tab-${this.tab}`).focus(); }
      if (event.target.id === 'hub-chat-input' && event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); this.root.querySelector('#hub-chat-form').requestSubmit(); }
    });
    this.root.querySelector('#hub-chat-input').addEventListener('input', () => this.patchComposer());
    this.root.querySelector('#hub-name-input').addEventListener('input', () => this.nameDirty = true);
    this.root.querySelector('#hub-chat-form').addEventListener('submit', event => { event.preventDefault(); this.sendMessage(); });
    this.root.querySelector('#hub-name-form').addEventListener('submit', async event => {
      event.preventDefault(); if (this.renaming || this.status !== 'CONNECTED') return;
      const input = this.root.querySelector('#hub-name-input'), button = event.target.querySelector('button');
      this.renaming = true; button.disabled = true; this.setError('');
      try { if (await this.onRename(input.value.trim())) this.nameDirty = false; else this.setError('Name was not changed. Check the room notice and try again.'); } catch (error) { this.setError(error.message); } finally { this.renaming = false; button.disabled = false; }
    });
    this.selectTab(this.tab, false);
  }
  reset() {
    this.context=null;this.muted=false;this.root?.remove(); this.root = null; this.room = null; this.messages = []; this.unread = 0; this.open = false; this.pending = null; this.sending = false; this.nameDirty = false; this.lastPlayers = ''; this.lastStandings = ''; this.refreshTriggers();
  }
  setRoom(room, playerId, state) {
    if (this.room && room.roomId !== this.room.roomId) this.reset();
    this.mount(); this.room = room; this.playerId = playerId; this.state = state;
    this.root.querySelector('#hub-room-code').textContent = room.roomId;
    const players = room.players.map(p => `<li style="${colors(p.nationId)}">${crest(p.nationId)}<div><strong>${escapeHTML(playerName(p))}${p.playerId === playerId ? ' <small>YOU</small>' : ''}${p.playerId === room.hostId ? ' <small>HOST</small>' : ''}</strong><span>${escapeHTML(BLOC_MAP[p.nationId]?.name || p.nationId)}</span></div><span class="social-member-state mono" data-online="${!!p.connected}">${!p.connected ? 'OFFLINE' : room.status === 'WAITING' ? 'CONNECTED' : room.status === 'COMPLETE' ? 'FINISHED' : p.submitted ? 'LOCKED' : 'PLANNING'}</span></li>`).join('');
    if (players !== this.lastPlayers) { this.root.querySelector('#hub-players').innerHTML = `<ul class="social-members">${players}</ul>`; this.lastPlayers = players; }
    const me = room.players.find(p => p.playerId === playerId), nameInput = this.root.querySelector('#hub-name-input');
    if (!this.nameDirty && document.activeElement !== nameInput) nameInput.value = playerName(me);
    const rows = friendStandings(room, state);
    const standings = rows.map(p => `<li><span class="mono social-rank">${p.rank === 1 ? '♛' : '#' + p.rank}</span><div><strong>${escapeHTML(p.name)}</strong><span>${escapeHTML(p.country)} · #${p.worldRank} overall</span></div><div class="social-power"><strong>${Math.round(p.power)}</strong><span class="${p.delta >= 0 ? 'social-up' : 'social-down'}">${p.delta >= 0 ? '+' : ''}${Math.round(p.delta)}</span></div></li>`).join('');
    if (standings !== this.lastStandings) { this.root.querySelector('#hub-standings').innerHTML = standings; this.lastStandings = standings; }
    this.root.querySelector('#hub-standing-note').textContent = rows.length ? `${state.lastResolution ? 'After turn ' + state.lastResolution.turn : 'Opening power'} · Ranked by national power. Ties share a place.` : 'Standings appear when the match begins.';
    this.refreshTriggers();
  }
  setStatus(status) { const recovered = this.status !== 'CONNECTED' && status === 'CONNECTED'; this.status = status; if (recovered) this.setError(''); if (this.root) this.patchComposer(); }
  setError(message) { if (!this.root) return; const box = this.root.querySelector('#hub-error'); box.textContent = message; box.hidden = !message; }
  addMessages(incoming, { initial = false } = {}) {
    this.mount(); const old = new Set(this.messages.map(m => m.sequence)), fresh = incoming.filter(m => !old.has(m.sequence)).sort((a, b) => a.sequence - b.sequence);
    if (!fresh.length) return;
    const list = this.root.querySelector('#hub-messages'), atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    this.messages = [...this.messages, ...fresh].sort((a, b) => a.sequence - b.sequence).slice(-60);
    const retained = new Set(this.messages.map(m => String(m.sequence)));
    for (const child of [...list.children]) if (!retained.has(child.dataset.sequence)) child.remove();
    for (const message of fresh) {
      if (!retained.has(String(message.sequence))) continue;
      const item = document.createElement('li'); item.dataset.sequence = message.sequence;
      const time = new Date(message.sentAt), clock = Number.isNaN(time.valueOf()) ? '' : time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (message.kind === 'chat') {
        item.className = 'social-message'; item.dataset.own = message.playerId === this.playerId;
        item.innerHTML = `<div><strong>${escapeHTML(message.name)}</strong><span class="mono">${escapeHTML(BLOC_MAP[message.nationId]?.code || message.nationId)}</span><time>${escapeHTML(clock)}</time></div><p>${escapeHTML(message.text)}</p>`;
        const ref=message.text.match(/\[(?:Vote (T\d{1,2})|Treaty (OF\d{1,6}))\]/);
        if(ref)item.insertAdjacentHTML('beforeend',`<button data-chat-ref="${ref[1]||ref[2]}">View public record ↗</button>`);
        const link=message.text.match(/\[T(\d{1,2}) · (malacca|panama|hormuz|natl|suez|taiwan)\]/);
        if(link)item.insertAdjacentHTML('beforeend',`<button data-chat-route="${link[2]}" data-turn="${link[1]}">Inspect passage ↗</button>`);
        item.insertAdjacentHTML('beforeend',`<button data-hide-chat>Hide locally</button> <button data-act="flag-chat" data-seq="${Number(message.sequence)}">Report</button>`);
        if (!this.muted && !initial && message.playerId !== this.playerId && (!this.open || this.tab !== 'chat')) this.unread++;
      } else {
        item.className = 'social-system-message'; item.textContent = activityNotice(message);
        if (!initial && message.playerId !== this.playerId) this.onNotice(activityNotice(message));
      }
      list.appendChild(item);
      if (this.pending?.id === message.id) { const input = this.root.querySelector('#hub-chat-input'); if (input.value.trim() === this.pending.text) input.value = ''; this.pending = null; }
    }
    this.root.querySelector('#hub-chat-empty').hidden = this.messages.length > 0;
    if (atBottom || initial) list.scrollTop = list.scrollHeight;
    this.patchComposer(); this.refreshTriggers();
  }
  async sendMessage() {
    if (this.sending || this.status !== 'CONNECTED') return;
    const input = this.root.querySelector('#hub-chat-input'), text = input.value.trim();
    if (!text) return;
    if (Array.from(text).length > 280) { this.setError('Keep it to 280 characters, ambassador.'); return; }
    const pending = this.pending?.text === text ? this.pending : { id: crypto.randomUUID(), text }; this.pending = pending;
    this.sending = true; this.setError(''); this.patchComposer();
    try {
      if (await this.onSend(text, pending.id)) { if (input.value.trim() === text) input.value = ''; if (this.pending?.id === pending.id) this.pending = null; }
      else this.setError('Message not confirmed. Your draft is saved; reconnect before trying again.');
    } catch (error) { this.setError(error.message); } finally { this.sending = false; this.patchComposer(); if (this.open && this.tab === 'chat' && (document.activeElement === document.body || document.activeElement?.id === 'hub-send')) input.focus(); }
  }
  patchComposer() {
    if (!this.root?.isConnected) return;
    const input = this.root.querySelector('#hub-chat-input'), length = Array.from(input.value.trim()).length;
    this.root.querySelector('#hub-chat-help').textContent = `${length} / 280${this.status === 'CONNECTED' ? '' : ' · RECONNECTING'}`;
    const send = this.root.querySelector('#hub-send'); send.disabled = this.sending || this.status !== 'CONNECTED' || !length || length > 280; send.textContent = this.sending ? 'SENDING…' : 'SEND ↗';
    this.root.querySelector('#hub-name-form button').disabled = this.renaming || this.status !== 'CONNECTED';
  }
  selectTab(tab, focus = true) {
    this.tab = tab;
    for (const name of ['chat', 'players']) { const selected = name === tab; const button = this.root.querySelector(`#hub-tab-${name}`); button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1; this.root.querySelector(`#hub-${name}-panel`).hidden = !selected; }
    if (tab === 'chat' && this.open) { this.unread = 0; if (focus) this.root.querySelector('#hub-chat-input').focus(); }
    this.refreshTriggers();
  }
  toggle(open = !this.open) {
    if (!this.room) return;
    this.mount(); this.open = open; this.root.hidden = !open;
    if (open) { this.selectTab(this.tab); if (this.tab === 'chat') { this.unread = 0; const list = this.root.querySelector('#hub-messages'); list.scrollTop = list.scrollHeight; } else this.root.querySelector('#hub-tab-players').focus(); }
    else document.querySelector('[data-act="toggle-room-hub"]')?.focus();
    this.refreshTriggers();
  }
  refreshTriggers() {
    document.querySelectorAll('[data-hub-unread]').forEach(badge => { badge.textContent = String(this.unread); badge.hidden = !this.unread; });
    document.querySelectorAll('[data-act="toggle-room-hub"]').forEach(button => button.setAttribute('aria-expanded', String(this.open)));
    const count = this.root?.querySelector('#hub-unread'); if (count) count.textContent = this.unread ? `(${this.unread})` : '';
  }
}
