import {
  BLOCS_DEF, BLOC_MAP, STRAITS_DEF, STRAIT_MAP, ORDERS_DEF, ORDER_MAP,
  PORTS_DEF, PORT_MAP, computeRouteLanes,
  CARGOS_DEF, CARGO_MAP, COVERAGE_DEF, COVERAGE_MAP,
  PORT_UPGRADES_DEF, PORT_UPGRADE_MAP, TREATY_TYPES_DEF, TREATY_TYPE_MAP,
  VICTORY_MIN_TURN, VICTORY_HOLD_TURNS, VICTORY_TRACKS_DEF, getVictoryMinTurn,
  SECONDARY_OBJECTIVES_DEF, SECONDARY_OBJECTIVE_MAP,
  TEAL, RED, BLUE, AMBER, VIOLET
} from './data.js';
import {
  hasDoctrine, hasBranch, specialistRank, isBlocEmbargoed,
  hasMegaprojectTier, computeSoftPowerSway, computeDelegates,
  doctrineAffinity, assessVoteCommitment
} from './congress.js';
import {
  hasTech, hasGeoProject, getActiveShockOnStrait, getTaskforcesOnStrait, recordChronicle
} from './campaign.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(v)));
const signed = (n) => (n >= 0 ? '+' : '') + n;

const GOAL_BY_PERSONALITY = {
  MERCHANT: 'TRADE_EMPIRE',
  DIPLOMAT: 'DIPLO_COALITION',
  HAWK: 'MARITIME_SECURITY',
  OPPORTUNIST: 'OPPORTUNIST_RAID'
};

const BASE_RESERVE = {
  MERCHANT: 16,
  DIPLOMAT: 14,
  HAWK: 12,
  OPPORTUNIST: 10
};

const BASE_RELIABILITY = {
  DIPLOMAT: 88,
  MERCHANT: 82,
  HAWK: 74,
  OPPORTUNIST: 64
};

function hasUpgrade(state, blocId, upgradeId) {
  return Boolean(state.ports?.[blocId]?.upgrades?.includes(upgradeId));
}

function maxContractsFor(state, blocId) {
  let slots = hasUpgrade(state, blocId, 'terminal') ? 4 : 3;
  if (hasBranch(state, blocId, 'OPEN_FREE_PORTS')) slots += 1;
  return slots;
}

function mandateOf(blocId) {
  return BLOC_MAP[blocId]?.mandate?.archetype || '';
}

function portUpgradeCost(state, blocId, upgradeId) {
  const def = PORT_UPGRADE_MAP[upgradeId];
  if (!def) return 999;
  let cost = def.cost;
  if (upgradeId === 'yard' && mandateOf(blocId) === 'ESCORT_SPECIALIST') cost -= 2;
  if (hasDoctrine(state, blocId, 'SOVEREIGN_INDUSTRY')) cost -= 2;
  return Math.max(1, cost);
}

function portUpgradeUpkeep(state, blocId, upgradeId) {
  const def = PORT_UPGRADE_MAP[upgradeId];
  if (!def) return 0;
  let upkeep = def.upkeep;
  if (upgradeId === 'terminal' && mandateOf(blocId) === 'ESCORT_SPECIALIST') upkeep += 1;
  return upkeep;
}

function contractCoverageCost(state, blocId, coverageId) {
  const def = COVERAGE_MAP[coverageId];
  if (!def) return 0;
  let cost = def.turnCost;
  if (coverageId === 'INSURED') {
    if (hasBranch(state, blocId, 'SOV_STATE_INSURER')) return 0;
    if (mandateOf(blocId) === 'INSURANCE_HUB') cost -= 1;
    if (hasUpgrade(state, blocId, 'warehouse')) cost -= 1;
  } else if (coverageId === 'ESCORTED') {
    if (mandateOf(blocId) === 'ESCORT_SPECIALIST') cost -= 1;
  }
  if (hasTech(state, blocId, 'AUTO_CONVOYS') && cost > 0) cost -= 1;
  return Math.max(0, cost);
}

function activeTreatiesFor(state, blocId, type = null) {
  return (state.treaties || []).filter(t =>
    t.status === 'ACTIVE' && (!t.straitId||state.turn>=t.startTurn) &&
    (t.proposerId === blocId || t.partnerId === blocId) &&
    (!type || t.type === type)
  );
}

function treatyPartnerOf(treaty, blocId) {
  return treaty.proposerId === blocId ? treaty.partnerId : treaty.proposerId;
}

function hasTreatyBetween(state, a, b, type = null) {
  return (state.treaties || []).some(t =>
    t.status === 'ACTIVE' &&
    (!type || t.type === type) &&
    ((t.proposerId === a && t.partnerId === b) || (t.proposerId === b && t.partnerId === a))
  );
}

function getConcentration(state, blocId, extraLanes = []) {
  const own = (state.contracts || []).filter(c => c.ownerId === blocId);
  const counts = {};
  for (const c of own) {
    for (const sid of c.lanes) counts[sid] = (counts[sid] || 0) + 1;
  }
  for (const sid of extraLanes) counts[sid] = (counts[sid] || 0) + 1;
  const totalContracts = own.length + (extraLanes.length ? 1 : 0);
  let maxLane = null, maxCount = 0;
  for (const [sid, count] of Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    if (count > maxCount) { maxLane = sid; maxCount = count; }
  }
  const sharePct = totalContracts > 0 ? Math.round((maxCount / totalContracts) * 100) : 0;
  return { counts, maxLane, maxCount, totalContracts, sharePct, warning: maxCount >= 2 };
}

function severityOfStatus(status) {
  return status === 'blockaded' ? 2 : status === 'contested' ? 1 : 0;
}

function previewContract(state, blocId, { originId, destId, cargoId, duration, coverage }) {
  const lanes = computeRouteLanes(originId, destId);
  const cargo = CARGO_MAP[cargoId];
  const cov = COVERAGE_MAP[coverage];
  const bloc = state.blocs[blocId];
  if (!lanes.length || !cargo || !cov || !bloc) return null;

  const touchesHomePort = originId === bloc.homePortId || destId === bloc.homePortId;
  const suezDiscount = (state.authorities?.AUTH_SUEZ?.standing?.[blocId] || 0) >= 40 ? 1 : 0;
  const upfrontCost = Math.max(1, cargo.upfrontCost + (touchesHomePort ? 0 : 1) - suezDiscount);
  const covCost = contractCoverageCost(state, blocId, coverage);
  const arch = mandateOf(blocId);
  const hasTerminal = hasUpgrade(state, blocId, 'terminal');
  const hasWarehouse = hasUpgrade(state, blocId, 'warehouse');

  const passageTreaties = activeTreatiesFor(state, blocId, 'PASSAGE');
  const passageBonus = passageTreaties.some(t => {
    const partner = state.blocs[treatyPartnerOf(t, blocId)];
    return partner && lanes.includes(t.straitId||partner.homeId);
  }) ? 1 : 0;

  const escortTreaties = activeTreatiesFor(state, blocId, 'ESCORT');
  const hasEscortTreaty = escortTreaties.length > 0;

  const lengthBonus = lanes.length >= 3 ? 1 : 0;
  const durationBonus = duration >= 4 ? 1 : 0;
  const terminalBonus = (hasTerminal && touchesHomePort) ? 1 : 0;
  const doctrineBonus = hasDoctrine(state, blocId, 'OPEN_SEAS') ? 1 : 0;
  const spec = state.specialists?.[blocId]?.active;
  const logisticsBonus = (spec && spec.id === 'LOGISTICS') ? (specialistRank(spec) >= 3 ? 2 : 1) : 0;
  const greenBonus = ['containers', 'grain'].includes(cargoId)
    ? (hasMegaprojectTier(state, blocId, 'MEGA_GREEN_CORRIDOR', ['GOLD']) ? 2 : hasMegaprojectTier(state, blocId, 'MEGA_GREEN_CORRIDOR', ['SILVER']) ? 1 : 0)
    : 0;
  let mandateBonus = 0;
  if (arch === 'RESOURCE_EXPORTER' && ['energy', 'grain'].includes(cargoId)) mandateBonus += 1;
  if (arch === 'MARITIME_SENTINEL' && cargoId === 'semis') mandateBonus += 1;
  if (arch === 'INSURANCE_HUB' && coverage === 'INSURED') mandateBonus += 1;

  const autoConvoyBonus = hasTech(state, blocId, 'AUTO_CONVOYS') ? 1 : 0;
  const canalPremium=state.canals&&state.turn<=4&&lanes.includes('suez')?2:0;
  let grossYield = canalPremium + cargo.baseYield + lengthBonus + durationBonus + terminalBonus + mandateBonus + passageBonus + doctrineBonus + logisticsBonus + greenBonus + autoConvoyBonus;
  const embargoed = isBlocEmbargoed(state, blocId);
  if (embargoed) grossYield = Math.max(1, Math.floor(grossYield * 0.6));
  const piracyHit = coverage !== 'ESCORTED' && lanes.some(sid => {
    if (!getActiveShockOnStrait(state, sid, 'PIRACY_SURGE')) return false;
    const hasAegisEscort = getTaskforcesOnStrait(state, sid, 'ESCORT').some(x => x.blocId === blocId && hasTech(state, blocId, 'AEGIS_CORRIDOR'));
    return !hasAegisEscort;
  });
  if (piracyHit) grossYield = Math.max(1, Math.round(grossYield * 0.7));
  const bypassRailActive = hasGeoProject(state, 'GEO_BYPASS_RAIL') && lanes.some(l => l === 'malacca' || l === 'hormuz');

  const evalForSeverity = (rawSev) => {
    let effSev = rawSev;
    if (coverage === 'ESCORTED' && effSev > 0) effSev -= 1;
    if (hasEscortTreaty && effSev > 0) effSev -= 1;
    let yieldAfterDisruption = grossYield;
    if (effSev === 2) {
      let loss = Math.round((grossYield * cargo.blockadeLossPct) / 100);
      if (hasWarehouse && touchesHomePort) loss = Math.floor(loss / 2);
      if (bypassRailActive) loss = Math.floor(loss / 2);
      if (coverage === 'INSURED') {
        yieldAfterDisruption = Math.max(1, Math.round(grossYield * 0.75));
      } else {
        yieldAfterDisruption = Math.max(0, grossYield - loss);
      }
    } else if (effSev === 1) {
      let loss = Math.round((grossYield * cargo.contestedLossPct) / 100);
      if (coverage === 'INSURED') {
        yieldAfterDisruption = Math.max(1, Math.round(grossYield * 0.85));
      } else {
        yieldAfterDisruption = Math.max(0, grossYield - loss);
        if (arch === 'MARITIME_SENTINEL' && coverage === 'UNINSURED') {
          yieldAfterDisruption = Math.max(0, yieldAfterDisruption - 1);
        }
      }
    }
    const shockPenalty = (effSev === 2 && coverage === 'UNINSURED' && !(hasWarehouse && touchesHomePort)) ? 3 : 0;
    return yieldAfterDisruption - covCost - shockPenalty;
  };

  let worstNow = 0;
  let blockadedNow = 0, contestedNow = 0;
  for (const sid of lanes) {
    const st = state.straits[sid]?.status || 'open';
    const sev = severityOfStatus(st);
    if (sev > worstNow) worstNow = sev;
    if (st === 'blockaded') blockadedNow++;
    else if (st === 'contested') contestedNow++;
  }

  const conc = getConcentration(state, blocId, lanes);
  return {
    originId, destId, cargoId, duration, coverage, lanes,
    touchesHomePort, upfrontCost, covCost, grossYield,
    passageBonus, terminalBonus, mandateBonus,
    netOpen: evalForSeverity(0),
    netCurrent: evalForSeverity(worstNow),
    netBlockaded: evalForSeverity(2),
    stabPerTurn: cargo.stabYield,
    blockadedNow, contestedNow,
    concentration: conc
  };
}

