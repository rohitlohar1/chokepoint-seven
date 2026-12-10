import {
  BLOCS_DEF, BLOC_MAP, STRAITS_DEF, STRAIT_MAP,
  DOCTRINES_DEF, DOCTRINE_MAP, DOCTRINE_BRANCH_MAP,
  CONGRESS_RESOLUTIONS_DEF, CONGRESS_RESOLUTION_MAP,
  INDEPENDENT_PORTS_DEF, INDEPENDENT_PORT_MAP,
  MEGAPROJECTS_DEF, MEGAPROJECT_MAP,
  SPECIALISTS_DEF, SPECIALIST_MAP,
  TREATY_TYPE_MAP,
  TEAL, RED, BLUE, AMBER, VIOLET
} from './data.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(v)));
const signed = (n) => (n >= 0 ? '+' : '') + n;

export function hasDoctrine(state, blocId, doctrineId) {
  return state.doctrines?.[blocId]?.id === doctrineId;
}

export function hasBranch(state, blocId, branchId) {
  return state.doctrines?.[blocId]?.branchId === branchId;
}

export function specialistRank(spec) {
  if (!spec) return 0;
  return spec.xp >= 5 ? 3 : spec.xp >= 2 ? 2 : 1;
}

export function activeResolutionOf(state, type, targetId = null) {
  return (state.congress?.activeResolutions || []).find(r =>
    r.type === type && (targetId === null || r.targetId === targetId)
  ) || null;
}

export function isBlocEmbargoed(state, blocId) {
  return Boolean(activeResolutionOf(state, 'EMBARGO', blocId));
}

export function isLaneDemilitarized(state, straitId) {
  return Boolean(activeResolutionOf(state, 'DEMILITARIZED_LANE', straitId));
}

export function hasMegaprojectTier(state, blocId, projectId, tiers = ['GOLD']) {
  return (state.completedMegaprojects || []).some(m =>
    m.id === projectId && !m.stalled && (
      (tiers.includes('GOLD') && (m.goldIds || []).includes(blocId)) ||
      (tiers.includes('SILVER') && (m.silverIds || []).includes(blocId)) ||
      (tiers.includes('BRONZE') && (m.bronzeIds || []).includes(blocId))
    )
  );
}

export function computeResilience(state, blocId) {
  const b = state.blocs[blocId];
  if (!b) return 50;
  let r = 34 + Math.floor(b.stats.stability * 0.45);
  if (hasDoctrine(state, blocId, 'SOVEREIGN_INDUSTRY')) r += 10;
  if (hasBranch(state, blocId, 'SOV_AUTARKY')) r += 12;
  if (hasDoctrine(state, blocId, 'OPEN_SEAS')) r -= 5;
  if (state.ports?.[blocId]?.upgrades?.includes('warehouse')) r += 8;
  if (state.research?.[blocId]?.unlocked?.includes('GRID_AUTONOMY')) r += 8;
  if (b.stats.cred >= 75) r += 5;
  return clamp(r, 20, 100);
}

export function computeSoftPowerSway(state, blocId) {
  const sp = state.softPower?.[blocId] || 0;
  const swayed = [];
  for (const id of Object.keys(state.blocs).sort()) {
    if (id === blocId) continue;
    const res = state.resilience?.[id] ?? computeResilience(state, id);
    if (sp > res) swayed.push(id);
  }
  return swayed;
}

export function computeDelegates(state, blocId, cabinetVoteBonus = 0, interventionBonus = 0) {
  const b = state.blocs[blocId];
  if (!b) return 2;
  let del = 2 + Math.floor(b.stats.influence / 10);
  const activeTreaties = (state.treaties || []).filter(t => t.status === 'ACTIVE' && (t.proposerId === blocId || t.partnerId === blocId)).length;
  del += activeTreaties;
  if (hasDoctrine(state, blocId, 'OPEN_SEAS')) del += 2;
  if (hasDoctrine(state, blocId, 'SOVEREIGN_INDUSTRY')) del -= 1;
  if (hasBranch(state, blocId, 'OPEN_MEDIA_REACH')) del += activeTreaties;
  if (hasBranch(state, blocId, 'SEC_DETERRENCE') && state.tension >= 38) del += 2;

  // Aligned Independent Authorities grant +1 Delegate each
  for (const auth of Object.values(state.authorities || {})) {
    if (auth.alignedId === blocId) del += 1;
  }
  // Completed Megaproject recognition grants delegates
  for (const m of (state.completedMegaprojects || [])) {
    if (m.stalled) continue;
    if ((m.goldIds || []).includes(blocId)) del += 2;
    else if ((m.silverIds || []).includes(blocId)) del += 1;
  }
  if (state.geoProjects?.GEO_CANAL_EXPANSION?.ownerId === blocId) del += 1;
  if ((state.charters || []).includes('INFRASTRUCTURE_ACCORD') && (state.blocMeta?.[blocId]?.reliability ?? 80) >= 70) del += 1;
  // Active Negotiator specialist
  const spec = state.specialists?.[blocId]?.active;
  if (spec && spec.id === 'NEGOTIATOR') {
    del += specialistRank(spec) >= 2 ? 2 : 1;
  }
  if (cabinetVoteBonus > 0) del += Math.min(3, Math.ceil(cabinetVoteBonus / 2));
  del += interventionBonus;
  return Math.max(1, del);
}

export function initPhase2State(state) {
  const doctrines = {};
  const softPower = {};
  const resilience = {};
  const specialists = {};
  const authorities = {};

  for (const def of BLOCS_DEF) {
    const b = state.blocs[def.id];
    doctrines[def.id] = { id: null, branchId: null, adoptedTurn: 0 };
    softPower[def.id] = clamp(8 + Math.floor(b.stats.influence * 0.4) + (b.stats.cred >= 74 ? 4 : 0), 8, 100);
    specialists[def.id] = { active: null, cooldown: 0 };
  }

  for (const auth of INDEPENDENT_PORTS_DEF) {
    const standing = {};
    const distrust = {};
    for (const def of BLOCS_DEF) {
      standing[def.id] = def.homeId === auth.straitId ? 28 : 20;
      distrust[def.id] = 0;
    }
    authorities[auth.id] = { standing, distrust, alignedId: null };
  }

  state.doctrines = doctrines;
  state.softPower = softPower;
  state.resilience = resilience;
  state.authorities = authorities;
  state.congress = { nextSeq: 1, floorMotion: null, activeResolutions: [], history: [] };
  state.megaproject = null;
  state.completedMegaprojects = [];
  state.specialists = specialists;

  for (const def of BLOCS_DEF) {
    state.resilience[def.id] = computeResilience(state, def.id);
  }
}

