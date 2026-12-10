import {
  BLOCS_DEF, BLOC_MAP, STRAITS_DEF, STRAIT_MAP, CARGO_MAP,
  STRATEGIC_COMMODITIES_DEF, COMMODITY_MAP,
  RESEARCH_BRANCHES_DEF, TECHS_DEF, TECH_MAP,
  STRAIT_ADJACENCY, TASKFORCE_MISSIONS_DEF, TASKFORCE_MISSION_MAP,
  MAX_ACTIVE_WORLD_SHOCKS, WORLD_SHOCKS_DEF, WORLD_SHOCK_MAP,
  COVERT_OPS_DEF, COVERT_OP_MAP,
  LEGACY_TYPES_DEF, LEGACY_TYPE_MAP,
  GEO_PROJECTS_DEF, GEO_PROJECT_MAP,
  SCENARIO_MAP, INDEPENDENT_PORTS_DEF
} from './data.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));

export function hasTech(state, blocId, techId) {
  return Boolean(state.research?.[blocId]?.unlocked?.includes(techId));
}

export function geoProjectOwner(state, projectId) {
  return state.geoProjects?.[projectId]?.ownerId || null;
}

export function hasGeoProject(state, projectId) {
  return Boolean(state.geoProjects?.[projectId]?.ownerId);
}

export function straitDistance(fromId, toId) {
  if (!fromId || !toId) return 0;
  if (fromId === toId) return 0;
  const visited = new Set([fromId]);
  const queue = [[fromId, 0]];
  while (queue.length) {
    const [cur, d] = queue.shift();
    for (const next of STRAIT_ADJACENCY[cur] || []) {
      if (next === toId) return d + 1;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([next, d + 1]);
      }
    }
  }
  return 3;
}

export function recordChronicle(state, { category, title, detail, actorId = null, tone = 'neutral' }) {
  if (!Array.isArray(state.chronicle)) state.chronicle = [];
  if (state.chronicle.length >= 120) state.chronicle.shift();
  state.chronicle.push({
    turn: state.turn,
    category: String(category || 'EVENT').slice(0, 24),
    title: String(title || '').slice(0, 120),
    detail: String(detail || '').slice(0, 280),
    actorId: actorId && BLOC_MAP[actorId] ? actorId : null,
    tone: ['positive', 'negative', 'neutral'].includes(tone) ? tone : 'neutral'
  });
}

export function initPhase3State(state, rng, scenarioId = 'STANDARD') {
  const validScenario = SCENARIO_MAP[scenarioId] ? scenarioId : 'STANDARD';
  state.scenarioId = validScenario;

  // 1. Focused research branches
  state.research = {};
  // 2. Strategic supply chains
  state.supplyChains = {};
  // 3. Persistent naval taskforces (2 per bloc)
  state.taskforces = {};

  for (const def of BLOCS_DEF) {
    state.research[def.id] = { unlocked: [], activeTechId: null, progress: {} };

    // Tailored initial commodity stockpiles by geography/mandate
    const base = { energy: 62, grain: 64, semis: 58, minerals: 60 };
    if (def.archetype === 'EXPORTER') { base.energy = 78; base.minerals = 72; }
    if (def.archetype === 'INSURANCE') { base.semis = 68; base.grain = 70; }
    if (def.archetype === 'ESCORT') { base.semis = 72; base.energy = 66; }
    if (def.homeId === 'taiwan' || def.homeId === 'malacca') base.semis = Math.max(base.semis, 70);
    if (def.homeId === 'hormuz') base.energy = Math.max(base.energy, 78);
    if (def.homeId === 'natl' || def.homeId === 'panama') base.grain = Math.max(base.grain, 72);

    state.supplyChains[def.id] = {
      stockpiles: base,
      reserveActive: false,
      lastShortages: []
    };

    state.taskforces[def.id] = [
      {
        id: `${def.id}-TF1`,
        name: `${def.code} 1st Fleet`,
        straitId: def.homeId,
        mission: 'DOCKED',
        readiness: 92,
        fuel: 100,
        repairTurns: 0,
        turnsDeployed: 0
      },
      {
        id: `${def.id}-TF2`,
        name: `${def.code} Patrol Sqdn`,
        straitId: def.homeId,
        mission: 'DOCKED',
        readiness: 85,
        fuel: 100,
        repairTurns: 0,
        turnsDeployed: 0
      }
    ];
  }

  // 4. Conditional world shocks (telegraphed -> active, capped at MAX_ACTIVE_WORLD_SHOCKS)
  state.worldShocks = [];
  state.nextShockSeq = 1;

  // 5. Covert operations (filtered in viewFor; server-sealed in Relay mode)
  state.covertOps = [];
  state.nextCovertSeq = 1;

  // 6. Maritime legacies (wreck sites, memorials, investigation dossiers on the map)
  state.legacies = [];
  state.nextLegacySeq = 1;

  // 7. Geography-changing mega-infrastructure projects
  state.geoProjects = {};
  for (const gp of GEO_PROJECTS_DEF) {
    state.geoProjects[gp.id] = {
      id: gp.id,
      goal: gp.goal,
      progressByBloc: {},
      ownerId: null,
      completedTurn: 0
    };
  }

  // 8. Campaign chronicle
  state.chronicle = [];
  recordChronicle(state, {
    category: 'CAMPAIGN',
    title: `${SCENARIO_MAP[validScenario].name} opened (${state.maxTurns} turns)`,
    detail: SCENARIO_MAP[validScenario].summary,
    tone: 'neutral'
  });

  // Apply scenario-specific starting world conditions
  if (validScenario === 'HORMUZ_SHOCK') {
    state.tension = Math.min(100, state.tension + 16);
    state.prevTension = state.tension;
    state.straits.hormuz.status = 'contested';
    state.straits.hormuz.trade = Math.max(6, Math.trunc(state.straits.hormuz.baseTrade * 0.72));
    for (const def of BLOCS_DEF) {
      if (def.homeId !== 'hormuz') {
        state.supplyChains[def.id].stockpiles.energy = clamp(state.supplyChains[def.id].stockpiles.energy - 28, 22, 100);
      }
    }
    state.worldShocks.push({
      id: `WS${state.nextShockSeq++}`,
      type: 'PIRACY_SURGE',
      straitId: 'hormuz',
      status: 'TELEGRAPHED',
      turnsLeft: 3,
      createdTurn: 1,
      reason: 'Energy price volatility attracted irregular raiders around Hormuz.'
    });
  } else if (validScenario === 'SEMICONDUCTOR_SIEGE') {
    state.tension = Math.min(100, state.tension + 14);
    state.prevTension = state.tension;
    state.straits.taiwan.status = 'contested';
    state.straits.taiwan.trade = Math.max(6, Math.trunc(state.straits.taiwan.baseTrade * 0.72));
    for (const def of BLOCS_DEF) {
      state.supplyChains[def.id].stockpiles.semis = clamp(state.supplyChains[def.id].stockpiles.semis - 26, 22, 100);
      state.supplyChains[def.id].stockpiles.minerals = clamp(state.supplyChains[def.id].stockpiles.minerals - 18, 26, 100);
    }
  } else if (validScenario === 'COALITION_COLD_WAR') {
    const docSplit = {
      OPEN_SEAS: ['PRC', 'EUF', 'NAU', 'IPC'],
      SOVEREIGN_INDUSTRY: ['EAR', 'SAU', 'SAP', 'ACB'],
      SECURITY_COMPACT: ['ERF', 'GEB', 'LVM', 'NAC']
    };
    for (const [docId, ids] of Object.entries(docSplit)) {
      for (const id of ids) {
        if (id !== state.humanId && state.doctrines?.[id]) {
          state.doctrines[id].id = docId;
          state.doctrines[id].adoptedTurn = 1;
        }
      }
    }
    for (const aDef of INDEPENDENT_PORTS_DEF) {
      if (state.authorities?.[aDef.id]) {
        state.authorities[aDef.id].standing.PRC = 44;
        state.authorities[aDef.id].standing.EAR = 44;
      }
    }
  }
}