function assessTreatyOffer(state, proposerId, partnerId, type, compensation, stance = null) {
  if (type === 'VOTE_COMMITMENT') {
    return assessVoteCommitment(state, proposerId, partnerId, stance || 'AYE', compensation);
  }
  const def = TREATY_TYPE_MAP[type];
  const proposer = state.blocs[proposerId], partner = state.blocs[partnerId];
  if (!def || !proposer || !partner || proposerId === partnerId) {
    return { score: -100, accept: false, label: 'Invalid', reason: 'Select a valid partner and treaty type.' };
  }
  if (hasTreatyBetween(state, proposerId, partnerId, type)) {
    return { score: -100, accept: false, label: 'Already active', reason: `${def.name} is already active with ${partner.name}.` };
  }
  const activeCount = activeTreatiesFor(state, partnerId).length;
  if (activeCount >= 4) {
    return { score: -20, accept: false, label: 'Likely to refuse', reason: `${partner.name} is already at maximum treaty commitments.` };
  }
  const grudge = partner.grudges?.[proposerId] || 0;
  const rel = state.blocMeta?.[proposerId]?.reliability ?? 80;
  const reserve = state.aiStates?.[partnerId]?.reserveBudget ?? 12;
  const needsCash = partner.stats.treasury < reserve + 6;
  const allied = (partner.pacts || []).includes(proposerId);
  const archBonus = mandateOf(proposerId) === 'MERCHANT_SYNDICATE' ? 10 : 0;
  const docAff = doctrineAffinity(state, proposerId, partnerId);
  const negBonus = state.specialists?.[proposerId]?.active?.id === 'NEGOTIATOR' ? 10 : 0;

  let score = type === 'NON_AGGRESSION' ? 12 : type === 'PASSAGE' ? 7 : 5;
  score += compensation * (needsCash ? 6 : 4);
  score -= Math.round(grudge * 1.4);
  score += Math.round((rel - 70) * 0.45);
  score += archBonus + docAff + negBonus;
  if (allied) score += 8;
  if (partner.personality === 'DIPLOMAT') score += 8;
  else if (partner.personality === 'MERCHANT') score += 6;
  else if (partner.personality === 'OPPORTUNIST') score += 2;
  else if (partner.personality === 'HAWK') score -= 5;

  if (type === 'ESCORT' && partner.stats.military >= 28) score += 5;
  if (type === 'NON_AGGRESSION' && partner.stats.stability < 60) score += 8;
  if (type === 'PASSAGE' && state.straits[proposer.homeId]?.status === 'open') score += 4;

  const reasons = [];
  if (grudge >= 12) reasons.push(`grudge (${grudge}) weighs against talks`);
  if (rel < 65) reasons.push(`low reliability (${rel}%) raises breach fears`);
  else if (rel >= 85) reasons.push(`strong reliability (${rel}%) builds trust`);
  if (docAff > 0) reasons.push('shared policy doctrine strengthens alignment');
  else if (docAff < -2) reasons.push('doctrine rivalry adds diplomatic friction');
  if (negBonus > 0) reasons.push('Treaty Negotiator improves terms');
  if (compensation > 0) reasons.push(needsCash ? `values +${compensation} TR for reserves` : `welcomes +${compensation} TR terms`);
  if (allied) reasons.push('existing trade pact helps');
  if (archBonus > 0) reasons.push('Merchant Syndicate goodwill (+10)');
  if (!reasons.length) reasons.push(`${partner.personality.toLowerCase()} posture guides review`);

  const accept = score >= 14;
  const label = score >= 20 ? 'Likely to accept' : score >= 14 ? 'Leaning accept' : score >= 6 ? 'On the fence' : 'Likely to refuse';
  return { score, accept, label, reason: reasons.slice(0, 2).join('; ') + '.' };
}

function initPhase1State(state, drawFn) {
  const ports = {};
  const blocMeta = {};
  const aiStates = {};
  const diff = state.difficulty || 'Standard';
  const diffReserveMod = diff === 'Hardcore' ? 3 : diff === 'Chaos' ? -4 : 0;

  for (const def of BLOCS_DEF) {
    const objIdx = drawFn() % SECONDARY_OBJECTIVES_DEF.length;
    ports[def.id] = {
      portId: def.homePortId,
      upgrades: [],
      project: null
    };
    blocMeta[def.id] = {
      reliability: BASE_RELIABILITY[def.personality] ?? 80,
      cumulativeRouteProfit: 0,
      completedProtectedContracts: 0,
      treatyHonouredTurns: 0,
      lastBreachTurn: 0,
      homeSafeStreak: ['open', 'escorted'].includes(state.straits[def.homeId]?.status) ? 1 : 0,
      escortTurns: 0,
      secondaryObjectiveId: SECONDARY_OBJECTIVES_DEF[objIdx].id,
      secondaryDone: false
    };
    aiStates[def.id] = {
      goal: GOAL_BY_PERSONALITY[def.personality] || 'TRADE_EMPIRE',
      goalSince: 1,
      reserveBudget: Math.max(4, (BASE_RESERVE[def.personality] ?? 12) + diffReserveMod)
    };
  }

  state.contracts = [];
  state.nextContractSeq = 1;
  state.ports = ports;
  state.treaties = [];
  state.treatyOffers = [];
  state.nextTreatySeq = 1;
  state.blocMeta = blocMeta;
  state.aiStates = aiStates;
  state.victory = { winnerId: null, winTrack: null, winReason: '', holds: {}, tracks: {} };
  for (const def of BLOCS_DEF) state.victory.holds[def.id] = { track: null, count: 0 };
  evaluateVictoryTracks(state, false);
}

