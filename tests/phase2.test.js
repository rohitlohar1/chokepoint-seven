import { describe, it, expect, afterEach } from 'vitest';
import { Engine as E } from '../src/game/engine.js';
import {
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

describe('Phase 2: Player-driven Maritime Congress, vote commitments & repeal', () => {
  it('tables a Demilitarized Lane motion, enforces vote commitments, penalizes blockade breach, and repeals it', () => {
    let s = E.createInitialState(2001, 'EUF', 'Standard', 'SOLO');
    s = quietAI(E.applyCableChoice(s, 'B'));
    // Turn 1: table DEMILITARIZED_LANE on suez
    s = E.resolveTurn(s, basePlan(s, 'EUF', {
      congressProposal: { type: 'DEMILITARIZED_LANE', targetId: 'suez' }
    }));
    expect(s.congress.floorMotion).toMatchObject({ type: 'DEMILITARIZED_LANE', targetId: 'suez', proposerId: 'EUF' });
    const motionId = s.congress.floorMotion.id;

    // Turn 2: negotiate a VOTE_COMMITMENT with PRC (AYE) and vote AYE
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s.pendingAIPlans.PRC.congressVote = 'AYE';
    for (const id of Object.keys(s.pendingAIPlans)) s.pendingAIPlans[id].congressVote = 'AYE';
    const commitCheck = E.assessVoteCommitment(s, 'EUF', 'PRC', 'AYE', 2);
    expect(commitCheck.accept).toBe(true);
    s = E.resolveTurn(s, basePlan(s, 'EUF', {
      congressVote: 'AYE',
      treatyProposal: { partnerId: 'PRC', type: 'VOTE_COMMITMENT', compensation: 2, stance: 'AYE' }
    }));
    expect(s.congress.floorMotion).toBeNull();
    expect(E.isLaneDemilitarized(s, 'suez')).toBe(true);
    expect(s.congress.activeResolutions.some(r => r.id === motionId)).toBe(true);

    // Turn 3: EAR blockades demilitarized suez -> incurs automatic -6 TR, -6 CRED enforcement; EUF tables REPEAL
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s.blocs.EAR.stats.treasury = 50;
    s.blocs.EAR.stats.cred = 80;
    s.pendingAIPlans.EAR = { orders: ['blockade'], straitId: 'suez', rivalId: 'EUF' };
    s = E.resolveTurn(s, basePlan(s, 'EUF', {
      congressProposal: { type: 'REPEAL', targetId: motionId }
    }));
    expect(s.lastResolution.economicAftermathMap.EAR.some(a => a.category === 'CONGRESS' && a.label.includes('Demilitarized Lane Breach'))).toBe(true);
    expect(s.congress.floorMotion).toMatchObject({ type: 'REPEAL', targetId: motionId });

    // Turn 4: pass REPEAL -> resolution removed
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    for (const id of Object.keys(s.pendingAIPlans)) s.pendingAIPlans[id].congressVote = 'AYE';
    s = E.resolveTurn(s, basePlan(s, 'EUF', { congressVote: 'AYE' }));
    expect(E.isLaneDemilitarized(s, 'suez')).toBe(false);
    expect(s.decisionGraph.some(n => n.tag === 'CONGRESS_REPEAL')).toBe(true);
  });

  it('penalizes a human chair who defects from a binding Vote Commitment treaty', () => {
    let s = E.createMatch(2002, [{ nationId: 'PRC' }, { nationId: 'EAR' }], 'Standard', 'HOTSEAT');
    s.congress.floorMotion = { id: 'CR1', type: 'INSPECTION_REGIME', targetId: null, proposerId: 'PRC', tabledTurn: 1, voteTurn: 2 };
    s.treaties.push({ id: 'TR1', type: 'VOTE_COMMITMENT', proposerId: 'PRC', partnerId: 'EAR', compensation: 2, stance: 'AYE', motionId: 'CR1', startTurn: 1, expiresTurn: 3, status: 'ACTIVE' });
    const credBefore = s.blocs.EAR.stats.cred;
    const relBefore = s.blocMeta.EAR.reliability;
    // EAR pledged AYE but votes NAY -> treaty breach!
    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC', { congressVote: 'AYE' }),
      EAR: basePlan(s, 'EAR', { congressVote: 'NAY' })
    });
    expect(s.blocs.EAR.stats.cred).toBeLessThanOrEqual(credBefore - 8);
    expect(s.blocMeta.EAR.reliability).toBeLessThan(relBefore);
    expect(s.treaties).toHaveLength(0);
    expect(s.lastResolution.economicAftermathMap.EAR.some(a => a.category === 'BREACH' && a.label.includes('Vote Commitment'))).toBe(true);
  });
});