export function spawnLegacySite(state, { type, straitId, title, detail, attributedBlocId = null }) {
  if (!LEGACY_TYPE_MAP[type] || !STRAIT_MAP[straitId]) return null;
  if (!Array.isArray(state.legacies)) state.legacies = [];
  // Cap active unclaimed + resolved legacies to 8
  const unclaimed = state.legacies.filter(l => !l.claimedBy);
  if (unclaimed.length >= 6) return null;
  if (state.legacies.length >= 8) {
    const idx = state.legacies.findIndex(l => l.claimedBy);
    if (idx >= 0) state.legacies.splice(idx, 1);
    else return null;
  }
  const site = {
    id: `LG${state.nextLegacySeq++}`,
    type,
    straitId,
    title: String(title).slice(0, 96),
    detail: String(detail).slice(0, 220),
    createdTurn: state.turn,
    attributedBlocId: attributedBlocId && BLOC_MAP[attributedBlocId] ? attributedBlocId : null,
    claimedBy: null,
    claimChoice: null
  };
  state.legacies.push(site);
  return site;
}

export function getActiveShockOnStrait(state, straitId, type = null) {
  return (state.worldShocks || []).find(w =>
    w.status === 'ACTIVE' && w.straitId === straitId && (!type || w.type === type)
  ) || null;
}

export function getTaskforcesOnStrait(state, straitId, mission = null) {
  const out = [];
  for (const [blocId, list] of Object.entries(state.taskforces || {})) {
    for (const tf of list) {
      if (tf.straitId === straitId && tf.repairTurns === 0 && (!mission || tf.mission === mission)) {
        out.push({ blocId, tf });
      }
    }
  }
  return out;
}