function updateAIGoal(state, blocId) {
  const ai = state.aiStates?.[blocId];
  const b = state.blocs[blocId];
  if (!ai || !b) return;
  const age = state.turn - (ai.goalSince || 1);
  const homeStatus = state.straits[b.homeId]?.status;
  const rivalHolding = Object.entries(state.victory?.holds || {}).some(([id, h]) => id !== blocId && h.count >= 1);
  const emergency = b.stats.stability < 45 || homeStatus === 'blockaded' || rivalHolding;
  if (age < 3 && !emergency) return;

  let nextGoal = ai.goal;
  if (homeStatus === 'blockaded' || b.stats.military < 22) {
    nextGoal = 'MARITIME_SECURITY';
  } else if (rivalHolding && (b.personality === 'HAWK' || b.personality === 'OPPORTUNIST')) {
    nextGoal = 'OPPORTUNIST_RAID';
  } else if (b.stats.influence >= 26 && (state.blocMeta[blocId]?.reliability ?? 80) >= 75) {
    nextGoal = 'DIPLO_COALITION';
  } else if (b.stats.treasury >= 55 || b.personality === 'MERCHANT') {
    nextGoal = 'TRADE_EMPIRE';
  } else if (b.personality === 'DIPLOMAT') {
    nextGoal = 'DIPLO_COALITION';
  } else if (b.personality === 'HAWK') {
    nextGoal = 'MARITIME_SECURITY';
  } else {
    nextGoal = 'OPPORTUNIST_RAID';
  }

  if (nextGoal !== ai.goal) {
    ai.goal = nextGoal;
    ai.goalSince = state.turn;
  }
}

function planPhase1AIAction(state, blocId, drawFn) {
  const b = state.blocs[blocId];
  const ai = state.aiStates?.[blocId];
  const port = state.ports?.[blocId];
  if (!b || !ai || !port) return { contract: null, portProject: null, treatyProposal: null, treatyResponses: {} };

  updateAIGoal(state, blocId);
  const diff = state.difficulty || 'Standard';
  const reserve = ai.reserveBudget ?? 12;
  let budget = b.stats.treasury;

  // 1. Respond to any incoming offers addressed to this AI (if any exist)
  const treatyResponses = {};
  for (const offer of (state.treatyOffers || []).filter(o => o.partnerId === blocId)) {
    const evalRes = assessTreatyOffer(state, offer.proposerId, blocId, offer.type, offer.compensation);
    treatyResponses[offer.id] = evalRes.accept ? 'ACCEPT' : 'DECLINE';
  }

  // 2. Port Upgrade planning
  let portProject = null;
  if (!port.project) {
    const preferredOrder = ai.goal === 'TRADE_EMPIRE' ? ['terminal', 'warehouse', 'yard']
      : ai.goal === 'MARITIME_SECURITY' ? ['yard', 'warehouse', 'terminal']
      : ai.goal === 'DIPLO_COALITION' ? ['warehouse', 'terminal', 'yard']
      : ['yard', 'terminal', 'warehouse'];
    for (const uid of preferredOrder) {
      if (port.upgrades.includes(uid)) continue;
      const cost = portUpgradeCost(state, blocId, uid);
      if (budget >= reserve + cost && state.turn <= state.maxTurns - PORT_UPGRADE_MAP[uid].buildTurns) {
        portProject = uid;
        budget -= cost;
        break;
      }
    }
  }

  // 3. Shipping Contract planning
  let contract = null;
  const ownContracts = (state.contracts || []).filter(c => c.ownerId === blocId);
  const targetContracts = ai.goal === 'TRADE_EMPIRE' ? 3 : 2;
  if (ownContracts.length < Math.min(targetContracts, maxContractsFor(state, blocId)) && budget >= reserve + 3 && state.turn < state.maxTurns) {
    const originId = b.homePortId;
    const destCandidates = PORTS_DEF.filter(p => p.id !== originId);
    const cargoCandidates = ai.goal === 'TRADE_EMPIRE' ? ['containers', 'energy', 'semis']
      : ai.goal === 'MARITIME_SECURITY' ? ['grain', 'containers']
      : ai.goal === 'OPPORTUNIST_RAID' ? ['semis', 'energy']
      : ['grain', 'containers', 'energy'];
    const coverage = (ai.goal === 'MARITIME_SECURITY' || mandateOf(blocId) === 'ESCORT_SPECIALIST') ? 'ESCORTED'
      : (ai.goal === 'TRADE_EMPIRE' || mandateOf(blocId) === 'INSURANCE_HUB' || diff === 'Hardcore') ? 'INSURED'
      : (ai.goal === 'OPPORTUNIST_RAID' || diff === 'Chaos') ? 'UNINSURED' : 'INSURED';
    const duration = Math.min(state.maxTurns - state.turn + 1, ai.goal === 'TRADE_EMPIRE' ? 4 : 3);
    const clampedDur = duration >= 4 ? 4 : duration >= 3 ? 3 : 2;

    let best = null;
    for (const dest of destCandidates) {
      for (const cargoId of cargoCandidates) {
        const pv = previewContract(state, blocId, { originId, destId: dest.id, cargoId, duration: clampedDur, coverage });
        if (!pv || pv.upfrontCost > budget - reserve) continue;
        const score = pv.netCurrent * 3 + pv.netOpen - pv.blockadedNow * 6 - (pv.concentration.warning ? 4 : 0) + (drawFn() % 3);
        if (!best || score > best.score) {
          best = { score, spec: { originId, destId: dest.id, cargoId, duration: clampedDur, coverage } };
        }
      }
    }
    if (best && best.score > 2) {
      contract = best.spec;
      budget -= CARGO_MAP[contract.cargoId].upfrontCost;
    }
  }

  // 4. Treaty Proposal planning (propose occasionally when diplomatic/merchant & below 2 treaties)
  let treatyProposal = null;
  const myTreaties = activeTreatiesFor(state, blocId);
  if (myTreaties.length < 2 && state.turn >= 2 && state.turn <= state.maxTurns - 3 && (drawFn() % 100) < (ai.goal === 'DIPLO_COALITION' ? 45 : ai.goal === 'TRADE_EMPIRE' ? 30 : 15)) {
    const others = Object.values(state.blocs)
      .filter(x => x.id !== blocId && (b.grudges?.[x.id] || 0) < 12)
      .sort((a, c) => (c.power - a.power) || a.id.localeCompare(c.id));
    const type = ai.goal === 'DIPLO_COALITION' ? 'NON_AGGRESSION' : ai.goal === 'MARITIME_SECURITY' ? 'ESCORT' : 'PASSAGE';
    const comp = type === 'NON_AGGRESSION' ? 0 : 3;
    if (budget >= reserve + comp) {
      for (const candidate of others.slice(0, 4)) {
        if (hasTreatyBetween(state, blocId, candidate.id, type)) continue;
        if ((state.treatyOffers || []).some(o => o.proposerId === blocId && o.partnerId === candidate.id)) continue;
        const assess = assessTreatyOffer(state, blocId, candidate.id, type, comp);
        if (assess.accept || (state.humanIds || [state.humanId]).includes(candidate.id)) {
          treatyProposal = { partnerId: candidate.id, type, compensation: comp };
          break;
        }
      }
    }
  }

  return { contract, portProject, treatyProposal, treatyResponses };
}

function aiPhase1OrderBias(state, blocId, orders, straitId, targetId) {
  let bias = 0;
  const ai = state.aiStates?.[blocId];
  const has = (o) => orders.includes(o);
  const myContracts = (state.contracts || []).filter(c => c.ownerId === blocId);

  // Protect profitable contract corridors
  if (has('escort')) {
    const exposedOnSt = myContracts.filter(c => c.lanes.includes(straitId)).length;
    if (exposedOnSt > 0) {
      const st = state.straits[straitId];
      bias += exposedOnSt * (st.status === 'blockaded' ? 14 : st.status === 'contested' ? 8 : 3);
      if (ai?.goal === 'MARITIME_SECURITY') bias += 4;
    }
  }

  // Respect active treaties (avoid breaching unless opportunist + strong motive)
  const reliability = state.blocMeta?.[blocId]?.reliability ?? 80;
  const breachPenalty = (ai?.goal === 'OPPORTUNIST_RAID' ? 10 : 28) * (reliability / 80);
  const targetHome = state.blocs[targetId]?.homeId;
  for (const t of activeTreatiesFor(state, blocId)) {
    const partnerId = treatyPartnerOf(t, blocId);
    const partnerHome = state.blocs[partnerId]?.homeId;
    const breaches =
      (t.type === 'PASSAGE' && ((has('blockade') && straitId === partnerHome) || (has('sanction') && targetId === partnerId))) ||
      (t.type === 'ESCORT' && ((has('blockade') && straitId === partnerHome) || ((has('sanction') || has('proxy')) && targetId === partnerId))) ||
      (t.type === 'NON_AGGRESSION' && ((has('blockade') && straitId === partnerHome) || ((has('sanction') || has('proxy') || has('espionage')) && targetId === partnerId)));
    if (breaches) bias -= breachPenalty;
  }

  // Opportunists & Hardcore AI disrupt rivals who are holding a victory track or heavily concentrated on a strait
  const targetHold = state.victory?.holds?.[targetId]?.count || 0;
  if (targetHold >= 1 && (has('sanction') || has('proxy') || (has('blockade') && straitId === targetHome))) {
    bias += state.difficulty === 'Hardcore' ? 18 : 10;
  }
  if (has('blockade') && ai?.goal === 'OPPORTUNIST_RAID') {
    const rivalContractsOnLane = (state.contracts || []).filter(c => c.ownerId !== blocId && c.lanes.includes(straitId)).length;
    bias += Math.min(10, rivalContractsOnLane * 3);
  }
  return bias;
}

