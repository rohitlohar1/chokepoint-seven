import { describe, it, expect, afterEach } from 'vitest';
import { Engine as E } from '../src/game/engine.js';
import {
  BLOCS_DEF, PORTS_DEF, computeRouteLanes,
  VICTORY_MIN_TURN, VICTORY_HOLD_TURNS,
  exportRules, applyExternalData
} from '../src/game/data.js';
import { parseSave, validateState } from '../src/game/storage.js';

const originalRules = exportRules();
afterEach(() => applyExternalData(originalRules));

function quietAI(state) {
  state.pendingAIPlans = Object.fromEntries(
    Object.keys(state.blocs)
      .filter(id => !(state.humanIds || [state.humanId]).includes(id))
      .map(id => [id, { orders: [], straitId: state.blocs[id].homeId, rivalId: state.humanId }])
  );
  return state;
}

const basePlan = (s, id = s.humanId, extra = {}) => ({
  crisisChoice: 'B',
  orders: [],
  straitId: s.blocs[id].homeId,
  rivalId: id === 'EAR' ? 'NAU' : 'EAR',
  ult: false,
  stake: 5,
  intent: 'HONOUR',
  redPhone: null,
  ...extra
});

describe('Phase 1: Contracted shipping routes, insurance & exposure', () => {
  it('computes deterministic shortest chokepoint corridors across bounded port nodes', () => {
    expect(PORTS_DEF).toHaveLength(6);
    expect(computeRouteLanes('SIN', 'KAO')).toEqual(['malacca', 'taiwan']);
    expect(computeRouteLanes('SIN', 'PSA')).toEqual(['malacca', 'hormuz', 'suez']);
    expect(computeRouteLanes('BAL', 'ROT')).toEqual(['panama', 'natl']);
    expect(computeRouteLanes('SIN', 'SIN')).toEqual([]);
  });

  it('contrasts uninsured blockade shock against insured reimbursement and convoy escort protection', () => {
    const makeCase = (coverage) => {
      let s = E.createInitialState(501, 'PRC', 'Standard', 'SOLO');
      s = quietAI(E.applyCableChoice(s, 'B'));
      // Force EAR to blockade Taiwan strait this turn
      s.pendingAIPlans.EAR = { orders: ['blockade'], straitId: 'taiwan', rivalId: 'PRC' };
      s.blocs.PRC.stats.treasury = 60;
      s.blocs.PRC.stats.stability = 70;
      const beforeStab = s.blocs.PRC.stats.stability;
      const r = E.resolveTurn(s, basePlan(s, 'PRC', {
        contract: { originId: 'SIN', destId: 'KAO', cargoId: 'energy', duration: 3, coverage }
      }));
      return { r, stabDelta: r.blocs.PRC.stats.stability - beforeStab, tr: r.blocs.PRC.stats.treasury };
    };

    const uninsured = makeCase('UNINSURED');
    const insured = makeCase('INSURED');
    const escorted = makeCase('ESCORTED');

    expect(uninsured.r.straits.taiwan.status).toBe('blockaded');
    expect(uninsured.r.decisionGraph.some(n => n.tag === 'SHIPPING_DISRUPTION')).toBe(true);
    expect(insured.r.decisionGraph.some(n => n.tag === 'SHIPPING_DISRUPTION')).toBe(false);
    // Uninsured suffers stability shock compared to insured/escorted
    expect(uninsured.stabDelta).toBeLessThan(insured.stabDelta);
    expect(insured.tr).toBeGreaterThan(uninsured.tr);
    // Aftermath explicitly explains the blockade impact
    expect(uninsured.r.lastResolution.economicAftermath.some(a => a.category === 'ROUTE' && a.reason.includes('blockaded uninsured'))).toBe(true);
    expect(insured.r.lastResolution.economicAftermath.some(a => a.category === 'ROUTE' && a.reason.includes('insurance reimbursed'))).toBe(true);
    expect(escorted.r.lastResolution.economicAftermath.some(a => a.category === 'ROUTE' && a.reason.includes('Convoy Escort reduced'))).toBe(true);
  });

  it('triggers concentration shock when multiple contracts rely on a single blockaded chokepoint', () => {
    let s = E.createInitialState(502, 'GEB', 'Standard', 'SOLO');
    s = quietAI(E.applyCableChoice(s, 'B'));
    s.contracts = [
      { id: 'CT1', ownerId: 'GEB', originId: 'FUJ', destId: 'SIN', cargoId: 'energy', duration: 3, turnsLeft: 3, coverage: 'INSURED', lanes: ['hormuz', 'malacca'], startTurn: 1 },
      { id: 'CT2', ownerId: 'GEB', originId: 'FUJ', destId: 'PSA', cargoId: 'energy', duration: 3, turnsLeft: 3, coverage: 'INSURED', lanes: ['hormuz', 'suez'], startTurn: 1 }
    ];
    s.nextContractSeq = 3;
    const conc = E.getConcentration(s, 'GEB');
    expect(conc.warning).toBe(true);
    expect(conc.maxLane).toBe('hormuz');
    expect(conc.maxCount).toBe(2);

    s.pendingAIPlans.EAR = { orders: ['blockade'], straitId: 'hormuz', rivalId: 'GEB' };
    const r = E.resolveTurn(s, basePlan(s, 'GEB'));
    expect(r.decisionGraph.some(n => n.tag === 'TRADE_CONCENTRATION')).toBe(true);
    expect(r.lastResolution.economicAftermath.some(a => a.category === 'EXPOSURE' && a.label.includes('Concentration Shock'))).toBe(true);
  });
});