describe('Phase 2: Independent ports & autonomy distrust', () => {
  it('rewards protection/contracts and triggers Autonomy Backlash on repeated cash patronage', () => {
    let s = E.createInitialState(2010, 'PRC', 'Standard', 'SOLO');
    s.blocs.PRC.stats.treasury = 60;

    // 1st patronage succeeds
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'PRC', { authorityAction: { authId: 'AUTH_SINGAPORE', kind: 'PATRONAGE' } }));
    expect(s.authorities.AUTH_SINGAPORE.distrust.PRC).toBeGreaterThan(0);

    // 2nd consecutive patronage pushes distrust >= 36 -> triggers backlash!
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s.authorities.AUTH_SINGAPORE.distrust.PRC = 24;
    s = E.resolveTurn(s, basePlan(s, 'PRC', { authorityAction: { authId: 'AUTH_SINGAPORE', kind: 'PATRONAGE' } }));
    expect(s.lastResolution.economicAftermath.some(a => a.category === 'AUTHORITY' && a.label.includes('Backlash'))).toBe(true);
  });
});

describe('Phase 2: Policy doctrines, soft power, resilience & Coalition Influence victory', () => {
  it('applies doctrine core benefits, unlocks Tier II branches, and enforces ideological pressure & Influence victory', () => {
    let s = E.createInitialState(2020, 'SAU', 'Standard', 'SOLO');
    const basePortCost = E.portUpgradeCost(s, 'SAU', 'terminal');
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'SAU', { doctrinePick: { doctrineId: 'SOVEREIGN_INDUSTRY', branchId: null } }));
    expect(s.doctrines.SAU.id).toBe('SOVEREIGN_INDUSTRY');
    expect(E.portUpgradeCost(s, 'SAU', 'terminal')).toBe(basePortCost - 2);
    const resAfterDoc = s.resilience.SAU;

    // Advance 2 turns so Tier II branch unlocks
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'SAU'));
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'SAU', { doctrinePick: { doctrineId: 'SOVEREIGN_INDUSTRY', branchId: 'SOV_STATE_INSURER' } }));
    expect(s.doctrines.SAU.branchId).toBe('SOV_STATE_INSURER');
    expect(E.contractCoverageCost(s, 'SAU', 'INSURED')).toBe(0);
    expect(resAfterDoc).toBeGreaterThan(60);

    // Coalition Influence victory test with Turn >= VICTORY_MIN_TURN & 2-turn hold
    s.turn = VICTORY_MIN_TURN;
    s.doctrines.EUF = { id: 'OPEN_SEAS', branchId: 'OPEN_MEDIA_REACH', adoptedTurn: 2 };
    s.softPower.EUF = 95;
    s.blocs.EUF.stats.influence = 50;
    for (const id of Object.keys(s.blocs)) {
      if (id !== 'EUF') s.resilience[id] = 45;
    }
    expect(E.computeSoftPowerSway(s, 'EUF').length).toBeGreaterThanOrEqual(5);
    E.evaluateVictoryTracks(s, true);
    expect(s.victory.holds.EUF).toEqual({ track: 'INFLUENCE', count: 1 });
    s.turn = VICTORY_MIN_TURN + 1;
    E.evaluateVictoryTracks(s, true);
    expect(s.victory.holds.EUF.count).toBe(VICTORY_HOLD_TURNS);
    expect(s.victory.winnerId).toBe('EUF');
    expect(s.victory.winTrack).toBe('INFLUENCE');
  });
});