function resolvePhase1Diplomacy(next, plans, humanIds, addCausalNode, aiFeed, aftermath) {
  const pushAftermath = (blocId, item) => {
    aftermath[blocId] ||= [];
    aftermath[blocId].push(item);
  };

  // 1. Resolve responses to pending treaty offers
  const remainingOffers = [];
  for (const offer of (next.treatyOffers || [])) {
    const resp = plans[offer.respondent||offer.partnerId]?.treatyResponses?.[offer.id];
    const proposer = next.blocs[offer.proposerId];
    const partner = next.blocs[offer.partnerId];
    const def = TREATY_TYPE_MAP[offer.type];
    if (!proposer || !partner || !def) continue;

    if(offer.straitId){
      const duration=resp==='TERM_1'?1:resp==='TERM_2'?2:resp==='TERM_3'?3:offer.duration;
      const price=resp==='COUNTER_5'?5:resp==='COUNTER_3'?3:duration!==offer.duration?offer.compensation:null;
      if(price!==null&&!offer.countered&&(duration!==offer.duration||price!==offer.compensation)&&next.turn+1+duration<=next.maxTurns){
        const counter={...offer,duration,countered:true,respondent:offer.proposerId,compensation:price,createdTurn:next.turn};
        remainingOffers.push(counter);
        passageEvent(next,counter,'Countered');
        continue;
      }
      const reason=resp!=='ACCEPT'?(resp==='DECLINE'?'Declined':'Expired'):
        hasTreatyBetween(next,offer.proposerId,offer.partnerId,offer.type)?'Existing agreement':
        next.turn+offer.duration>next.maxTurns?'Too late':
        proposer.stats.treasury<offer.compensation?'Insufficient treasury':
        partner.stats.treasury+offer.compensation>140?'Recipient treasury full':'';
      if(reason){passageEvent(next,offer,reason+' · no transfer');continue;}
      passageEvent(next,offer,'Accepted · paid '+offer.compensation+' TR · T'+(next.turn+1)+'–'+(next.turn+offer.duration));
    }
    if (resp === 'ACCEPT' && !hasTreatyBetween(next, offer.proposerId, offer.partnerId, offer.type) && proposer.stats.treasury >= offer.compensation) {
      proposer.stats.treasury = clamp(proposer.stats.treasury - offer.compensation, 0, 140);
      partner.stats.treasury = clamp(partner.stats.treasury + offer.compensation, 0, 140);
      const treaty = {
        id: `TR${next.nextTreatySeq++}`,
        type: offer.type,
        proposerId: offer.proposerId,
        partnerId: offer.partnerId,
        compensation: offer.compensation,
        stance: offer.stance || null,
        motionId: offer.motionId || null,
        ...(offer.straitId?{straitId:offer.straitId,offerId:offer.id}:{}),
        startTurn: next.turn+(offer.straitId?1:0),
        expiresTurn: next.turn + (offer.straitId?offer.duration:def.duration),
        status: 'ACTIVE'
      };
      next.treaties.push(treaty);
      if (offer.type === 'NON_AGGRESSION') {
        proposer.stats.stability = clamp(proposer.stats.stability + 2, 5, 100);
        proposer.stats.influence = clamp(proposer.stats.influence + 1, 0, 99);
        partner.stats.stability = clamp(partner.stats.stability + 2, 5, 100);
        partner.stats.influence = clamp(partner.stats.influence + 1, 0, 99);
        proposer.grudges[partner.id] = Math.max(0, (proposer.grudges[partner.id] || 0) - 10);
        partner.grudges[proposer.id] = Math.max(0, (partner.grudges[proposer.id] || 0) - 10);
      }
      pushAftermath(offer.proposerId, { category: 'TREATY', label: `${def.name} signed (${partner.code})`, deltaText: offer.compensation ? `−${offer.compensation} TR` : 'ACTIVE', reason: `Accepted by ${partner.name}; active until Turn ${treaty.expiresTurn}.`, tone: 'positive' });
      pushAftermath(offer.partnerId, { category: 'TREATY', label: `${def.name} signed (${proposer.code})`, deltaText: offer.compensation ? `+${offer.compensation} TR` : 'ACTIVE', reason: `Agreed with ${proposer.name}; active until Turn ${treaty.expiresTurn}.`, tone: 'positive' });
      aiFeed.push(`TREATY · ${proposer.name} and ${partner.name} signed ${def.name} (${offer.straitId?offer.duration:def.duration}T).`);
    } else if (resp === 'DECLINE') {
      pushAftermath(offer.proposerId, { category: 'TREATY', label: `${def.name} declined (${partner.code})`, deltaText: 'DECLINED', reason: `${partner.name} rejected the proposed terms.`, tone: 'neutral' });
    } else if (next.turn - offer.createdTurn < 2) {
      remainingOffers.push(offer);
    }
  }
  next.treatyOffers = remainingOffers;

  // 2. Process new treaty proposals submitted this turn
  const keys = Object.keys(plans).sort();
  for (const id of keys) {
    const prop = plans[id]?.treatyProposal;
    if (!prop) continue;
    const def = TREATY_TYPE_MAP[prop.type];
    const proposer = next.blocs[id];
    const partner = next.blocs[prop.partnerId];
    if (!def || !proposer || !partner || id === prop.partnerId) continue;
    if (!def.allowedComp.includes(prop.compensation)) continue;
    if (hasTreatyBetween(next, id, prop.partnerId, prop.type)) continue;
    if (proposer.stats.treasury < prop.compensation && !(next.simulation===2&&prop.type==='PASSAGE'&&humanIds.includes(id)&&humanIds.includes(prop.partnerId))) continue;

    if (humanIds.includes(prop.partnerId)) {
      // Queue for human recipient on next turn
      if (!next.treatyOffers.some(o => o.proposerId === id && o.partnerId === prop.partnerId && o.type === prop.type)) {
        const passage=next.simulation===2&&prop.type==='PASSAGE'&&humanIds.includes(id);
        const duration=prop.duration||2;
        if(passage&&next.turn+1+duration>next.maxTurns)continue;
        next.treatyOffers.push({
          ...(passage?{straitId:prop.straitId||partner.homeId,duration}:{}),
          id: `OF${next.nextTreatySeq++}`,
          type: prop.type,
          proposerId: id,
          partnerId: prop.partnerId,
          compensation: prop.compensation,
          stance: prop.type === 'VOTE_COMMITMENT' ? (prop.stance || 'AYE') : null,
          motionId: prop.type === 'VOTE_COMMITMENT' ? (next.congress?.floorMotion?.id || null) : null,
          createdTurn: next.turn
        });
        if(passage)passageEvent(next,next.treatyOffers.at(-1),'Proposed');
        pushAftermath(id, { category: 'TREATY', label: `${def.name} offered to ${partner.code}`, deltaText: 'PENDING', reason: `Awaiting ${partner.name}'s signature next turn.`, tone: 'neutral' });
      }
    } else {
      // AI evaluates immediately and deterministically
      const assessment = assessTreatyOffer(next, id, prop.partnerId, prop.type, prop.compensation, prop.stance || null);
      if (assessment.accept) {
        proposer.stats.treasury = clamp(proposer.stats.treasury - prop.compensation, 0, 140);
        partner.stats.treasury = clamp(partner.stats.treasury + prop.compensation, 0, 140);
        if (isBlocEmbargoed(next, prop.partnerId)) {
          proposer.stats.cred = clamp(proposer.stats.cred - 3, 0, 100);
          pushAftermath(id, { category: 'CONGRESS', label: 'Embargo Enforcement', deltaText: '−3 CRED', reason: `Signed treaty with embargoed ${partner.name}.`, tone: 'negative' });
        }
        const treaty = {
          id: `TR${next.nextTreatySeq++}`,
          type: prop.type,
          proposerId: id,
          partnerId: prop.partnerId,
          compensation: prop.compensation,
          stance: prop.type === 'VOTE_COMMITMENT' ? (prop.stance || 'AYE') : null,
          motionId: prop.type === 'VOTE_COMMITMENT' ? (next.congress?.floorMotion?.id || null) : null,
          startTurn: next.turn,
          expiresTurn: next.turn + def.duration,
          status: 'ACTIVE'
        };
        next.treaties.push(treaty);
        if (prop.type === 'NON_AGGRESSION') {
          proposer.stats.stability = clamp(proposer.stats.stability + 2, 5, 100);
          proposer.stats.influence = clamp(proposer.stats.influence + 1, 0, 99);
          partner.stats.stability = clamp(partner.stats.stability + 2, 5, 100);
          partner.stats.influence = clamp(partner.stats.influence + 1, 0, 99);
          proposer.grudges[partner.id] = Math.max(0, (proposer.grudges[partner.id] || 0) - 10);
          partner.grudges[proposer.id] = Math.max(0, (partner.grudges[proposer.id] || 0) - 10);
        }
        pushAftermath(id, { category: 'TREATY', label: `${def.name} ratified (${partner.code})`, deltaText: prop.compensation ? `−${prop.compensation} TR` : 'ACTIVE', reason: `${partner.name} accepted (${assessment.reason}) Expires T${treaty.expiresTurn}.`, tone: 'positive' });
        pushAftermath(prop.partnerId, { category: 'TREATY', label: `${def.name} ratified (${proposer.code})`, deltaText: prop.compensation ? `+${prop.compensation} TR` : 'ACTIVE', reason: `Signed with ${proposer.name}.`, tone: 'positive' });
        if (humanIds.includes(id)) {
          aiFeed.push(`TREATY · ${partner.name} accepted your ${def.name} until Turn ${treaty.expiresTurn}.`);
        }
      } else {
        pushAftermath(id, { category: 'TREATY', label: `${def.name} refused (${partner.code})`, deltaText: 'REFUSED', reason: `${partner.name} declined: ${assessment.reason}`, tone: 'negative' });
      }
    }
  }

  // 3. Check for Treaty Breaches against executed orders this turn
  const surviving = [];
  for (const t of next.treaties) {
    if(t.straitId&&next.turn<t.startTurn){surviving.push(t);continue;}
    if (t.status !== 'ACTIVE') continue;
    const def = TREATY_TYPE_MAP[t.type];
    const checkBreach = (actorId, otherId) => {
      const p = plans[actorId];
      if (!p) return false;
      const otherHome = next.blocs[otherId]?.homeId;
      const hitHome = p.orders.includes('blockade') && p.straitId === otherHome;
      const hitSanction = p.orders.includes('sanction') && p.rivalId === otherId;
      const hitProxy = p.orders.includes('proxy') && p.rivalId === otherId;
      const hitEsp = p.orders.includes('espionage') && p.rivalId === otherId;
      if (t.type === 'VOTE_COMMITMENT') return false;
      if (t.type === 'PASSAGE') return (t.straitId?p.orders.includes('blockade')&&p.straitId===t.straitId:hitHome)||hitSanction;
      if (t.type === 'ESCORT') return hitHome || hitSanction || hitProxy;
      return hitHome || hitSanction || hitProxy || hitEsp;
    };

    const aBroke = checkBreach(t.proposerId, t.partnerId);
    const bBroke = checkBreach(t.partnerId, t.proposerId);
    if (aBroke || bBroke) {
      const offenders = [];
      if (aBroke) offenders.push([t.proposerId, t.partnerId]);
      if (bBroke) offenders.push([t.partnerId, t.proposerId]);
      for (const [offId, vicId] of offenders) {
        if(t.straitId)passageEvent(next,t,offId+' breached · −'+def.breachCred+' credibility · −'+def.breachInf+' influence');
        const off = next.blocs[offId], vic = next.blocs[vicId];
        off.stats.cred = clamp(off.stats.cred - def.breachCred, 0, 100);
        off.stats.influence = clamp(off.stats.influence - def.breachInf, 0, 99);
        vic.grudges[offId] = (vic.grudges[offId] || 0) + def.breachGrudge;
        if (next.blocMeta[offId]) {
          next.blocMeta[offId].reliability = clamp(next.blocMeta[offId].reliability - 25, 0, 100);
          next.blocMeta[offId].lastBreachTurn = next.turn;
        }
        pushAftermath(offId, { category: 'BREACH', label: `Breached ${def.name} (${vic.code})`, deltaText: `−${def.breachCred} CRED, −${def.breachInf} INF`, reason: `Hostile order voided treaty with ${vic.name}; reliability fell to ${next.blocMeta[offId]?.reliability ?? 0}%.`, tone: 'negative' });
        pushAftermath(vicId, { category: 'BREACH', label: `${off.code} broke ${def.name}`, deltaText: 'VOIDED', reason: `${off.name} violated treaty terms and incurred diplomatic penalties.`, tone: 'negative' });
        if (humanIds.includes(offId)) {
          const prevHuman = next.humanId;
          next.humanId = offId;
          addCausalNode(next, 'TREATY_BREACH', vicId, `T${next.turn}: Breached ${def.name} with ${vic.code}`);
          next.humanId = prevHuman;
        }
        aiFeed.push(`BREACH · ${off.name} broke ${def.name} with ${vic.name} (−${def.breachCred} CRED).`);
        recordChronicle(next, {
          category: 'BREACH',
          title: `${off.code} breached ${def.name} with ${vic.code}`,
          detail: `Hostile order voided treaty (−${def.breachCred} Credibility, reliability ${next.blocMeta[offId]?.reliability ?? 0}%).`,
          actorId: offId,
          tone: 'negative'
        });
      }
    } else {
      surviving.push(t);
    }
  }
  next.treaties = surviving;
}