describe('Phase 1: Persistent port upgrades', () => {
  it('constructs upgrades over multiple turns, charges upkeep, and unlocks distinct strategic bonuses', () => {
    let s = E.createInitialState(601, 'NAU', 'Standard', 'SOLO');
    // NAU is Escort Specialist: Naval Repair Yard costs 13 - 2 = 11 TR
    expect(E.portUpgradeCost(s, 'NAU', 'yard')).toBe(11);
    expect(E.portUpgradeUpkeep(s, 'NAU', 'terminal')).toBe(3); // +1 upkeep drawback

    s = quietAI(E.applyCableChoice(s, 'B'));
    s.blocs.NAU.stats.treasury = 50;
    s = E.resolveTurn(s, basePlan(s, 'NAU', { portProject: 'warehouse' }));
    expect(s.ports.NAU.project).toEqual({ upgradeId: 'warehouse', turnsLeft: 1, totalTurns: 2 });

    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'NAU'));
    expect(s.ports.NAU.project).toBeNull();
    expect(s.ports.NAU.upgrades).toContain('warehouse');
    expect(s.decisionGraph.some(n => n.tag === 'PORT_EXPANSION')).toBe(true);
    // Warehouse reduces insurance cost by 1
    expect(E.contractCoverageCost(s, 'NAU', 'INSURED')).toBe(1);

    // Naval Yard reduces escort & blockade cost by 2
    s.ports.NAU.upgrades.push('yard');
    expect(E.orderCost(s, 'NAU', 'escort')).toBe(Math.max(0, 5 - 2));
    // Container Terminal raises contract cap to 4
    expect(E.maxContractsFor(s, 'NAU')).toBe(3);
    s.ports.NAU.upgrades.push('terminal');
    expect(E.maxContractsFor(s, 'NAU')).toBe(4);
  });
});

describe('Phase 1: Negotiated treaties, breaches & human-to-human offers', () => {
  it('evaluates AI treaty offers deterministically, activates terms, and penalizes breaches', () => {
    let s = E.createInitialState(701, 'SAU', 'Standard', 'SOLO');
    s = quietAI(E.applyCableChoice(s, 'B'));
    const assessment = E.assessTreatyOffer(s, 'SAU', 'EUF', 'PASSAGE', 3);
    expect(assessment.accept).toBe(true);
    expect(assessment.reason.length).toBeGreaterThan(5);

    s = E.resolveTurn(s, basePlan(s, 'SAU', {
      treatyProposal: { partnerId: 'EUF', type: 'PASSAGE', compensation: 3 }
    }));
    expect(s.treaties).toHaveLength(1);
    expect(s.treaties[0]).toMatchObject({ type: 'PASSAGE', proposerId: 'SAU', partnerId: 'EUF', status: 'ACTIVE' });

    // Now SAU breaches by sanctioning EUF next turn
    const credBefore = s.blocs.SAU.stats.cred;
    const relBefore = s.blocMeta.SAU.reliability;
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'SAU', { orders: ['sanction'], rivalId: 'EUF' }));
    expect(s.treaties).toHaveLength(0);
    expect(s.blocs.SAU.stats.cred).toBeLessThan(credBefore);
    expect(s.blocMeta.SAU.reliability).toBeLessThan(relBefore);
    expect(s.decisionGraph.some(n => n.tag === 'TREATY_BREACH')).toBe(true);
    expect(s.lastResolution.economicAftermath.some(a => a.category === 'BREACH')).toBe(true);
  });

  it('supports human-to-human treaty offers and acceptance in multiplayer matches', () => {
    let s = E.createMatch(702, [{ nationId: 'PRC' }, { nationId: 'EAR' }], 'Standard', 'HOTSEAT');
    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC', { treatyProposal: { partnerId: 'EAR', type: 'NON_AGGRESSION', compensation: 0 } }),
      EAR: basePlan(s, 'EAR')
    });
    expect(s.treatyOffers.some(o => o.proposerId === 'PRC' && o.partnerId === 'EAR' && o.type === 'NON_AGGRESSION')).toBe(true);
    const offerId = s.treatyOffers.find(o => o.proposerId === 'PRC' && o.partnerId === 'EAR').id;

    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC'),
      EAR: basePlan(s, 'EAR', { treatyResponses: { [offerId]: 'ACCEPT' } })
    });
    expect(s.treaties.some(t => t.proposerId === 'PRC' && t.partnerId === 'EAR' && t.type === 'NON_AGGRESSION')).toBe(true);
    validateState(s);
  });
});