export function doctrineAffinity(state, aId, bId) {
  const da = state.doctrines?.[aId]?.id;
  const db = state.doctrines?.[bId]?.id;
  if (!da || !db) return 0;
  if (da === db) return 8;
  if (da === 'OPEN_SEAS' || db === 'OPEN_SEAS') return -6;
  return -2;
}

export function assessCongressMotion(state, blocId, motion) {
  if (!motion) return { vote: 'ABSTAIN', score: 0, reason: 'No active motion on the Congress floor.' };
  const b = state.blocs[blocId];
  const doc = state.doctrines?.[blocId]?.id;
  const reasons = [];
  let score = 0;

  if (motion.proposerId === blocId) {
    return { vote: 'AYE', score: 40, reason: 'Sponsored this resolution.' };
  }

  // Check binding VOTE_COMMITMENT treaty on this floor motion
  const commit = (state.treaties || []).find(t =>
    t.status === 'ACTIVE' && t.type === 'VOTE_COMMITMENT' && t.partnerId === blocId && t.motionId === motion.id
  );
  if (commit && commit.stance) {
    return {
      vote: commit.stance,
      score: commit.stance === 'AYE' ? 35 : -35,
      reason: `Bound by public Vote Commitment with ${state.blocs[commit.proposerId]?.name || 'partner'}.`
    };
  }

  const propGrudge = b.grudges?.[motion.proposerId] || 0;
  score += doctrineAffinity(state, blocId, motion.proposerId);
  if (propGrudge >= 14) { score -= 8; reasons.push('distrusts sponsor'); }

  if (motion.type === 'EMBARGO') {
    if (motion.targetId === blocId) {
      return { vote: 'NAY', score: -60, reason: 'Directly targeted by the proposed embargo.' };
    }
    const tgtGrudge = b.grudges?.[motion.targetId] || 0;
    const tgtHold = state.victory?.holds?.[motion.targetId]?.count || 0;
    const allied = (b.pacts || []).includes(motion.targetId);
    score += Math.round(tgtGrudge * 0.7) + (tgtHold ? 18 : 0) - (allied ? 16 : 0);
    if (doc === 'OPEN_SEAS') { score -= 6; reasons.push('Open Seas opposes trade restrictions'); }
    if (tgtHold) reasons.push('wants to check a victory frontrunner');
    else if (tgtGrudge >= 12) reasons.push('rivalry with embargo target');
    else if (allied) reasons.push('protects trade partner');
  } else if (motion.type === 'DEMILITARIZED_LANE') {
    const usesLane = (state.contracts || []).some(c => c.ownerId === blocId && c.lanes.includes(motion.targetId));
    const homeLane = b.homeId === motion.targetId;
    if (usesLane || homeLane) { score += 12; reasons.push('protects vital route exposure'); }
    if (doc === 'OPEN_SEAS') { score += 8; reasons.push('aligns with Open Seas doctrine'); }
    if (b.personality === 'HAWK' || doc === 'SECURITY_COMPACT') { score -= 10; reasons.push('prefers naval freedom of action'); }
    if (state.straits[motion.targetId]?.status === 'blockaded') { score += 10; reasons.push('lane is currently blockaded'); }
  } else if (motion.type === 'INSPECTION_REGIME') {
    if (b.personality === 'DIPLOMAT' || doc === 'OPEN_SEAS') { score += 10; reasons.push('favors transparent rules'); }
    if (b.personality === 'OPPORTUNIST') { score -= 12; reasons.push('resists covert oversight'); }
    if (b.stats.intel < 16) { score += 5; reasons.push('benefits from shared inspection intel'); }
  } else if (motion.type === 'EMERGENCY_AID') {
    if (b.stats.stability < 64) { score += 16; reasons.push('domestic stability needs relief'); }
    if (doc === 'OPEN_SEAS' || b.personality === 'DIPLOMAT') { score += 8; reasons.push('values soft-power coalition'); }
    if (b.stats.treasury < (state.aiStates?.[blocId]?.reserveBudget || 12) + 4) { score -= 12; reasons.push('protects reserve budget'); }
  } else if (motion.type === 'REPEAL') {
    const existing = (state.congress?.activeResolutions || []).find(r => r.id === motion.targetId);
    if (existing) {
      const orig = assessCongressMotion(state, blocId, { ...existing, proposerId: existing.proposerId });
      score = -orig.score;
      reasons.push(score >= 0 ? 'wants existing measure lifted' : 'supports keeping active measure');
    }
  }

  const vote = score >= 4 ? 'AYE' : score <= -4 ? 'NAY' : 'ABSTAIN';
  return { vote, score, reason: (reasons[0] || `${b.personality.toLowerCase()} assessment`) + '.' };
}

export function assessVoteCommitment(state, proposerId, partnerId, stance, compensation) {
  const motion = state.congress?.floorMotion;
  if (!motion) {
    return { score: -100, accept: false, label: 'No motion', reason: 'Table a Congress motion first to negotiate vote commitments.' };
  }
  const partner = state.blocs[partnerId];
  if (!partner || proposerId === partnerId) {
    return { score: -100, accept: false, label: 'Invalid', reason: 'Choose a valid partner.' };
  }
  const natural = assessCongressMotion(state, partnerId, motion);
  const alignedNatural = natural.vote === stance;
  const opposesNatural = (natural.vote === 'AYE' && stance === 'NAY') || (natural.vote === 'NAY' && stance === 'AYE');
  const grudge = partner.grudges?.[proposerId] || 0;
  const rel = state.blocMeta?.[proposerId]?.reliability ?? 80;
  const specBonus = state.specialists?.[proposerId]?.active?.id === 'NEGOTIATOR' ? 10 : 0;

  let score = 4 + compensation * 6 + doctrineAffinity(state, proposerId, partnerId) + Math.round((rel - 70) * 0.4) - Math.round(grudge * 1.2) + specBonus;
  if (alignedNatural) score += 14;
  if (opposesNatural) score -= 18;
  if (motion.type === 'EMBARGO' && motion.targetId === partnerId && stance === 'AYE') score = -100;

  const accept = score >= 14;
  const label = score >= 22 ? 'Likely to accept' : score >= 14 ? 'Leaning accept' : score >= 6 ? 'Costly ask' : 'Likely to refuse';
  const reason = motion.type === 'EMBARGO' && motion.targetId === partnerId && stance === 'AYE'
    ? 'Will never vote to embargo itself.'
    : alignedNatural
      ? `Already leans ${stance} (${natural.reason.replace(/\.$/, '')}) and values +${compensation} TR.`
      : opposesNatural
        ? `Naturally favors ${natural.vote} (${natural.reason.replace(/\.$/, '')}); needs higher offer or trust.`
        : `Undecided on motion; weighs +${compensation} TR against reliability (${rel}%).`;
  return { score, accept, label, reason };
}