function applyPortDefenseAndTradeModifiers(next, plans, sCounts) {
  for (const id of Object.keys(next.blocs).sort()) {
    const b = next.blocs[id];
    const p = plans[id];
    if (p?.orders?.includes('escort') && next.blocMeta?.[id]) {
      next.blocMeta[id].escortTurns += 1;
    }
    if (hasUpgrade(next, id, 'yard') && !(p?.orders?.includes('blockade') && p?.straitId === b.homeId)) {
      if (sCounts[b.homeId]) {
        sCounts[b.homeId].escorts += 1;
        sCounts[b.homeId].actors.push(`${b.code} Repair Yard`);
      }
    }
  }
}

function portTradeBonusForStrait(next, straitId) {
  let bonus = 0;
  for (const b of Object.values(next.blocs)) {
    if (b.homeId === straitId && hasUpgrade(next, b.id, 'terminal')) bonus += 2;
  }
  return Math.min(4, bonus);
}

function resolvePhase1Economy(next, plans, humanIds, addCausalNode, aiFeed, aftermath, interventions = {}) {
  const pushAftermath = (blocId, item) => {
    aftermath[blocId] ||= [];
    aftermath[blocId].push(item);
  };
  const keys = Object.keys(next.blocs).sort();

  // 1. Start new Port Projects & Sign new Shipping Contracts from plans
  for (const id of keys) {
    const p = plans[id];
    const b = next.blocs[id];
    const port = next.ports[id];
    if (!p || !port) continue;

    if (p.portProject && PORT_UPGRADE_MAP[p.portProject] && !port.project && !port.upgrades.includes(p.portProject)) {
      const cost = portUpgradeCost(next, id, p.portProject);
      const uDef = PORT_UPGRADE_MAP[p.portProject];
      const faster = (hasDoctrine(next, id, 'SOVEREIGN_INDUSTRY') ? 1 : 0) + (next.specialists?.[id]?.active?.id === 'LOGISTICS' ? 1 : 0) + (hasTech(next, id, 'PREDICTIVE_YARDS') ? 1 : 0);
      const buildTurns = Math.max(1, uDef.buildTurns - faster);
      if (b.stats.treasury >= cost) {
        b.stats.treasury = clamp(b.stats.treasury - cost, 0, 140);
        port.project = { upgradeId: p.portProject, turnsLeft: buildTurns, totalTurns: buildTurns };
        pushAftermath(id, { category: 'PORT', label: `Started ${uDef.name}`, deltaText: `−${cost} TR`, reason: `Construction begun at ${PORT_MAP[port.portId].name} (${buildTurns} turn${buildTurns === 1 ? '' : 's'}).`, tone: 'neutral' });
      }
    }

    if (p.contract && typeof p.contract === 'object') {
      if (isBlocEmbargoed(next, id)) {
        pushAftermath(id, { category: 'CONGRESS', label: 'Contract Blocked by Embargo', deltaText: 'BLOCKED', reason: 'Active Maritime Congress trade embargo prohibits signing new shipping contracts.', tone: 'negative' });
        continue;
      }
      const { originId, destId, cargoId, duration, coverage } = p.contract;
      const ownCount = next.contracts.filter(c => c.ownerId === id).length;
      const pv = previewContract(next, id, { originId, destId, cargoId, duration, coverage });
      if (pv && ownCount < maxContractsFor(next, id) && [2, 3, 4].includes(duration) && b.stats.treasury >= pv.upfrontCost) {
        b.stats.treasury = clamp(b.stats.treasury - pv.upfrontCost, 0, 140);
        next.contracts.push({
          id: `CT${next.nextContractSeq++}`,
          ownerId: id,
          originId,
          destId,
          cargoId,
          duration,
          turnsLeft: duration,
          coverage,
          lanes: pv.lanes,
          startTurn: next.turn
        });
        pushAftermath(id, { category: 'CONTRACT', label: `Signed ${originId}→${destId} (${CARGO_MAP[cargoId].name})`, deltaText: `−${pv.upfrontCost} TR`, reason: `${duration}T ${COVERAGE_MAP[coverage].name} route via ${pv.lanes.map(l => STRAIT_MAP[l].title).join(', ')}.`, tone: 'neutral' });
      }
    }
  }

  // 2. Resolve active Shipping Contracts (payoffs, closures, insurance, escorts, canal tolls)
  const canalFeesEarned = {};
  const retainedContracts = [];
  for (const c of next.contracts) {
    const b = next.blocs[c.ownerId];
    const cargo = CARGO_MAP[c.cargoId];
    const meta = next.blocMeta[c.ownerId];
    if (!b || !cargo) continue;

    const pv = previewContract(next, c.ownerId, c);
    const covCost = contractCoverageCost(next, c.ownerId, c.coverage);
    const touchesHomePort = c.originId === b.homePortId || c.destId === b.homePortId;
    const hasWarehouse = hasUpgrade(next, c.ownerId, 'warehouse');
    const hasEscortTreaty = activeTreatiesFor(next, c.ownerId, 'ESCORT').length > 0;

    let worstSev = 0, worstLaneId = null;
    for (const sid of c.lanes) {
      const sev = severityOfStatus(next.straits[sid]?.status || 'open');
      if (sev > worstSev) { worstSev = sev; worstLaneId = sid; }
    }

    let effSev = worstSev;
    const notes = [];
    if (pv.terminalBonus > 0) notes.push(`Container Terminal +${pv.terminalBonus} TR`);
    if (pv.passageBonus > 0) notes.push(`Passage Rights +${pv.passageBonus} TR`);
    if (pv.mandateBonus > 0) notes.push(`${b.mandate.title} +${pv.mandateBonus} TR`);

    if (c.coverage === 'ESCORTED' && effSev > 0) {
      effSev -= 1;
      notes.push('Convoy Escort reduced disruption');
    }
    if (hasEscortTreaty && effSev > 0) {
      effSev -= 1;
      notes.push('Joint Escort Pact shielded lane');
    }
    if (interventions[c.ownerId] === 'LOGISTICS' && effSev > 0) {
      effSev = 0;
      notes.push('Emergency Reroute bypassed disruption');
    }
    if (isBlocEmbargoed(next, c.ownerId)) notes.push('Congress Embargo (−40%)');

    let payout = pv.grossYield;
    let stabDelta = cargo.stabYield;
    if (c.cargoId === 'grain' && next.softPower) {
      next.softPower[c.ownerId] = clamp((next.softPower[c.ownerId] || 0) + 1, 0, 100);
    }
    let tone = 'positive';

    if (effSev === 2) {
      const laneName = STRAIT_MAP[worstLaneId]?.title || 'chokepoint';
      if (c.coverage === 'INSURED') {
        payout = Math.max(1, Math.round(pv.grossYield * 0.75));
        notes.push(`${laneName} blockaded; insurance reimbursed 75%`);
        tone = 'neutral';
      } else {
        let loss = Math.round((pv.grossYield * cargo.blockadeLossPct) / 100);
        if ((hasWarehouse || hasBranch(next, c.ownerId, 'SOV_AUTARKY')) && touchesHomePort) {
          loss = Math.floor(loss / 2);
          payout = Math.max(0, pv.grossYield - loss);
          notes.push(`${laneName} blockaded; ${hasWarehouse ? 'Bonded Warehouse' : 'Strategic Stockpiles'} halved loss`);
          tone = 'neutral';
        } else {
          payout = Math.max(0, pv.grossYield - loss) - 3;
          stabDelta -= 2;
          notes.push(`${laneName} blockaded uninsured (−3 TR shock, −2 STAB)`);
          tone = 'negative';
          if (humanIds.includes(c.ownerId)) {
            const prevHuman = next.humanId;
            next.humanId = c.ownerId;
            addCausalNode(next, 'SHIPPING_DISRUPTION', worstLaneId, `T${next.turn}: Uninsured ${c.originId}→${c.destId} hit at ${laneName}`);
            next.humanId = prevHuman;
          }
        }
      }
    } else if (effSev === 1) {
      const laneName = STRAIT_MAP[worstLaneId]?.title || 'chokepoint';
      if (c.coverage === 'INSURED') {
        payout = Math.max(1, Math.round(pv.grossYield * 0.85));
        notes.push(`${laneName} contested; insurance cushioned payout`);
      } else {
        const loss = Math.round((pv.grossYield * cargo.contestedLossPct) / 100);
        payout = Math.max(0, pv.grossYield - loss);
        if (mandateOf(c.ownerId) === 'MARITIME_SENTINEL' && c.coverage === 'UNINSURED') {
          payout = Math.max(0, payout - 1);
          notes.push(`${laneName} contested (Sentinel uninsured −1 TR)`);
        } else {
          notes.push(`${laneName} contested (−${loss} TR)`);
        }
        tone = 'neutral';
      }
    } else {
      notes.push('corridor clear');
    }

    const netTr = payout - covCost;
    b.stats.treasury = clamp(b.stats.treasury + netTr, 0, 140);
    if (stabDelta !== 0) {
      const actualStab = b.id === 'SAP' && stabDelta < -2 ? -2 : stabDelta;
      b.stats.stability = clamp(b.stats.stability + actualStab, 5, 100);
    }
    if (meta && netTr > 0) meta.cumulativeRouteProfit += netTr;

    // Canal Operators earn transit fees on active non-blockaded contracts crossing their home strait (capped +2 TR/turn)
    for (const opId of keys) {
      if (opId === c.ownerId || mandateOf(opId) !== 'CANAL_OPERATOR') continue;
      const opHome = next.blocs[opId].homeId;
      if (c.lanes.includes(opHome) && next.straits[opHome]?.status !== 'blockaded') {
        canalFeesEarned[opId] = Math.min(2, (canalFeesEarned[opId] || 0) + 1);
      }
    }

    c.turnsLeft -= 1;
    let completionText = '';
    if (c.turnsLeft <= 0) {
      let infBonus = cargo.completionInf;
      if (mandateOf(c.ownerId) === 'MERCHANT_SYNDICATE' && c.duration >= 3) infBonus += 1;
      if (infBonus > 0) b.stats.influence = clamp(b.stats.influence + infBonus, 0, 99);
      if (cargo.completionInt > 0) b.stats.intel = clamp(b.stats.intel + cargo.completionInt, 5, 99);
      if (meta && c.coverage !== 'UNINSURED') meta.completedProtectedContracts += 1;
      completionText = ` Completed${infBonus ? ` (+${infBonus} INF)` : ''}${cargo.completionInt ? ` (+${cargo.completionInt} INT)` : ''}.`;
    } else {
      retainedContracts.push(c);
    }

    const deltaParts = [`${signed(netTr)} TR`];
    if (stabDelta !== 0) deltaParts.push(`${signed(stabDelta)} STAB`);
    if (covCost > 0) notes.push(`${COVERAGE_MAP[c.coverage].name} fee −${covCost} TR`);
    pushAftermath(c.ownerId, {
      category: 'ROUTE',
      label: `${c.originId}→${c.destId} · ${cargo.name}`,
      deltaText: deltaParts.join(', '),
      reason: `${notes.join('; ')}.${completionText}`,
      tone
    });
  }

  // Pay Canal Operator transit fees
  for (const [opId, fee] of Object.entries(canalFeesEarned)) {
    if (fee <= 0) continue;
    next.blocs[opId].stats.treasury = clamp(next.blocs[opId].stats.treasury + fee, 0, 140);
    pushAftermath(opId, { category: 'MANDATE', label: 'Canal Transit Fees', deltaText: `+${fee} TR`, reason: `Foreign contracted vessels cleared ${STRAIT_MAP[next.blocs[opId].homeId].title}.`, tone: 'positive' });
  }

  // 3. Check Concentration Risk Shock & Mandate Drawbacks
  const unescortedBlockadeExists = Object.values(next.straits).some(st => st.status === 'blockaded');
  for (const id of keys) {
    const b = next.blocs[id];
    const arch = mandateOf(id);

    // Dependency concentration check on contracts that ran this turn (check retained + just-finished via counts before retirement? Let's use retained + active counts)
    const conc = getConcentration({ contracts: next.contracts }, id);
    if (conc.warning && conc.maxLane && next.straits[conc.maxLane]?.status === 'blockaded') {
      const trHit = arch === 'RESOURCE_EXPORTER' ? 4 : 2;
      const stHit = b.id === 'SAP' ? 2 : 2;
      b.stats.treasury = clamp(b.stats.treasury - trHit, 0, 140);
      b.stats.stability = clamp(b.stats.stability - stHit, 5, 100);
      const laneName = STRAIT_MAP[conc.maxLane].title;
      pushAftermath(id, { category: 'EXPOSURE', label: `Concentration Shock (${laneName})`, deltaText: `−${trHit} TR, −${stHit} STAB`, reason: `${conc.maxCount} contracts depended on blockaded ${laneName}${arch === 'RESOURCE_EXPORTER' ? ' (Resource Exporter exposure)' : ''}.`, tone: 'negative' });
      if (humanIds.includes(id)) {
        const prevHuman = next.humanId;
        next.humanId = id;
        addCausalNode(next, 'TRADE_CONCENTRATION', conc.maxLane, `T${next.turn}: Concentration shock at ${laneName}`);
        next.humanId = prevHuman;
      }
    }

    if (arch === 'INSURANCE_HUB' && unescortedBlockadeExists) {
      b.stats.cred = clamp(b.stats.cred - 2, 0, 100);
      pushAftermath(id, { category: 'MANDATE', label: 'Underwriting Exposure', deltaText: '−2 CRED', reason: 'Insurance Hub drawback: global blockade strained maritime underwriters.', tone: 'negative' });
    }
    if (arch === 'CANAL_OPERATOR' && next.straits[b.homeId]?.status === 'blockaded') {
      b.stats.stability = clamp(b.stats.stability - 2, 5, 100);
      pushAftermath(id, { category: 'MANDATE', label: 'Canal Closure Pressure', deltaText: '−2 STAB', reason: `Canal Operator drawback: ${STRAIT_MAP[b.homeId].title} blockade hit domestic ports.`, tone: 'negative' });
    }
  }
  next.contracts = retainedContracts;

  // 4. Advance Port Projects, pay Port Upkeep & ongoing Port Upgrade effects
  for (const id of keys) {
    const b = next.blocs[id];
    const port = next.ports[id];
    if (!port) continue;

    if (port.upgrades.length > 0) {
      let upkeepTotal = 0;
      for (const uid of port.upgrades) upkeepTotal += portUpgradeUpkeep(next, id, uid);
      b.stats.treasury = clamp(b.stats.treasury - upkeepTotal, 0, 140);

      const extras = [];
      if (port.upgrades.includes('yard')) {
        b.stats.military = clamp(b.stats.military + 1, 5, 99);
        extras.push('+1 MIL (Repair Yard)');
      }
      if (port.upgrades.includes('warehouse') && ['contested', 'blockaded'].includes(next.straits[b.homeId]?.status)) {
        b.stats.stability = clamp(b.stats.stability + 2, 5, 100);
        extras.push('+2 STAB (Warehouse buffer)');
      }
      pushAftermath(id, {
        category: 'PORT',
        label: `${PORT_MAP[port.portId].name} Operations`,
        deltaText: `−${upkeepTotal} TR${extras.length ? ', ' + extras.join(', ') : ''}`,
        reason: `Upkeep for ${port.upgrades.map(u => PORT_UPGRADE_MAP[u].name).join(', ')}.`,
        tone: extras.length ? 'neutral' : 'neutral'
      });
    }

    if (port.project) {
      const uDef = PORT_UPGRADE_MAP[port.project.upgradeId];
      if (getActiveShockOnStrait(next, b.homeId, 'PORT_STRIKE')) {
        pushAftermath(id, { category: 'SHOCK', label: `${uDef.name} Halted by Strike`, deltaText: 'PAUSED', reason: `Active Port Dockworkers Strike stalled construction at ${PORT_MAP[port.portId].name}.`, tone: 'negative' });
        continue;
      }
      port.project.turnsLeft -= 1;
      if (port.project.turnsLeft <= 0) {
        port.upgrades.push(port.project.upgradeId);
        const doneId = port.project.upgradeId;
        port.project = null;
        pushAftermath(id, { category: 'PORT', label: `${uDef.name} Operational`, deltaText: 'COMPLETE', reason: `${PORT_MAP[port.portId].name} now gains ${uDef.focus} benefits.`, tone: 'positive' });
        if (humanIds.includes(id)) {
          const prevHuman = next.humanId;
          next.humanId = id;
          addCausalNode(next, 'PORT_EXPANSION', doneId, `T${next.turn}: Completed ${uDef.name} at ${PORT_MAP[port.portId].name}`);
          next.humanId = prevHuman;
        }
        aiFeed.push(`PORT · ${b.name} completed ${uDef.name} at ${PORT_MAP[port.portId].name}.`);
      } else {
        pushAftermath(id, { category: 'PORT', label: `${uDef.name} Construction`, deltaText: `${port.project.totalTurns - port.project.turnsLeft}/${port.project.totalTurns}T`, reason: `${port.project.turnsLeft} turn(s) remaining at ${PORT_MAP[port.portId].name}.`, tone: 'neutral' });
      }
    }
  }

  // 5. Ongoing Treaty Dividends, Reliability Gain & Expiry
  const stillActive = [];
  for (const t of next.treaties) {
    if(t.straitId&&next.turn<t.startTurn){stillActive.push(t);continue;}
    if (t.status !== 'ACTIVE') continue;
    const def = TREATY_TYPE_MAP[t.type];
    const a = next.blocs[t.proposerId], c = next.blocs[t.partnerId];
    if (t.type === 'ESCORT') {
      a.stats.cred = clamp(a.stats.cred + 1, 0, 100);
      a.stats.influence = clamp(a.stats.influence + 1, 0, 99);
      c.stats.cred = clamp(c.stats.cred + 1, 0, 100);
      c.stats.influence = clamp(c.stats.influence + 1, 0, 99);
      pushAftermath(a.id, { category: 'TREATY', label: `Joint Escort (${c.code})`, deltaText: '+1 CRED, +1 INF', reason: `Honoured convoy pact with ${c.name}.`, tone: 'positive' });
      pushAftermath(c.id, { category: 'TREATY', label: `Joint Escort (${a.code})`, deltaText: '+1 CRED, +1 INF', reason: `Honoured convoy pact with ${a.name}.`, tone: 'positive' });
    }
    for (const memberId of [t.proposerId, t.partnerId]) {
      if (next.blocMeta[memberId]) {
        next.blocMeta[memberId].reliability = clamp(next.blocMeta[memberId].reliability + 4, 0, 100);
        next.blocMeta[memberId].treatyHonouredTurns += 1;
      }
    }
    if (next.turn >= t.expiresTurn) {
      if(t.straitId)passageEvent(next,t,'Completed');
      pushAftermath(a.id, { category: 'TREATY', label: `${def.name} Expired (${c.code})`, deltaText: 'EXPIRED', reason: `Completed full term with ${c.name} without breach.`, tone: 'neutral' });
      pushAftermath(c.id, { category: 'TREATY', label: `${def.name} Expired (${a.code})`, deltaText: 'EXPIRED', reason: `Completed full term with ${a.name} without breach.`, tone: 'neutral' });
    } else {
      stillActive.push(t);
    }
  }
  next.treaties = stillActive;

  // 6. Update Home Safe Streak & Evaluate Secondary Objectives
  for (const id of keys) {
    const b = next.blocs[id];
    const meta = next.blocMeta[id];
    if (!meta) continue;
    const st = next.straits[b.homeId]?.status;
    meta.homeSafeStreak = (st === 'open' || st === 'escorted') ? meta.homeSafeStreak + 1 : 0;

    if (!meta.secondaryDone) {
      const objId = meta.secondaryObjectiveId;
      const ownContracts = next.contracts.filter(c => c.ownerId === id);
      const distinctLanes = new Set(ownContracts.flatMap(c => c.lanes)).size;
      const done =
        (objId === 'OBJ_DIVERSIFY' && distinctLanes >= 3) ||
        (objId === 'OBJ_WORD' && meta.treatyHonouredTurns >= 3 && meta.lastBreachTurn === 0) ||
        (objId === 'OBJ_HUB' && (next.ports[id]?.upgrades?.length || 0) >= 2) ||
        (objId === 'OBJ_GUARDIAN' && meta.escortTurns >= 3 && st !== 'blockaded') ||
        (objId === 'OBJ_UNDERWRITE' && meta.completedProtectedContracts >= 2) ||
        (objId === 'OBJ_CRED' && b.stats.cred >= 84 && meta.lastBreachTurn === 0);
      if (done) {
        meta.secondaryDone = true;
        b.stats.treasury = clamp(b.stats.treasury + 8, 0, 140);
        b.stats.influence = clamp(b.stats.influence + 4, 0, 99);
        b.stats.cred = clamp(b.stats.cred + 5, 0, 100);
        const objDef = SECONDARY_OBJECTIVE_MAP[objId];
        pushAftermath(id, { category: 'MANDATE', label: `Objective: ${objDef.name}`, deltaText: '+8 TR, +4 INF, +5 CRED', reason: `Completed seeded secondary objective (${objDef.text})`, tone: 'positive' });
        if (humanIds.includes(id)) {
          aiFeed.push(`OBJECTIVE · You completed "${objDef.name}" (+8 TR, +4 INF, +5 CRED).`);
        }
      }
    }
  }
}

