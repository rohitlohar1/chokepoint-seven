import {ledger} from './briefing.js';
import {icon} from './strategy-desk.js';
import {
  BLOCS_DEF, BLOC_MAP, STRAIT_MAP, PORTS_DEF, PORT_MAP,
  CARGOS_DEF, CARGO_MAP, COVERAGE_DEF, COVERAGE_MAP,
  PORT_UPGRADES_DEF, PORT_UPGRADE_MAP, TREATY_TYPES_DEF, TREATY_TYPE_MAP,
  VICTORY_MIN_TURN, VICTORY_HOLD_TURNS, VICTORY_TRACKS_DEF, getVictoryMinTurn,
  DOCTRINE_MAP, DOCTRINE_BRANCH_MAP, CONGRESS_RESOLUTION_MAP,
  INDEPENDENT_PORT_MAP, MEGAPROJECT_MAP, SPECIALIST_MAP,
  TECH_MAP, COMMODITY_MAP, TASKFORCE_MISSION_MAP, GEO_PROJECT_MAP, COVERT_OP_MAP,
  SECONDARY_OBJECTIVE_MAP, TEAL, RED, BLUE, AMBER, VIOLET
} from '../game/data.js';
import { Engine } from '../game/engine.js';
import { escapeHTML } from './relay-room.js';

const signed = (n) => (n > 0 ? '+' + n : String(n));

function curvedArcPath(xy1, xy2, lift = 42) {
  const [x1, y1] = xy1, [x2, y2] = xy2;
  const mx = (x1 + x2) / 2;
  const my = Math.min(y1, y2) - lift;
  return `M${x1},${y1} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2},${y2}`;
}

export function renderContractSvgArcs(state, draftContract = null, showContracts = true) {
  if (!showContracts) return '';
  const meId = state.humanId;
  const myContracts = (state.contracts || []).filter(c => c.ownerId === meId);
  const parts = myContracts.map((c, idx) => {
    const p1 = PORT_MAP[c.originId], p2 = PORT_MAP[c.destId];
    if (!p1 || !p2) return '';
    const col = c.coverage === 'ESCORTED' ? BLUE : c.coverage === 'INSURED' ? TEAL : AMBER;
    const dash = c.coverage === 'UNINSURED' ? '4 5' : 'none';
    return `<path d="${curvedArcPath(p1.xy, p2.xy, 30 + idx * 14)}" fill="none" stroke="${col}" stroke-width="2.2" stroke-opacity="0.82" stroke-dasharray="${dash}"></path>`;
  });
  if (draftContract && PORT_MAP[draftContract.originId] && PORT_MAP[draftContract.destId] && draftContract.originId !== draftContract.destId) {
    const p1 = PORT_MAP[draftContract.originId], p2 = PORT_MAP[draftContract.destId];
    parts.push(`<path d="${curvedArcPath(p1.xy, p2.xy, 54)}" fill="none" stroke="#F2EFE6" stroke-width="2.4" stroke-dasharray="6 5" stroke-opacity="0.9" style="animation:aimBeam 1.2s linear infinite"></path>`);
  }
  return parts.join('');
}

const PORT_PIN_OFFSET = {
  BAL: 'translate(-115%, -130%)',
  ROT: 'translate(-112%, -135%)',
  PSA: 'translate(-124%, 24%)',
  FUJ: 'translate(18%, -155%)',
  SIN: 'translate(-122%, -130%)',
  KAO: 'translate(18%, 35%)'
};

export function renderPortMapPins(state, showPorts = true) {
  if (!showPorts) return '';
  const me = state.blocs[state.humanId];
  return PORTS_DEF.map(p => {
    const leftPct = ((p.xy[0] / 1200) * 100).toFixed(2);
    const topPct = ((p.xy[1] / 578) * 100).toFixed(2);
    const shift = PORT_PIN_OFFSET[p.id] || 'translate(-50%, -130%)';
    const isHome = p.id === me.homePortId;
    const myPort = isHome ? state.ports?.[state.humanId] : null;
    const badges = [];
    if (myPort) {
      for (const uid of myPort.upgrades || []) {
        badges.push(`<span class="p1-port-badge">${PORT_UPGRADE_MAP[uid].short}</span>`);
      }
      if (myPort.project) {
        const u = PORT_UPGRADE_MAP[myPort.project.upgradeId];
        const done = myPort.project.totalTurns - myPort.project.turnsLeft;
        badges.push(`<span class="p1-port-badge" style="color:${TEAL}">${u.short} ${done}/${myPort.project.totalTurns}</span>`);
      }
    } else {
      const anyUpgrades = Object.values(state.ports || {}).filter(pt => pt.portId === p.id).reduce((n, pt) => n + (pt.upgrades?.length || 0), 0);
      if (anyUpgrades > 0) badges.push(`<span class="p1-port-badge">${anyUpgrades}★</span>`);
    }
    const routeCount = (state.contracts || []).filter(c => c.ownerId === state.humanId && (c.originId === p.id || c.destId === p.id)).length;
    return `
      <button data-pick-port="${p.id}" data-home="${isHome}" class="p1-port-pin" title="${escapeHTML(p.name)} (${escapeHTML(p.region)})" style="left:${leftPct}%;top:${topPct}%;transform:${shift}">
        <span class="p1-port-dot" aria-hidden="true"></span>
        <span>${p.id}</span>
        ${routeCount > 0 ? `<span class="p1-port-badge" style="color:${TEAL}">${routeCount}R</span>` : ''}
        ${badges.join('')}
      </button>`;
  }).join('');
}