describe('Phase 1: Three victory tracks, holding period, tie-break & secondary objectives', () => {
  it('enforces minimum-turn eligibility, 2-turn holding period, and deterministic tie-break', () => {
    const s = E.createInitialState(801, 'PRC', 'Standard', 'SOLO');
    // Satisfy Trade Leadership requirements for PRC on Turn 5 (below VICTORY_MIN_TURN)
    s.turn = 5;
    s.blocs.PRC.stats.treasury = 120;
    s.ports.PRC.upgrades = ['terminal', 'warehouse'];
    s.blocMeta.PRC.cumulativeRouteProfit = 40;
    E.evaluateVictoryTracks(s, true);
    expect(s.victory.tracks.PRC.TRADE.met).toBe(true);
    expect(s.victory.holds.PRC.count).toBe(0);
    expect(s.victory.winnerId).toBeNull();

    // Advance to Turn VICTORY_MIN_TURN: first hold turn (1/2)
    s.turn = VICTORY_MIN_TURN;
    E.evaluateVictoryTracks(s, true);
    expect(s.victory.holds.PRC).toEqual({ track: 'TRADE', count: 1 });
    expect(s.victory.winnerId).toBeNull();

    // Also make NAU simultaneously complete Security Leadership on Turn VICTORY_MIN_TURN + 1 to test deterministic tie-break
    s.blocs.NAU.stats.military = 70;
    s.blocs.NAU.stats.stability = 90;
    s.blocMeta.NAU.homeSafeStreak = 5;
    s.ports.NAU.upgrades = ['yard'];
    s.victory.holds.NAU = { track: 'SECURITY', count: 1 };
    s.blocs.NAU.power = 200;
    s.blocs.PRC.power = 200;
    s.blocs.NAU.stats.cred = 90;
    s.blocs.PRC.stats.cred = 80;

    s.turn = VICTORY_MIN_TURN + 1;
    E.evaluateVictoryTracks(s, true);
    expect(s.victory.holds.PRC.count).toBe(VICTORY_HOLD_TURNS);
    expect(s.victory.holds.NAU.count).toBe(VICTORY_HOLD_TURNS);
    // Same power (200), NAU has higher credibility (90 > 80) -> deterministic tie-break crowns NAU
    expect(s.victory.winnerId).toBe('NAU');
    expect(s.victory.winTrack).toBe('SECURITY');
    expect(s.victory.winReason).toContain('tie-break');
  });

  it('awards seeded secondary objective reward once and preserves full Phase 1 state through save/load', async () => {
    let s = E.createInitialState(808, 'EUF', 'Standard', 'SOLO');
    s.blocMeta.EUF.secondaryObjectiveId = 'OBJ_HUB';
    s.ports.EUF.upgrades = ['terminal', 'warehouse'];
    s = quietAI(E.applyCableChoice(s, 'B'));
    const beforeInf = s.blocs.EUF.stats.influence;
    s = E.resolveTurn(s, basePlan(s, 'EUF', {
      contract: { originId: 'PSA', destId: 'ROT', cargoId: 'containers', duration: 3, coverage: 'INSURED' }
    }));
    expect(s.blocMeta.EUF.secondaryDone).toBe(true);
    expect(s.blocs.EUF.stats.influence).toBeGreaterThanOrEqual(beforeInf + 4);

    // Save/load round-trip preserves Phase 1 state and rejects corrupted contract
    const env = { version: 13, hash: E.computeStateHash(s), state: s, rules: exportRules() };
    const parsed = await parseSave(new Blob([JSON.stringify(env)]));
    expect(parsed.state.contracts).toHaveLength(1);
    expect(parsed.state.ports.EUF.upgrades).toEqual(['terminal', 'warehouse']);
    expect(parsed.state.blocMeta.EUF.secondaryDone).toBe(true);

    const bad = structuredClone(s);
    bad.contracts[0].destId = bad.contracts[0].originId;
    expect(() => validateState(bad)).toThrow();
  });
});

describe('Phase 1: AI multi-turn goals, reserve budgets & determinism', () => {
  it('assigns persistent goals, reserve budgets, and generates reproducible AI contracts & projects', () => {
    const run = (seed) => {
      let s = E.createInitialState(seed, 'PRC', 'Hardcore', 'SOLO');
      for (let t = 0; t < 4; t++) {
        s = E.resolveTurn(E.applyCableChoice(s, 'B'), basePlan(s, 'PRC', { orders: ['invest'] }));
        s = E.advanceAfterResolution(s);
      }
      return s;
    };
    const a = run(9090);
    const b = run(9090);
    expect(a.hash).toBe(b.hash);
    expect(a.contracts.length).toBeGreaterThan(0);
    expect(Object.values(a.ports).some(p => p.upgrades.length > 0 || p.project !== null)).toBe(true);
    for (const def of BLOCS_DEF) {
      expect(['TRADE_EMPIRE', 'DIPLO_COALITION', 'MARITIME_SECURITY', 'OPPORTUNIST_RAID']).toContain(a.aiStates[def.id].goal);
      expect(a.aiStates[def.id].reserveBudget).toBeGreaterThanOrEqual(4);
    }
  });
});