function compareTieBreak(state, aId, bId) {
  const a = state.blocs[aId], b = state.blocs[bId];
  if (b.power !== a.power) return b.power - a.power;
  if (b.stats.cred !== a.stats.cred) return b.stats.cred - a.stats.cred;
  if (b.stats.treasury !== a.stats.treasury) return b.stats.treasury - a.stats.treasury;
  return aId.localeCompare(bId);
}

function evaluateVictoryTracks(state, advanceHolds = true) {
  const ids = Object.keys(state.blocs).sort();
  const tradeScores = {}, diploScores = {}, secScores = {}, infScores = {};
  const details = {};

  for (const id of ids) {
    const b = state.blocs[id];
    const meta = state.blocMeta?.[id] || {};
    const port = state.ports?.[id] || { upgrades: [] };
    const activeRoutes = (state.contracts || []).filter(c => c.ownerId === id).length;
    const activeTreaties = activeTreatiesFor(state, id).length;
    const totalDiploDeals = activeTreaties + (b.pacts?.length || 0);
    const noRecentBreach = !meta.lastBreachTurn || (state.turn - meta.lastBreachTurn >= 4);
    const sp = state.softPower?.[id] || 0;
    const swayCount = state.softPower ? computeSoftPowerSway(state, id).length : 0;
    const delegates = state.authorities ? computeDelegates(state, id) : 2;

    tradeScores[id] = b.stats.treasury + activeRoutes * 8 + (port.upgrades?.length || 0) * 10 + Math.min(30, Math.floor((meta.cumulativeRouteProfit || 0) / 2));
    diploScores[id] = b.stats.influence * 2 + Math.floor(b.stats.cred / 2) + activeTreaties * 10 + (b.pacts?.length || 0) * 3 - (noRecentBreach ? 0 : 15);
    secScores[id] = b.stats.military * 2 + Math.floor(b.stats.stability / 2) + (meta.homeSafeStreak || 0) * 4 + (port.upgrades?.includes('yard') ? 10 : 0) + (meta.escortTurns || 0) * 3;
    infScores[id] = sp + swayCount * 8 + delegates * 4;

    details[id] = {
      activeRoutes, activeTreaties, totalDiploDeals, noRecentBreach,
      upgradesCount: port.upgrades?.length || 0,
      hasYard: Boolean(port.upgrades?.includes('yard')),
      homeSafeStreak: meta.homeSafeStreak || 0,
      escortTurns: meta.escortTurns || 0,
      cumulativeRouteProfit: meta.cumulativeRouteProfit || 0,
      sp, swayCount, delegates
    };
  }

  const topTrade = ids.slice().sort((a, b) => tradeScores[b] - tradeScores[a] || compareTieBreak(state, a, b))[0];
  const topDiplo = ids.slice().sort((a, b) => diploScores[b] - diploScores[a] || compareTieBreak(state, a, b))[0];
  const topSec = ids.slice().sort((a, b) => secScores[b] - secScores[a] || compareTieBreak(state, a, b))[0];
  const topInf = ids.slice().sort((a, b) => infScores[b] - infScores[a] || compareTieBreak(state, a, b))[0];

  const tracks = {};
  const qualifiedNow = {};

  for (const id of ids) {
    const b = state.blocs[id], d = details[id];
    const tradeMet = b.stats.treasury >= 90 && (d.activeRoutes >= 2 || d.cumulativeRouteProfit >= 26) && d.upgradesCount >= 2 && id === topTrade;
    const diploMet = b.stats.influence >= 42 && b.stats.cred >= 80 && d.activeTreaties >= 2 && d.noRecentBreach && id === topDiplo;
    const secMet = b.stats.military >= 50 && b.stats.stability >= 72 && d.homeSafeStreak >= 3 && d.hasYard && id === topSec;
    const infMet = d.sp >= 52 && d.swayCount >= 5 && d.delegates >= 6 && id === topInf;

    const tradePct = Math.min(100, Math.round(
      (Math.min(1, b.stats.treasury / 90) * 40) +
      (Math.min(1, Math.max(d.activeRoutes / 2, d.cumulativeRouteProfit / 26)) * 30) +
      (Math.min(1, d.upgradesCount / 2) * 30)
    ));
    const diploPct = Math.min(100, Math.round(
      (Math.min(1, b.stats.influence / 42) * 40) +
      (Math.min(1, b.stats.cred / 80) * 25) +
      (Math.min(1, d.activeTreaties / 2) * 25) +
      (d.noRecentBreach ? 10 : 0)
    ));
    const secPct = Math.min(100, Math.round(
      (Math.min(1, b.stats.military / 50) * 40) +
      (Math.min(1, b.stats.stability / 72) * 20) +
      (Math.min(1, d.homeSafeStreak / 3) * 20) +
      (d.hasYard ? 20 : 0)
    ));
    const infPct = Math.min(100, Math.round(
      (Math.min(1, d.sp / 52) * 40) +
      (Math.min(1, d.swayCount / 5) * 35) +
      (Math.min(1, d.delegates / 6) * 25)
    ));

    tracks[id] = {
      TRADE: { score: tradeScores[id], pct: tradePct, met: tradeMet, isLeader: id === topTrade },
      DIPLOMACY: { score: diploScores[id], pct: diploPct, met: diploMet, isLeader: id === topDiplo },
      SECURITY: { score: secScores[id], pct: secPct, met: secMet, isLeader: id === topSec },
      INFLUENCE: { score: infScores[id], pct: infPct, met: infMet, isLeader: id === topInf }
    };

    const metTracks = ['TRADE', 'DIPLOMACY', 'SECURITY', 'INFLUENCE'].filter(k => tracks[id][k].met);
    if (metTracks.length > 0) qualifiedNow[id] = metTracks;
  }

  state.victory ||= { winnerId: null, winTrack: null, winReason: '', holds: {}, tracks: {} };
  state.victory.tracks = tracks;

  if (advanceHolds && !state.victory.winnerId) {
    const minVictoryTurn = getVictoryMinTurn(state.maxTurns || 15);
    const winners = [];
    for (const id of ids) {
      const prev = state.victory.holds[id] || { track: null, count: 0 };
      const mets = qualifiedNow[id] || [];
      if (state.turn >= minVictoryTurn && mets.length > 0) {
        const chosenTrack = (prev.track && mets.includes(prev.track)) ? prev.track : mets[0];
        const count = prev.track === chosenTrack ? prev.count + 1 : 1;
        state.victory.holds[id] = { track: chosenTrack, count };
        if (count >= VICTORY_HOLD_TURNS) winners.push({ id, track: chosenTrack });
      } else {
        state.victory.holds[id] = { track: null, count: 0 };
      }
    }

    if (winners.length > 0) {
      winners.sort((a, b) => compareTieBreak(state, a.id, b.id));
      const win = winners[0];
      const trackName = VICTORY_TRACKS_DEF.find(t => t.id === win.track)?.name || win.track;
      state.victory.winnerId = win.id;
      state.victory.winTrack = win.track;
      state.victory.winReason = winners.length > 1
        ? `${state.blocs[win.id].name} won ${trackName} via deterministic tie-break (Power → Credibility → Treasury → ID).`
        : `${state.blocs[win.id].name} held ${trackName} for ${VICTORY_HOLD_TURNS} consecutive turns (Turn ${state.turn}).`;
      recordChronicle(state, {
        category: 'VICTORY',
        title: `${state.blocs[win.id].code} locked ${trackName}`,
        detail: state.victory.winReason,
        actorId: win.id,
        tone: 'positive'
      });
    }
  }

  return state.victory;
}

