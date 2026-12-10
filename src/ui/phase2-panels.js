import {
  BLOCS_DEF, BLOC_MAP, STRAITS_DEF, STRAIT_MAP,
  DOCTRINES_DEF, DOCTRINE_MAP, DOCTRINE_BRANCH_MAP,
  CONGRESS_RESOLUTIONS_DEF, CONGRESS_RESOLUTION_MAP,
  INDEPENDENT_PORTS_DEF, INDEPENDENT_PORT_MAP,
  MEGAPROJECTS_DEF, MEGAPROJECT_MAP,
  SPECIALISTS_DEF, SPECIALIST_MAP,
  TEAL, RED, BLUE, AMBER, VIOLET
} from '../game/data.js';
import { Engine } from '../game/engine.js';
import { escapeHTML } from './relay-room.js';

export function renderCongressPane(state, draftCongress, stagedCongressProposal, congressVote, stagedAuthorityAction, stagedMegaprojectAction, subTab = 'FLOOR') {
  const meId = state.humanId;
  const me = state.blocs[meId];
  const myDel = Engine.computeDelegates(state, meId, Engine.cabinetModifiers(state, meId).summitVoteBonus || 0);
  const floor = state.congress?.floorMotion;
  const activeRes = state.congress?.activeResolutions || [];

  // 1. Maritime Congress Floor (Vote OR Table Motion)
  let floorHtml = '';
  if (floor) {
    const mDef = CONGRESS_RESOLUTION_MAP[floor.type];
    const tgtLabel = floor.type === 'EMBARGO' ? (state.blocs[floor.targetId]?.name || floor.targetId)
      : floor.type === 'DEMILITARIZED_LANE' ? (STRAIT_MAP[floor.targetId]?.title || floor.targetId)
      : floor.type === 'REPEAL' ? floor.targetId : 'Global Waters';
    let projAye = 0, projNay = 0;
    const stances = Object.keys(state.blocs).sort().map(id => {
      const del = Engine.computeDelegates(state, id, Engine.cabinetModifiers(state, id).summitVoteBonus || 0);
      const isMe = id === meId;
      const a = isMe ? { vote: congressVote || 'AYE', reason: 'Your current ballot.' } : Engine.assessCongressMotion(state, id, floor);
      if (a.vote === 'AYE') projAye += del;
      else if (a.vote === 'NAY') projNay += del;
      return { id, code: isMe ? 'YOU' : state.blocs[id].code, name: state.blocs[id].name, del, vote: a.vote, reason: a.reason, isMe };
    });

    floorHtml = `
      <div class="p1-conc-bar" style="border-left-color:${mDef.color}">
        <div class="p1-contract-top">
          <span>Floor Motion ${floor.id}: ${mDef.name} (${escapeHTML(tgtLabel)})</span>
          <span class="mono" style="color:${mDef.color}">Vote Turn ${floor.voteTurn}</span>
        </div>
        <div class="p1-meta-note" style="margin-top:4px">${mDef.summary} ${mDef.enforcement}</div>
        <div class="mono" style="font-size:11px;margin-top:6px;color:#F2EFE6">
          Projected tally: <strong style="color:${TEAL}">${projAye} AYE</strong> : <strong style="color:${RED}">${projNay} NAY</strong> · Your weight: ${myDel} delegates
        </div>
      </div>
      <div class="p1-field-row">
        <span class="p1-field-label">Your ballot</span>
        ${['AYE', 'NAY', 'ABSTAIN'].map(v => `<button class="p1-choice-btn mono" data-p2-cvote="${v}" aria-pressed="${(congressVote || 'AYE') === v}">${v}</button>`).join('')}
        <button data-act="open-vote-commit" class="p1-choice-btn" style="margin-left:auto;border-color:${AMBER};color:${AMBER}">Negotiate vote commitment</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px">
        ${stances.slice(0, 8).map(st => `
          <div style="padding:6px 8px;background:#121829;border-left:3px solid ${st.vote === 'AYE' ? TEAL : st.vote === 'NAY' ? RED : AMBER};font-size:10.5px">
            <div class="mono" style="display:flex;justify-content:space-between"><strong>${st.code} (${st.del})</strong><span style="color:${st.vote === 'AYE' ? TEAL : st.vote === 'NAY' ? RED : AMBER}">${st.vote}</span></div>
            <div class="p1-meta-note" style="font-size:10px">${escapeHTML(st.reason)}</div>
          </div>`).join('')}
      </div>`;
  } else {
    const cDef = CONGRESS_RESOLUTION_MAP[draftCongress.type] || CONGRESS_RESOLUTIONS_DEF[0];
    let targetPicker = '';
    if (cDef.targetKind === 'BLOC') {
      targetPicker = `
        <div class="p1-field-row">
          <span class="p1-field-label">Target bloc</span>
          <select id="p2-congress-target" class="p1-select" aria-label="Resolution target">
            ${BLOCS_DEF.filter(b => b.id !== meId).map(b => `<option value="${b.id}" ${draftCongress.targetId === b.id ? 'selected' : ''}>${b.code} · ${b.name}</option>`).join('')}
          </select>
        </div>`;
    } else if (cDef.targetKind === 'STRAIT') {
      targetPicker = `
        <div class="p1-field-row">
          <span class="p1-field-label">Sea lane</span>
          <select id="p2-congress-target" class="p1-select" aria-label="Resolution sea lane">
            ${STRAITS_DEF.map(s => `<option value="${s.id}" ${draftCongress.targetId === s.id ? 'selected' : ''}>${s.title} (${state.straits[s.id].status})</option>`).join('')}
          </select>
        </div>`;
    } else if (cDef.targetKind === 'RESOLUTION') {
      targetPicker = activeRes.length
        ? `<div class="p1-field-row">
            <span class="p1-field-label">Resolution</span>
            <select id="p2-congress-target" class="p1-select" aria-label="Resolution to repeal">
              ${activeRes.map(r => `<option value="${r.id}" ${draftCongress.targetId === r.id ? 'selected' : ''}>${r.id} · ${CONGRESS_RESOLUTION_MAP[r.type].name}</option>`).join('')}
            </select>
          </div>`
        : `<div class="p1-meta-note">No active resolutions available to repeal yet.</div>`;
    }
    const canTable = me.stats.treasury >= cDef.cost && (cDef.targetKind !== 'RESOLUTION' || activeRes.length > 0);
    floorHtml = `
      <div class="p1-field-row">
        <span class="p1-field-label">Motion</span>
        ${CONGRESS_RESOLUTIONS_DEF.map(r => `<button class="p1-choice-btn" data-p2-ctype="${r.id}" aria-pressed="${draftCongress.type === r.id}">${r.name}</button>`).join('')}
      </div>
      ${targetPicker}
      <div class="p1-meta-note">${cDef.summary} <strong>Enforcement:</strong> ${cDef.enforcement}</div>
      <button data-act="toggle-stage-congress" class="p1-action-btn" aria-pressed="${Boolean(stagedCongressProposal)}" ${(!canTable && !stagedCongressProposal) ? 'disabled' : ''}>
        ${stagedCongressProposal ? `Motion staged (${CONGRESS_RESOLUTION_MAP[stagedCongressProposal.type].name}) — cancel` : `Table motion on Congress floor (−${cDef.cost} TR)`}
      </button>`;
  }

  const activeResHtml = activeRes.length ? activeRes.map(r => {
    const def = CONGRESS_RESOLUTION_MAP[r.type];
    const tgt = r.type === 'EMBARGO' ? (state.blocs[r.targetId]?.name || r.targetId) : r.type === 'DEMILITARIZED_LANE' ? (STRAIT_MAP[r.targetId]?.title || r.targetId) : 'Global';
    return `
      <div class="p1-treaty-row" style="--t-col:${def.color}">
        <div class="p1-contract-top">
          <span>${r.id} · ${def.name} (${escapeHTML(tgt)})</span>
          <span class="mono" style="color:${def.color}">Expires T${r.expiresTurn}</span>
        </div>
        <div class="p1-meta-note">${def.summary}</div>
      </div>`;
  }).join('') : `<div class="p1-meta-note">No resolutions currently enacted. Table a motion to reshape maritime law.</div>`;

  // 2. Megaprojects Panel
  const mp = state.megaproject;
  let megaHtml = '';
  if (mp) {
    const mDef = MEGAPROJECT_MAP[mp.id];
    const pct = Math.min(100, Math.round((mp.total / mp.goal) * 100));
    const myContrib = mp.contributions?.[meId] || 0;
    const stagedAmt = stagedMegaprojectAction?.kind === 'CONTRIBUTE' ? stagedMegaprojectAction.amount : 0;
    megaHtml = `
      <div class="p1-upgrade-card" style="--u-col:${mDef.color}">
        <div class="p1-upgrade-top">
          <strong>${mDef.name}</strong>
          <span class="mono p1-chip ok">${mp.total} / ${mp.goal} pts · Deadline T${mp.deadlineTurn}</span>
        </div>
        <div class="p1-track-bar" style="--v-col:${mDef.color}"><span style="width:${pct}%"></span></div>
        <div class="p1-meta-note">${mDef.summary} Your contribution: <strong>${myContrib} pts</strong>.</div>
        <div class="p1-meta-note" style="font-size:10.5px">${mDef.goldText}</div>
        <div style="display:flex;gap:6px">
          ${[3, 6].map(amt => `<button data-p2-mega-contrib="${amt}" class="p1-action-btn" style="flex:1" aria-pressed="${stagedAmt === amt}" ${(stagedAmt !== amt && me.stats.treasury < amt) ? 'disabled' : ''}>${stagedAmt === amt ? `Contributing +${amt} TR (cancel)` : `Contribute ${amt} TR`}</button>`).join('')}
        </div>
      </div>`;
  } else {
    const doneIds = new Set((state.completedMegaprojects || []).map(m => m.id));
    const avail = MEGAPROJECTS_DEF.filter(m => !doneIds.has(m.id));
    megaHtml = avail.length ? avail.map(m => {
      const staged = stagedMegaprojectAction?.kind === 'PROPOSE' && stagedMegaprojectAction.projectId === m.id;
      return `
        <div class="p1-upgrade-card" style="--u-col:${m.color}">
          <div class="p1-upgrade-top"><strong>${m.name}</strong><span class="mono p1-chip">${m.goal} pts · ${m.duration}T</span></div>
          <div class="p1-meta-note">${m.summary}</div>
          <div class="p1-meta-note" style="font-size:10.5px">${m.goldText}</div>
          <button data-p2-mega-propose="${m.id}" class="p1-action-btn" aria-pressed="${staged}">${staged ? 'Megaproject launch staged (cancel)' : 'Launch international megaproject'}</button>
        </div>`;
    }).join('') : `<div class="p1-meta-note">All three international megaprojects have concluded this campaign.</div>`;
  }

  // 3. Independent Ports & Authorities
  const authHtml = INDEPENDENT_PORTS_DEF.map(aDef => {
    const a = state.authorities?.[aDef.id];
    const stdg = a?.standing?.[meId] ?? 20;
    const distrust = a?.distrust?.[meId] ?? 0;
    const aligned = a?.alignedId ? state.blocs[a.alignedId].code : 'Independent';
    const staged = stagedAuthorityAction?.authId === aDef.id;
    const tier = stdg >= 70 && a?.alignedId === meId ? 'Aligned' : stdg >= 40 ? 'Friendly' : 'Neutral';
    return `
      <div class="p1-upgrade-card" style="--u-col:${tier === 'Aligned' ? TEAL : tier === 'Friendly' ? BLUE : AMBER}">
        <div class="p1-upgrade-top">
          <strong>${aDef.name}</strong>
          <span class="mono p1-chip ${tier === 'Aligned' ? 'ok' : tier === 'Friendly' ? 'blue' : ''}">${stdg}/100 · ${tier} · Chair: ${aligned}</span>
        </div>
        <div class="p1-track-bar" style="--v-col:${TEAL}"><span style="width:${stdg}%"></span></div>
        <div class="p1-meta-note"><strong>Request:</strong> ${aDef.requestText}</div>
        <div class="p1-meta-note" style="font-size:10.5px">Friendly: ${aDef.friendlyBonus} · Aligned: ${aDef.alignedBonus}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <span class="mono" style="font-size:10px;color:${distrust >= 18 ? RED : '#9AA3B8'}">Autonomy distrust: ${distrust}%${distrust >= 18 ? ' (cash backlash risk!)' : ''}</span>
          <button data-p2-auth="${aDef.id}" class="p1-choice-btn" aria-pressed="${staged}" ${(!staged && me.stats.treasury < 4) ? 'disabled' : ''}>${staged ? 'Patronage staged (cancel)' : 'Grant patronage (−4 TR)'}</button>
        </div>
      </div>`;
  }).join('');

  const cTabs = [
    ['FLOOR', floor ? 'Congress Floor · VOTE' : 'Congress Floor & Law'],
    ['MEGA', `Megaprojects (${(state.completedMegaprojects || []).filter(m => !m.stalled).length}/3)`],
    ['AUTH', `Independent Authorities (${INDEPENDENT_PORTS_DEF.length})`]
  ];
  const activeCSub = cTabs.some(([id]) => id === subTab) ? subTab : 'FLOOR';
  let cBody = '';
  if (activeCSub === 'FLOOR') {
    cBody = `
      <div class="p1-grid-2" style="flex:1;min-height:0">
        <section class="p1-panel" aria-label="Maritime Congress floor" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Maritime Congress</h3>
            <span class="mono p1-meta-note">Your delegates: <strong style="color:${VIOLET}">${myDel}</strong></span>
          </div>
          ${floorHtml}
        </section>
        <section class="p1-panel" aria-label="Active Congress resolutions" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Enacted resolutions</h3>
            <span class="mono p1-meta-note">${activeRes.length} active</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">${activeResHtml}</div>
        </section>
      </div>`;
  } else if (activeCSub === 'MEGA') {
    cBody = `
      <section class="p1-panel" aria-label="International megaprojects" style="flex:1;min-height:0;overflow-y:auto">
        <div class="p1-panel-head">
          <h3>International megaprojects</h3>
          <span class="mono p1-meta-note">${(state.completedMegaprojects || []).filter(m => !m.stalled).length} completed · Joint global races</span>
        </div>
        <div class="p1-grid-3">${megaHtml}</div>
      </section>`;
  } else {
    cBody = `
      <section class="p1-panel" aria-label="Independent ports and authorities" style="flex:1;min-height:0;overflow-y:auto">
        <div class="p1-panel-head">
          <h3>Independent authorities</h3>
          <span class="mono p1-meta-note">Earn backing via routes, escorts &amp; patronage</span>
        </div>
        <div class="p1-grid-2">${authHtml}</div>
      </section>`;
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;flex:none">
      <div class="seg-tabs mono" role="tablist" aria-label="Congress sections">
        ${cTabs.map(([id, label]) => `<button data-p2-csubtab="${id}" role="tab" aria-selected="${id === activeCSub}" class="seg-tab">${label}</button>`).join('')}
      </div>
      <span class="mono" style="font-size:10.5px;color:${VIOLET};font-weight:700">YOUR DELEGATES: ${myDel} · ${activeRes.length} ENACTED LAW${activeRes.length === 1 ? '' : 'S'}</span>
    </div>
    ${cBody}`;
}

export function renderDoctrineSpecialistsPane(state, stagedDoctrinePick, stagedSpecialistAction, subTab = 'DOCTRINES') {
  const meId = state.humanId;
  const me = state.blocs[meId];
  const myDoc = state.doctrines?.[meId] || { id: null, branchId: null, adoptedTurn: 0 };
  const mySpec = state.specialists?.[meId] || { active: null, cooldown: 0 };
  const mySp = state.softPower?.[meId] || 0;
  const myRes = state.resilience?.[meId] ?? Engine.computeResilience(state, meId);
  const swayed = Engine.computeSoftPowerSway(state, meId);
  const myDel = Engine.computeDelegates(state, meId, Engine.cabinetModifiers(state, meId).summitVoteBonus || 0);

  const doctrineCards = DOCTRINES_DEF.map(d => {
    const adopted = myDoc.id === d.id;
    const lockedOut = Boolean(myDoc.id) && !adopted;
    const stagedCore = stagedDoctrinePick?.doctrineId === d.id && !stagedDoctrinePick?.branchId;
    const canUnlockBranch = adopted && !myDoc.branchId && (state.turn - myDoc.adoptedTurn >= 2);
    return `
      <article class="p1-track-card" style="--v-col:${d.color};opacity:${lockedOut ? '0.52' : '1'}">
        <div class="p1-contract-top">
          <span style="color:${d.color}">${d.name}</span>
          <span class="mono p1-chip ${adopted ? 'ok' : ''}">${adopted ? (myDoc.branchId ? 'Tier II' : 'Adopted') : lockedOut ? 'Locked' : 'Available'}</span>
        </div>
        <div class="p1-upgrade-desc">${d.coreEffect}</div>
        <div class="p1-upgrade-tradeoff">Trade-off: ${d.tradeOff}</div>
        ${!myDoc.id ? `<button data-p2-doc="${d.id}" class="p1-action-btn" aria-pressed="${stagedCore}">${stagedCore ? 'Doctrine staged (cancel)' : `Adopt ${d.name}`}</button>` : ''}
        <div style="border-top:1px solid #1E263A;padding-top:8px;display:flex;flex-direction:column;gap:6px;margin-top:auto">
          <span class="mono" style="font-size:9.5px;color:#9AA3B8">TIER II BRANCHES ${adopted && !myDoc.branchId && !canUnlockBranch ? `(unlocks Turn ${myDoc.adoptedTurn + 2})` : ''}</span>
          ${d.branches.map(br => {
            const hasBr = myDoc.branchId === br.id;
            const stagedBr = stagedDoctrinePick?.branchId === br.id;
            return `
              <div style="padding:7px 9px;background:#121829;border-left:3px solid ${hasBr ? TEAL : d.color}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                  <strong style="font-size:11.5px">${br.name}</strong>
                  ${hasBr ? `<span class="mono p1-chip ok">Active</span>`
                    : canUnlockBranch ? `<button data-p2-branch="${d.id}:${br.id}" class="p1-choice-btn" aria-pressed="${stagedBr}">${stagedBr ? 'Staged' : 'Select'}</button>` : ''}
                </div>
                <div class="p1-meta-note" style="font-size:10.5px;margin-top:3px">${br.effect}</div>
              </div>`;
          }).join('')}
        </div>
      </article>`;
  }).join('');

  // Specialist Desk
  let specHtml = '';
  if (mySpec.active) {
    const sDef = SPECIALIST_MAP[mySpec.active.id];
    const rank = Engine.specialistRank(mySpec.active);
    const stagedInt = stagedSpecialistAction?.kind === 'INTERVENE';
    specHtml = `
      <div class="p1-upgrade-card" style="--u-col:${sDef.color}">
        <div class="p1-upgrade-top">
          <strong>${sDef.name}</strong>
          <span class="mono p1-chip ok">Rank ${rank} · XP ${mySpec.active.xp}</span>
        </div>
        <div class="p1-upgrade-desc"><strong>Sustained assignment:</strong> ${sDef.sustained}</div>
        <div class="p1-conc-bar warn" style="margin-top:4px">
          <strong>One-time intervention — ${sDef.interventionName}:</strong> ${sDef.intervention}
          (Expends specialist; 2-turn recruit cooldown.)
        </div>
        <button data-p2-spec-intervene="true" class="p1-action-btn" style="border-color:${AMBER};color:${stagedInt ? '#070A12' : AMBER};background:${stagedInt ? AMBER : 'transparent'}" aria-pressed="${stagedInt}">
          ${stagedInt ? `${sDef.interventionName} staged (cancel)` : `Trigger ${sDef.interventionName}`}
        </button>
      </div>`;
  } else if (mySpec.cooldown > 0) {
    specHtml = `<div class="p1-meta-note">Specialist office recruiting new candidates (${mySpec.cooldown} turn${mySpec.cooldown === 1 ? '' : 's'} cooldown remaining).</div>`;
  } else {
    specHtml = `<div class="p1-grid-2">${SPECIALISTS_DEF.map(sDef => {
      const staged = stagedSpecialistAction?.kind === 'RECRUIT' && stagedSpecialistAction.specialistId === sDef.id;
      return `
        <div class="p1-upgrade-card" style="--u-col:${sDef.color}">
          <div class="p1-upgrade-top"><strong>${sDef.name}</strong><span class="mono p1-chip">${sDef.recruitCost} TR</span></div>
          <div class="p1-meta-note"><strong>Sustained:</strong> ${sDef.sustained}</div>
          <div class="p1-meta-note"><strong>Intervention:</strong> ${sDef.interventionName} — ${sDef.intervention}</div>
          <button data-p2-spec-recruit="${sDef.id}" class="p1-action-btn" style="margin-top:auto" aria-pressed="${staged}" ${(!staged && me.stats.treasury < sDef.recruitCost) ? 'disabled' : ''}>
            ${staged ? `Recruiting ${sDef.name} (cancel)` : `Recruit ${sDef.name} (−${sDef.recruitCost} TR)`}
          </button>
        </div>`;
    }).join('')}</div>`;
  }

  // Soft Power & Resilience Ledger
  const pressurers = Object.keys(state.blocs)
    .filter(id => id !== meId && state.doctrines?.[id]?.id && state.doctrines[id].id !== myDoc.id && (state.softPower?.[id] || 0) > myRes)
    .map(id => `${state.blocs[id].code} (SP ${state.softPower[id]})`);

  const dTabs = [
    ['DOCTRINES', myDoc.id ? `National Doctrine · ${DOCTRINE_MAP[myDoc.id]?.name || 'Adopted'}` : 'National Doctrines (3)'],
    ['SPECIALISTS', `Specialists & Soft Power (${mySpec.active ? SPECIALIST_MAP[mySpec.active.id]?.name : 'Recruit'})`]
  ];
  const activeDSub = dTabs.some(([id]) => id === subTab) ? subTab : 'DOCTRINES';

  const dBody = activeDSub === 'DOCTRINES'
    ? `<div class="p1-grid-3" style="flex:1;min-height:0">${doctrineCards}</div>`
    : `<div style="display:grid;grid-template-columns:1.45fr 0.85fr;gap:12px;flex:1;min-height:0">
        <section class="p1-panel" aria-label="Specialist career" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Specialist career</h3>
            <span class="mono p1-meta-note">${mySpec.active ? 'Sustained or Intervention' : 'Recruit 1 specialist'}</span>
          </div>
          ${specHtml}
        </section>

        <section class="p1-panel" aria-label="Soft power and domestic resilience" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Soft power &amp; resilience</h3>
            <span class="mono p1-meta-note">Delegates: ${myDel}</span>
          </div>
          <div class="p1-preview-strip mono" style="grid-template-columns:repeat(3,minmax(0,1fr))">
            <div class="p1-metric"><span>Soft power</span><strong style="color:${AMBER}">${mySp}</strong></div>
            <div class="p1-metric"><span>Resilience</span><strong style="color:${TEAL}">${myRes}</strong></div>
            <div class="p1-metric"><span>Blocs swayed</span><strong style="color:${VIOLET}">${swayed.length} / 5</strong></div>
          </div>
          <div class="p1-conc-bar ${pressurers.length ? 'warn' : ''}">
            ${pressurers.length
              ? `<strong>Ideological pressure active:</strong> ${pressurers.join(', ')} exceed your Domestic Resilience (${myRes}), causing −2 Stability/turn. Counter by investing in Stability, building a Bonded Warehouse, or adopting Sovereign Industry.`
              : `<strong>Domestic resilience holds:</strong> No opposing-doctrine rival exceeds your Resilience (${myRes}).`}
          </div>
          <div class="p1-meta-note">
            ${swayed.length
              ? `Your Soft Power (${mySp}) currently sways: ${swayed.map(id => `${state.blocs[id].code} (Res ${state.resilience[id]})`).join(', ')}.`
              : 'Build Soft Power via treaties, Emergency Aid, Grain routes, Open Seas media reach, Megaprojects, or a Public Diplomat.'}
          </div>
        </section>
      </div>`;

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;flex:none">
      <div class="seg-tabs mono" role="tablist" aria-label="Doctrine sections">
        ${dTabs.map(([id, label]) => `<button data-p2-dsubtab="${id}" role="tab" aria-selected="${id === activeDSub}" class="seg-tab">${label}</button>`).join('')}
      </div>
      <span class="mono" style="font-size:10.5px;color:${TEAL};font-weight:700">SOFT POWER ${mySp} · RESILIENCE ${myRes} · SWAYED ${swayed.length}/5</span>
    </div>
    ${dBody}`;
}