export function renderContractsPane(state, draft, stagedContract) {
  const meId = state.humanId;
  const me = state.blocs[meId];
  const own = (state.contracts || []).filter(c => c.ownerId === meId);
  const maxSlots = Engine.maxContractsFor(state, meId);
  const concNow = Engine.getConcentration(state, meId);
  const pv = Engine.previewContract(state, meId, draft);
  const canStage = own.length < maxSlots && pv && me.stats.treasury >= pv.upfrontCost;

  const activeList = own.length ? own.map(c => {
    const cargo = CARGO_MAP[c.cargoId];
    const cov = COVERAGE_MAP[c.coverage];
    const lanePills = c.lanes.map(sid => {
      const st = state.straits[sid];
      const cls = st.status === 'blockaded' ? 'danger' : st.status === 'contested' ? 'warn' : st.status === 'escorted' ? 'blue' : 'ok';
      return `<span class="p1-chip ${cls}">${STRAIT_MAP[sid].title} · ${st.status}</span>`;
    }).join('');
    const livePv = Engine.previewContract(state, meId, c);
    return `
      <div class="p1-contract-row" style="border-left-color:${cargo.color}">
        <div class="p1-contract-top">
          <span>${c.originId} → ${c.destId} · ${cargo.name}</span>
          <span class="mono" style="color:${livePv.netCurrent >= 0 ? TEAL : RED}">${signed(livePv.netCurrent)} TR/T · ${c.turnsLeft}T left</span>
        </div>
        <div class="p1-contract-sub mono">
          <span class="p1-chip ${c.coverage === 'INSURED' ? 'ok' : c.coverage === 'ESCORTED' ? 'blue' : 'warn'}">${cov.name}</span>
          ${lanePills}
        </div>
      </div>`;
  }).join('') : `<div class="p1-meta-note">No active shipping contracts yet. Stage a new contract to start earning trade income.</div>`;

  const concHtml = concNow.totalContracts === 0
    ? `<div class="p1-conc-bar">No chokepoint dependency yet. Diversifying routes across different straits avoids single-lane collapse.</div>`
    : `<div class="p1-conc-bar ${concNow.warning ? 'warn' : ''}">
        <strong>${concNow.warning ? 'Concentration warning:' : 'Balanced exposure:'}</strong>
        ${concNow.maxCount} of ${concNow.totalContracts} active route(s) pass through <strong>${STRAIT_MAP[concNow.maxLane].title}</strong> (${concNow.sharePct}% share).
        ${concNow.warning ? ' If that strait is blockaded, you take an extra concentration shock.' : ''}
      </div>`;

  const draftPreviewHtml = pv ? `
    <div class="p1-preview-strip mono">
      <div class="p1-metric"><span>Upfront cost</span><strong style="color:${AMBER}">−${pv.upfrontCost} TR</strong></div>
      <div class="p1-metric"><span>Net if clear</span><strong style="color:${TEAL}">${signed(pv.netOpen)} TR/T</strong></div>
      <div class="p1-metric"><span>Net right now</span><strong style="color:${pv.netCurrent >= 0 ? TEAL : RED}">${signed(pv.netCurrent)} TR/T</strong></div>
      <div class="p1-metric"><span>If blockaded</span><strong style="color:${pv.netBlockaded >= 0 ? AMBER : RED}">${signed(pv.netBlockaded)} TR/T</strong></div>
    </div>
    <div class="p1-meta-note mono">
      Corridors: ${pv.lanes.map(l => `${STRAIT_MAP[l].title} (${state.straits[l].status})`).join(' → ')}
      · Coverage fee: ${pv.covCost} TR/T
      ${pv.stabPerTurn ? ` · +${pv.stabPerTurn} STAB/T` : ''}
      ${pv.concentration.warning ? ` · Raises ${STRAIT_MAP[pv.concentration.maxLane].title} concentration (${pv.concentration.maxCount} routes)` : ''}
    </div>` : `<div class="p1-meta-note">Choose distinct origin and destination ports to compare profit and chokepoint exposure.</div>`;

  return `
    <div class="p1-grid-2">
      <section class="p1-panel" aria-label="Active shipping contracts">
        <div class="p1-panel-head">
          <h3>Active shipping contracts</h3>
          <span class="mono p1-meta-note">${own.length} / ${maxSlots} slots · Profit earned: ${state.blocMeta?.[meId]?.cumulativeRouteProfit || 0} TR</span>
        </div>
        ${concHtml}
        <div style="display:flex;flex-direction:column;gap:8px">${activeList}</div>
      </section>

      <section class="p1-panel" aria-label="Contract a new route">
        <div class="p1-panel-head">
          <h3>New shipping contract</h3>
          <span class="mono p1-meta-note">Home port: ${PORT_MAP[me.homePortId].name} (${me.homePortId})</span>
        </div>
        <div class="p1-route-selects">
          <label>
            <span>Origin port</span>
            <game-dropdown id="p1-origin" class="p1-select" aria-label="Origin port">
              ${PORTS_DEF.map(p => `<option value="${p.id}" ${draft.originId === p.id ? 'selected' : ''}>${p.id} · ${p.name}${p.id === me.homePortId ? ' (Home)' : ''}</option>`).join('')}
            </game-dropdown>
          </label>
          <label>
            <span>Destination port</span>
            <game-dropdown id="p1-dest" class="p1-select" aria-label="Destination port">
              ${PORTS_DEF.filter(p => p.id !== draft.originId).map(p => `<option value="${p.id}" ${draft.destId === p.id ? 'selected' : ''}>${p.id} · ${p.name}</option>`).join('')}
            </game-dropdown>
          </label>
        </div>
        <div class="p1-field-row">
          <span class="p1-field-label">Cargo</span>
          ${CARGOS_DEF.map(c => `<button class="p1-choice-btn" data-p1-cargo="${c.id}" aria-pressed="${draft.cargoId === c.id}">${c.name}</button>`).join('')}
        </div>
        <div class="p1-field-row">
          <span class="p1-field-label">Duration</span>
          ${[2, 3, 4].map(d => `<button class="p1-choice-btn mono" data-p1-dur="${d}" aria-pressed="${draft.duration === d}">${d}T${d === 4 ? ' (+1/T)' : ''}</button>`).join('')}
        </div>
        <div class="p1-field-row">
          <span class="p1-field-label">Protection</span>
          ${COVERAGE_DEF.map(cv => {
            const fee = Engine.contractCoverageCost(state, meId, cv.id);
            return `<button class="p1-choice-btn" data-p1-cov="${cv.id}" aria-pressed="${draft.coverage === cv.id}">${cv.name} (${fee} TR/T)</button>`;
          }).join('')}
        </div>
        <div class="p1-meta-note">${COVERAGE_MAP[draft.coverage].summary}</div>
        ${draftPreviewHtml}
        <button data-act="toggle-stage-contract" class="p1-action-btn" aria-pressed="${Boolean(stagedContract)}" ${(!canStage && !stagedContract) ? 'disabled' : ''}>
          ${stagedContract ? 'Contract staged for this turn (click to cancel)' : own.length >= maxSlots ? 'Contract slots full' : `Stage contract (−${pv ? pv.upfrontCost : 0} TR upfront)`}
        </button>
      </section>
    </div>`;
}