export function resolvePhase3PreMilitary(state, plans, rng, addAftermath) {
  // Process human chairs first (deterministically by ID), then AI chairs, so contested claims (legacies/shocks) never get sniped purely by array index
  const orderedBlocs = [...BLOCS_DEF].sort((a, b) => {
    const ah = state.blocs[a.id]?.isHuman ? 0 : 1;
    const bh = state.blocs[b.id]?.isHuman ? 0 : 1;
    return ah - bh || a.id.localeCompare(b.id);
  });
  for (const def of orderedBlocs) {
    const bId = def.id;
    const bloc = state.blocs[bId];
    const plan = plans[bId];
    if (!plan) continue;

    // 1. Focused Research Funding (4 TR per turn toward unlocked tech; competes directly with immediate defense)
    if (plan.researchAction && TECH_MAP[plan.researchAction.techId]) {
      const tech = TECH_MAP[plan.researchAction.techId];
      const rState = state.research[bId];
      const already = rState.unlocked.includes(tech.id);
      const reqOK = !tech.requires || rState.unlocked.includes(tech.requires);
      if (!already && reqOK && bloc.stats.treasury >= 4) {
        bloc.stats.treasury = clamp(bloc.stats.treasury - 4, 0, 140);
        rState.activeTechId = tech.id;
        const cur = (rState.progress[tech.id] || 0) + 4;
        if (cur >= tech.cost) {
          rState.unlocked.push(tech.id);
          rState.progress[tech.id] = tech.cost;
          rState.activeTechId = null;
          bloc.stats.influence = clamp(bloc.stats.influence + 2, 0, 100);
          addAftermath(bId, 'RESEARCH', `Unlocked: ${tech.name}`, '−4 TR · +2 Inf', tech.summary, 'positive');
          recordChronicle(state, {
            category: 'RESEARCH',
            title: `${bloc.code} unlocked ${tech.name}`,
            detail: tech.summary,
            actorId: bId,
            tone: 'positive'
          });
        } else {
          rState.progress[tech.id] = cur;
          addAftermath(bId, 'RESEARCH', `Funded ${tech.name}`, `−4 TR (${cur}/${tech.cost})`, `${tech.branchName} branch advanced.`, 'neutral');
        }
      }
    }

    // Passive Tech yields
    if (hasTech(state, bId, 'SIGINT_FUSION')) {
      bloc.stats.intel = clamp(bloc.stats.intel + 2, 0, 100);
    }

    // 2. Strategic Supply Actions (emergency stockpile purchase or reserve release)
    const sc = state.supplyChains[bId];
    sc.reserveActive = false;
    if (plan.supplyAction && COMMODITY_MAP[plan.supplyAction.commodity]) {
      const { kind, commodity } = plan.supplyAction;
      const cDef = COMMODITY_MAP[commodity];
      if (kind === 'STOCKPILE' && bloc.stats.treasury >= 3) {
        bloc.stats.treasury = clamp(bloc.stats.treasury - 3, 0, 140);
        sc.stockpiles[commodity] = clamp(sc.stockpiles[commodity] + 18, 0, 100);
        addAftermath(bId, 'SUPPLY', `Emergency ${cDef.name} Buy`, '−3 TR · +18 stock', `Replenished ${cDef.name} strategic reserve.`, 'positive');
      } else if (kind === 'RELEASE_RESERVE' && sc.stockpiles[commodity] >= 10) {
        sc.reserveActive = true;
        sc.stockpiles[commodity] = clamp(sc.stockpiles[commodity] - 8, 0, 100);
        bloc.stats.stability = clamp(bloc.stats.stability + 2, 0, 100);
        addAftermath(bId, 'SUPPLY', `Strategic ${cDef.name} Release`, '+2 Stab · −8 stock', 'Buffered domestic markets against chokepoint shocks.', 'positive');
      }
    }

    // 3. Persistent Naval Taskforce Deployment
    const tfList = state.taskforces[bId] || [];
    if (plan.taskforceAction && (plan.taskforceAction.tfIndex === 0 || plan.taskforceAction.tfIndex === 1)) {
      const { tfIndex, straitId, mission } = plan.taskforceAction;
      const tf = tfList[tfIndex];
      if (tf && tf.repairTurns === 0 && STRAIT_MAP[straitId] && TASKFORCE_MISSION_MAP[mission]) {
        const dist = straitDistance(tf.straitId, straitId);
        const altFuel = hasTech(state, bId, 'ALT_FUELS');
        const transitFuel = Math.round(dist * (altFuel ? 7 : 11));
        if (mission === 'DOCKED') {
          tf.straitId = bloc.homeId;
          tf.mission = 'DOCKED';
          tf.turnsDeployed = 0;
          addAftermath(bId, 'FLEET', `${tf.name} Recalled`, 'Docked', `Refueling and refitting at ${STRAIT_MAP[bloc.homeId].title}.`, 'neutral');
        } else if (tf.fuel >= transitFuel + 6) {
          tf.straitId = straitId;
          tf.mission = mission;
          tf.fuel = clamp(tf.fuel - transitFuel, 0, 100);
          tf.turnsDeployed = Math.min(45, tf.turnsDeployed + 1);
          addAftermath(bId, 'FLEET', `${tf.name} → ${TASKFORCE_MISSION_MAP[mission].name}`, STRAIT_MAP[straitId].title, `Fuel ${tf.fuel}% · Readiness ${tf.readiness}%`, 'neutral');
        }
      }
    }

    // Tick fuel, readiness, repairs for both taskforces
    const hasYard = state.ports?.[bId]?.upgrades?.includes('yard');
    const fastRepair = hasTech(state, bId, 'PREDICTIVE_YARDS');
    const altFuel = hasTech(state, bId, 'ALT_FUELS');
    for (const tf of tfList) {
      if (tf.repairTurns > 0) {
        tf.repairTurns = Math.max(0, tf.repairTurns - (fastRepair ? 2 : 1));
        tf.fuel = clamp(tf.fuel + 35, 0, 100);
        tf.readiness = clamp(tf.readiness + (fastRepair ? 40 : 25), 0, 100);
        if (tf.repairTurns === 0) tf.mission = 'DOCKED';
        continue;
      }
      if (tf.mission === 'DOCKED') {
        tf.fuel = clamp(tf.fuel + (hasYard ? 48 : 38), 0, 100);
        tf.readiness = clamp(tf.readiness + (hasYard ? 36 : 26) + (fastRepair ? 10 : 0), 0, 100);
        tf.turnsDeployed = 0;
      } else {
        const mDef = TASKFORCE_MISSION_MAP[tf.mission];
        const burn = Math.round(mDef.fuelBurn * (altFuel ? 0.65 : 1));
        tf.fuel = clamp(tf.fuel - burn, 0, 100);
        tf.readiness = clamp(tf.readiness + mDef.readinessDelta, 0, 100);
        tf.turnsDeployed = Math.min(45, tf.turnsDeployed + 1);
        if (tf.mission === 'RECON') {
          bloc.stats.intel = clamp(bloc.stats.intel + 1, 0, 100);
        }
        if (tf.fuel < 15 || tf.readiness < 20) {
          tf.straitId = bloc.homeId;
          tf.mission = 'DOCKED';
          tf.repairTurns = fastRepair ? 1 : 2;
          addAftermath(bId, 'FLEET', `${tf.name} Forced Refit`, `${tf.repairTurns}T repair`, 'Exhausted fuel/readiness on extended patrol.', 'negative');
        }
      }
    }

    // 4. World Shock Intervention
    if (plan.worldShockAction && plan.worldShockAction.shockId) {
      const shock = state.worldShocks.find(w => w.id === plan.worldShockAction.shockId);
      if (shock) {
        const wDef = WORLD_SHOCK_MAP[shock.type];
        if (bloc.stats.treasury >= wDef.interventionCost) {
          bloc.stats.treasury = clamp(bloc.stats.treasury - wDef.interventionCost, 0, 140);
          bloc.stats.cred = clamp(bloc.stats.cred + 3, 0, 100);
          if (state.softPower?.[bId] !== undefined) {
            state.softPower[bId] = clamp(state.softPower[bId] + 3, 0, 100);
          }
          state.worldShocks = state.worldShocks.filter(w => w.id !== shock.id);
          addAftermath(bId, 'SHOCK', `Defused ${wDef.name}`, `−${wDef.interventionCost} TR · +3 Cred · +3 SP`, `Stabilized ${STRAIT_MAP[shock.straitId].title} corridor.`, 'positive');
          recordChronicle(state, {
            category: 'INTERVENTION',
            title: `${bloc.code} defused ${wDef.name} at ${STRAIT_MAP[shock.straitId].title}`,
            detail: 'Joint intervention prevented wider maritime disruption.',
            actorId: bId,
            tone: 'positive'
          });
          spawnLegacySite(state, {
            type: 'MEMORIAL',
            straitId: shock.straitId,
            title: `${STRAIT_MAP[shock.straitId].title} Relief Record`,
            detail: `${bloc.name} intervened to defuse ${wDef.name.toLowerCase()}.`,
            attributedBlocId: bId
          });
        }
      }
    }

    // 5. Geography-Changing Project Contribution
    if (plan.geoProjectAction && GEO_PROJECT_MAP[plan.geoProjectAction.projectId]) {
      const gp = state.geoProjects[plan.geoProjectAction.projectId];
      const gpDef = GEO_PROJECT_MAP[plan.geoProjectAction.projectId];
      const amt = plan.geoProjectAction.amount === 7 ? 7 : 4;
      if (gp && !gp.ownerId && bloc.stats.treasury >= amt) {
        bloc.stats.treasury = clamp(bloc.stats.treasury - amt, 0, 140);
        const pts = amt === 7 ? 6 : 3;
        gp.progressByBloc[bId] = (gp.progressByBloc[bId] || 0) + pts;
        const total = gp.progressByBloc[bId];
        if (total >= gp.goal) {
          gp.ownerId = bId;
          gp.completedTurn = state.turn;
          bloc.stats.influence = clamp(bloc.stats.influence + 5, 0, 100);
          if (state.softPower?.[bId] !== undefined) state.softPower[bId] = clamp(state.softPower[bId] + 6, 0, 100);
          // Permanent geographic transformation of strait baseTrade
          if (gp.id === 'GEO_CANAL_EXPANSION') {
            state.straits.suez.baseTrade += 6;
            state.straits.panama.baseTrade += 6;
          } else if (gp.id === 'GEO_ENERGY_TERMINAL') {
            state.straits.natl.baseTrade += 5;
          }
          addAftermath(bId, 'GEO', `Completed ${gpDef.name}!`, `−${amt} TR · Permanent Shift`, gpDef.summary, 'positive');
          recordChronicle(state, {
            category: 'GEOGRAPHY',
            title: `${bloc.code} completed ${gpDef.name}`,
            detail: gpDef.summary,
            actorId: bId,
            tone: 'positive'
          });
        } else {
          addAftermath(bId, 'GEO', `Funded ${gpDef.name}`, `−${amt} TR (${total}/${gp.goal} pts)`, 'Racing to reshape global maritime geography.', 'neutral');
        }
      }
    }

    // 6. Maritime Legacy Site Action (Salvage / Preserve / Publish)
    if (plan.legacyAction && plan.legacyAction.legacyId) {
      const site = state.legacies.find(l => l.id === plan.legacyAction.legacyId && !l.claimedBy);
      const choice = plan.legacyAction.choice;
      if (site && ['SALVAGE', 'PRESERVE', 'PUBLISH'].includes(choice)) {
        site.claimedBy = bId;
        site.claimChoice = choice;
        if (choice === 'SALVAGE') {
          bloc.stats.treasury = clamp(bloc.stats.treasury + 7, 0, 140);
          const activeTech = state.research[bId]?.activeTechId;
          if (activeTech && TECH_MAP[activeTech]) {
            state.research[bId].progress[activeTech] = Math.min(TECH_MAP[activeTech].cost - 1, (state.research[bId].progress[activeTech] || 0) + 2);
          }
          if (site.type === 'MEMORIAL') bloc.stats.cred = clamp(bloc.stats.cred - 2, 0, 100);
          addAftermath(bId, 'LEGACY', `Salvaged ${site.title}`, '+7 TR · +2 R&D', 'Recovered valuable maritime hardware and cargo manifests.', 'positive');
        } else if (choice === 'PRESERVE') {
          if (state.softPower?.[bId] !== undefined) state.softPower[bId] = clamp(state.softPower[bId] + 6, 0, 100);
          bloc.stats.stability = clamp(bloc.stats.stability + 4, 0, 100);
          bloc.stats.cred = clamp(bloc.stats.cred + 3, 0, 100);
          addAftermath(bId, 'LEGACY', `Preserved ${site.title}`, '+6 SP · +4 Stab · +3 Cred', 'Honored maritime heritage and boosted domestic cohesion.', 'positive');
        } else {
          bloc.stats.cred = clamp(bloc.stats.cred + 5, 0, 100);
          bloc.stats.intel = clamp(bloc.stats.intel + 4, 0, 100);
          if (site.attributedBlocId && site.attributedBlocId !== bId) {
            const culprit = state.blocs[site.attributedBlocId];
            culprit.stats.cred = clamp(culprit.stats.cred - 5, 0, 100);
            culprit.grudges[bId] = (culprit.grudges[bId] || 0) + 12;
          }
          addAftermath(bId, 'LEGACY', `Published ${site.title}`, '+5 Cred · +4 Intel', 'Declassified evidence reshaped international diplomatic pressure.', 'positive');
        }
        recordChronicle(state, {
          category: 'LEGACY',
          title: `${bloc.code} chose ${choice} on ${site.title}`,
          detail: site.detail,
          actorId: bId,
          tone: 'positive'
        });
      }
    }

    // 7. Covert Operations Launch (Local Solo/Hotseat; in Relay mode server seals secret ops separately)
    if (plan.covertAction && COVERT_OP_MAP[plan.covertAction.opType]) {
      const opDef = COVERT_OP_MAP[plan.covertAction.opType];
      const targetId = opDef.id === 'COUNTERINTEL' ? bId : plan.covertAction.targetId;
      const validTarget = targetId && BLOC_MAP[targetId] && (opDef.id === 'COUNTERINTEL' || targetId !== bId);
      const activeCount = state.covertOps.filter(o => o.ownerId === bId && o.status === 'PREP').length;
      if (validTarget && activeCount < 1 && bloc.stats.treasury >= opDef.cost) {
        bloc.stats.treasury = clamp(bloc.stats.treasury - opDef.cost, 0, 140);
        const prep = Math.max(1, opDef.prepTurns - (hasTech(state, bId, 'DEEP_COVER') ? 1 : 0));
        state.covertOps.push({
          id: `CV${state.nextCovertSeq++}`,
          ownerId: bId,
          targetId,
          opType: opDef.id,
          prepLeft: prep,
          status: 'PREP',
          exposed: false,
          startedTurn: state.turn,
          report: ''
        });
        addAftermath(bId, 'COVERT', `Staged ${opDef.name}`, `−${opDef.cost} TR · ${prep}T prep`, opDef.id === 'COUNTERINTEL' ? 'Defensive sweep active on home ports.' : `Targeting ${BLOC_MAP[targetId].code}.`, 'neutral');
      }
    }
  }

  // Resolve active covert ops (deterministic for Solo/Hotseat; Relay clients receive sealed covertView from Go server)
  for (const op of state.covertOps) {
    if (op.status !== 'PREP') continue;
    op.prepLeft -= 1;
    if (op.prepLeft > 0) continue;

    const owner = state.blocs[op.ownerId];
    const target = state.blocs[op.targetId];
    const opDef = COVERT_OP_MAP[op.opType];
    if (op.opType === 'COUNTERINTEL') {
      op.status = 'DONE';
      // Sweep enemy covert ops targeting owner
      let caught = 0;
      for (const other of state.covertOps) {
        if (other.status === 'PREP' && other.targetId === op.ownerId && other.ownerId !== op.ownerId) {
          other.exposed = true;
          other.status = 'EXPOSED';
          caught++;
          const spy = state.blocs[other.ownerId];
          spy.stats.cred = clamp(spy.stats.cred - 6, 0, 100);
          addAftermath(op.ownerId, 'COVERT', `Captured ${spy.code} Cell`, '+4 Intel · +3 Cred', `Counterintelligence exposed ${COVERT_OP_MAP[other.opType].name}.`, 'positive');
          addAftermath(other.ownerId, 'COVERT', 'Covert Cell Compromised!', '−6 Cred', `Caught by ${owner.code} counterintelligence.`, 'negative');
          spawnLegacySite(state, {
            type: 'DOSSIER',
            straitId: owner.homeId,
            title: `${spy.code} Espionage Dossier`,
            detail: `Counterintelligence uncovered a ${spy.name} covert operation.`,
            attributedBlocId: other.ownerId
          });
        }
      }
      owner.stats.intel = clamp(owner.stats.intel + 3 + caught * 2, 0, 100);
      owner.stats.cred = clamp(owner.stats.cred + (caught > 0 ? 3 : 1), 0, 100);
      op.report = caught > 0 ? `Neutralized ${caught} hostile cell(s).` : 'Home ministries and port cables swept clean.';
      continue;
    }

    // Exposure calculation for SURVEILLANCE / SABOTAGE
    let exposureChance = opDef.baseExposure;
    if (hasTech(state, op.ownerId, 'DEEP_COVER')) exposureChance -= 20;
    if (hasTech(state, op.targetId, 'SIGINT_FUSION')) exposureChance += 20;
    if (hasTech(state, op.targetId, 'MARITIME_RADAR') && op.opType === 'SABOTAGE') exposureChance += 15;
    const reconHome = getTaskforcesOnStrait(state, target.homeId, 'RECON').some(x => x.blocId === op.targetId);
    if (reconHome) exposureChance += 12;
    const hasCounter = state.covertOps.some(o => o.ownerId === op.targetId && o.opType === 'COUNTERINTEL' && o.startedTurn >= state.turn - 1);
    if (hasCounter) exposureChance += 30;
    exposureChance = clamp(exposureChance, 5, 85);

    const roll = Math.floor(rng() * 100);
    if (roll < exposureChance) {
      op.exposed = true;
      op.status = 'EXPOSED';
      owner.stats.cred = clamp(owner.stats.cred - 7, 0, 100);
      target.grudges[op.ownerId] = (target.grudges[op.ownerId] || 0) + 18;
      op.report = `Exposed in ${target.code} before completion (−7 Credibility).`;
      addAftermath(op.ownerId, 'COVERT', `${opDef.name} Exposed!`, '−7 Cred', `Detected by ${target.code} security.`, 'negative');
      addAftermath(op.targetId, 'COVERT', `Foiled ${owner.code} ${opDef.name}`, '+3 Intel', `Exposed covert plot by ${owner.name}.`, 'positive');
      recordChronicle(state, {
        category: 'COVERT',
        title: `${owner.code} covert ${opDef.name.toLowerCase()} exposed in ${target.code}`,
        detail: `${target.name} published proof of the failed operation.`,
        actorId: op.ownerId,
        tone: 'negative'
      });
      spawnLegacySite(state, {
        type: 'DOSSIER',
        straitId: target.homeId,
        title: `${owner.code} Covert Inquiry`,
        detail: `Exposed ${opDef.name.toLowerCase()} attempt against ${target.name}.`,
        attributedBlocId: op.ownerId
      });
    } else {
      op.status = 'DONE';
      if (op.opType === 'SURVEILLANCE') {
        owner.stats.intel = clamp(owner.stats.intel + 4, 0, 100);
        const tStock = state.supplyChains[op.targetId]?.stockpiles;
        const lowCom = tStock ? Object.entries(tStock).sort((a, b) => a[1] - b[1])[0] : null;
        op.report = `${target.code} Treasury ${target.stats.treasury}, Doctrine ${state.doctrines[op.targetId]?.id || 'None'}, weakest supply: ${lowCom ? `${lowCom[0]} (${lowCom[1]})` : 'balanced'}.`;
        addAftermath(op.ownerId, 'COVERT', `Surveillance: ${target.code}`, '+4 Intel', op.report, 'positive');
      } else if (op.opType === 'SABOTAGE') {
        target.stats.treasury = clamp(target.stats.treasury - 6, 0, 140);
        const port = state.ports?.[op.targetId];
        if (port?.project) port.project.turnsLeft = Math.min(5, port.project.turnsLeft + 1);
        const tStock = state.supplyChains[op.targetId]?.stockpiles;
        if (tStock) tStock.energy = clamp(tStock.energy - 10, 0, 100);
        op.report = `Disrupted ${target.code} port infrastructure (−6 TR, −10 Oil stock).`;
        addAftermath(op.ownerId, 'COVERT', `Sabotage on ${target.code} Succeeded`, 'Unattributed', op.report, 'positive');
        addAftermath(op.targetId, 'COVERT', 'Unexplained Port Sabotage', '−6 TR · −10 Oil', 'Suspected covert interference delayed port operations.', 'negative');
        spawnLegacySite(state, {
          type: 'WRECK',
          straitId: target.homeId,
          title: `${STRAIT_MAP[target.homeId].title} Terminal Blast`,
          detail: 'Unattributed maritime sabotage damaged terminal berths.',
          attributedBlocId: null
        });
      }
    }
  }
  // Keep covert history bounded
  if (state.covertOps.length > 24) {
    state.covertOps = state.covertOps.slice(-24);
  }
}