describe('Phase 2: International megaprojects & specialist careers', () => {
  it('completes a megaproject with Gold/Silver delegate rewards and handles stalled funding disputes', () => {
    let s = E.createInitialState(2030, 'PRC', 'Standard', 'SOLO');
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'PRC', { megaprojectAction: { kind: 'PROPOSE', projectId: 'MEGA_GREEN_CORRIDOR' } }));
    expect(s.megaproject).toMatchObject({ id: 'MEGA_GREEN_CORRIDOR', total: 0 });

    // Fund to completion across PRC (12 pts -> Gold) and EUF (6 pts -> Silver)
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s.megaproject.total = 15;
    s.megaproject.contributions = { PRC: 6, EUF: 6, NAU: 3 };
    s.pendingAIPlans.EUF = { orders: [], straitId: 'suez', rivalId: 'PRC', megaprojectAction: { kind: 'CONTRIBUTE', amount: 3 } };
    const delBefore = E.computeDelegates(s, 'PRC');
    s = E.resolveTurn(s, basePlan(s, 'PRC', { megaprojectAction: { kind: 'CONTRIBUTE', amount: 6 } }));
    expect(s.megaproject).toBeNull();
    expect(s.completedMegaprojects[0]).toMatchObject({ id: 'MEGA_GREEN_CORRIDOR', stalled: false, goldIds: ['PRC'] });
    expect(E.computeDelegates(s, 'PRC')).toBeGreaterThanOrEqual(delBefore + 2);

    // Test stalled megaproject -> raises tension & logs MEGAPROJECT_DISPUTE
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s.megaproject = { id: 'MEGA_CABLE_NETWORK', sponsorId: 'PRC', startTurn: 1, deadlineTurn: s.turn, goal: 24, contributions: { PRC: 3 }, total: 3 };
    const tensBefore = s.tension;
    s = E.resolveTurn(s, basePlan(s, 'PRC'));
    expect(s.megaproject).toBeNull();
    expect(s.tension).toBeGreaterThanOrEqual(tensBefore + 4);
    expect(s.decisionGraph.some(n => n.tag === 'MEGAPROJECT_DISPUTE')).toBe(true);
  });

  it('recruits a specialist, builds XP, triggers one-time intervention, and round-trips through save validation', async () => {
    let s = E.createInitialState(2040, 'NAU', 'Standard', 'SOLO');
    s = quietAI(E.applyCableChoice(s, 'B'));
    s.blocs.NAU.stats.treasury = 50;
    // Start a 3-turn port project and recruit LOGISTICS specialist
    s = E.resolveTurn(s, basePlan(s, 'NAU', {
      portProject: 'yard',
      specialistAction: { kind: 'RECRUIT', specialistId: 'LOGISTICS' }
    }));
    expect(s.specialists.NAU.active).toMatchObject({ id: 'LOGISTICS', xp: 1 });
    expect(s.ports.NAU.project).not.toBeNull();

    // Trigger Emergency Reroute intervention -> instantly finishes active port project & sets 2T cooldown!
    s = E.advanceAfterResolution(s);
    s = quietAI(E.applyCableChoice(s, 'B'));
    s = E.resolveTurn(s, basePlan(s, 'NAU', { specialistAction: { kind: 'INTERVENE' } }));
    expect(s.ports.NAU.project).toBeNull();
    expect(s.ports.NAU.upgrades).toContain('yard');
    expect(s.specialists.NAU.active).toBeNull();
    expect(s.specialists.NAU.cooldown).toBe(2);

    // Save/load round-trip preserves Phase 2 state and rejects tampering
    const env = { version: 13, hash: E.computeStateHash(s), state: s, rules: exportRules() };
    const restored = await parseSave(new Blob([JSON.stringify(env)]));
    expect(restored.state.specialists.NAU.cooldown).toBe(2);
    expect(restored.state.authorities.AUTH_SINGAPORE.standing.NAU).toBeDefined();

    const bad = structuredClone(s);
    bad.doctrines.NAU = { id: 'OPEN_SEAS', branchId: 'SOV_AUTARKY', adoptedTurn: 1 };
    expect(() => validateState(bad)).toThrow();
  });
});