export function renderPortsTreatiesPane(state, stagedPortProject, draftTreaty, stagedTreaty, treatyResponses, treatyPanel = null) {
  const meId = state.humanId;
  const me = state.blocs[meId];
  const port = state.ports?.[meId] || { portId: me.homePortId, upgrades: [], project: null };
  const portDef = PORT_MAP[port.portId];
  const rel = state.blocMeta?.[meId]?.reliability ?? 80;

  const projectBanner = port.project ? (() => {
    const u = PORT_UPGRADE_MAP[port.project.upgradeId];
    const done = port.project.totalTurns - port.project.turnsLeft;
    return `<div class="p1-conc-bar" style="border-left-color:${u.color}"><strong>Under construction:</strong> ${u.name} (${done}/${port.project.totalTurns} turns complete, ${port.project.turnsLeft} remaining).</div>`;
  })() : '';

  const upgradesHtml = PORT_UPGRADES_DEF.map(u => {
    const owned = port.upgrades.includes(u.id);
    const building = port.project?.upgradeId === u.id;
    const staged = stagedPortProject === u.id;
    const cost = Engine.portUpgradeCost(state, meId, u.id);
    const upkeep = Engine.portUpgradeUpkeep(state, meId, u.id);
    const disabled = owned || Boolean(port.project) || (!staged && me.stats.treasury < cost);
    return `
      <div class="port-project">
        <div class="port-line">
          <strong>${u.name}</strong>
          ${owned||building ? `<span class="p1-chip ${owned?'ok':'warn'}">${owned?'Operational':'Building'}</span>` :
            `<button data-stage-port="${u.id}" class="p1-choice-btn" aria-pressed="${staged}" ${disabled?'disabled':''}>${staged?'Cancel project':`Build · ${cost} TR`}</button>`}
        </div>
        <div class="port-meta">${u.buildTurns} turns to build　·　${upkeep} TR upkeep per turn</div>
        <div class="p1-upgrade-desc">${u.focus} · ${u.effect}</div>
        <div class="p1-upgrade-tradeoff">Trade-off · ${u.tradeOff}</div>
      </div>`;
  }).join('');

  // Treaties section
  const activeTreaties = Engine.activeTreatiesFor(state, meId);
  const incomingOffers = (state.treatyOffers || []).filter(o => (o.respondent||o.partnerId) === meId);
  const tDef = TREATY_TYPE_MAP[draftTreaty.type];
  const assess = Engine.assessTreatyOffer(state, meId, draftTreaty.partnerId, draftTreaty.type, draftTreaty.compensation, draftTreaty.stance || 'AYE');
  const assessCol = assess.accept ? TEAL : assess.score >= 6 ? AMBER : RED;
  const partnerIsHuman = (state.humanIds || [meId]).includes(draftTreaty.partnerId);

  const tab = treatyPanel || (incomingOffers.length ? 'INBOX' : 'OFFER');
  const inboxCount = incomingOffers.filter(o => !treatyResponses[o.id]).length;
  const incomingHtml = incomingOffers.length ? `
    <div class="incoming-deals">
      ${incomingOffers.map(o => {
        const def = TREATY_TYPE_MAP[o.type];
        const from = state.blocs[o.countered?o.partnerId:o.proposerId];
        const pick = treatyResponses[o.id] || '';
        return `
          <div class="p1-treaty-row" style="--t-col:${AMBER}">
            <div class="p1-contract-top">
              <span>${from.name} ${o.countered?'counters':'offers'} ${def.name}</span>
              <span class="mono" style="color:${TEAL}">${o.compensation ? `${o.countered?'−':'+'}${o.compensation} TR` : 'Mutual'} · ${o.duration||def.duration}T</span>
            </div>
            <div class="p1-meta-note">${o.straitId?passageTerms(state,o,state.turn+1):def.summary}
            ${o.countered?`<br>Original offer · ${escapeHTML(state.passageHistory.find(e=>e.id===o.id)?.price)} TR / ${escapeHTML(state.passageHistory.find(e=>e.id===o.id)?.duration)} turns. Final reply required.`:''}</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">
              ${o.straitId&&!o.countered&&state.turn+1+o.duration<=state.maxTurns?[3,5].filter(n=>n!==o.compensation).map(n=>`<button class="p1-choice-btn" data-treaty-resp="${o.id}:COUNTER_${n}" aria-pressed="${pick==='COUNTER_'+n}">Counter · ${n} TR</button>`).join(''):''}
              ${o.straitId&&!o.countered?[1,2,3].filter(n=>n!==o.duration&&state.turn+1+n<=state.maxTurns).map(n=>`<button class="p1-choice-btn" data-treaty-resp="${o.id}:TERM_${n}" aria-pressed="${pick==='TERM_'+n}">Counter · ${n}T</button>`).join(''):''}
              <button data-treaty-resp="${o.id}:ACCEPT" class="p1-choice-btn" aria-pressed="${pick === 'ACCEPT'}">Accept terms</button>
              <button data-treaty-resp="${o.id}:DECLINE" class="p1-choice-btn" aria-pressed="${pick === 'DECLINE'}">Decline</button>
            </div>
          </div>`;
      }).join('')}
    </div>` : '';

  const activeTreatiesHtml = activeTreaties.length ? activeTreaties.map(t => {
    const def = TREATY_TYPE_MAP[t.type];
    const otherId = t.proposerId === meId ? t.partnerId : t.proposerId;
    const other = state.blocs[otherId];
    return `
      <div class="p1-treaty-row" style="--t-col:${def.color}">
        <div class="p1-contract-top">
          <span>${def.name} · ${other.name}</span>
          <span class="mono" style="color:${def.color}">Expires Turn ${t.expiresTurn}</span>
        </div>
        <div class="p1-meta-note">${t.straitId?`+1 TR/turn on contracts crossing ${STRAIT_MAP[t.straitId].title} · T${t.startTurn}–${t.expiresTurn}`:def.summary}</div>
        <div class="p1-meta-note" style="color:#FFB4A6">${def.breachSummary}</div>
      </div>`;
  }).join('') : `<div class="p1-meta-note">No active treaties. Choose New offer to propose an agreement.</div>`;

  const negotiated=partnerIsHuman&&state.simulation===2&&draftTreaty.type==='PASSAGE';
  const canOffer = (!negotiated||state.turn+1+(draftTreaty.duration||2)<=state.maxTurns)&&draftTreaty.partnerId && draftTreaty.partnerId !== meId && me.stats.treasury >= draftTreaty.compensation && assess.label !== 'Already active' && (draftTreaty.type !== 'VOTE_COMMITMENT' || Boolean(state.congress?.floorMotion));

  return `
    <div class="p1-grid-2">
      <section class="p1-panel" aria-label="Home port upgrades">
        <div class="p1-panel-head">
          <h3>Home port · ${portDef.name}</h3>
          <span class="mono p1-meta-note">${port.upgrades.length}/3 upgrades built</span>
        </div>
        ${projectBanner}
        <div class="port-projects">${upgradesHtml}</div>
      </section>

      <section class="p1-panel" aria-label="Negotiated treaties">
        <div class="p1-panel-head">
          <h3>Treaties</h3>
          <span class="mono p1-meta-note">Reliability <strong style="color:${rel >= 75 ? TEAL : rel >= 55 ? AMBER : RED}">${rel}%</strong></span>
        </div>
        ${ledger(state)}
        <div class="treaty-tabs" role="group" aria-label="Treaty views">
          ${[['INBOX',`Inbox (${inboxCount})`],['OFFER','New offer'],['ACTIVE',`Active (${activeTreaties.length})`]].map(([id,name])=>
            `<button data-treaty-panel="${id}" aria-pressed="${tab===id}">${name}</button>`).join('')}
        </div>
        ${tab==='INBOX' ? incomingHtml || '<div class="p1-meta-note">No incoming offers this turn.</div>' : tab==='ACTIVE' ?
          `<div class="incoming-deals">${activeTreatiesHtml}</div>` : `
        <div class="treaty-form">
          <div class="p1-field-row">
            <span class="p1-field-label">Partner</span>
            <game-dropdown id="p1-treaty-partner" class="p1-select" aria-label="Treaty partner">
              ${BLOCS_DEF.filter(b => b.id !== meId).map(b => `<option value="${b.id}" ${draftTreaty.partnerId === b.id ? 'selected' : ''}>${b.code} · ${b.name} (${b.home} · ${state.humanIds?.includes(b.id)?'Human':'AI'})</option>`).join('')}
            </game-dropdown>
          </div>
          <div class="p1-field-row">
            <span class="p1-field-label">Treaty</span>
            ${TREATY_TYPES_DEF.map(t => `<button class="p1-choice-btn" data-p1-ttype="${t.id}" aria-pressed="${draftTreaty.type === t.id}">${t.name}</button>`).join('')}
          </div>
          <div class="p1-field-row">
            <span class="p1-field-label">Offer</span>
            ${tDef.allowedComp.map(c => `<button class="p1-choice-btn mono" data-p1-tcomp="${c}" aria-pressed="${draftTreaty.compensation === c}">${c === 0 ? 'Mutual (0 TR)' : `${c} TR`}</button>`).join('')}
          </div>
          ${draftTreaty.type === 'VOTE_COMMITMENT' ? `
            <div class="p1-field-row">
              <span class="p1-field-label">Pledged vote</span>
              ${['AYE', 'NAY'].map(st => `<button class="p1-choice-btn mono" data-p1-tstance="${st}" aria-pressed="${(draftTreaty.stance || 'AYE') === st}">${st}</button>`).join('')}
            </div>` : ''}
          ${negotiated?`<div class="p1-field-row"><span>Passage</span><game-dropdown class="p1-select" id="passage-lane" aria-label="Passage">${Object.values(STRAIT_MAP).map(l=>`<option value="${l.id}" ${l.id===(draftTreaty.straitId||state.blocs[draftTreaty.partnerId].homeId)?'selected':''}>${l.title}</option>`).join('')}</game-dropdown>
          ${[1,2,3].map(n=>`<button class="p1-choice-btn" data-duration="${n}" aria-pressed="${(draftTreaty.duration||2)===n}">${n}T</button>`).join('')}</div>
          <p>${passageTerms(state,draftTreaty,state.turn+2)} Last proposal T${state.maxTurns-1-(draftTreaty.duration||2)}.</p>`:`<div class="p1-meta-note">${tDef.summary} ${tDef.breachSummary}</div>`}
          <div class="p1-assess-box" style="--a-col:${partnerIsHuman ? BLUE : assessCol}">
            ${partnerIsHuman
              ? `<strong>Human chair:</strong> Proposal will be sent for ${state.blocs[draftTreaty.partnerId].name} to accept or decline next turn.`
              : `<strong>Diplomatic outlook — ${assess.label}:</strong> ${escapeHTML(assess.reason)}`}
          </div>
          <button data-act="toggle-stage-treaty" class="p1-action-btn" aria-pressed="${Boolean(stagedTreaty)}" ${(!canOffer && !stagedTreaty) ? 'disabled' : ''}>
            ${stagedTreaty ? `Treaty proposal staged (${TREATY_TYPE_MAP[stagedTreaty.type].name} → ${state.blocs[stagedTreaty.partnerId].code}) — cancel` : `Offer ${tDef.name} (${draftTreaty.compensation ? `−${draftTreaty.compensation} TR on sign` : 'Mutual'})`}
          </button>
        </div>`}
      </section>
    </div>`;
}