export function applyPhase3MilitaryModifiers(state, plans, escortStrength, blockadeStrength, rng, addAftermath) {
  for (const sDef of STRAITS_DEF) {
    const sId = sDef.id;
    const escorts = getTaskforcesOnStrait(state, sId, 'ESCORT');
    const blockaders = getTaskforcesOnStrait(state, sId, 'BLOCKADE');

    for (const { blocId, tf } of escorts) {
      const eff = tf.readiness >= 30 && tf.fuel >= 20 ? 1 : 0.5;
      const radar = hasTech(state, blocId, 'MARITIME_RADAR') ? 1 : 0;
      escortStrength[sId] = (escortStrength[sId] || 0) + Math.round(eff) + radar;
    }
    for (const { blocId, tf } of blockaders) {
      const eff = tf.readiness >= 30 && tf.fuel >= 20 ? 1 : 0.5;
      blockadeStrength[sId] = (blockadeStrength[sId] || 0) + Math.round(eff);
    }

    // Taskforce naval clash when rival ESCORT and BLOCKADE taskforces meet on the same lane
    if (escorts.length > 0 && blockaders.length > 0) {
      const esc = escorts[0];
      const blk = blockaders.find(x => x.blocId !== esc.blocId);
      if (blk) {
        esc.tf.readiness = clamp(esc.tf.readiness - 18, 0, 100);
        blk.tf.readiness = clamp(blk.tf.readiness - 22, 0, 100);
        state.tension = clamp(state.tension + 2, 0, 100);
        addAftermath(esc.blocId, 'FLEET', `Taskforce Clash at ${sDef.title}`, '−18 Readiness', `${esc.tf.name} engaged ${BLOC_MAP[blk.blocId].code} blockade group.`, 'negative');
        addAftermath(blk.blocId, 'FLEET', `Taskforce Clash at ${sDef.title}`, '−22 Readiness', `${blk.tf.name} clashed with ${BLOC_MAP[esc.blocId].code} escort group.`, 'negative');
        if (state.turn >= 2) {
          spawnLegacySite(state, {
            type: 'WRECK',
            straitId: sId,
            title: `${sDef.title} Skirmish Wreckage`,
            detail: `${BLOC_MAP[esc.blocId].code} and ${BLOC_MAP[blk.blocId].code} taskforces clashed over lane access.`,
            attributedBlocId: blk.blocId
          });
        }
      }
    }
  }
}