export function planPhase2AIAction(state, blocId, drawFn) {
  const b = state.blocs[blocId];
  const ai = state.aiStates?.[blocId];
  const doc = state.doctrines?.[blocId];
  const spec = state.specialists?.[blocId];
  if (!b || !ai || !doc || !spec) {
    return { doctrinePick: null, congressProposal: null, congressVote: null, authorityAction: null, megaprojectAction: null, specialistAction: null };
  }

  const reserve = ai.reserveBudget ?? 12;
  let budget = b.stats.treasury;

  // 1. Doctrine & Tier-2 Branch adoption
  let doctrinePick = null;
  if (!doc.id && state.turn >= 2) {
    const pickId = ai.goal === 'TRADE_EMPIRE' || b.personality === 'MERCHANT' ? 'OPEN_SEAS'
      : ai.goal === 'MARITIME_SECURITY' || b.personality === 'HAWK' ? 'SECURITY_COMPACT'
      : b.personality === 'DIPLOMAT' ? (drawFn() % 2 === 0 ? 'OPEN_SEAS' : 'SOVEREIGN_INDUSTRY')
      : 'SOVEREIGN_INDUSTRY';
    doctrinePick = { doctrineId: pickId, branchId: null };
  } else if (doc.id && !doc.branchId && state.turn - doc.adoptedTurn >= 2) {
    const dDef = DOCTRINE_MAP[doc.id];
    const branch = dDef.branches[drawFn() % dDef.branches.length];
    doctrinePick = { doctrineId: doc.id, branchId: branch.id };
  }

  // 2. Specialist career recruit / emergency intervention
  let specialistAction = null;
  if (!spec.active && spec.cooldown === 0 && budget >= reserve + 4 && state.turn >= 2) {
    const sId = ai.goal === 'TRADE_EMPIRE' ? 'LOGISTICS'
      : ai.goal === 'MARITIME_SECURITY' ? 'ADMIRAL'
      : ai.goal === 'DIPLO_COALITION' ? (drawFn() % 2 === 0 ? 'NEGOTIATOR' : 'PUBLIC_DIPLOMAT')
      : 'ADMIRAL';
    specialistAction = { kind: 'RECRUIT', specialistId: sId };
    budget -= 4;
  } else if (spec.active && state.turn >= 7) {
    const homeBlocked = state.straits[b.homeId]?.status === 'blockaded';
    const urgent =
      (spec.active.id === 'ADMIRAL' && homeBlocked) ||
      (spec.active.id === 'LOGISTICS' && state.ports?.[blocId]?.project?.turnsLeft >= 2 && budget < reserve + 6) ||
      (spec.active.id === 'PUBLIC_DIPLOMAT' && state.turn >= 10 && (state.softPower[blocId] || 0) >= 34) ||
      (spec.active.id === 'NEGOTIATOR' && state.congress?.floorMotion && state.turn >= 9);
    if (urgent && (drawFn() % 100) < 40) {
      specialistAction = { kind: 'INTERVENE' };
    }
  }

  // 3. Congress Voting & Motion Tabling
  let congressVote = null;
  let congressProposal = null;
  if (state.congress?.floorMotion) {
    congressVote = assessCongressMotion(state, blocId, state.congress.floorMotion).vote;
  } else if (state.turn >= 3 && state.turn <= state.maxTurns - 2 && budget >= reserve + 3 && (drawFn() % 100) < 18) {
    const leaderHolding = Object.entries(state.victory?.holds || {}).find(([id, h]) => id !== blocId && h.count >= 1);
    const blockedLane = Object.values(state.straits).find(st => st.status === 'blockaded');
    if (leaderHolding && !isBlocEmbargoed(state, leaderHolding[0])) {
      congressProposal = { type: 'EMBARGO', targetId: leaderHolding[0] };
      budget -= 3;
    } else if (blockedLane && !isLaneDemilitarized(state, blockedLane.id)) {
      congressProposal = { type: 'DEMILITARIZED_LANE', targetId: blockedLane.id };
      budget -= 3;
    } else if (!activeResolutionOf(state, 'EMERGENCY_AID') && b.stats.stability < 64) {
      congressProposal = { type: 'EMERGENCY_AID', targetId: null };
      budget -= 2;
    } else if (!activeResolutionOf(state, 'INSPECTION_REGIME') && b.personality === 'DIPLOMAT') {
      congressProposal = { type: 'INSPECTION_REGIME', targetId: null };
      budget -= 3;
    }
  }

  // 4. Megaproject contribution or sponsorship
  let megaprojectAction = null;
  if (state.megaproject) {
    const amount = budget >= reserve + 10 ? 6 : budget >= reserve + 4 ? 3 : 0;
    if (amount > 0 && (drawFn() % 100) < (doc.id === 'OPEN_SEAS' || b.personality === 'DIPLOMAT' ? 75 : 45)) {
      megaprojectAction = { kind: 'CONTRIBUTE', amount };
      budget -= amount;
    }
  } else if (state.turn >= 4 && state.turn <= state.maxTurns - 4 && (state.completedMegaprojects || []).length < 2 && (drawFn() % 100) < 14) {
    const doneIds = new Set((state.completedMegaprojects || []).map(m => m.id));
    const avail = MEGAPROJECTS_DEF.filter(m => !doneIds.has(m.id));
    if (avail.length && budget >= reserve + 4) {
      megaprojectAction = { kind: 'PROPOSE', projectId: avail[drawFn() % avail.length].id };
    }
  }

  // 5. Independent Authority patronage (respecting distrust cap!)
  let authorityAction = null;
  if (budget >= reserve + 8 && (drawFn() % 100) < 22) {
    const homeAuth = INDEPENDENT_PORTS_DEF.find(a => a.straitId === b.homeId) || INDEPENDENT_PORTS_DEF[drawFn() % INDEPENDENT_PORTS_DEF.length];
    const authState = state.authorities?.[homeAuth.id];
    if (authState && (authState.distrust[blocId] || 0) < 18 && (authState.standing[blocId] || 0) < 72) {
      authorityAction = { authId: homeAuth.id, kind: 'PATRONAGE' };
    }
  }

  return { doctrinePick, congressProposal, congressVote, authorityAction, megaprojectAction, specialistAction };
}