export function renderVictoryMandatePane(state) {
  const meId = state.humanId;
  const me = state.blocs[meId];
  const meta = state.blocMeta?.[meId] || {};
  const obj = SECONDARY_OBJECTIVE_MAP[meta.secondaryObjectiveId];
  const holds = state.victory?.holds || {};
  const activeHolders = Object.entries(holds).filter(([, h]) => h.count > 0);

  const holdBanner = state.victory?.winnerId
    ? `<div class="p1-hold-banner" style="border-color:${TEAL};color:#D7EFE9"><strong>Victory Track Completed:</strong> ${escapeHTML(state.victory.winReason)}</div>`
    : activeHolders.length > 0
      ? `<div class="p1-hold-banner"><strong>Active Victory Hold:</strong> ${activeHolders.map(([id, h]) => `${state.blocs[id].name} holds ${h.track} (${h.count}/${VICTORY_HOLD_TURNS} turns)`).join(' · ')}. Disrupt them before they complete ${VICTORY_HOLD_TURNS} consecutive turns!</div>`
      : `<div class="p1-meta-note mono">Eligibility opens Turn ${getVictoryMinTurn(state.maxTurns || 15)} · Requires ${VICTORY_HOLD_TURNS} consecutive turns held · Tie-break: Power → Credibility → Treasury → Bloc ID.</div>`;

  const emblems = [
    'M3 19V5m0 14h18M6 15l5-6 4 3 6-8m-5 0h5v5',
    'M12 21V9m0 6Q1 14 3 4q8-1 9 11Zm0 3q1-12 10-12 0 11-10 12Z',
    'M12 2l9 4v5q0 7-9 11-9-4-9-11V6zM8 12l3 3 5-6',
    'M12 3a3 3 0 1 0 .01 0M6 21v-3a6 6 0 0 1 12 0v3M4 7a2 2 0 1 0 .01 0M20 7a2 2 0 1 0 .01 0M2 19v-2q0-3 3-3m17 5v-2q0-3-3-3'
  ];
  const cards = VICTORY_TRACKS_DEF.map((v,index) => {
    const myT = state.victory?.tracks?.[meId]?.[v.id] || { score: 0, pct: 0, met: false, isLeader: false };
    const leaderId = Object.keys(state.blocs).find(id => state.victory?.tracks?.[id]?.[v.id]?.isLeader) || meId;
    const leader = state.blocs[leaderId];
    const leaderT = state.victory?.tracks?.[leaderId]?.[v.id] || { score: 0, pct: 0 };
    const myHold = holds[meId]?.track === v.id ? holds[meId].count : 0;
    return `
      <article class="p1-track-card">
        <div class="p1-contract-top">
          <span>${icon(emblems[index])}${v.name}</span>
          <span class="mono">${myT.pct}%</span>
        </div>
        <div class="p1-track-bar"><span style="width:${myT.pct}%"></span></div>
        <div class="p1-meta-note">${v.summary}</div>
        <div class="mono" style="font-size:10.5px;display:flex;justify-content:space-between;color:#C3CADB;margin-top:auto">
          <span>You: ${myT.score} ${myT.met ? '✓ MET' : ''}</span>
          <span>Leader: ${leader.code} (${leaderT.score})</span>
        </div>
        ${myHold > 0 ? `<span class="mono p1-chip ok">Holding ${myHold}/${VICTORY_HOLD_TURNS} turns</span>` : ''}
      </article>`;
  }).join('');

  return `
    ${holdBanner}
    <div class="p1-grid-2">${cards}</div>
    <div class="p1-grid-2">
      <section class="p1-panel">
        <div class="p1-panel-head">
          <h3>Mandate · ${me.mandate.title}</h3>
          <span class="mono p1-meta-note">${me.name}</span>
        </div>
        <div class="p1-mandate-adv"><strong>Advantage:</strong> ${me.mandate.advantage}</div>
        <div class="p1-mandate-draw"><strong>Drawback:</strong> ${me.mandate.drawback}</div>
      </section>
      <section class="p1-panel">
        <div class="p1-panel-head">
          <h3>Secondary objective</h3>
          <span class="mono p1-chip ${meta.secondaryDone ? 'ok' : 'warn'}">${meta.secondaryDone ? 'Completed' : 'In progress'}</span>
        </div>
        <strong style="font-size:13.5px">${obj ? obj.name : 'Campaign Mandate'}</strong>
        <div class="p1-meta-note">${obj ? obj.text : ''}</div>
        <div class="mono" style="font-size:11px;color:${TEAL}">Reward: ${obj ? obj.rewardText : ''}</div>
      </section>
    </div>`;
}

