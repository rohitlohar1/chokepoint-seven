import {
  BLOCS_DEF, BLOC_MAP, STRAITS_DEF, STRAIT_MAP,
  STRATEGIC_COMMODITIES_DEF, RESEARCH_BRANCHES_DEF, TECH_MAP,
  TASKFORCE_MISSIONS_DEF, TASKFORCE_MISSION_MAP,
  WORLD_SHOCK_MAP, COVERT_OPS_DEF, COVERT_OP_MAP,
  LEGACY_TYPE_MAP, GEO_PROJECTS_DEF, SCENARIO_MAP,
  getCampaignStage
} from '../game/data.js';

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function renderCampaignPane(state, staged, relayCovertOps = null, subTab = 'TECH_SUPPLY') {
  const meId = state.humanId;
  const me = state.blocs[meId];
  const rState = state.research?.[meId] || { unlocked: [], activeTechId: null, progress: {} };
  const sc = state.supplyChains?.[meId] || { stockpiles: { energy: 60, grain: 60, semis: 60, minerals: 60 }, lastShortages: [] };
  const tfs = state.taskforces?.[meId] || [];
  const shocks = state.worldShocks || [];
  const legacies = state.legacies || [];
  const covertList = state.mode === 'RELAY' && Array.isArray(relayCovertOps)
    ? relayCovertOps
    : (state.covertOps || []).filter(o => o.ownerId === meId || o.exposed);
  const stage = getCampaignStage(state.turn, state.maxTurns || 15);
  const scenario = SCENARIO_MAP[state.scenarioId] || SCENARIO_MAP.STANDARD;
  const rivals = BLOCS_DEF.filter(b => b.id !== meId);

  // 1. Focused Research Branches
  const researchHtml = RESEARCH_BRANCHES_DEF.map(branch => {
    const cards = branch.techs.map(tech => {
      const unlocked = rState.unlocked.includes(tech.id);
      const reqMet = !tech.requires || rState.unlocked.includes(tech.requires);
      const prog = unlocked ? tech.cost : (rState.progress?.[tech.id] || 0);
      const pct = Math.min(100, Math.round((prog / tech.cost) * 100));
      const picked = staged.researchAction?.techId === tech.id;
      return `
        <div class="p1-contract-row" style="border-left-color:${branch.color};opacity:${reqMet || unlocked ? 1 : 0.55};padding:6px 8px;gap:4px">
          <div class="p1-contract-top" style="font-size:11px">
            <span>T${tech.tier} · ${esc(tech.name)}</span>
            <span class="mono p1-chip ${unlocked ? 'ok' : picked ? 'warn' : ''}">${unlocked ? 'UNLOCKED' : `${prog}/${tech.cost} TR`}</span>
          </div>
          <div class="p1-bar-track"><div class="p1-bar-fill" style="width:${pct}%;background:${branch.color}"></div></div>
          <div class="p1-contract-sub" style="font-size:10px;line-height:1.28">${esc(tech.summary)}</div>
          ${!unlocked ? `
            <div style="margin-top:2px">
              <button data-p3-research="${tech.id}" class="p1-choice-btn mono" style="padding:3px 7px;font-size:9.5px" aria-pressed="${picked}" ${!reqMet || me.stats.treasury < 4 ? 'disabled' : ''}>
                ${picked ? 'Staged: Fund 4 TR ✓' : reqMet ? 'Fund 4 TR' : 'Requires Tier 1'}
              </button>
            </div>` : ''}
        </div>`;
    }).join('');
    return `
      <div style="display:flex;flex-direction:column;gap:6px">
        <div class="mono" style="font-size:10px;font-weight:700;color:${branch.color};letter-spacing:0.08em">${esc(branch.name.toUpperCase())}</div>
        ${cards}
      </div>`;
  }).join('');

  // 2. Strategic Supply Chains
  const hasSubst = rState.unlocked.includes('GRID_AUTONOMY') || state.doctrines?.[meId]?.branchId === 'SOV_AUTARKY';
  const supplyHtml = STRATEGIC_COMMODITIES_DEF.map(com => {
    const val = sc.stockpiles?.[com.id] ?? 60;
    const low = val < 25;
    const buyPicked = staged.supplyAction?.kind === 'STOCKPILE' && staged.supplyAction?.commodity === com.id;
    const relPicked = staged.supplyAction?.kind === 'RELEASE_RESERVE' && staged.supplyAction?.commodity === com.id;
    return `
      <div class="p1-contract-row" style="border-left-color:${low ? '#FF5436' : com.color}">
        <div class="p1-contract-top">
          <span>${esc(com.name)}</span>
          <span class="mono p1-chip ${low ? 'danger' : val >= 60 ? 'ok' : 'warn'}">${val}/100${low ? ' · SHORTAGE' : ''}</span>
        </div>
        <div class="p1-bar-track"><div class="p1-bar-fill" style="width:${val}%;background:${low ? '#FF5436' : com.color}"></div></div>
        <div class="p1-contract-sub">${esc(com.shortageEffect)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
          <button data-p3-supply="STOCKPILE:${com.id}" class="p1-choice-btn mono" aria-pressed="${buyPicked}" ${me.stats.treasury < 3 ? 'disabled' : ''}>${buyPicked ? 'Staged Buy ✓' : 'Buy +18 (3 TR)'}</button>
          <button data-p3-supply="RELEASE_RESERVE:${com.id}" class="p1-choice-btn mono" aria-pressed="${relPicked}" ${val < 10 ? 'disabled' : ''}>${relPicked ? 'Staged Reserve ✓' : 'Release Reserve'}</button>
        </div>
      </div>`;
  }).join('');

  // 3. Persistent Naval Taskforces
  const tfHtml = tfs.map((tf, idx) => {
    const stagedTf = staged.taskforceAction?.tfIndex === idx ? staged.taskforceAction : null;
    const curStrait = stagedTf ? stagedTf.straitId : tf.straitId;
    const curMission = stagedTf ? stagedTf.mission : tf.mission;
    const mDef = TASKFORCE_MISSION_MAP[curMission] || TASKFORCE_MISSION_MAP.DOCKED;
    return `
      <div class="p1-contract-row" style="border-left-color:${mDef.color}">
        <div class="p1-contract-top">
          <span>${esc(tf.name)}</span>
          <span class="mono p1-chip ${tf.repairTurns > 0 ? 'danger' : curMission === 'DOCKED' ? '' : 'blue'}">
            ${tf.repairTurns > 0 ? `REPAIR ${tf.repairTurns}T` : esc(mDef.name.toUpperCase())}
          </span>
        </div>
        <div class="p1-contract-sub mono">
          <span>Lane: ${esc(STRAIT_MAP[curStrait]?.title || curStrait)}</span>
          <span>Fuel: ${tf.fuel}%</span>
          <span>Readiness: ${tf.readiness}%</span>
          ${stagedTf ? '<span class="p1-chip warn">STAGED MOVE</span>' : ''}
        </div>
        ${tf.repairTurns === 0 ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">
            <select data-p3-tf-strait="${idx}" class="p1-select" aria-label="Taskforce lane">
              ${STRAITS_DEF.map(st => `<option value="${st.id}" ${curStrait === st.id ? 'selected' : ''}>${esc(st.title)}</option>`).join('')}
            </select>
            <select data-p3-tf-mission="${idx}" class="p1-select" aria-label="Taskforce mission">
              ${TASKFORCE_MISSIONS_DEF.map(m => `<option value="${m.id}" ${curMission === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
            </select>
          </div>` : `<div class="p1-meta-note">Drydocked at home port (${tf.repairTurns} turn(s) remaining).</div>`}
      </div>`;
  }).join('');

  // 4. Conditional World Shocks + Geography Projects
  const shockHtml = shocks.length ? shocks.map(w => {
    const wDef = WORLD_SHOCK_MAP[w.type];
    const picked = staged.worldShockAction?.shockId === w.id;
    return `
      <div class="p1-contract-row" style="border-left-color:${wDef.color}">
        <div class="p1-contract-top">
          <span>${esc(wDef.name)} · ${esc(STRAIT_MAP[w.straitId]?.title || w.straitId)}</span>
          <span class="mono p1-chip ${w.status === 'ACTIVE' ? 'danger' : 'warn'}">${w.status === 'ACTIVE' ? `ACTIVE (${w.turnsLeft}T)` : 'TELEGRAPHED'}</span>
        </div>
        <div class="p1-contract-sub">${esc(w.reason)} ${esc(wDef.summary)}</div>
        <div style="margin-top:4px">
          <button data-p3-shock="${w.id}" class="p1-choice-btn mono" aria-pressed="${picked}" ${me.stats.treasury < wDef.interventionCost ? 'disabled' : ''}>
            ${picked ? 'Staged Intervention ✓' : `Intervene (${wDef.interventionCost} TR → +3 Cred, +3 SP)`}
          </button>
        </div>
      </div>`;
  }).join('') : `<div class="p1-meta-note">No active or telegraphed world shocks. Max 2 simultaneous shocks can occur.</div>`;

  const geoHtml = GEO_PROJECTS_DEF.map(gpDef => {
    const gp = state.geoProjects?.[gpDef.id] || { goal: gpDef.goal, progressByBloc: {}, ownerId: null };
    const myPts = gp.progressByBloc?.[meId] || 0;
    const leader = Object.entries(gp.progressByBloc || {}).sort((a, b) => b[1] - a[1])[0];
    const pct = gp.ownerId ? 100 : Math.min(100, Math.round(((leader?.[1] || 0) / gp.goal) * 100));
    const p4 = staged.geoProjectAction?.projectId === gpDef.id && staged.geoProjectAction?.amount === 4;
    const p7 = staged.geoProjectAction?.projectId === gpDef.id && staged.geoProjectAction?.amount === 7;
    return `
      <div class="p1-contract-row" style="border-left-color:${gpDef.color}">
        <div class="p1-contract-top">
          <span>${esc(gpDef.name)}</span>
          <span class="mono p1-chip ${gp.ownerId ? 'ok' : ''}">
            ${gp.ownerId ? `BUILT BY ${BLOC_MAP[gp.ownerId]?.code || gp.ownerId}` : `You ${myPts}/${gp.goal} pts`}
          </span>
        </div>
        <div class="p1-bar-track"><div class="p1-bar-fill" style="width:${pct}%;background:${gpDef.color}"></div></div>
        <div class="p1-contract-sub">${esc(gpDef.summary)}</div>
        ${!gp.ownerId ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
            <button data-p3-geo="${gpDef.id}:4" class="p1-choice-btn mono" aria-pressed="${p4}" ${me.stats.treasury < 4 ? 'disabled' : ''}>${p4 ? 'Staged +3 pts ✓' : 'Fund 4 TR (+3 pts)'}</button>
            <button data-p3-geo="${gpDef.id}:7" class="p1-choice-btn mono" aria-pressed="${p7}" ${me.stats.treasury < 7 ? 'disabled' : ''}>${p7 ? 'Staged +6 pts ✓' : 'Fund 7 TR (+6 pts)'}</button>
          </div>` : ''}
      </div>`;
  }).join('');

  // 5. Maritime Legacies
  const unclaimedLegacies = legacies.filter(l => !l.claimedBy);
  const legacyHtml = unclaimedLegacies.length ? unclaimedLegacies.map(l => {
    const tDef = LEGACY_TYPE_MAP[l.type];
    const isSel = c => staged.legacyAction?.legacyId === l.id && staged.legacyAction?.choice === c;
    return `
      <div class="p1-contract-row" style="border-left-color:${tDef.color}">
        <div class="p1-contract-top">
          <span>${esc(l.title)} · ${esc(STRAIT_MAP[l.straitId]?.title || l.straitId)}</span>
          <span class="mono p1-chip">${esc(tDef.name.toUpperCase())}</span>
        </div>
        <div class="p1-contract-sub">${esc(l.detail)}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
          <button data-p3-legacy="${l.id}:SALVAGE" class="p1-choice-btn mono" aria-pressed="${isSel('SALVAGE')}">Salvage (+7 TR)</button>
          <button data-p3-legacy="${l.id}:PRESERVE" class="p1-choice-btn mono" aria-pressed="${isSel('PRESERVE')}">Preserve (+6 SP, +4 Stab)</button>
          <button data-p3-legacy="${l.id}:PUBLISH" class="p1-choice-btn mono" aria-pressed="${isSel('PUBLISH')}">Publish (+5 Cred, +4 Intel)</button>
        </div>
      </div>`;
  }).join('') : `<div class="p1-meta-note">No unclaimed maritime legacies yet. Clashes, interventions, and exposed plots leave persistent sites on the map.</div>`;

  // 6. Covert Operations
  const covertTarget = staged.covertTargetId || rivals[0]?.id || 'EAR';
  const covertBadge = state.mode === 'RELAY' ? 'SERVER-SEALED' : 'LOCAL FOG-OF-WAR';
  const hasPrepOp = covertList.some(o => o.ownerId === meId && o.status === 'PREP');
  const covertLogHtml = covertList.slice(-4).reverse().map(o => `
    <div class="p1-contract-row" style="border-left-color:${o.exposed ? '#FF5436' : '#B58CFF'}">
      <div class="p1-contract-top">
        <span>${esc(COVERT_OP_MAP[o.opType]?.name || o.opType)} · ${o.ownerId === meId ? `vs ${BLOC_MAP[o.targetId]?.code || o.targetId}` : `by ${BLOC_MAP[o.ownerId]?.code || o.ownerId}`}</span>
        <span class="mono p1-chip ${o.exposed ? 'danger' : o.status === 'DONE' ? 'ok' : 'warn'}">${o.status === 'PREP' ? `PREP ${o.prepLeft}T` : o.status}</span>
      </div>
      <div class="p1-contract-sub">${esc(o.report || 'Agents in position.')}</div>
    </div>`).join('');

  const subTabs = [
    ['TECH_SUPPLY', 'Research & Supply'],
    ['FLEETS_SHOCKS', `Fleets & Shocks${shocks.length ? ` (${shocks.length})` : ''}`],
    ['GEO_LEGACIES', `Geography & Legacies${unclaimedLegacies.length ? ` (${unclaimedLegacies.length})` : ''}`],
    ['COVERT', `Covert Ops (${covertBadge})`]
  ];
  const activeSub = subTabs.some(([id]) => id === subTab) ? subTab : 'TECH_SUPPLY';

  let bodyHtml = '';
  if (activeSub === 'TECH_SUPPLY') {
    bodyHtml = `
      <div class="p1-grid-2" style="flex:1;min-height:0">
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Focused Research Branches</h3>
            <span class="p1-meta-note mono">4 TR / turn · competes with defense</span>
          </div>
          <div class="p1-grid-2" style="gap:8px">${researchHtml}</div>
        </div>
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Strategic Supply Chains</h3>
            <span class="p1-meta-note mono">${hasSubst ? 'Substitution Active (−50% shock)' : 'Shortage below 25'}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">${supplyHtml}</div>
        </div>
      </div>`;
  } else if (activeSub === 'FLEETS_SHOCKS') {
    bodyHtml = `
      <div class="p1-grid-2" style="flex:1;min-height:0">
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Persistent Naval Taskforces</h3>
            <span class="p1-meta-note mono">Fuel, range &amp; readiness persist</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">${tfHtml}</div>
        </div>
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Conditional World Shocks</h3>
            <span class="p1-meta-note mono">${shocks.length} active/telegraphed · cap 2</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">${shockHtml}</div>
        </div>
      </div>`;
  } else if (activeSub === 'GEO_LEGACIES') {
    bodyHtml = `
      <div class="p1-grid-2" style="flex:1;min-height:0">
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Projects That Change Geography</h3>
            <span class="p1-meta-note mono">Permanent global corridor shifts</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">${geoHtml}</div>
        </div>
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Maritime Legacies</h3>
            <span class="p1-meta-note mono">${unclaimedLegacies.length} site(s) on map</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">${legacyHtml}</div>
        </div>
      </div>`;
  } else {
    bodyHtml = `
      <div class="p1-grid-2" style="flex:1;min-height:0">
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Stage Covert Operation</h3>
            <span class="mono p1-chip ${state.mode === 'RELAY' ? 'ok' : 'violet'}">${covertBadge}</span>
          </div>
          <div class="p1-meta-note">${state.mode === 'RELAY'
            ? 'Relay mode seals covert cells on the server with private CSPRNG and filtered per-seat views.'
            : 'Solo/Hotseat applies fog-of-war filtering per active chair; Relay multiplayer seals covert ops server-side.'}</div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <label class="mono" style="font-size:10px;color:#9AA3B8">Target:</label>
            <select id="p3-covert-target" class="p1-select" style="width:auto;min-width:190px">
              ${rivals.map(r => `<option value="${r.id}" ${r.id === covertTarget ? 'selected' : ''}>${esc(r.name)} (${r.code})</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">
            ${COVERT_OPS_DEF.map(op => {
              const picked = staged.covertAction?.opType === op.id;
              return `
                <div class="p1-contract-row" style="border-left-color:${op.color}">
                  <div class="p1-contract-top">
                    <span>${esc(op.name)}</span>
                    <button data-p3-covert="${op.id}" class="p1-choice-btn mono" aria-pressed="${picked}" ${hasPrepOp || me.stats.treasury < op.cost ? 'disabled' : ''}>
                      ${picked ? 'Staged ✓' : `Stage (${op.cost} TR · ${op.prepTurns}T)`}
                    </button>
                  </div>
                  <div class="p1-contract-sub">${esc(op.summary)}</div>
                </div>`;
            }).join('')}
          </div>
        </div>
        <div class="p1-panel" style="min-height:0;overflow-y:auto">
          <div class="p1-panel-head">
            <h3>Active Cells &amp; Intelligence Dossiers</h3>
            <span class="p1-meta-note mono">${covertList.length} visible to your chair</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px">${covertLogHtml || '<div class="p1-meta-note">No active or exposed covert dossiers yet.</div>'}</div>
        </div>
      </div>`;
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;flex:none">
      <div class="seg-tabs mono" role="tablist" aria-label="Campaign sections">
        ${subTabs.map(([id, label]) => `<button data-p3-subtab="${id}" role="tab" aria-selected="${id === activeSub}" class="seg-tab">${esc(label)}</button>`).join('')}
      </div>
      <span class="mono" style="font-size:10.5px;color:#2FD6B5;font-weight:700">${esc(stage.name.toUpperCase())} (T${stage.from}–T${stage.to}) · ${esc(scenario.name.toUpperCase())}</span>
    </div>
    ${bodyHtml}`;
}

export function renderDebriefChronicle(state) {
  const entries = (state.chronicle || []).slice().reverse();
  const breaches = entries.filter(e => e.category === 'BREACH').length;
  const geoBuilt = Object.values(state.geoProjects || {}).filter(g => g.ownerId).length;
  const techs = state.research?.[state.humanId]?.unlocked?.length || 0;
  const protectedRoutes = state.blocMeta?.[state.humanId]?.completedProtectedContracts || 0;
  const scenario = SCENARIO_MAP[state.scenarioId] || SCENARIO_MAP.STANDARD;

  return `
    <section class="p1-panel" style="margin-top:14px">
      <div class="p1-panel-head">
        <h3>Campaign Chronicle &amp; Turning Points</h3>
        <span class="mono p1-chip blue">${esc(scenario.name)} · ${state.maxTurns}T · SEED ${state.seed}</span>
      </div>
      <div class="p1-preview-strip">
        <div class="p1-metric"><span class="mono">TURNING POINTS</span><strong class="mono">${entries.length}</strong></div>
        <div class="p1-metric"><span class="mono">PROMISES BROKEN</span><strong class="mono" style="color:${breaches ? '#FF5436' : '#2FD6B5'}">${breaches}</strong></div>
        <div class="p1-metric"><span class="mono">PROTECTED ROUTES</span><strong class="mono">${protectedRoutes}</strong></div>
        <div class="p1-metric"><span class="mono">TECHS / GEO PROJECTS</span><strong class="mono">${techs} / ${geoBuilt}</strong></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;max-height:280px;overflow-y:auto">
        ${entries.length ? entries.map(e => `
          <div class="p1-contract-row" style="border-left-color:${e.tone === 'positive' ? '#2FD6B5' : e.tone === 'negative' ? '#FF5436' : '#5B8CFF'}">
            <div class="p1-contract-top">
              <span>T${e.turn} · ${esc(e.title)}</span>
              <span class="mono p1-chip">${esc(e.category)}</span>
            </div>
            <div class="p1-contract-sub">${esc(e.detail)}</div>
          </div>`).join('') : '<div class="p1-meta-note">No major turning points recorded.</div>'}
      </div>
    </section>`;
}