export function resolvePhase2PreMilitary(next, plans, humanIds, addCausalNode, aiFeed, aftermath, cabinetModsFn) {
  const pushAftermath = (blocId, item) => {
    aftermath[blocId] ||= [];
    aftermath[blocId].push(item);
  };
  const keys = Object.keys(next.blocs).sort();
  const interventionsThisTurn = {};

  // 1. Policy Doctrines & Tier-2 Branches
  for (const id of keys) {
    const dp = plans[id]?.doctrinePick;
    if (!dp || !DOCTRINE_MAP[dp.doctrineId]) continue;
    const cur = next.doctrines[id];
    if (!cur.id) {
      cur.id = dp.doctrineId;
      cur.adoptedTurn = next.turn;
      pushAftermath(id, { category: 'DOCTRINE', label: `Adopted ${DOCTRINE_MAP[dp.doctrineId].name}`, deltaText: 'ACTIVE', reason: DOCTRINE_MAP[dp.doctrineId].coreEffect, tone: 'positive' });
      if (humanIds.includes(id)) {
        const prev = next.humanId; next.humanId = id;
        addCausalNode(next, `DOCTRINE_${dp.doctrineId}`, null, `T${next.turn}: Adopted ${DOCTRINE_MAP[dp.doctrineId].name}`);
        next.humanId = prev;
      }
    } else if (cur.id === dp.doctrineId && !cur.branchId && dp.branchId && DOCTRINE_BRANCH_MAP[dp.branchId]?.doctrineId === cur.id && next.turn - cur.adoptedTurn >= 2) {
      cur.branchId = dp.branchId;
      const bDef = DOCTRINE_BRANCH_MAP[dp.branchId];
      pushAftermath(id, { category: 'DOCTRINE', label: `Unlocked ${bDef.name}`, deltaText: 'TIER II', reason: bDef.effect, tone: 'positive' });
    }
  }

  // 2. Specialist Recruitment & One-Time Interventions
  for (const id of keys) {
    const specState = next.specialists[id];
    if (specState.cooldown > 0) specState.cooldown -= 1;
    const sa = plans[id]?.specialistAction;
    const b = next.blocs[id];
    if (!sa) continue;
    if (sa.kind === 'RECRUIT' && SPECIALIST_MAP[sa.specialistId] && !specState.active && specState.cooldown === 0) {
      const sDef = SPECIALIST_MAP[sa.specialistId];
      if (b.stats.treasury >= sDef.recruitCost) {
        b.stats.treasury = clamp(b.stats.treasury - sDef.recruitCost, 0, 140);
        specState.active = { id: sa.specialistId, xp: 0, recruitedTurn: next.turn };
        pushAftermath(id, { category: 'SPECIALIST', label: `Recruited ${sDef.name}`, deltaText: `−${sDef.recruitCost} TR`, reason: sDef.sustained, tone: 'neutral' });
      }
    } else if (sa.kind === 'INTERVENE' && specState.active) {
      const sId = specState.active.id;
      const sDef = SPECIALIST_MAP[sId];
      interventionsThisTurn[id] = sId;
      specState.active = null;
      specState.cooldown = 2;
      if (sId === 'ADMIRAL') {
        b.stats.military = clamp(b.stats.military + 5, 5, 99);
        b.stats.cred = clamp(b.stats.cred + 4, 0, 100);
      } else if (sId === 'NEGOTIATOR') {
        b.stats.influence = clamp(b.stats.influence + 6, 0, 99);
        b.stats.cred = clamp(b.stats.cred + 6, 0, 100);
        const tgt = next.blocs[plans[id]?.rivalId];
        if (tgt) tgt.grudges[id] = Math.max(0, (tgt.grudges[id] || 0) - 15);
      } else if (sId === 'LOGISTICS') {
        const port = next.ports[id];
        if (port?.project) {
          port.upgrades.push(port.project.upgradeId);
          port.project = null;
        } else {
          b.stats.treasury = clamp(b.stats.treasury + 10, 0, 140);
        }
      } else if (sId === 'PUBLIC_DIPLOMAT') {
        next.softPower[id] = clamp((next.softPower[id] || 0) + 14, 0, 100);
        next.tension = clamp(next.tension - 6, 10, 100);
        for (const auth of Object.values(next.authorities)) {
          auth.standing[id] = clamp((auth.standing[id] || 0) + 14, 0, 100);
        }
      }
      pushAftermath(id, { category: 'SPECIALIST', label: `${sDef.interventionName}`, deltaText: 'INTERVENTION', reason: `${sDef.name} expended: ${sDef.intervention}`, tone: 'positive' });
      if (humanIds.includes(id)) aiFeed.push(`SPECIALIST · ${b.name} triggered ${sDef.interventionName}.`);
    }
  }

  // 3. Resolve Active Maritime Congress Floor Vote (including Vote Commitment enforcement!)
  if (next.congress.floorMotion) {
    const motion = next.congress.floorMotion;
    const mDef = CONGRESS_RESOLUTION_MAP[motion.type];
    let aye = 0, nay = 0;
    const votes = {};
    for (const id of keys) {
      const del = computeDelegates(next, id, cabinetModsFn(next, id).summitVoteBonus || 0, interventionsThisTurn[id] === 'NEGOTIATOR' ? 3 : 0);
      let v = plans[id]?.congressVote;
      if (!['AYE', 'NAY', 'ABSTAIN'].includes(v)) {
        v = assessCongressMotion(next, id, motion).vote;
      }
      votes[id] = v;
      if (v === 'AYE') aye += del;
      else if (v === 'NAY') nay += del;

      // Enforce public VOTE_COMMITMENT treaties for this motion
      const commitments = next.treaties.filter(t => t.status === 'ACTIVE' && t.type === 'VOTE_COMMITMENT' && t.partnerId === id);
      for (const ct of commitments) {
        if (ct.stance && v !== ct.stance) {
          const tDef = TREATY_TYPE_MAP.VOTE_COMMITMENT;
          const off = next.blocs[id], vic = next.blocs[ct.proposerId];
          off.stats.cred = clamp(off.stats.cred - tDef.breachCred, 0, 100);
          off.stats.influence = clamp(off.stats.influence - tDef.breachInf, 0, 99);
          vic.grudges[id] = (vic.grudges[id] || 0) + tDef.breachGrudge;
          if (next.blocMeta[id]) {
            next.blocMeta[id].reliability = clamp(next.blocMeta[id].reliability - 25, 0, 100);
            next.blocMeta[id].lastBreachTurn = next.turn;
          }
          ct.status = 'BREACHED';
          pushAftermath(id, { category: 'BREACH', label: `Broke Vote Commitment (${vic.code})`, deltaText: `−${tDef.breachCred} CRED, −${tDef.breachInf} INF`, reason: `Voted ${v} instead of pledged ${ct.stance} on ${mDef.name}.`, tone: 'negative' });
          pushAftermath(vic.id, { category: 'BREACH', label: `${off.code} broke Vote Commitment`, deltaText: 'BREACHED', reason: `${off.name} defected on ${mDef.name}.`, tone: 'negative' });
          if (humanIds.includes(id)) {
            const prev = next.humanId; next.humanId = id;
            addCausalNode(next, 'TREATY_BREACH', vic.id, `T${next.turn}: Defected on Vote Commitment to ${vic.code}`);
            next.humanId = prev;
          }
        }
      }
    }
    next.treaties = next.treaties.filter(t => t.status === 'ACTIVE');

    const passed = aye > nay;
    const targetName = motion.type === 'EMBARGO' ? (next.blocs[motion.targetId]?.name || motion.targetId)
      : motion.type === 'DEMILITARIZED_LANE' ? (STRAIT_MAP[motion.targetId]?.title || motion.targetId)
      : motion.type === 'REPEAL' ? (motion.targetId || 'Resolution') : 'Global Waters';

    if (passed) {
      if (motion.type === 'REPEAL') {
        next.congress.activeResolutions = next.congress.activeResolutions.filter(r => r.id !== motion.targetId);
        if (humanIds.includes(motion.proposerId)) {
          const prev = next.humanId; next.humanId = motion.proposerId;
          addCausalNode(next, 'CONGRESS_REPEAL', null, `T${next.turn}: Repealed Congress resolution ${motion.targetId}`);
          next.humanId = prev;
        }
      } else {
        next.congress.activeResolutions.push({
          id: motion.id,
          type: motion.type,
          targetId: motion.targetId || null,
          proposerId: motion.proposerId,
          enactedTurn: next.turn,
          expiresTurn: next.turn + mDef.duration
        });
      }
      next.softPower[motion.proposerId] = clamp((next.softPower[motion.proposerId] || 0) + 4, 0, 100);
    }

    next.congress.history.push({ id: motion.id, type: motion.type, targetName, passed, aye, nay, turn: next.turn });
    if (next.congress.history.length > 12) next.congress.history = next.congress.history.slice(-12);
    const verdict = `${mDef.name} (${targetName}) ${passed ? 'PASSED' : 'FAILED'} ${aye}:${nay}.`;
    aiFeed.push(`CONGRESS · ${verdict}`);
    for (const hid of humanIds) {
      pushAftermath(hid, { category: 'CONGRESS', label: `${mDef.name} ${passed ? 'Enacted' : 'Defeated'}`, deltaText: `${aye} : ${nay}`, reason: `${verdict} Your vote: ${votes[hid]}.`, tone: passed ? 'positive' : 'neutral' });
    }
    next.congress.floorMotion = null;
  }

  // 4. Table a new Congress Motion if floor is open (human proposals take deterministic priority over AI)
  if (!next.congress.floorMotion) {
    const orderedProposers = [...humanIds, ...keys.filter(id => !humanIds.includes(id))];
    for (const id of orderedProposers) {
      const cp = plans[id]?.congressProposal;
      if (!cp || !CONGRESS_RESOLUTION_MAP[cp.type]) continue;
      const mDef = CONGRESS_RESOLUTION_MAP[cp.type];
      const b = next.blocs[id];
      if (b.stats.treasury < mDef.cost) continue;
      if (cp.type === 'EMBARGO' && (!BLOC_MAP[cp.targetId] || cp.targetId === id || isBlocEmbargoed(next, cp.targetId))) continue;
      if (cp.type === 'DEMILITARIZED_LANE' && (!STRAIT_MAP[cp.targetId] || isLaneDemilitarized(next, cp.targetId))) continue;
      if (cp.type === 'REPEAL' && !next.congress.activeResolutions.some(r => r.id === cp.targetId)) continue;
      if (['INSPECTION_REGIME', 'EMERGENCY_AID'].includes(cp.type) && activeResolutionOf(next, cp.type)) continue;

      b.stats.treasury = clamp(b.stats.treasury - mDef.cost, 0, 140);
      next.congress.floorMotion = {
        id: `CR${next.congress.nextSeq++}`,
        type: cp.type,
        targetId: cp.targetId || null,
        proposerId: id,
        tabledTurn: next.turn,
        voteTurn: next.turn + 1
      };
      pushAftermath(id, { category: 'CONGRESS', label: `Tabled ${mDef.name}`, deltaText: `−${mDef.cost} TR`, reason: `Motion ${next.congress.floorMotion.id} opens for Vote Commitments and Floor Vote next turn.`, tone: 'neutral' });
      aiFeed.push(`CONGRESS · ${b.name} tabled ${mDef.name} for Turn ${next.turn + 1} vote.`);
      break;
    }
  }

  return interventionsThisTurn;
}