export function renderStagedEconomicSummary(state, stagedContract, stagedPortProject, stagedTreaty, treatyResponses, phase2 = {}) {
  const meId = state.humanId;
  const items = [];
  let upfrontTotal = 0;

  if (stagedContract) {
    const pv = Engine.previewContract(state, meId, stagedContract);
    const cost = pv ? pv.upfrontCost : 0;
    upfrontTotal += cost;
    items.push(`<div class="p1-staged-item"><span>Route ${stagedContract.originId}→${stagedContract.destId} (${CARGO_MAP[stagedContract.cargoId].name})</span><span class="mono" style="color:${AMBER}">−${cost} TR</span></div>`);
  }
  if (stagedPortProject) {
    const cost = Engine.portUpgradeCost(state, meId, stagedPortProject);
    upfrontTotal += cost;
    items.push(`<div class="p1-staged-item" style="border-left-color:${BLUE}"><span>Build ${PORT_UPGRADE_MAP[stagedPortProject].name}</span><span class="mono" style="color:${AMBER}">−${cost} TR</span></div>`);
  }
  if (stagedTreaty) {
    upfrontTotal += stagedTreaty.compensation;
    items.push(`<div class="p1-staged-item" style="border-left-color:${VIOLET}"><span>Offer ${TREATY_TYPE_MAP[stagedTreaty.type].name} → ${state.blocs[stagedTreaty.partnerId].code}</span><span class="mono" style="color:${AMBER}">${stagedTreaty.compensation ? `−${stagedTreaty.compensation} TR` : 'Mutual'}</span></div>`);
  }
  const respCount = Object.keys(treatyResponses || {}).length;
  if (respCount > 0) {
    items.push(`<div class="p1-staged-item" style="border-left-color:${AMBER}"><span>Treaty responses queued</span><span class="mono">${respCount}</span></div>`);
  }
  if (phase2.doctrinePick) {
    const label = phase2.doctrinePick.branchId ? DOCTRINE_BRANCH_MAP[phase2.doctrinePick.branchId]?.name : DOCTRINE_MAP[phase2.doctrinePick.doctrineId]?.name;
    items.push(`<div class="p1-staged-item" style="border-left-color:${TEAL}"><span>Doctrine: ${label}</span><span class="mono" style="color:${TEAL}">ADOPT</span></div>`);
  }
  if (phase2.congressProposal) {
    const cDef = CONGRESS_RESOLUTION_MAP[phase2.congressProposal.type];
    upfrontTotal += cDef.cost;
    items.push(`<div class="p1-staged-item" style="border-left-color:${VIOLET}"><span>Table ${cDef.name}</span><span class="mono" style="color:${AMBER}">−${cDef.cost} TR</span></div>`);
  }
  if (state.congress?.floorMotion && phase2.congressVote) {
    items.push(`<div class="p1-staged-item" style="border-left-color:${VIOLET}"><span>Congress ballot (${state.congress.floorMotion.id})</span><span class="mono" style="color:${TEAL}">${phase2.congressVote}</span></div>`);
  }
  if (phase2.authorityAction) {
    upfrontTotal += 4;
    items.push(`<div class="p1-staged-item" style="border-left-color:${AMBER}"><span>Patronage: ${INDEPENDENT_PORT_MAP[phase2.authorityAction.authId]?.short}</span><span class="mono" style="color:${AMBER}">−4 TR</span></div>`);
  }
  if (phase2.megaprojectAction) {
    const ma = phase2.megaprojectAction;
    if (ma.kind === 'PROPOSE') {
      items.push(`<div class="p1-staged-item" style="border-left-color:${BLUE}"><span>Launch ${MEGAPROJECT_MAP[ma.projectId]?.name}</span><span class="mono" style="color:${TEAL}">PROPOSE</span></div>`);
    } else if (ma.kind === 'CONTRIBUTE') {
      upfrontTotal += ma.amount;
      items.push(`<div class="p1-staged-item" style="border-left-color:${BLUE}"><span>Megaproject contribution</span><span class="mono" style="color:${AMBER}">−${ma.amount} TR</span></div>`);
    }
  }
  if (phase2.specialistAction) {
    const sa = phase2.specialistAction;
    if (sa.kind === 'RECRUIT') {
      const cost = SPECIALIST_MAP[sa.specialistId]?.recruitCost || 4;
      upfrontTotal += cost;
      items.push(`<div class="p1-staged-item" style="border-left-color:${AMBER}"><span>Recruit ${SPECIALIST_MAP[sa.specialistId]?.name}</span><span class="mono" style="color:${AMBER}">−${cost} TR</span></div>`);
    } else {
      items.push(`<div class="p1-staged-item" style="border-left-color:${AMBER}"><span>Specialist Intervention</span><span class="mono" style="color:${AMBER}">TRIGGER</span></div>`);
    }
  }
  if (phase2.researchAction) {
    upfrontTotal += 4;
    items.push(`<div class="p1-staged-item" style="border-left-color:${TEAL}"><span>Research: ${TECH_MAP[phase2.researchAction.techId]?.name}</span><span class="mono" style="color:${AMBER}">−4 TR</span></div>`);
  }
  if (phase2.supplyAction) {
    const sa = phase2.supplyAction;
    if (sa.kind === 'STOCKPILE') upfrontTotal += 3;
    items.push(`<div class="p1-staged-item" style="border-left-color:${AMBER}"><span>Supply: ${sa.kind === 'STOCKPILE' ? 'Buy' : 'Release'} ${COMMODITY_MAP[sa.commodity]?.short}</span><span class="mono" style="color:${AMBER}">${sa.kind === 'STOCKPILE' ? '−3 TR' : 'RESERVE'}</span></div>`);
  }
  if (phase2.taskforceAction) {
    const tf = phase2.taskforceAction;
    items.push(`<div class="p1-staged-item" style="border-left-color:${BLUE}"><span>Fleet TF-${tf.tfIndex + 1} → ${TASKFORCE_MISSION_MAP[tf.mission]?.name}</span><span class="mono" style="color:${BLUE}">${STRAIT_MAP[tf.straitId]?.name}</span></div>`);
  }
  if (phase2.worldShockAction) {
    upfrontTotal += 4;
    items.push(`<div class="p1-staged-item" style="border-left-color:${RED}"><span>World Shock Intervention</span><span class="mono" style="color:${AMBER}">−4 TR</span></div>`);
  }
  if (phase2.geoProjectAction) {
    const gp = phase2.geoProjectAction;
    upfrontTotal += gp.amount;
    items.push(`<div class="p1-staged-item" style="border-left-color:${AMBER}"><span>Geo: ${GEO_PROJECT_MAP[gp.projectId]?.name}</span><span class="mono" style="color:${AMBER}">−${gp.amount} TR</span></div>`);
  }
  if (phase2.legacyAction) {
    items.push(`<div class="p1-staged-item" style="border-left-color:${TEAL}"><span>Legacy: ${phase2.legacyAction.choice}</span><span class="mono" style="color:${TEAL}">${phase2.legacyAction.legacyId}</span></div>`);
  }
  if (phase2.covertAction) {
    const cDef = COVERT_OP_MAP[phase2.covertAction.opType];
    if (state.mode !== 'RELAY') upfrontTotal += cDef?.cost || 3;
    items.push(`<div class="p1-staged-item" style="border-left-color:${VIOLET}"><span>Covert: ${cDef?.name}</span><span class="mono" style="color:${VIOLET}">${state.mode === 'RELAY' ? 'SEALED' : `−${cDef?.cost || 3} TR`}</span></div>`);
  }
  if (!items.length) return '';
  return `
    <div class="p1-staged-box">
      <div class="mono" style="display:flex;justify-content:space-between;font-size:10px;color:#9AA3B8">
        <span>STAGED CAMPAIGN &amp; CONGRESS ORDERS</span>
        <span style="color:${AMBER}">${upfrontTotal ? `−${upfrontTotal} TR UPFRONT` : 'READY'}</span>
      </div>
      ${items.join('')}
    </div>`;
}