function finalizeTurn15Winner(state) {
  if (state.victory?.winnerId) return state.victory;
  const ranked = Object.keys(state.blocs).sort((a, b) => compareTieBreak(state, a, b));
  const winId = ranked[0];
  state.victory ||= { winnerId: null, winTrack: null, winReason: '', holds: {}, tracks: {} };
  state.victory.winnerId = winId;
  state.victory.winTrack = 'POWER';
  state.victory.winReason = `Campaign concluded at Turn ${state.maxTurns}; ${state.blocs[winId].name} claimed first chair by deterministic ranking (Power → Credibility → Treasury → ID).`;
  return state.victory;
}

export {
  hasUpgrade, maxContractsFor, mandateOf, portUpgradeCost, portUpgradeUpkeep,
  contractCoverageCost, activeTreatiesFor, treatyPartnerOf, hasTreatyBetween,
  getConcentration, previewContract, assessTreatyOffer, initPhase1State,
  updateAIGoal, planPhase1AIAction, aiPhase1OrderBias,
  resolvePhase1Diplomacy, applyPortDefenseAndTradeModifiers, portTradeBonusForStrait,
  resolvePhase1Economy, compareTieBreak, evaluateVictoryTracks, finalizeTurn15Winner
};

function passageEvent(state,terms,result){
  (state.passageHistory??=[]).push({id:terms.offerId||terms.id,turn:state.turn,from:terms.proposerId,to:terms.partnerId,route:terms.straitId,price:terms.compensation,duration:terms.duration||terms.expiresTurn-terms.startTurn+1,result});
}