export function applyPhase2MilitaryModifiers(next, plans, sCounts, interventions, aftermath) {
  const pushAftermath = (blocId, item) => {
    aftermath[blocId] ||= [];
    aftermath[blocId].push(item);
  };
  const keys = Object.keys(next.blocs).sort();
  const hasInspection = Boolean(activeResolutionOf(next, 'INSPECTION_REGIME'));

  for (const id of keys) {
    const p = plans[id], b = next.blocs[id];
    const spec = next.specialists[id]?.active;

    // Sustained Fleet Admiral escort support
    if (spec && spec.id === 'ADMIRAL') {
      const targetSt = p?.straitId || b.homeId;
      if (sCounts[targetSt]) {
        const power = specialistRank(spec) >= 3 ? 2 : 1;
        sCounts[targetSt].escorts += power;
        sCounts[targetSt].actors.push(`${b.code} Admiral`);
      }
      b.stats.military = clamp(b.stats.military + 1, 5, 99);
    }
    // Fleet Admiral Intervention: Taskforce Breakthrough (+3 escorts on targeted strait!)
    if (interventions[id] === 'ADMIRAL') {
      const targetSt = p?.straitId || b.homeId;
      if (sCounts[targetSt]) {
        sCounts[targetSt].escorts += 3;
        sCounts[targetSt].actors.push(`${b.code} Taskforce`);
      }
    }
    // Security Compact core & branch effects
    if (hasDoctrine(next, id, 'SECURITY_COMPACT')) {
      b.stats.military = clamp(b.stats.military + 2, 5, 99);
      const hasEscortTreaty = (next.treaties || []).some(t => t.status === 'ACTIVE' && t.type === 'ESCORT' && (t.proposerId === id || t.partnerId === id));
      if (hasEscortTreaty && sCounts[b.homeId]) {
        sCounts[b.homeId].escorts += 1;
      }
      if (p?.orders?.includes('mobilize') || p?.orders?.includes('blockade')) {
        next.tension = clamp(next.tension + 1, 10, 100);
      }
    }
    // Open Seas blockade penalty
    if (hasDoctrine(next, id, 'OPEN_SEAS') && p?.orders?.includes('blockade')) {
      b.stats.cred = clamp(b.stats.cred - 3, 0, 100);
      pushAftermath(id, { category: 'DOCTRINE', label: 'Open Seas Violation', deltaText: '−3 CRED', reason: 'Blockading a sea lane conflicted with your Open Seas Charter.', tone: 'negative' });
    }
    // Congress Demilitarized Lane enforcement
    if (p?.orders?.includes('blockade') && isLaneDemilitarized(next, p.straitId)) {
      b.stats.treasury = clamp(b.stats.treasury - 6, 0, 140);
      b.stats.cred = clamp(b.stats.cred - 6, 0, 100);
      pushAftermath(id, { category: 'CONGRESS', label: 'Demilitarized Lane Breach', deltaText: '−6 TR, −6 CRED', reason: `Congress sanctioned your blockade of demilitarized ${STRAIT_MAP[p.straitId].title}.`, tone: 'negative' });
    }
    // Congress Inspection Regime enforcement
    if (hasInspection) {
      if (p?.orders?.includes('proxy') || p?.orders?.includes('espionage')) {
        b.stats.cred = clamp(b.stats.cred - 4, 0, 100);
        pushAftermath(id, { category: 'CONGRESS', label: 'Inspection Audit Flag', deltaText: '−4 CRED', reason: 'Maritime Inspection Rule penalized covert operations.', tone: 'negative' });
      } else {
        b.stats.intel = clamp(b.stats.intel + 1, 5, 99);
      }
    }
  }
}