export function resolvePhase3PostEconomy(state, plans, rng, addAftermath) {
  // 1. Strategic Supply Chain settlement (Oil, Food, Semiconductors, Critical Minerals)
  for (const def of BLOCS_DEF) {
    const bId = def.id;
    const bloc = state.blocs[bId];
    const sc = state.supplyChains[bId];
    if (!sc) continue;

    const myContracts = (state.contracts || []).filter(c => c.ownerId === bId);
    const hasAltFuels = hasTech(state, bId, 'ALT_FUELS');
    const hasSubst = hasTech(state, bId, 'GRID_AUTONOMY') || state.doctrines?.[bId]?.branchId === 'SOV_AUTARKY';
    const hasEnergyHub = geoProjectOwner(state, 'GEO_ENERGY_TERMINAL') === bId;
    const homeStatus = state.straits[bloc.homeId]?.status || 'open';

    const shortages = [];
    for (const com of STRATEGIC_COMMODITIES_DEF) {
      let delta = -4; // baseline strategic burn
      if (homeStatus === 'blockaded') delta -= (com.id === 'energy' && hasAltFuels ? 2 : 4);
      else if (homeStatus === 'contested') delta -= 2;

      // Active undamaged contracts carrying this commodity replenish stockpiles
      const matching = myContracts.filter(c => CARGO_MAP[c.cargoId]?.commodity === com.id);
      for (const c of matching) {
        const blocked = c.lanes.some(l => state.straits[l]?.status === 'blockaded');
        delta += blocked ? 3 : 11;
      }
      if (com.id === 'energy' && hasEnergyHub) delta += 12;
      if (com.id === 'energy' && def.archetype === 'EXPORTER') delta += 3;
      if (com.id === 'grain' && bloc.homeId === 'natl') delta += 2;
      if (com.id === 'semis' && bloc.homeId === 'taiwan') delta += 2;

      // Climate storm shock drains energy/grain on affected home lane
      const storm = getActiveShockOnStrait(state, bloc.homeId, 'CLIMATE_STORM');
      if (storm && (com.id === 'energy' || com.id === 'grain')) delta -= 6;

      // On Turn 1 keep stockpiles stable unless scenario intentionally starts stressed
      if (state.turn === 1 && state.scenarioId === 'STANDARD') {
        delta = Math.max(0, delta);
      }
      sc.stockpiles[com.id] = clamp(sc.stockpiles[com.id] + delta, 0, 100);

      if (sc.stockpiles[com.id] < 25) {
        shortages.push(com.id);
        if (!sc.reserveActive) {
          const factor = hasSubst ? 0.5 : 1;
          if (com.id === 'energy') {
            bloc.stats.treasury = clamp(bloc.stats.treasury - Math.round(3 * factor), 0, 140);
            bloc.stats.stability = clamp(bloc.stats.stability - Math.round(2 * factor), 0, 100);
          } else if (com.id === 'grain') {
            bloc.stats.stability = clamp(bloc.stats.stability - Math.round(3 * factor), 0, 100);
            if (state.softPower?.[bId] !== undefined) state.softPower[bId] = clamp(state.softPower[bId] - Math.round(2 * factor), 0, 100);
          } else if (com.id === 'semis') {
            bloc.stats.intel = clamp(bloc.stats.intel - Math.round(2 * factor), 0, 100);
            bloc.stats.military = clamp(bloc.stats.military - Math.round(2 * factor), 0, 100);
          } else if (com.id === 'minerals') {
            bloc.stats.treasury = clamp(bloc.stats.treasury - Math.round(2 * factor), 0, 140);
            bloc.stats.military = clamp(bloc.stats.military - Math.round(1 * factor), 0, 100);
          }
          addAftermath(bId, 'SUPPLY', `${com.name} Shortage (${sc.stockpiles[com.id]})`, hasSubst ? 'Halved by substitution' : com.shortageEffect, 'Sign commodity contracts or release strategic reserves.', 'negative');
        }
      }
    }
    sc.lastShortages = shortages;

    // 2. Permanent Geography Project owner dividends
    if (geoProjectOwner(state, 'GEO_CANAL_EXPANSION') === bId) {
      bloc.stats.treasury = clamp(bloc.stats.treasury + 4, 0, 140);
      addAftermath(bId, 'GEO', 'Super-Canal Transit Dividend', '+4 TR', 'Pan-Suez Super-Canal permanent transit leverage.', 'positive');
    }
    if (geoProjectOwner(state, 'GEO_BYPASS_RAIL') === bId) {
      const eligible = myContracts.filter(c => c.cargoId === 'containers' || c.cargoId === 'semis').length;
      if (eligible > 0) {
        const gain = eligible * 3;
        bloc.stats.treasury = clamp(bloc.stats.treasury + gain, 0, 140);
        addAftermath(bId, 'GEO', 'Bypass Railway Freight Bonus', `+${gain} TR`, `${eligible} Container/Semis contract(s) on overland bypass.`, 'positive');
      }
    }
  }

  // 3. Tick active & telegraphed Conditional World Shocks (strictly capped at MAX_ACTIVE_WORLD_SHOCKS)
  const remaining = [];
  for (const shock of state.worldShocks) {
    if (shock.status === 'TELEGRAPHED') {
      const activeCount = remaining.filter(w => w.status === 'ACTIVE').length;
      if (activeCount < MAX_ACTIVE_WORLD_SHOCKS) {
        shock.status = 'ACTIVE';
        const wDef = WORLD_SHOCK_MAP[shock.type];
        recordChronicle(state, {
          category: 'SHOCK',
          title: `${wDef.name} struck ${STRAIT_MAP[shock.straitId].title}`,
          detail: shock.reason,
          tone: 'negative'
        });
        remaining.push(shock);
      }
      continue;
    }
    // Apply ongoing ACTIVE shock effects
    if (shock.type === 'CLIMATE_STORM') {
      const st = state.straits[shock.straitId];
      if (st) st.trade = Math.max(4, st.trade - 4);
    } else if (shock.type === 'CABLE_OUTAGE') {
      for (const def of BLOCS_DEF) {
        if (def.homeId === shock.straitId) {
          state.blocs[def.id].stats.intel = clamp(state.blocs[def.id].stats.intel - 2, 0, 100);
          if (state.softPower?.[def.id] !== undefined) state.softPower[def.id] = clamp(state.softPower[def.id] - 2, 0, 100);
        }
      }
    }
    shock.turnsLeft -= 1;
    if (shock.turnsLeft > 0) remaining.push(shock);
  }
  state.worldShocks = remaining;

  // Conditionally telegraph at most 1 new world shock starting Turn 2+, respecting cap
  const activeCount = state.worldShocks.filter(w => w.status === 'ACTIVE').length;
  const telegraphedCount = state.worldShocks.filter(w => w.status === 'TELEGRAPHED').length;
  if (state.turn >= 2 && activeCount < MAX_ACTIVE_WORLD_SHOCKS && telegraphedCount === 0) {
    const candidates = [];
    // Piracy emerges on unescorted high-trade straits
    for (const sId of ['malacca', 'hormuz', 'suez']) {
      const st = state.straits[sId];
      const hasEscortTF = getTaskforcesOnStrait(state, sId, 'ESCORT').length > 0;
      const already = state.worldShocks.some(w => w.straitId === sId);
      if (!already && st.status === 'open' && !hasEscortTF && st.trade >= 15) {
        candidates.push({ type: 'PIRACY_SURGE', straitId: sId, reason: `High trade volume (${st.trade}) with thin escort patrols on ${st.title}.` });
      }
    }
    // Climate storm emerges under high Tension without Energy Terminal
    const climateChance = hasGeoProject(state, 'GEO_ENERGY_TERMINAL') ? 0.15 : 0.35;
    if (state.tension >= 44 && rng() < climateChance) {
      const sId = ['panama', 'malacca', 'natl'][Math.floor(rng() * 3)];
      if (!state.worldShocks.some(w => w.straitId === sId)) {
        candidates.push({ type: 'CLIMATE_STORM', straitId: sId, reason: `Severe meteorological anomaly building along ${STRAIT_MAP[sId].title}.` });
      }
    }
    // Port strike emerges when a regional chair has low stability
    for (const def of BLOCS_DEF) {
      if (state.blocs[def.id].stats.stability < 52 && !state.worldShocks.some(w => w.straitId === def.homeId)) {
        candidates.push({ type: 'PORT_STRIKE', straitId: def.homeId, reason: `Labor unrest near ${STRAIT_MAP[def.homeId].title} (${def.code} stability ${state.blocs[def.id].stats.stability}).` });
        break;
      }
    }
    // Cable outage emerges under high Tension without Subsea Cable Megaproject
    const hasCableMega = (state.completedMegaprojects || []).some(m => m.id === 'MEGA_CABLE_NETWORK' && !m.stalled);
    if (state.tension >= 56 && !hasCableMega) {
      const sId = ['natl', 'suez', 'taiwan'][Math.floor(rng() * 3)];
      if (!state.worldShocks.some(w => w.straitId === sId)) {
        candidates.push({ type: 'CABLE_OUTAGE', straitId: sId, reason: `Suspicious anchor drag warnings along subsea cables in ${STRAIT_MAP[sId].title}.` });
      }
    }

    if (candidates.length > 0 && rng() < 0.45) {
      const pick = candidates[Math.floor(rng() * candidates.length)];
      state.worldShocks.push({
        id: `WS${state.nextShockSeq++}`,
        type: pick.type,
        straitId: pick.straitId,
        status: 'TELEGRAPHED',
        turnsLeft: WORLD_SHOCK_MAP[pick.type].duration,
        createdTurn: state.turn,
        reason: pick.reason
      });
    }
  }
}