export function renderAftermathLedger(state) {
  const items = state.lastResolution?.economicAftermath || [];
  const holdEntries = Object.entries(state.victory?.holds || {}).filter(([, h]) => h.count > 0);
  const holdHtml = state.victory?.winnerId
    ? `<div class="p1-hold-banner" style="border-color:${TEAL};color:#D7EFE9"><strong>Victory Track Claimed:</strong> ${escapeHTML(state.victory.winReason)}</div>`
    : holdEntries.length
      ? `<div class="p1-hold-banner"><strong>Victory Hold Active:</strong> ${holdEntries.map(([id, h]) => `${state.blocs[id].name} holds ${h.track} (${h.count}/${VICTORY_HOLD_TURNS})`).join(' · ')}.</div>`
      : '';

  if (!items.length) {
    return `${holdHtml}<div class="p1-meta-note" style="padding:10px 0">No shipping contracts, port projects, or treaties settled for your chair this turn. Open the Contracts or Ports &amp; Treaties tabs on the Table to build your network.</div>`;
  }
  const rows = items.map(item => {
    const col = item.tone === 'positive' ? TEAL : item.tone === 'negative' ? RED : AMBER;
    return `
      <div class="p1-aftermath-row" style="--af-col:${col}">
        <span class="mono p1-aftermath-cat">${escapeHTML(item.category)}</span>
        <div class="p1-aftermath-body">
          <strong>${escapeHTML(item.label)}</strong>
          <span>${escapeHTML(item.reason)}</span>
        </div>
        <span class="mono p1-aftermath-delta">${escapeHTML(item.deltaText)}</span>
      </div>`;
  }).join('');
  return `${holdHtml}<div class="p1-aftermath-list">${rows}</div>`;
}