export function resolvePhase2EconomyAndSoftPower(next, plans, humanIds, addCausalNode, aiFeed, aftermath) {
  const pushAftermath = (blocId, item) => {
    aftermath[blocId] ||= [];
    aftermath[blocId].push(item);
  };
  const keys = Object.keys(next.blocs).sort();

  // 1. Active Congress Resolutions ongoing effects & expiry
  const retainedResolutions = [];
  for (const res of next.congress.activeResolutions) {
    if (res.type === 'DEMILITARIZED_LANE') {
      next.tension = clamp(next.tension - 2, 10, 100);
    } else if (res.type === 'EMERGENCY_AID') {
      for (const id of keys) {
        const b = next.blocs[id];
        if (b.stats.treasury >= 2) {
          b.stats.treasury = clamp(b.stats.treasury - 2, 0, 140);
          next.softPower[id] = clamp((next.softPower[id] || 0) + 4, 0, 100);
          if (b.stats.stability < 64 || next.straits[b.homeId]?.status === 'blockaded') {
            b.stats.stability = clamp(b.stats.stability + 4, 5, 100);
            b.stats.treasury = clamp(b.stats.treasury + 3, 0, 140);
            pushAftermath(id, { category: 'CONGRESS', label: 'Emergency Maritime Aid', deltaText: '+1 TR, +4 STAB, +4 SP', reason: 'Aid fund cushioned domestic disruption and boosted international appeal.', tone: 'positive' });
          }
        } else {
          b.stats.cred = clamp(b.stats.cred - 3, 0, 100);
        }
      }
    }
    if (next.turn < res.expiresTurn) {
      retainedResolutions.push(res);
    } else {
      const mDef = CONGRESS_RESOLUTION_MAP[res.type];
      for (const hid of humanIds) {
        pushAftermath(hid, { category: 'CONGRESS', label: `${mDef.name} Expired`, deltaText: 'EXPIRED', reason: `Resolution ${res.id} reached its scheduled sunset.`, tone: 'neutral' });
      }
    }
  }
  next.congress.activeResolutions = retainedResolutions;

  // 2. Independent Ports & Authorities (contracts, protection, requests, patronage + anti-bribe distrust!)
  for (const authDef of INDEPENDENT_PORTS_DEF) {
    const auth = next.authorities[authDef.id];
    const laneStatus = next.straits[authDef.straitId]?.status;
    for (const id of keys) {
      const b = next.blocs[id];
      const p = plans[id];
      let delta = 0;

      // Natural autonomy drift toward 20 & distrust decay
      if (auth.standing[id] > 20) delta -= 3;
      auth.distrust[id] = Math.max(0, (auth.distrust[id] || 0) - 5);

      const crossingContracts = (next.contracts || []).filter(c => c.ownerId === id && c.lanes.includes(authDef.straitId));
      if (crossingContracts.length > 0) {
        delta += 5 + (hasBranch(next, id, 'OPEN_FREE_PORTS') ? 3 : 0);
      }
      if (p?.orders?.includes('escort') && p.straitId === authDef.straitId) {
        delta += 10 + (hasBranch(next, id, 'SEC_FORWARD_BASES') ? 6 : 0);
        if (hasBranch(next, id, 'SEC_FORWARD_BASES')) b.stats.cred = clamp(b.stats.cred + 1, 0, 100);
      }
      if (p?.orders?.includes('blockade') && p.straitId === authDef.straitId) {
        delta -= 18;
      }
      // Request fulfillment bonus
      const reqMet =
        (authDef.id === 'AUTH_SINGAPORE' && crossingContracts.some(c => c.coverage !== 'UNINSURED')) ||
        (authDef.id === 'AUTH_SUEZ' && laneStatus !== 'blockaded' && b.stats.cred >= 75) ||
        (authDef.id === 'AUTH_PANAMA' && crossingContracts.some(c => ['grain', 'containers'].includes(c.cargoId)));
      if (reqMet) delta += 6;

      // Public Diplomat sustained bonus
      if (next.specialists[id]?.active?.id === 'PUBLIC_DIPLOMAT') delta += 5;

      // Direct patronage payment (diminishing returns + Autonomy Backlash if abused!)
      if (p?.authorityAction?.authId === authDef.id && p.authorityAction.kind === 'PATRONAGE' && b.stats.treasury >= 4) {
        b.stats.treasury = clamp(b.stats.treasury - 4, 0, 140);
        const gain = Math.max(2, 14 - Math.floor((auth.distrust[id] || 0) / 3));
        auth.distrust[id] = clamp((auth.distrust[id] || 0) + 18, 0, 100);
        if (auth.distrust[id] >= 36) {
          delta -= 10;
          b.stats.cred = clamp(b.stats.cred - 2, 0, 100);
          pushAftermath(id, { category: 'AUTHORITY', label: `${authDef.name} Backlash`, deltaText: '−4 TR, −10 STDG, −2 CRED', reason: 'Repeated cash payments triggered autonomy distrust.', tone: 'negative' });
        } else {
          delta += gain;
          pushAftermath(id, { category: 'AUTHORITY', label: `${authDef.name} Patronage`, deltaText: `−4 TR, +${gain} STDG`, reason: `Direct grant raised standing (distrust now ${auth.distrust[id]}%).`, tone: 'positive' });
        }
      }

      auth.standing[id] = clamp((auth.standing[id] || 20) + delta, 0, 100);

      // Apply Friendly / Aligned services
      if (auth.standing[id] >= 40) {
        if (authDef.id === 'AUTH_SINGAPORE' && crossingContracts.length > 0) {
          b.stats.treasury = clamp(b.stats.treasury + 1, 0, 140);
        } else if (authDef.id === 'AUTH_PANAMA') {
          b.stats.stability = clamp(b.stats.stability + 1, 5, 100);
          next.softPower[id] = clamp((next.softPower[id] || 0) + 2, 0, 100);
        }
      }
    }
    // Determine unique Aligned chair (>= 70 standing)
    const contenders = keys.filter(id => auth.standing[id] >= 70).sort((a, c) => auth.standing[c] - auth.standing[a] || a.localeCompare(c));
    auth.alignedId = contenders[0] || null;
    if (auth.alignedId) {
      if (authDef.id === 'AUTH_SUEZ') next.softPower[auth.alignedId] = clamp((next.softPower[auth.alignedId] || 0) + 2, 0, 100);
      if (authDef.id === 'AUTH_PANAMA') next.blocs[auth.alignedId].stats.treasury = clamp(next.blocs[auth.alignedId].stats.treasury + 1, 0, 140);
    }
  }

  // 3. International Megaprojects (Propose, Contribute, Complete Tiered Rewards, or Stall Dispute)
  if (!next.megaproject) {
    const doneIds = new Set(next.completedMegaprojects.map(m => m.id));
    const ordered = [...humanIds, ...keys.filter(id => !humanIds.includes(id))];
    for (const id of ordered) {
      const ma = plans[id]?.megaprojectAction;
      if (ma?.kind === 'PROPOSE' && MEGAPROJECT_MAP[ma.projectId] && !doneIds.has(ma.projectId)) {
        const mDef = MEGAPROJECT_MAP[ma.projectId];
        next.megaproject = {
          id: ma.projectId,
          sponsorId: id,
          startTurn: next.turn,
          deadlineTurn: next.turn + mDef.duration,
          goal: mDef.goal,
          contributions: {},
          total: 0
        };
        pushAftermath(id, { category: 'PROJECT', label: `Launched ${mDef.name}`, deltaText: `0/${mDef.goal}`, reason: `International megaproject open for ${mDef.duration} turns.`, tone: 'positive' });
        aiFeed.push(`MEGAPROJECT · ${next.blocs[id].name} launched ${mDef.name}.`);
        break;
      }
    }
  }

  if (next.megaproject) {
    const mp = next.megaproject;
    const mDef = MEGAPROJECT_MAP[mp.id];
    for (const id of keys) {
      const ma = plans[id]?.megaprojectAction;
      const b = next.blocs[id];
      if (ma?.kind === 'CONTRIBUTE' && [3, 6].includes(ma.amount) && b.stats.treasury >= ma.amount) {
        b.stats.treasury = clamp(b.stats.treasury - ma.amount, 0, 140);
        mp.contributions[id] = (mp.contributions[id] || 0) + ma.amount;
        mp.total += ma.amount;
        next.softPower[id] = clamp((next.softPower[id] || 0) + Math.floor(ma.amount / 2), 0, 100);
        pushAftermath(id, { category: 'PROJECT', label: `${mDef.name}`, deltaText: `−${ma.amount} TR (+${ma.amount} pts)`, reason: `Total funding now ${mp.total}/${mp.goal}.`, tone: 'positive' });
      }
    }

    if (mp.total >= mp.goal) {
      const sorted = Object.entries(mp.contributions).sort((a, c) => c[1] - a[1] || a[0].localeCompare(c[0]));
      const goldIds = sorted.length && sorted[0][1] >= 8 ? [sorted[0][0]] : [];
      const silverIds = sorted.filter(([id, amt]) => !goldIds.includes(id) && amt >= 4).map(([id]) => id);
      const bronzeIds = sorted.filter(([id, amt]) => !goldIds.includes(id) && !silverIds.includes(id) && amt >= 2).map(([id]) => id);

      for (const gid of goldIds) {
        const b = next.blocs[gid];
        next.softPower[gid] = clamp((next.softPower[gid] || 0) + (mp.id === 'MEGA_CABLE_NETWORK' ? 8 : 10), 0, 100);
        if (mp.id === 'MEGA_DISASTER_FLEET') b.stats.influence = clamp(b.stats.influence + 6, 0, 99);
        if (mp.id === 'MEGA_CABLE_NETWORK') b.stats.intel = clamp(b.stats.intel + 8, 5, 99);
        pushAftermath(gid, { category: 'PROJECT', label: `${mDef.name} — GOLD`, deltaText: '+2 DELEGATES', reason: mDef.goldText, tone: 'positive' });
      }
      for (const sid of silverIds) {
        const b = next.blocs[sid];
        next.softPower[sid] = clamp((next.softPower[sid] || 0) + (mp.id === 'MEGA_CABLE_NETWORK' ? 5 : 6), 0, 100);
        if (mp.id === 'MEGA_DISASTER_FLEET') b.stats.influence = clamp(b.stats.influence + 3, 0, 99);
        if (mp.id === 'MEGA_CABLE_NETWORK') b.stats.intel = clamp(b.stats.intel + 5, 5, 99);
        pushAftermath(sid, { category: 'PROJECT', label: `${mDef.name} — SILVER`, deltaText: '+1 DELEGATE', reason: mDef.silverText, tone: 'positive' });
      }
      for (const bid of bronzeIds) {
        const b = next.blocs[bid];
        next.softPower[bid] = clamp((next.softPower[bid] || 0) + (mp.id === 'MEGA_CABLE_NETWORK' ? 2 : 3), 0, 100);
        if (mp.id === 'MEGA_DISASTER_FLEET') b.stats.stability = clamp(b.stats.stability + 2, 5, 100);
        if (mp.id === 'MEGA_GREEN_CORRIDOR') b.stats.treasury = clamp(b.stats.treasury + 4, 0, 140);
        if (mp.id === 'MEGA_CABLE_NETWORK') b.stats.intel = clamp(b.stats.intel + 3, 5, 99);
        pushAftermath(bid, { category: 'PROJECT', label: `${mDef.name} — BRONZE`, deltaText: 'REWARDED', reason: mDef.bronzeText, tone: 'positive' });
      }
      next.completedMegaprojects.push({ id: mp.id, completedTurn: next.turn, goldIds, silverIds, bronzeIds, stalled: false });
      aiFeed.push(`MEGAPROJECT · ${mDef.name} completed! Gold tier: ${goldIds.map(id => next.blocs[id].name).join(', ') || 'Shared'}.`);
      next.megaproject = null;
    } else if (next.turn >= mp.deadlineTurn) {
      // Stalled megaproject becomes a diplomatic dispute!
      const spBloc = next.blocs[mp.sponsorId];
      if (spBloc) spBloc.stats.cred = clamp(spBloc.stats.cred - 3, 0, 100);
      next.tension = clamp(next.tension + 4, 10, 100);
      next.completedMegaprojects.push({ id: mp.id, completedTurn: next.turn, goldIds: [], silverIds: [], bronzeIds: [], stalled: true });
      for (const hid of humanIds) {
        pushAftermath(hid, { category: 'PROJECT', label: `${mDef.name} Stalled`, deltaText: '+4 TENSION', reason: `Only ${mp.total}/${mp.goal} funded by deadline; funding dispute raised tension.`, tone: 'negative' });
      }
      if (humanIds.includes(mp.sponsorId)) {
        const prev = next.humanId; next.humanId = mp.sponsorId;
        addCausalNode(next, 'MEGAPROJECT_DISPUTE', null, `T${next.turn}: ${mDef.name} stalled in funding dispute`);
        next.humanId = prev;
      }
      next.megaproject = null;
    }
  }

  // 4. Ongoing Doctrine Effects, Specialist XP, Soft Power, Resilience & Ideological Pressure
  for (const id of keys) {
    const b = next.blocs[id];
    const p = plans[id];
    const spec = next.specialists[id]?.active;

    if (hasDoctrine(next, id, 'SOVEREIGN_INDUSTRY')) {
      b.stats.stability = clamp(b.stats.stability + 2, 5, 100);
      if (hasBranch(next, id, 'SOV_STATE_INSURER') && next.ports[id]?.upgrades?.includes('warehouse')) {
        b.stats.treasury = clamp(b.stats.treasury + 1, 0, 140);
      }
    }

    // Soft Power updates
    let spDelta = 0;
    const myTreaties = (next.treaties || []).filter(t => t.status === 'ACTIVE' && (t.proposerId === id || t.partnerId === id)).length;
    if (myTreaties > 0) spDelta += Math.min(3, myTreaties);
    if (hasDoctrine(next, id, 'OPEN_SEAS')) spDelta += 2;
    if (hasBranch(next, id, 'OPEN_MEDIA_REACH')) spDelta += 3;
    if (hasDoctrine(next, id, 'SECURITY_COMPACT') && !activeResolutionOf(next, 'EMERGENCY_AID')) spDelta -= 1;
    if (b.stats.cred >= 80) spDelta += 1;
    if (p?.orders?.includes('blockade')) spDelta -= 4;
    if (p?.orders?.includes('proxy')) spDelta -= 3;
    if (spec && spec.id === 'PUBLIC_DIPLOMAT') spDelta += specialistRank(spec) >= 3 ? 5 : 3;
    if (next.blocMeta[id]?.lastBreachTurn === next.turn) spDelta -= 12;

    next.softPower[id] = clamp((next.softPower[id] || 10) + spDelta, 0, 100);
    next.resilience[id] = computeResilience(next, id);

    // Advance specialist career XP
    if (spec) spec.xp = Math.min(10, spec.xp + 1);
  }

  // Ideological Pressure: if an opposing-doctrine rival's Soft Power exceeds your Domestic Resilience
  for (const id of keys) {
    const b = next.blocs[id];
    const myDoc = next.doctrines[id]?.id;
    const myRes = next.resilience[id];
    const rivalInfluencer = keys.find(otherId =>
      otherId !== id &&
      next.doctrines[otherId]?.id &&
      next.doctrines[otherId].id !== myDoc &&
      (next.softPower[otherId] || 0) > myRes
    );
    if (rivalInfluencer) {
      b.stats.stability = clamp(b.stats.stability - 2, 5, 100);
      pushAftermath(id, {
        category: 'INFLUENCE',
        label: `Ideological Pressure (${next.blocs[rivalInfluencer].code})`,
        deltaText: '−2 STAB',
        reason: `${next.blocs[rivalInfluencer].name}'s Soft Power (${next.softPower[rivalInfluencer]}) exceeded your Resilience (${myRes}). Raise Stability, build a Warehouse, or adopt Sovereign Industry.`,
        tone: 'negative'
      });
    }
  }
}