export function filterCovertForViewer(state, viewerId) {
  return (state.covertOps || []).filter(op => op.ownerId === viewerId || op.exposed);
}

// Bounded-planning Phase 3 AI: evaluates candidate strategic actions deterministically within strict budget
export function planPhase3AIAction(state, blocId, rng) {
  const bloc = state.blocs[blocId];
  const ai = state.aiStates?.[blocId] || { goal: 'TRADE_EMPIRE', reserveBudget: 14 };
  const budget = Math.max(0, bloc.stats.treasury - ai.reserveBudget);
  const out = {
    researchAction: null,
    supplyAction: null,
    taskforceAction: null,
    worldShockAction: null,
    geoProjectAction: null,
    legacyAction: null,
    covertAction: null
  };

  // Detect any rival nearing a victory hold (victory threat recognition)
  const threatId = Object.entries(state.victory?.holds || {})
    .filter(([id, h]) => id !== blocId && h?.track && h.count >= 1)
    .map(([id]) => id)[0] || null;

  // 1. Anticipate supply dependency shocks
  const sc = state.supplyChains?.[blocId];
  if (sc) {
    const lowest = Object.entries(sc.stockpiles).sort((a, b) => a[1] - b[1])[0];
    if (lowest && lowest[1] < 32) {
      if (budget >= 3 && lowest[1] < 28) {
        out.supplyAction = { kind: 'STOCKPILE', commodity: lowest[0] };
      } else if (lowest[1] < 24) {
        out.supplyAction = { kind: 'RELEASE_RESERVE', commodity: lowest[0] };
      }
    }
  }

  // 2. Persistent Naval Taskforce positioning (free AP, fuel-aware)
  const tfs = state.taskforces?.[blocId] || [];
  for (let i = 0; i < tfs.length; i++) {
    const tf = tfs[i];
    if (tf.repairTurns > 0) continue;
    if (tf.mission !== 'DOCKED' && (tf.fuel < 32 || tf.readiness < 38)) {
      out.taskforceAction = { tfIndex: i, straitId: bloc.homeId, mission: 'DOCKED' };
      break;
    }
    if (tf.mission === 'DOCKED' && tf.fuel >= 75 && tf.readiness >= 75 && state.turn >= 2) {
      const piracyShock = (state.worldShocks || []).find(w => w.type === 'PIRACY_SURGE' && w.straitId === bloc.homeId);
      if (piracyShock || state.straits[bloc.homeId]?.status !== 'open') {
        out.taskforceAction = { tfIndex: i, straitId: bloc.homeId, mission: 'ESCORT' };
      } else if (threatId && ai.goal === 'OPPORTUNIST_RAID') {
        out.taskforceAction = { tfIndex: i, straitId: state.blocs[threatId].homeId, mission: 'BLOCKADE' };
      } else if (i === 0) {
        out.taskforceAction = { tfIndex: i, straitId: bloc.homeId, mission: 'ESCORT' };
      } else {
        const adj = STRAIT_ADJACENCY[bloc.homeId]?.[0] || bloc.homeId;
        out.taskforceAction = { tfIndex: i, straitId: adj, mission: 'RECON' };
      }
      break;
    }
  }

  // 3. Claim unclaimed maritime legacy on home waters or high value
  const unclaimed = (state.legacies || []).filter(l => !l.claimedBy);
  if (unclaimed.length > 0 && state.turn >= 2) {
    const pick = unclaimed.find(l => l.straitId === bloc.homeId) || unclaimed[0];
    const choice = ai.goal === 'TRADE_EMPIRE' ? 'SALVAGE' : ai.goal === 'DIPLO_COALITION' ? 'PRESERVE' : 'PUBLISH';
    out.legacyAction = { legacyId: pick.id, choice };
  }

  // Bounded treasury spend: evaluate top 1–2 candidates by utility score
  let remainingBudget = budget - (out.supplyAction?.kind === 'STOCKPILE' ? 3 : 0);
  if (remainingBudget < 4) return out;

  const candidates = [];

  // Candidate A: World Shock Intervention on home strait
  const homeShock = (state.worldShocks || []).find(w => w.straitId === bloc.homeId);
  if (homeShock) {
    candidates.push({ score: 85, cost: 4, apply: () => { out.worldShockAction = { shockId: homeShock.id }; } });
  }

  // Candidate B: Focused Research Branch matching AI goal
  const rState = state.research?.[blocId];
  if (rState) {
    const branchPref = ai.goal === 'TRADE_EMPIRE' ? ['AUTO_CONVOYS', 'PREDICTIVE_YARDS', 'ALT_FUELS']
      : ai.goal === 'MARITIME_SECURITY' ? ['MARITIME_RADAR', 'AEGIS_CORRIDOR', 'ALT_FUELS']
      : ai.goal === 'DIPLO_COALITION' ? ['ALT_FUELS', 'GRID_AUTONOMY', 'SIGINT_FUSION']
      : ['SIGINT_FUSION', 'DEEP_COVER', 'MARITIME_RADAR'];
    const nextTech = branchPref.find(id => !rState.unlocked.includes(id) && (!TECH_MAP[id].requires || rState.unlocked.includes(TECH_MAP[id].requires)));
    if (nextTech) {
      candidates.push({ score: 62 + (rState.progress[nextTech] || 0) * 3, cost: 4, apply: () => { out.researchAction = { techId: nextTech }; } });
    }
  }

  // Candidate C: Geography-Changing Project race
  if (state.turn >= 4) {
    const openGeo = GEO_PROJECTS_DEF.find(gp => !state.geoProjects[gp.id]?.ownerId);
    if (openGeo) {
      const myPts = state.geoProjects[openGeo.id]?.progressByBloc?.[blocId] || 0;
      const score = 50 + myPts * 4 + (state.maxTurns >= 30 ? 12 : 0);
      candidates.push({ score, cost: 4, apply: () => { out.geoProjectAction = { projectId: openGeo.id, amount: 4 }; } });
    }
  }

  // Candidate D: Covert operation against victory threat or grudge rival
  const activeOps = (state.covertOps || []).filter(o => o.ownerId === blocId && o.status === 'PREP').length;
  if (activeOps === 0 && state.turn >= 3 && (threatId || ai.goal === 'OPPORTUNIST_RAID')) {
    const targetId = threatId || Object.entries(bloc.grudges || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (targetId && targetId !== blocId) {
      const opType = threatId && remainingBudget >= 5 ? 'SABOTAGE' : 'SURVEILLANCE';
      const cost = COVERT_OP_MAP[opType].cost;
      candidates.push({ score: threatId ? 72 : 44, cost, apply: () => { out.covertAction = { opType, targetId }; } });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length > 0 && remainingBudget >= candidates[0].cost && rng() < 0.85) {
    candidates[0].apply();
  }

  return out;
}
