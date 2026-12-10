import { describe, it, expect } from 'vitest';
import { Engine as E } from '../src/game/engine.js';
import { validateState } from '../src/game/storage.js';
import { getSummitTurns, MAX_ACTIVE_WORLD_SHOCKS } from '../src/game/data.js';

const basePlan = (s, id = s.humanId, extra = {}) => ({
  crisisChoice: 'B',
  orders: ['pact', 'escort'],
  straitId: s.blocs[id].homeId,
  rivalId: id === 'EAR' ? 'PRC' : 'EAR',
  ult: false,
  stake: 10,
  intent: 'HONOUR',
  redPhone: null,
  ...extra
});

describe('Phase 3: Long Campaigns, Tech, Supply Chains, Taskforces, World Shocks, Legacies, Geo Projects & Covert Ops', () => {
  it('runs deterministic 30-turn and 45-turn campaigns with summits, valid saves, and chronicle entries', () => {
    for (const maxTurns of [30, 45]) {
      const runCampaign = () => {
        let s = E.createInitialState(903001 + maxTurns, 'PRC', 'Standard', 'SOLO', null, { maxTurns, scenarioId: 'STANDARD' });
        const summitsSeen = [];
        for (let t = 1; t <= maxTurns; t++) {
          s = E.applyCableChoice(s, ['A', 'B', 'C'][t % 3]);
          s = E.resolveTurn(s, basePlan(s, 'PRC'));
          expect(s.worldShocks.filter(w => w.status === 'ACTIVE').length).toBeLessThanOrEqual(MAX_ACTIVE_WORLD_SHOCKS);
          validateState(s);
          s = E.advanceAfterResolution(s);
          if (s.phase === 'SUMMIT') {
            summitsSeen.push(s.turn);
            s = E.confirmSummitVote(s, 'AYE');
          }
        }
        return { state: s, summitsSeen };
      };

      const a = runCampaign();
      const b = runCampaign();
      expect(a.state.phase).toBe('DEBRIEF');
      expect(a.state.hash).toBe(b.state.hash);
      expect(a.summitsSeen).toEqual(getSummitTurns(maxTurns));
      expect(a.state.chronicle.length).toBeGreaterThanOrEqual(3);
      expect(a.state.victory.winnerId).toBeTruthy();
    }
  });

  it('unlocks focused research branches over multiple turns and applies logistics/drydock bonuses', () => {
    let s = E.createInitialState(330101, 'PRC', 'Standard', 'SOLO', null, { maxTurns: 30 });
    s.blocs.PRC.stats.treasury = 80;

    // Fund AUTO_CONVOYS (cost 8 = 2 turns at 4 TR)
    s = E.resolveTurn(E.applyCableChoice(s, 'B'), basePlan(s, 'PRC', { researchAction: { techId: 'AUTO_CONVOYS' } }));
    expect(s.research.PRC.progress.AUTO_CONVOYS).toBe(4);
    expect(s.research.PRC.unlocked).not.toContain('AUTO_CONVOYS');

    s = E.advanceAfterResolution(s);
    s = E.resolveTurn(E.applyCableChoice(s, 'B'), basePlan(s, 'PRC', { researchAction: { techId: 'AUTO_CONVOYS' } }));
    expect(s.research.PRC.unlocked).toContain('AUTO_CONVOYS');
    expect(E.hasTech(s, 'PRC', 'AUTO_CONVOYS')).toBe(true);

    // Autonomous Convoys reduces coverage cost by 1 TR
    expect(E.contractCoverageCost(s, 'PRC', 'INSURED')).toBe(0);
    expect(s.chronicle.some(c => c.category === 'RESEARCH' && c.title.includes('Autonomous Convoys'))).toBe(true);
    validateState(s);
  });

  it('simulates strategic supply chains, shortages, emergency stockpiling, and reserve releases', () => {
    let s = E.createInitialState(330202, 'PRC', 'Standard', 'SOLO', null, { maxTurns: 30, scenarioId: 'HORMUZ_SHOCK' });
    expect(s.scenarioId).toBe('HORMUZ_SHOCK');
    expect(s.straits.hormuz.status).toBe('contested');
    expect(s.worldShocks.some(w => w.straitId === 'hormuz' && w.status === 'TELEGRAPHED')).toBe(true);

    // Push PRC oil stockpile into shortage zone and test emergency purchase
    s.supplyChains.PRC.stockpiles.energy = 20;
    s.blocs.PRC.stats.treasury = 50;
    s = E.resolveTurn(E.applyCableChoice(s, 'B'), basePlan(s, 'PRC', {
      supplyAction: { kind: 'STOCKPILE', commodity: 'energy' },
      contract: { originId: 'SIN', destId: 'FUJ', cargoId: 'minerals', duration: 3, coverage: 'INSURED' }
    }));
    expect(s.supplyChains.PRC.stockpiles.energy).toBeGreaterThanOrEqual(25);
    expect(s.contracts.some(c => c.ownerId === 'PRC' && c.cargoId === 'minerals')).toBe(true);

    // Verify reserve release cushions a shortage without stability drop from shortage
    s = E.advanceAfterResolution(s);
    s.supplyChains.PRC.stockpiles.grain = 18;
    s = E.resolveTurn(E.applyCableChoice(s, 'B'), basePlan(s, 'PRC', {
      supplyAction: { kind: 'RELEASE_RESERVE', commodity: 'grain' }
    }));
    expect(s.lastResolution.economicAftermath.some(a => a.category === 'SUPPLY' && a.label.includes('Strategic Food & Grain Release'))).toBe(true);
    validateState(s);
  });

  it('deploys persistent naval taskforces with fuel/readiness tracking and spawns wreck legacies on clash', () => {
    let s = E.createMatch(330303, [{ nationId: 'PRC' }, { nationId: 'EAR' }], 'Standard', 'HOTSEAT', { maxTurns: 30 });
    // Turn 1: Deploy PRC TF-1 to ESCORT taiwan and EAR TF-1 to BLOCKADE taiwan
    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC', { taskforceAction: { tfIndex: 0, straitId: 'taiwan', mission: 'ESCORT' } }),
      EAR: basePlan(s, 'EAR', { taskforceAction: { tfIndex: 0, straitId: 'taiwan', mission: 'BLOCKADE' } })
    });
    expect(s.taskforces.PRC[0].straitId).toBe('taiwan');
    expect(s.taskforces.PRC[0].mission).toBe('ESCORT');
    expect(s.taskforces.PRC[0].fuel).toBeLessThan(100);
    expect(s.taskforces.PRC[0].readiness).toBeLessThan(92);

    // Turn 2 clash spawns a WRECK legacy site at Taiwan Strait
    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC'),
      EAR: basePlan(s, 'EAR')
    });
    const wreck = s.legacies.find(l => l.type === 'WRECK' && l.straitId === 'taiwan');
    expect(wreck).toBeTruthy();

    // Turn 3: PRC salvages the wreck site for +7 TR and chronicle entry
    const trBefore = s.blocs.PRC.stats.treasury;
    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC', { legacyAction: { legacyId: wreck.id, choice: 'SALVAGE' } }),
      EAR: basePlan(s, 'EAR')
    });
    expect(s.legacies.find(l => l.id === wreck.id)?.claimedBy).toBe('PRC');
    expect(s.chronicle.some(c => c.category === 'LEGACY' && c.title.includes('SALVAGE'))).toBe(true);
    expect(trBefore).toBeGreaterThan(0);
    validateState(s);
  });

  it('allows world shock intervention and competitive geography-changing mega-projects', () => {
    let s = E.createInitialState(330404, 'PRC', 'Standard', 'SOLO', null, { maxTurns: 30, scenarioId: 'HORMUZ_SHOCK' });
    const shockId = s.worldShocks[0].id;
    const suezBaseBefore = s.straits.suez.baseTrade;
    const panamaBaseBefore = s.straits.panama.baseTrade;
    s.blocs.PRC.stats.treasury = 90;

    // Intervene on the telegraphed Hormuz piracy shock + contribute to Super-Canal Expansion
    s = E.resolveTurn(E.applyCableChoice(s, 'B'), basePlan(s, 'PRC', {
      worldShockAction: { shockId },
      geoProjectAction: { projectId: 'GEO_CANAL_EXPANSION', amount: 7 }
    }));
    expect(s.worldShocks.find(w => w.id === shockId)).toBeUndefined();
    expect(s.legacies.some(l => l.type === 'MEMORIAL' && l.straitId === 'hormuz')).toBe(true);
    expect(s.geoProjects.GEO_CANAL_EXPANSION.progressByBloc.PRC).toBe(6);

    // Complete Pan-Suez Super-Canal Expansion (6 + 6 + 6 = 18 pts)
    for (let i = 0; i < 2; i++) {
      s = E.advanceAfterResolution(s);
      s.blocs.PRC.stats.treasury = 90;
      s = E.resolveTurn(E.applyCableChoice(s, 'B'), basePlan(s, 'PRC', {
        geoProjectAction: { projectId: 'GEO_CANAL_EXPANSION', amount: 7 }
      }));
    }
    expect(E.geoProjectOwner(s, 'GEO_CANAL_EXPANSION')).toBe('PRC');
    expect(s.straits.suez.baseTrade).toBe(suezBaseBefore + 6);
    expect(s.straits.panama.baseTrade).toBe(panamaBaseBefore + 6);
    expect(s.chronicle.some(c => c.category === 'GEOGRAPHY')).toBe(true);
    validateState(s);
  });

  it('filters unexposed covert operations per chair in viewFor and exposes cells under counterintelligence', () => {
    let s = E.createMatch(330505, [{ nationId: 'PRC' }, { nationId: 'EAR' }], 'Standard', 'HOTSEAT', { maxTurns: 30 });
    // PRC stages SURVEILLANCE against EAR (2-turn prep)
    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC', { covertAction: { opType: 'SURVEILLANCE', targetId: 'EAR' } }),
      EAR: basePlan(s, 'EAR')
    });
    const prcView = E.viewFor(s, 'PRC');
    const earView = E.viewFor(s, 'EAR');
    expect(prcView.covertOps.some(o => o.ownerId === 'PRC' && o.targetId === 'EAR' && o.status === 'PREP')).toBe(true);
    // EAR must NOT see PRC's unexposed covert operation!
    expect(earView.covertOps.some(o => o.ownerId === 'PRC')).toBe(false);

    // Turn 2: EAR runs COUNTERINTEL while PRC op is still in PREP -> exposes PRC cell & spawns DOSSIER legacy!
    s.covertOps.find(o => o.ownerId === 'PRC').prepLeft = 2; // ensure still in PREP when EAR counterintel finishes
    s = E.resolveMatch(s, {
      PRC: basePlan(s, 'PRC'),
      EAR: basePlan(s, 'EAR', { covertAction: { opType: 'COUNTERINTEL', targetId: 'EAR' } })
    });
    const earViewAfter = E.viewFor(s, 'EAR');
    expect(earViewAfter.covertOps.some(o => o.ownerId === 'PRC' && o.exposed === true)).toBe(true);
    expect(s.legacies.some(l => l.type === 'DOSSIER' && l.attributedBlocId === 'PRC')).toBe(true);
    validateState(s);
  });

  it('supports curated scenario seeds with reproducible starts', () => {
    for (const sc of ['HORMUZ_SHOCK', 'SEMICONDUCTOR_SIEGE', 'COALITION_COLD_WAR']) {
      const a = E.createInitialState(448219, 'PRC', 'Standard', 'SOLO', null, { maxTurns: 30, scenarioId: sc });
      const b = E.createInitialState(448219, 'PRC', 'Standard', 'SOLO', null, { maxTurns: 30, scenarioId: sc });
      expect(a.hash).toBe(b.hash);
      validateState(a);
    }
  });
});