export function renderDebriefVictorySummary(state) {
  const meId = state.humanId;
  const v = state.victory || {};
  const winBloc = v.winnerId ? state.blocs[v.winnerId] : null;
  const trackLabel = v.winTrack === 'TRADE' ? 'Trade Leadership'
    : v.winTrack === 'DIPLOMACY' ? 'Diplomatic Leadership'
    : v.winTrack === 'SECURITY' ? 'Maritime Security'
    : v.winTrack === 'INFLUENCE' ? 'Coalition Influence' : 'First Chair Power';
  const meta = state.blocMeta?.[meId] || {};
  const obj = SECONDARY_OBJECTIVE_MAP[meta.secondaryObjectiveId];

  const rows = VICTORY_TRACKS_DEF.map(tr => {
    const leaderId = Object.keys(state.blocs).find(id => v.tracks?.[id]?.[tr.id]?.isLeader) || meId;
    const myPct = v.tracks?.[meId]?.[tr.id]?.pct || 0;
    return `<div style="display:flex;justify-content:space-between;font-size:11px;padding:6px 8px;background:#0C111F;border-left:3px solid ${tr.color}">
      <span>${tr.name}</span>
      <span class="mono">You ${myPct}% · Leader ${state.blocs[leaderId].code}</span>
    </div>`;
  }).join('');

  return `
    <div style="border-top:1px solid #1E263A;padding-top:10px;display:flex;flex-direction:column;gap:6px">
      <span class="mono" style="font-size:10.5px;color:${TEAL};letter-spacing:0.14em">VICTORY OUTCOME · ${trackLabel.toUpperCase()}</span>
      <div style="font-size:12px;color:#D7DEEE;line-height:1.45">${escapeHTML(v.winReason || (winBloc ? `${winBloc.name} won the campaign.` : 'Campaign complete.'))}</div>
      ${rows}
      ${obj ? `<div class="mono" style="font-size:10.5px;color:${meta.secondaryDone ? TEAL : '#9AA3B8'}">Secondary Objective (${obj.name}): ${meta.secondaryDone ? 'COMPLETED' : 'Not completed'}</div>` : ''}
    </div>`;
}

function passageTerms(s,t,start){
 const id=t.straitId||s.blocs[t.partnerId].homeId;
 const def=TREATY_TYPE_MAP.PASSAGE;
 return `${STRAIT_MAP[id].title} · ${s.straits[id].status} · T${start}–${start+(t.duration||2)-1}. Reply by T${start-1}. +1 TR per turn on contracts using this passage. ${s.blocs[t.proposerId||s.humanId].name} pays ${t.compensation} TR on acceptance. Either side blocking this route or sanctioning the other loses ${def.breachCred} credibility and ${def.breachInf} influence. Other nations can still close the route.`;
}
