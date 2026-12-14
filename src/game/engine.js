import {
  MAP_SVG_URI, BLOCS_DEF, BLOC_MAP, MINISTRIES_DEF, MINISTER_MAP, STRAITS_DEF, STRAIT_MAP,
  ORDERS_DEF, ORDER_MAP, COMBOS_DEF, STATE_STYLE, DEFCON_META, CRISIS_DECK, BLACK_SWANS,
  AI_CONFIG, CABLE_TWISTS, CAUSAL_RULES, SYNERGIES, SUMMIT_DEFS,
  CAMPAIGN_PRESET_MAP, getSummitTurns, getSummitDef,
  PORT_MAP, CARGO_MAP, COVERAGE_MAP, PORT_UPGRADE_MAP, TREATY_TYPE_MAP,
  DOCTRINE_MAP, DOCTRINE_BRANCH_MAP, CONGRESS_RESOLUTION_MAP,
  INDEPENDENT_PORT_MAP, MEGAPROJECT_MAP, SPECIALIST_MAP,
  COMMODITY_MAP, TECH_MAP, TASKFORCE_MISSION_MAP, COVERT_OP_MAP, GEO_PROJECT_MAP, SCENARIO_MAP,
  TEAL, RED, BLUE, AMBER, VIOLET, BONE
} from "./data.js";
import {
  hasUpgrade, maxContractsFor, mandateOf, portUpgradeCost, portUpgradeUpkeep,
  contractCoverageCost, activeTreatiesFor, getConcentration, previewContract,
  assessTreatyOffer, initPhase1State, planPhase1AIAction, aiPhase1OrderBias,
  resolvePhase1Diplomacy, applyPortDefenseAndTradeModifiers, portTradeBonusForStrait,
  resolvePhase1Economy, compareTieBreak, evaluateVictoryTracks, finalizeTurn15Winner
} from "./economy.js";
import {
  hasDoctrine, hasBranch, specialistRank, activeResolutionOf, isBlocEmbargoed,
  isLaneDemilitarized, computeResilience, computeSoftPowerSway, computeDelegates,
  initPhase2State, assessCongressMotion, assessVoteCommitment, planPhase2AIAction,
  resolvePhase2PreMilitary, applyPhase2MilitaryModifiers, resolvePhase2EconomyAndSoftPower
} from "./congress.js";
import {
  initPhase3State, hasTech, hasGeoProject, geoProjectOwner, straitDistance,
  recordChronicle, spawnLegacySite, filterCovertForViewer, planPhase3AIAction,
  resolvePhase3PreMilitary, applyPhase3MilitaryModifiers, resolvePhase3PostEconomy
} from "./campaign.js";

const Engine = (() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.trunc(v)));
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function nextUint32(rng) {
    let t = (rng + 0x6d2b79f5) >>> 0;
    const nextRng = t;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return { value: ((t ^ (t >>> 14)) >>> 0), nextRng };
  }

  function computeStateHash(state) {
    const canonical = (value) => value === null || typeof value !== 'object' ? JSON.stringify(value)
      : Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']'
      : '{' + Object.keys(value).filter(k=>k!=='hash'&&value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',') + '}';
    const str = canonical(state);
    let h1 = 0x811c9dc5 >>> 0, h2 = 0x01000193 >>> 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x01000193) >>> 0;
    }
    return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).toUpperCase();
  }

  const getDefcon = (t) => t >= 82 ? 1 : t >= 62 ? 2 : t >= 38 ? 3 : 4;
  const computePower = (b) => Math.trunc(Math.round(b.stats.treasury * 0.65 + b.stats.military * 0.85 + b.stats.stability * 0.45 + b.stats.influence * 0.95 + b.stats.intel * 0.4));
  const comboFor = (a, b) => (a && b) ? (COMBOS_DEF.find(c => (c.a === a && c.b === b) || (c.a === b && c.b === a)) || null) : null;

  function getAttitude(state, rivalId, myId) {
    const r = state.blocs[rivalId];
    if (!r) return { label: 'NEUTRAL', color: '#9AA3B8', grudge: 0 };
    const g = (r.grudges && r.grudges[myId]) || 0;
    if (g >= 24) return { label: 'HOSTILE', color: RED, grudge: g };
    if (g >= 10) return { label: 'RIVAL', color: AMBER, grudge: g };
    if (r.pacts && r.pacts.includes(myId)) return { label: 'PARTNER', color: TEAL, grudge: g };
    return { label: 'CAUTIOUS', color: '#C3CADB', grudge: g };
  }

  // Record a decision node into the Causal Dependency Graph
  function addCausalNode(state, tag, targetId, label) {
    state.decisionGraph.push({
      id: `N${state.decisionGraph.length + 1}`,
      turn: state.turn, actorId: state.humanId, tag, targetId: targetId || null, label, fired: false
    });
  }

  function draw(state) { const r=nextUint32(state.rng);state.rng=r.nextRng;return r.value; }
  function amount(state,v) { return Array.isArray(v)?v[0]+draw(state)%(v[1]-v[0]+1):v; }
  function weighted(state,list) {
    if(!list.length)return null;
    let roll=draw(state)%list.reduce((n,x)=>n+(x.weight??1),0);
    return list.find(x=>(roll-=x.weight??1)<0);
  }
  function matchesConditions(state,c={},actorId=state.humanId) {
    const b=state.blocs[actorId];
    for(const [suffix,value]of [['Turn',state.turn],['Tension',state.tension],['Stability',b.stats.stability],['Treasury',b.stats.treasury]]){
      if(c['min'+suffix]!==undefined&&value<c['min'+suffix]||c['max'+suffix]!==undefined&&value>c['max'+suffix])return false;
    }
    if(c.turnParity&&(state.turn%2===1?'ODD':'EVEN')!==c.turnParity)return false;
    if(c.anyBlockaded!==undefined&&Object.values(state.straits).some(s=>s.status==='blockaded')!==c.anyBlockaded)return false;
    if(c.straitStatuses&&!c.straitStatuses.includes(state.straits[c.straitId==='HOME'?b.homeId:c.straitId].status))return false;
    const tags=new Set(state.decisionGraph.filter(n=>(n.actorId||state.humanId)===actorId).map(n=>n.tag));
    return !(c.requiredTags||[]).some(t=>!tags.has(t))&&!(c.excludedTags||[]).some(t=>tags.has(t));
  }
  function selectCrisis(state) {
    const history=state.crisisHistory, seen=new Set(history.map(c=>c.id));
    const seats=state.sharedRoutes?state.sharedSeats:[state.humanId];
    const eligible=c=>seats.some(id=>matchesConditions(state,c.conditions,id))&&!history.some(h=>h.id===c.id&&state.turn-h.turn<=(c.cooldownTurns??15));
    state.pendingCrises=state.pendingCrises.filter(q=>!seen.has(q.crisisId));
    const due=state.pendingCrises.find(q=>q.dueTurn<=state.turn&&eligible(CRISIS_DECK.find(c=>c.id===q.crisisId)));
    let chosen=due&&CRISIS_DECK.find(c=>c.id===due.crisisId);
    if(!chosen){
      let pool=CRISIS_DECK.filter(c=>!c.followUpOnly&&!seen.has(c.id)&&eligible(c));
      const routes=state.sharedRoutes;
      const target=routes?routes[(state.seed+state.turn-1)%routes.length]:state.blocs[state.humanId].homeId;
      const home=pool.filter(c=>c.straitId===target);
      if(state.turn<=2&&home.length)pool=home;
      // For 30/45-turn campaigns, once all unique cards have been drawn, recycle cards cooled down by >= 10 turns.
      if(!pool.length&&state.maxTurns>15){
        pool=CRISIS_DECK.filter(c=>!c.followUpOnly&&!history.some(h=>h.id===c.id&&state.turn-h.turn<10));
        if(!pool.length)pool=CRISIS_DECK.filter(c=>!c.followUpOnly);
      }
      // Validation guarantees 15 unconditional cards, so a 15-turn campaign cannot exhaust this pool.
      chosen=weighted(state,pool);
    }
    if(!chosen)throw new Error('No eligible crisis remains');
    state.activeCrisisId=chosen.id;history.push({id:chosen.id,turn:state.turn});
    state.pendingCrises=state.pendingCrises.filter(q=>q.crisisId!==chosen.id);
  }
  function cabinetModifiers(state,id) {
    const cabinet=state.cabinets?.[id]||(id===state.humanId?state.cabinet:{}), result={};
    for(const cid of Object.values(cabinet||{}))for(const [k,v]of Object.entries(MINISTER_MAP[cid]?.modifiers||{})){
      if(['compromiseRiskMultiplier','exposedBluffMultiplier'].includes(k))result[k]=(result[k]??1)*v;
      else if(k==='credLossCap')result[k]=Math.min(result[k]??100,v);
      else result[k]=(result[k]||0)+v;
    }
    return result;
  }
  function changeStats(state,b,deltas) {
    if(!b)return;
    for(const [stat,range]of Object.entries(deltas)){
      const delta=amount(state,range),lo=['military','stability','intel'].includes(stat)?5:0,hi=stat==='treasury'?140:['stability','cred'].includes(stat)?100:99;
      b.stats[stat]=clamp(b.stats[stat]+delta,lo,hi);
    }
  }
  // A small, validated instruction set: data never contains executable code.
  function applyEffects(state,list,actorId=state.humanId,rivalId=null,tradeDeltas={}) {
    const reports=[];let shield=false;
    const lowest=Object.values(state.straits).slice().sort((a,b)=>a.trade-b.trade||a.id.localeCompare(b.id))[0].id;
    for(const e of list){
      if(e.type==='STATS'){
        const ids=e.target==='ALL'?Object.keys(state.blocs).sort():e.target==='AFFECTED'?Object.keys(state.blocs).sort().filter(id=>state.blocs[id].homeId===lowest):[e.target==='RIVAL'?rivalId:actorId];
        // A ranged global shock has one common size for every affected bloc.
        const d=Object.fromEntries(Object.entries(e.deltas).map(([k,v])=>[k,amount(state,v)]));
        for(const id of ids)changeStats(state,state.blocs[id],d);
        reports.push(`${e.target}: ${Object.entries(d).map(([k,v])=>`${v>=0?'+':''}${v} ${k}`).join(', ')}`);
      }else if(e.type==='TENSION'){
        const n=amount(state,e.delta);state.tension=clamp(state.tension+n,10,100);reports.push(`${n>=0?'+':''}${n} global tension`);
      }else if(e.type==='TRADE'){
        const ids=e.target==='ALL'?STRAITS_DEF.map(s=>s.id):[e.target==='RANDOM'?STRAITS_DEF[draw(state)%STRAITS_DEF.length].id:e.target==='LOWEST'?lowest:e.target];
        const n=amount(state,e.delta);
        for(const id of ids){tradeDeltas[id]=(tradeDeltas[id]||0)+n;reports.push(`${STRAIT_MAP[id].title} ${n<0?'loses':'gains'} ${Math.abs(n)} trade this turn`);}
      }else if(e.type==='GRUDGE'){
        for(const id of e.target==='ALL_RIVALS'?Object.keys(state.blocs).filter(id=>id!==actorId):[rivalId]){
          const b=state.blocs[id];if(b)b.grudges[actorId]=Math.max(0,(b.grudges[actorId]||0)+e.delta);
        }
      }else if(e.type==='REVEAL'){
        const rivals=Object.values(state.blocs).filter(b=>b.id!==actorId).sort((a,b)=>b.power-a.power||a.id.localeCompare(b.id)).slice(0,e.count).map(b=>b.id);
        state.crackedRivals=[...new Set([...state.crackedRivals,...rivals])];
      }else if(e.type==='PURGE')state.compromised=[];
      else if(e.type==='BLUFF_SHIELD')shield=true;
    }
    return {reports,shield};
  }
  function summitWeight(state,id) {
    return Math.max(0,Math.trunc(state.blocs[id].stats.influence*(id==='ACB'?1.5:1)+ (cabinetModifiers(state,id).summitVoteBonus||0)));
  }

  function orderCost(state,id,order) {
    const mods=cabinetModifiers(state,id);
    let cost=ORDER_MAP[order].cost+(mods.costAll||0)+(mods['cost'+order[0].toUpperCase()+order.slice(1)]||0);
    if(state.charters.includes('FREE_PASSAGE')&&order==='blockade')cost+=4;
    if(state.charters.includes('COVERT_RESTRAINT')&&['proxy','espionage'].includes(order))cost+=3;
    if(hasUpgrade(state,id,'yard')&&(order==='escort'||order==='blockade'))cost-=2;
    if(mandateOf(id)==='MERCHANT_SYNDICATE'&&order==='blockade')cost+=2;
    if(hasDoctrine(state,id,'OPEN_SEAS')&&order==='blockade')cost+=3;
    if(hasDoctrine(state,id,'SECURITY_COMPACT')&&order==='escort')cost-=1;
    return Math.max(0,cost);
  }
  // Utility search over legal pairs. It reads public state and the previous turn,
  // never another player's pending order. Seeded near-best sampling avoids scripts.
  function pickAIOrders(state, blocId) {
    const b=state.blocs[blocId], roll=nextUint32(state.rng); state.rng=roll.nextRng;
    let noiseRng=roll.value;
    const others=Object.values(state.blocs).filter(x=>x.id!==blocId).sort((a,b)=>b.power-a.power||a.id.localeCompare(b.id));
    const costs=Object.fromEntries(ORDERS_DEF.map(o=>[o.id,orderCost(state,blocId,o.id)]));
    const candidates=[]; const low=b.stats.stability<AI_CONFIG.lowStabilityThreshold;
    const reserveTarget=Math.max(AI_CONFIG.reserveTreasury,state.aiStates?.[blocId]?.reserveBudget||0);
    const treasuryWeight=b.stats.treasury<reserveTarget?2.5: b.stats.treasury>110?0.3:1;
    const difficulty=state.difficulty, personality=b.personality;
    const pairs=[];
    for(let i=0;i<ORDERS_DEF.length;i++) for(let j=i+1;j<ORDERS_DEF.length;j++) pairs.push([ORDERS_DEF[i].id,ORDERS_DEF[j].id]);
    // A single affordable action is preferable to pretending to pay for two.
    for(const o of ORDERS_DEF) pairs.push([o.id]);
    for(const target of others) for(const st of STRAITS_DEF) for(const orders of pairs) {
      const has=id=>orders.includes(id), cost=orders.reduce((sum,order)=>sum+costs[order],0);
      if(cost>b.stats.treasury || (has('blockade')&&b.stats.military<20)) continue;
      const rawGrudge=b.grudges[target.id]||0, grudge=rawGrudge>=AI_CONFIG.grudgeRetaliationThreshold?rawGrudge:rawGrudge*0.25, allied=b.pacts.includes(target.id);
      const leaderThreat=target.power>b.power+(difficulty==='Hardcore'?AI_CONFIG.hardcorePowerGap:0) && target===others[0] ? (difficulty==='Standard'?3:9):0;
      let score=0;
      if(has('invest')) score+= (4*treasuryWeight)+(low?35: b.stats.stability<65?12:2);
      if(has('pact')) score+= 3*treasuryWeight+3+(personality==='MERCHANT'?5:personality==='DIPLOMAT'?4:0)+(allied?2:0)-grudge*0.25-target.power*0.015;
      if(has('mobilize')) score+= (b.stats.military<30?12:3)+(personality==='HAWK'?6:0)-(low?10:0)-(state.tension>75?6:0);
      if(has('sanction')) score+= 4+grudge*0.5+leaderThreat+(personality==='HAWK'?3:0)-(allied?AI_CONFIG.alliancePenalty:0)-3*treasuryWeight;
      if(has('proxy')) score+= 5+grudge*0.4+leaderThreat+(target.stats.stability<45?7:0)-(allied?AI_CONFIG.alliancePenalty:0)-5*treasuryWeight;
      if(has('espionage')) score+= (b.stats.intel<20?8:3)+leaderThreat*0.4+(target.stats.intel>b.stats.intel?2:0)-3*treasuryWeight;
      if(has('escort')) {
        const home=st.id===b.homeId, lane=state.straits[st.id];
        const threat=Object.values(state.lastPlans||{}).filter(p=>p.straitId===st.id&&p.orders.includes('blockade')).length;
        score+=(home?8:1)+(home&&lane.status==='blockaded'?38*AI_CONFIG.homeReliefChancePct/75:home&&lane.status==='contested'?18*AI_CONFIG.homeReliefChancePct/75:0)+(home?threat*AI_CONFIG.forecastWeight:0)-5*treasuryWeight;
      }
      if(has('blockade')) {
        const home=st.id===b.homeId;
        const defenders=Object.values(state.lastPlans||{}).filter(p=>p.straitId===st.id&&p.orders.includes('escort')).length;
        score+= (st.id===target.homeId?10+grudge*0.3+leaderThreat:0)+(personality==='HAWK'?6:0)-(home?22:0)-defenders*AI_CONFIG.forecastWeight*2/3-7*treasuryWeight-(state.tension>75?8:0)-(state.charters.includes('FREE_PASSAGE')?8:0);
      }
      score += aiPhase1OrderBias(state, blocId, orders, st.id, target.id);
      if((has('proxy')||has('espionage'))&&state.charters.includes('COVERT_RESTRAINT'))score-=7;
      if(orders.length===2&&comboFor(...orders))score+=8;
      if(low&&!has('invest'))score-=25;
      if(roll.value%100<AI_CONFIG.wildGambitChancePct&&AI_CONFIG.gambits.some(g=>orders.length===2&&g.every(o=>orders.includes(o))))score+=8;
      const n=nextUint32(noiseRng); noiseRng=n.nextRng;
      const jitter=(n.value/4294967296-.5)*AI_CONFIG['decisionNoise'+difficulty];
      candidates.push({orders,straitId:st.id,rivalId:target.id,score:score+jitter});
    }
    candidates.sort((a,b)=>b.score-a.score);
    if(!candidates.length)return {orders:[],straitId:b.homeId,rivalId:others[0].id};
    const tolerance=difficulty==='Hardcore'?2:difficulty==='Chaos'?10:5;
    const top=candidates.filter(p=>p.score>=candidates[0].score-tolerance).slice(0,12);
    const chosen=top[roll.value%top.length];
    return {orders:chosen.orders,straitId:chosen.straitId,rivalId:chosen.rivalId};
  }

  function prepareTurnAIPlans(state) {
    const plans = {};
    Object.keys(state.blocs).sort().forEach(id => {
      if (!(state.humanIds || [state.humanId]).includes(id)) {
        const base = pickAIOrders(state, id);
        const econ = planPhase1AIAction(state, id, () => draw(state));
        const cong = planPhase2AIAction(state, id, () => draw(state));
        const camp = planPhase3AIAction(state, id, () => (draw(state) % 10000) / 10000);
        plans[id] = { ...base, ...econ, ...cong, ...camp };
      }
    });
    state.pendingAIPlans = plans;
  }

  function getRivalIntel(state, rivalId) {
    const r = state.blocs[rivalId], me = state.blocs[state.humanId], att = getAttitude(state, rivalId, state.humanId);
    const plan = state.pendingAIPlans && state.pendingAIPlans[rivalId];
    if (!r || !plan) return { conf: 50, att, header: 'NO SIGNAL', detail: 'Awaiting intercept.', exact: false };
    const mods=cabinetModifiers(state,state.humanId), hasMoro=!!mods.confidenceBonus, hasLin=!!mods.revealTargets;
    const cracked = (state.crackedRivals || []).includes(rivalId);
    const conf = clamp(42 + me.stats.intel * 2 + (mods.confidenceBonus || 0) + (cracked ? 30 : 0) - (state.compromised.includes('intel') ? 25 : 0), 25, 99);
    const o0 = ORDER_MAP[plan.orders[0]] || {name:"Hold",kind:"DOMESTIC"}, o1 = ORDER_MAP[plan.orders[1]] || {name:"Reserve",kind:"DOMESTIC"};
    const st = STRAIT_MAP[plan.straitId], tgt = state.blocs[plan.rivalId], combo = comboFor(plan.orders[0], plan.orders[1]);

    if (cracked || conf >= 82) {
      const tgtStr = (o0.kind === 'STRAIT' || o1.kind === 'STRAIT') ? `at ${st.title}` : `targeting ${tgt ? tgt.name : 'a rival'}`;
      return { conf, att, exact: true, header: cracked ? 'DECRYPTED SEALED ORDERS' : (combo ? `INTERCEPT: ${combo.name.toUpperCase()}` : 'HIGH-CONFIDENCE INTERCEPT'), detail: `${o0.name} + ${o1.name} ${tgtStr}` };
    } else if (conf >= 62 || hasMoro || hasLin) {
      return { conf, att, exact: false, header: 'PARTIAL SIGNALS INTERCEPT', detail: `${hasLin ? 'Aiming at ' + st.title : 'Primary card: ' + o0.name} (second order masked)` };
    } else {
      const posture = (plan.orders.includes('blockade') || plan.orders.includes('mobilize')) ? 'Naval escalation chatter'
                    : (plan.orders.includes('proxy') || plan.orders.includes('espionage')) ? 'Encrypted covert burst' : 'Commercial / diplomatic cables';
      return { conf, att, exact: false, header: 'LOW-CONFIDENCE CHATTER', detail: posture };
    }
  }

  function createInitialState(seed, humanId, difficulty, mode, cabinet, options = {}) {
    const sNum = Number(String(seed).replace(/\D/g, '')) || 20261208;
    if(!Number.isInteger(sNum)||sNum<1||sNum>4294967295)throw new Error('Seed must be a number from 1 to 4294967295');
    const maxTurns = options.scenarioId==='TWO_CANALS'?15:CAMPAIGN_PRESET_MAP[options?.maxTurns] ? options.maxTurns : 15;
    const scenarioId = SCENARIO_MAP[options?.scenarioId] ? options.scenarioId : 'STANDARD';
    cabinet ||= Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars[0].id]));
    if(!MINISTRIES_DEF.every(m=>m.chars.some(c=>c.id===cabinet[m.id])))throw new Error('Invalid cabinet for these rules');
    let rng = sNum >>> 0;
    const blocs = {}, straits = {}, powerHistory = {};
    const chosenDef = BLOC_MAP[humanId] || BLOCS_DEF[6];
    BLOCS_DEF.forEach(def => {
      const variation=nextUint32(rng); rng=variation.nextRng;
      const b = { ...def, stats: { ...def.stats, treasury: def.stats.treasury + variation.value % 7 - 3, stability: def.stats.stability + (variation.value >>> 8) % 5 - 2 }, isHuman: def.id === humanId, power: 0, pacts: [], grudges: {} };
      if (def.id === humanId && cabinet) {
        Object.values(cabinet).forEach(cid => {
          const m = MINISTER_MAP[cid];
          if (m && m.bonus) Object.entries(m.bonus).forEach(([k, v]) => { b.stats[k] = clamp((b.stats[k] || 0) + v, 5, 140); });
        });
      }
      b.power = computePower(b);
      blocs[def.id] = b;
      powerHistory[def.id] = [b.power];
    });
    STRAITS_DEF.forEach(sd => {
      const status = sd.id === 'hormuz' ? 'contested' : sd.id === 'suez' ? 'escorted' : sd.id === 'taiwan' ? 'blockaded' : 'open';
      const trade = status === 'blockaded' ? Math.max(4, Math.trunc(sd.baseTrade * 0.35)) : status === 'contested' ? Math.trunc(sd.baseTrade * 0.8) : sd.baseTrade;
      straits[sd.id] = { ...sd, status, trade, prevTrade: trade };
    });

    const deckIds=CRISIS_DECK.filter(c=>!c.followUpOnly).map(c=>c.id);

    const state = {
      seed: sNum, rng, turn: 1, maxTurns, scenarioId, phase: 'CABLE',
      humanId, difficulty: difficulty || 'Standard', mode: mode || 'SOLO',
      cabinet: cabinet || Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars[0].id])),
      compromised: [], redPhoneCd: 0, crackedRivals: [],
      decisionGraph: [], // Causal Dependency Graph nodes!
      consequenceHistory: [], // Triggered ripple chains!
      tension: 42, prevTension: 42, charters: [], blocs, straits,
      crisisOrder: deckIds, activeCrisisId: deckIds[0], crisisHistory: [], pendingCrises: [], eventHistory: [], abilityLastTurns: {},
      pendingAIPlans: {}, rumorWire: `Opening theater: ${chosenDef.home} (${chosenDef.theater.replace('_','-')}). Signals active.`,
      lastCableTwist: null, lastResolution: null, powerHistory,
      straitHistory: STRAITS_DEF.map(sd => [straits[sd.id].status[0]]),
      turnCaptions: ['Twelve capitals take their seats.'], summitResult: null
    };
    initPhase2State(state);
    initPhase1State(state, () => draw(state));
    initPhase3State(state, () => (draw(state) % 10000) / 10000, scenarioId);
    if(options.simulation===2){
      state.simulation=2;
      if(options.seats){
        state.sharedSeats=options.seats;
        state.sharedRoutes=[...new Set(options.seats.map(id=>blocs[id].homeId))].sort();
      }
    }
    if(scenarioId==='TWO_CANALS'){
      state.straits.suez.status='contested';
      state.straitHistory[STRAITS_DEF.findIndex(st=>st.id==='suez')][0]='c';
      state.canals={peak:0,relief:null,restored:0};
    }
    selectCrisis(state);
    state.hash = computeStateHash(state);
    return state;
  }

  function applyCableChoice(state, optKey, prepare = true) {
    if(state.phase!=='CABLE')throw new Error('Cable already submitted');
    const next = clone(state);
    const crisis = CRISIS_DECK.find(c => c.id === next.activeCrisisId) || CRISIS_DECK[0];
    const opt = crisis.options.find(o => o.key === optKey) || crisis.options[0];
    const me = next.blocs[next.humanId], d = opt.d || {};

    // Log decision into Causal Dependency Graph!
    const suspect = next.blocs[crisis.suspectId];
    addCausalNode(next, opt.tag || 'CABLE_CHOICE', crisis.suspectId, `T${next.turn}: ${opt.title} (${suspect ? suspect.code : 'GLOBAL'})`);

    if(opt.followUp&&!next.crisisHistory.some(h=>h.id===opt.followUp.crisisId)&&!next.pendingCrises.some(q=>q.crisisId===opt.followUp.crisisId))next.pendingCrises.push({crisisId:opt.followUp.crisisId,dueTurn:next.turn+opt.followUp.delayTurns});

    // Seeded outcome twist
    const roll = nextUint32(next.rng); next.rng = roll.nextRng;
    const v = roll.value % 100;
    let twist = null;
    const matchedTwist = CABLE_TWISTS.find(tw => v < tw.maxRoll);
    if (matchedTwist) {
      const {tension,...stats}=matchedTwist.d;changeStats(next,me,stats);if(tension)next.tension=clamp(next.tension+tension,10,100);
      twist = `${matchedTwist.title}: ${matchedTwist.text}`;
    }

    const cableMods=cabinetModifiers(next,next.humanId);
    me.stats.treasury  = clamp(me.stats.treasury  + (d.treasury  || 0), 0, 140);
    me.stats.influence = clamp(me.stats.influence + (d.influence || 0) + (cableMods.cableInfluenceBonus||0), 0, 99);
    me.stats.cred      = clamp(me.stats.cred      + (d.cred      || 0), 0, 100);
    me.stats.stability = clamp(me.stats.stability + (d.stability || 0) + (cableMods.cableStabilityBonus||0), 5, 100);
    me.stats.military  = clamp(me.stats.military  + (d.military  || 0), 5, 99);
    me.stats.intel     = clamp(me.stats.intel     + (d.intel     || 0), 5, 99);
    next.tension       = clamp(next.tension       + (d.tension   || 0), 10, 100);

    if (d.grudge && crisis.suspectId && next.blocs[crisis.suspectId]) {
      next.blocs[crisis.suspectId].grudges[next.humanId] = (next.blocs[crisis.suspectId].grudges[next.humanId] || 0) + d.grudge;
    }
    me.power = computePower(me);
    next.lastCableTwist = twist;

    if (prepare) prepareTurnAIPlans(next);
    const blockaders = Object.entries(next.pendingAIPlans).filter(([, p]) => p.orders.includes('blockade'));
    const spies = Object.entries(next.pendingAIPlans).filter(([, p]) => p.orders.includes('espionage') && p.rivalId === next.humanId);
    if (spies.length > 0) next.rumorWire = `COUNTER-INTEL ALERT: ${next.blocs[spies[0][0]].name} listening posts are sweeping your frequency!`;
    else if (blockaders.length > 0) next.rumorWire = `WIRE: Heavy naval departures spotted heading toward ${STRAIT_MAP[blockaders[0][1].straitId].title}.`;
    else next.rumorWire = `WIRE: Trade ministries are quietly negotiating bilateral pacts across ${Object.keys(next.pendingAIPlans).length} capitals.`;

    next.phase = 'TABLE';
    next.hash = computeStateHash(next);
    return next;
  }

  function purgeCompromisedMinister(state, ministryId) {
    const next = clone(state), me = next.blocs[next.humanId];
    me.stats.treasury = clamp(me.stats.treasury - 4, 0, 140);
    me.stats.stability = clamp(me.stats.stability - 2, 5, 100);
    next.compromised = next.compromised.filter(id => id !== ministryId);
    addCausalNode(next, 'PURGED_MOLE', null, `T${next.turn}: Purged ${ministryId.toUpperCase()} mole`);
    me.power = computePower(me);
    next.hash = computeStateHash(next);
    return next;
  }

  function resolveTurn(state, humanPlan, submittedPlans = null) {
    const next = clone(state);
    const primaryId=next.humanId, humanIds=next.humanIds||[primaryId];
    let meId=primaryId, me=next.blocs[meId];
    const cabinetFor=id=>next.cabinets?.[id]||next.cabinet||{};
    next.prevTension = next.tension;


    const plans = {
      ...(next.pendingAIPlans || {}),
      [meId]: {
        orders: (humanPlan.orders || []).slice(0, 2), straitId: humanPlan.straitId || me.homeId,
        rivalId: humanPlan.rivalId || 'EAR', ult: Boolean(humanPlan.ult), stake: humanPlan.stake || 10,
        intent: humanPlan.intent || 'HONOUR', redPhone: humanPlan.redPhone || null,
        contract: humanPlan.contract || null,
        portProject: humanPlan.portProject || null,
        treatyProposal: humanPlan.treatyProposal || null,
        treatyResponses: humanPlan.treatyResponses || {},
        doctrinePick: humanPlan.doctrinePick || null,
        congressProposal: humanPlan.congressProposal || null,
        congressVote: humanPlan.congressVote || null,
        authorityAction: humanPlan.authorityAction || null,
        megaprojectAction: humanPlan.megaprojectAction || null,
        specialistAction: humanPlan.specialistAction || null,
        researchAction: humanPlan.researchAction || null,
        supplyAction: humanPlan.supplyAction || null,
        taskforceAction: humanPlan.taskforceAction || null,
        worldShockAction: humanPlan.worldShockAction || null,
        geoProjectAction: humanPlan.geoProjectAction || null,
        legacyAction: humanPlan.legacyAction || null,
        covertAction: humanPlan.covertAction || null
      }
    };
    if (submittedPlans) Object.assign(plans, submittedPlans);
    Object.keys(next.blocs).sort().forEach(id => {
      if (id !== meId && !plans[id]) plans[id] = { ...pickAIOrders(next, id), ...planPhase1AIAction(next, id, () => draw(next)), ...planPhase2AIAction(next, id, () => draw(next)), ...planPhase3AIAction(next, id, () => (draw(next) % 10000) / 10000) };
    });
    for(const [id,p] of Object.entries(plans)) {
      let budget=next.blocs[id].stats.treasury;
      p.orders=p.orders.filter(order=>{const cost=orderCost(next,id,order);if(cost>budget)return false;budget-=cost;return true;});
      next.blocs[id].stats.treasury=budget;
    }
    Object.values(next.straits).forEach(st => { st.prevTrade = st.trade; });

    const tiers = [], aiFeed = [], ministryBriefs = [], causalRipples = [];
    const economicAftermath = {};
    const hasCovertTax = next.charters.includes('COVERT_RESTRAINT'), hasFreePassage = next.charters.includes('FREE_PASSAGE');
    const keys = Object.keys(plans).sort();
    let mp=plans[meId],cab=cabinetFor(meId),bluffShield=false;
    const shields={},ultReports={};
    next.playerMeta ||= {};
    if(!next.humanIds)next.playerMeta[primaryId]={compromised:next.compromised,redPhoneCd:next.redPhoneCd,crackedRivals:next.crackedRivals};
    for(const humanId of humanIds) next.playerMeta[humanId] ||= {compromised:[],redPhoneCd:0,crackedRivals:[]};
    let bluffReport = null, incidentLog = null, blackSwanLog = null;
    const tradeDeltas={};

    for(const humanId of humanIds) {
      meId=humanId; me=next.blocs[meId]; mp=plans[meId]; cab=cabinetFor(meId);
      next.humanId=meId; next.cabinet=cab;
      const meta=next.playerMeta[meId];
      next.compromised=meta.compromised; next.redPhoneCd=Math.max(0,meta.redPhoneCd-1); next.crackedRivals=meta.crackedRivals;
      const briefStart=ministryBriefs.length;
    // Log offensive / diplomatic orders into Causal Dependency Graph!
    if (mp.orders.includes('sanction') || mp.orders.includes('proxy')) {
      addCausalNode(next, 'ATTACKED_COUNCIL', mp.rivalId, `T${next.turn}: Struck ${next.blocs[mp.rivalId]?.code || 'RIVAL'} (${mp.orders.includes('proxy') ? 'Proxy' : 'Sanction'})`);
    }
    if (mp.orders.includes('pact')) {
      addCausalNode(next, 'PACT_ALLY', mp.rivalId, `T${next.turn}: Trade Pact with ${next.blocs[mp.rivalId]?.code || 'ALLY'}`);
    }
    if (mp.orders.includes('blockade')) {
      addCausalNode(next, 'HAWK_STRIKE', mp.straitId, `T${next.turn}: Blockaded ${STRAIT_MAP[mp.straitId]?.title}`);
    }

    // Reset old intercepts before directives, so an emergency reveal survives this turn.
    next.crackedRivals=[];
    bluffShield=false;
    if(mp.redPhone&&next.redPhoneCd===0){
      const m=MINISTER_MAP[cab[mp.redPhone]];
      if(m){next.redPhoneCd=3;bluffShield=applyEffects(next,m.directiveEffects,meId,mp.rivalId).shield;aiFeed.push(`RED PHONE · ${m.name} executed ${m.redPhone}.`);}
    }
    for(const min of MINISTRIES_DEF){
      const m=MINISTER_MAP[cab[min.id]], reports=[];
      if(!m)continue;
      for(const [i,a]of m.passives.entries()){
        const key=`${meId}:${m.id}:${i}`, last=next.abilityLastTurns[key];
        if(!matchesConditions(next,a.conditions,meId)||last!==undefined&&next.turn-last<=(a.cooldownTurns||0))continue;
        if(a.chancePct!==undefined&&draw(next)%100>=a.chancePct)continue;
        const result=applyEffects(next,a.effects,meId,mp.rivalId);bluffShield ||= result.shield;
        next.abilityLastTurns[key]=next.turn;reports.push(a.text);
      }
      ministryBriefs.push({min:min.id.toUpperCase(),col:min.color,who:m.name,act:reports.join(' ')||'Monitoring conditions; no special action this turn.'});
    }
    for(const synergy of SYNERGIES)if(synergy.ministers.every(id=>Object.values(cab).includes(id))&&synergy.orders.every(o=>mp.orders.includes(o))){
      applyEffects(next,synergy.effects,meId,mp.rivalId);causalRipples.push({from:synergy.ministers.map(id=>MINISTER_MAP[id].name).join(' + '),to:synergy.text,color:TEAL});
    }
    if(next.compromised.includes('treasury')&&mp.orders.includes('mobilize')){
      me.stats.treasury=clamp(me.stats.treasury-3,0,140);causalRipples.push({from:'Compromised Treasury × Mobilize',to:'Defense procurement leak (-3 Treasury)',color:RED});
    }

    // 2. MINISTERIAL COMPROMISE ROLL
    const haddadFactor=cabinetModifiers(next,meId).compromiseRiskMultiplier??1;
    for (const minId of ['treasury', 'defense', 'intel', 'foreign']) {
      const m = MINISTER_MAP[cab[minId]];
      if (!m) continue;
      const r = nextUint32(next.rng); next.rng = r.nextRng;
      if (!next.compromised.includes(minId) && (r.value % 100) < Math.round(m.risk * haddadFactor)) {
        next.compromised.push(minId);
        me.stats.cred = clamp(me.stats.cred - 3, 0, 100);
        incidentLog = `CABINET COMPROMISED · ${m.name} (${m.ministryName}) was caught in a foreign honeytrap/leak! Purge them on the Table or risk a cascade.`;
        addCausalNode(next, 'COMPROMISED_MINISTRY', minId, `T${next.turn}: ${m.name} compromised`);
        break;
      }
    }
    if (next.compromised.length > 0 && !incidentLog) {
      me.stats.treasury = clamp(me.stats.treasury - 2, 0, 140);
      incidentLog = `ACTIVE MOLE: Unpurged ${next.compromised[0].toUpperCase()} ministry leaked −2 Treasury & exposed your readiness.`;
    }


      shields[meId]=bluffShield;
      ministryBriefs.slice(briefStart).forEach(b=>b.blocId=meId);
      next.playerMeta[meId]={...meta,compromised:next.compromised,redPhoneCd:next.redPhoneCd,crackedRivals:next.crackedRivals};
    }
    meId=primaryId; me=next.blocs[meId]; mp=plans[meId]; cab=cabinetFor(meId);
    next.humanId=primaryId; next.cabinet=cab;
    Object.assign(next,next.playerMeta[primaryId]);
    // Select only eligible events, then use an independent weighted draw.
    if(draw(next)%100<AI_CONFIG.blackSwanChancePct){
      const eligible=BLACK_SWANS.filter(e=>matchesConditions(next,e.conditions)&&!next.eventHistory.some(h=>h.id===e.id&&next.turn-h.turn<=(e.cooldownTurns??2)));
      const sw=weighted(next,eligible);
      if(sw){const result=applyEffects(next,sw.effects,primaryId,null,tradeDeltas);blackSwanLog=`${sw.title} — ${sw.text} ${result.reports.join('; ')}.`;next.eventHistory.push({id:sw.id,turn:next.turn});}
    }

    // TIER I: INTELLIGENCE
    let evt = 'Listening posts sweep maritime frequencies; no sealed orders cracked.', loc = next.straits.hormuz;
    keys.forEach(id => {
      const p = plans[id], b = next.blocs[id];
      if (!p.orders.includes('espionage')) return;
      const intelBonus=cabinetModifiers(next,id).espionageIntelBonus||0;

      b.stats.intel = clamp(b.stats.intel + (2+intelBonus), 5, 99);
      const target = next.blocs[p.rivalId];
      if (target) {
        if(humanIds.includes(id)){const intel=next.playerMeta[id].crackedRivals;if(!intel.includes(target.id))intel.push(target.id);if(id===meId)next.crackedRivals=intel;}
        if (id === meId || p.rivalId === meId) {
          const line = `${id === meId ? 'Your station' : b.name + '’s Intel Bureau'} cracked ${target.name}’s sealed orders.`;
          if (id === meId || evt.startsWith('Listening')) { evt = line; loc = next.straits[target.homeId] || loc; }
          aiFeed.push(`INTEL · ${line}`);
        }
        if (id !== 'IPC' && hasCovertTax) b.stats.cred = clamp(b.stats.cred - 3, 0, 100);
      }
    });
    tiers.push({ n: 'I', c: VIOLET, name: 'INTELLIGENCE', event: evt, x: loc.x, y: loc.y });

    // TIER II: COVERT
    evt = 'Maritime lanes quiet on the covert channel; port security holds.'; loc = next.straits.malacca;
    keys.forEach(id => {
      const p = plans[id], b = next.blocs[id];
      if (!p.orders.includes('proxy')) return;

      const target = next.blocs[p.rivalId];
      if (target) {
        const combo = comboFor(p.orders[0], p.orders[1]);
        let dmg = (combo && combo.name === 'Shadow Coup' ? 6 : 3) + (cabinetModifiers(next,id).proxyDamageBonus||0);
        if (mandateOf(target.id) === 'MARITIME_SENTINEL') dmg = Math.max(1, dmg - 1);
        if (hasBranch(next, target.id, 'SEC_DETERRENCE')) dmg = Math.max(1, dmg - 2);
        dmg = Math.min(target.id === 'SAP' ? 2 : 10, dmg);
        target.stats.stability = clamp(target.stats.stability - dmg, 5, 100);
        target.grudges[id] = (target.grudges[id] || 0) + 12;
        next.tension = clamp(next.tension + 2, 10, 100);
        if (id === meId || p.rivalId === meId) {
          const line = `${id === meId ? 'Your proxy cell' : b.name + '’s covert desk'} hit ${target.name} (−${dmg} STAB).`;
          if (id === meId || p.rivalId === meId || evt.startsWith('Maritime')) { evt = line; loc = next.straits[target.homeId] || loc; }
          aiFeed.push(`COVERT · ${line}`);
        }
      }
    });
    tiers.push({ n: 'II', c: '#FF8A70', name: 'COVERT', event: evt, x: loc.x, y: loc.y });

    // TIER III: DIPLOMACY & BLUFF FORENSICS
    evt = 'Envoys exchange quiet cables across Geneva and Singapore.'; loc = next.straits.suez;
    keys.forEach(id => {
      const p = plans[id], b = next.blocs[id];
      if (p.orders.includes('pact')) {
        const partner = next.blocs[p.rivalId];
        const bonus = (b.id === 'EUF' ? 4 : 3) + (cabinetModifiers(next,id).pactTreasuryBonus||0);
        b.stats.treasury = clamp(b.stats.treasury + bonus, 0, 140);
        b.stats.influence = clamp(b.stats.influence + (1+(cabinetModifiers(next,id).pactInfluenceBonus||0)), 0, 99);
        if (partner) {
          partner.stats.treasury = clamp(partner.stats.treasury + 2, 0, 140);
          if (!partner.pacts.includes(id)) partner.pacts.push(id);
          if (!b.pacts.includes(partner.id)) b.pacts.push(partner.id);
          partner.grudges[id] = Math.max(0, (partner.grudges[id] || 0) - 8);
        }
        if (id === meId) { evt = `Your trade pact with ${partner ? partner.name : 'allies'} signed (+${bonus} Treasury).`; loc = next.straits[b.homeId] || loc; }
      }
      if (p.orders.includes('sanction')) {
        const target = next.blocs[p.rivalId];

        if (target) {
          const combo = comboFor(p.orders[0], p.orders[1]);
          let hit = combo && combo.name === 'Total Siege' ? 6 : 3;
          if (target.id === 'SAU') hit = Math.max(1, Math.trunc(hit / 2));
          target.stats.treasury = clamp(target.stats.treasury - hit, 0, 140);
          b.stats.treasury=clamp(b.stats.treasury+(cabinetModifiers(next,id).sanctionIncome||0),0,140);
          target.grudges[id] = (target.grudges[id] || 0) + 10;
          if (id === meId || p.rivalId === meId) {
            const line = `${id === meId ? 'Your sanctions' : b.name + '’s Treasury'} cut ${target.name} (−${hit} TR).`;
            evt = line; loc = next.straits[target.homeId] || loc;
            aiFeed.push(`SANCTION · ${line}`);
          }
        }
      }
    });

    const addPhase3Aftermath = (blocId, category, label, deltaText, reason, tone = 'neutral') => {
      economicAftermath[blocId] ||= [];
      economicAftermath[blocId].push({ category, label, deltaText, reason, tone });
    };
    resolvePhase1Diplomacy(next, plans, humanIds, addCausalNode, aiFeed, economicAftermath);
    const phase2Interventions = resolvePhase2PreMilitary(next, plans, humanIds, addCausalNode, aiFeed, economicAftermath, cabinetModifiers);
    resolvePhase3PreMilitary(next, plans, () => (draw(next) % 10000) / 10000, addPhase3Aftermath);

    for(const humanId of humanIds) {
      meId=humanId;me=next.blocs[meId];mp=plans[meId];cab=cabinetFor(meId);bluffShield=shields[meId];
      next.humanId=meId; next.compromised=next.playerMeta[meId].compromised;
      bluffReport=null;
    if (mp.ult) {
      const targetRival = next.blocs[mp.rivalId] || Object.values(next.blocs).find(b => b.id !== meId);
      const hasMuscle = mp.orders.includes('escort') || mp.orders.includes('blockade') || mp.orders.includes('mobilize');
      const rBluff = nextUint32(next.rng); next.rng = rBluff.nextRng;

      if (mp.intent === 'HONOUR' && hasMuscle) {
        const infGain = 4+(cabinetModifiers(next,meId).ultimatumInfluenceBonus||0);
        const credGain = Math.trunc(mp.stake / 2) + (cabinetModifiers(next,meId).ultimatumCredBonus||0);
        me.stats.influence = clamp(me.stats.influence + infGain, 0, 99);
        me.stats.cred = clamp(me.stats.cred + credGain, 0, 100);
        bluffReport = { ok: true, title: 'ULTIMATUM HONOURED', detail: `Fleet orders backed your wire on ${next.straits[mp.straitId].title}. ${targetRival.name} backed down (+${infGain} INF, +${credGain} CRED).` };
        evt = `Your public ultimatum on ${next.straits[mp.straitId].title} holds (+${infGain} Influence).`;
      } else {
        const spyCatcher = Object.entries(plans).find(([id, p]) => id !== meId && p.orders.includes('espionage') && p.rivalId === meId);
        const highIntelRival = Object.values(next.blocs).filter(b => b.id !== meId).sort((a, b) => b.stats.intel - a.stats.intel)[0];
        const catcher = spyCatcher ? next.blocs[spyCatcher[0]] : (targetRival.stats.intel >= me.stats.intel ? targetRival : highIntelRival);
        const catchChance = clamp(38 + (catcher.stats.intel - me.stats.intel) * 3 + (spyCatcher ? 35 : 0) + (next.compromised.length > 0 ? 30 : 0) + (cabinetModifiers(next,meId).bluffDetectionDelta||0) - (bluffShield ? 50 : 0), 8, 95);
        if ((rBluff.value % 100) < catchChance) {
          let loss = mp.stake * (cabinetModifiers(next,meId).exposedBluffMultiplier??1);
          loss=Math.min(cabinetModifiers(next,meId).credLossCap??100,loss);
          me.stats.cred = clamp(me.stats.cred - loss, 0, 100);
          const how = spyCatcher ? `ran Espionage on your chair and decrypted your empty fleet orders`
                    : next.compromised.length > 0 ? `received a leak from your compromised ${next.compromised[0].toUpperCase()} ministry`
                    : `cross-checked satellite AIS (Intel ${catcher.stats.intel} vs your ${me.stats.intel}) and saw your ships never left port`;
          bluffReport = { ok: false, title: `BLUFF EXPOSED BY ${catcher.name.toUpperCase()}`, detail: `How you were caught: ${catcher.name} ${how} (${catchChance}% detection odds). Penalty: −${loss} Credibility.` };
          addCausalNode(next, 'EXPOSED_BLUFF', catcher.id, `T${next.turn}: Bluff exposed by ${catcher.code}`);
          evt = `${catcher.name} exposed your bluff on ${next.straits[mp.straitId].title} (−${loss} Credibility).`;
        } else {
          me.stats.influence = clamp(me.stats.influence + 5, 0, 99);
          me.stats.cred = clamp(me.stats.cred + 2, 0, 100);
          bluffReport = { ok: true, title: 'BLUFF SUCCEEDED!', detail: `${catcher.name} failed to verify your fleet positions (${100 - catchChance}% deception odds held). You pocketed +5 Influence without spending a warship!` };
          evt = `Your bluff on ${next.straits[mp.straitId].title} fooled the room (+5 Influence)!`;
        }
      }
      loc = next.straits[mp.straitId] || loc;
    }

      ultReports[meId]=bluffReport;
    }
    meId=primaryId;me=next.blocs[meId];mp=plans[meId];cab=cabinetFor(meId);
    next.humanId=primaryId;Object.assign(next,next.playerMeta[primaryId]);bluffReport=ultReports[meId];
    tiers.push({ n: 'III', c: TEAL, name: 'DIPLOMACY', event: evt, x: loc.x, y: loc.y });

    // TIER IV: MILITARY & MARITIME
    const sCounts = {};
    STRAITS_DEF.forEach(sd => { sCounts[sd.id] = { escorts: 0, blockades: 0, actors: [] }; });
    keys.forEach(id => {
      const p = plans[id], b = next.blocs[id], combo = comboFor(p.orders[0], p.orders[1]);
      if (p.orders.includes('mobilize')) {

        b.stats.military = clamp(b.stats.military + (b.id === 'EAR' ? 4 : 3) + (cabinetModifiers(next,id).mobilizeMilitaryBonus||0), 5, 99);
        const tensAdd = (combo && combo.name === 'Fortress State') ? 0 : Math.max(0,3+(cabinetModifiers(next,id).mobilizeTensionDelta||0));
        next.tension = clamp(next.tension + tensAdd, 10, 100);
      }
      if (p.orders.includes('escort')) {

        changeStats(next,b,{stability:cabinetModifiers(next,id).escortStabilityBonus||0,cred:cabinetModifiers(next,id).escortCredBonus||0});
        if (sCounts[p.straitId]) { sCounts[p.straitId].escorts++; sCounts[p.straitId].actors.push(b.name); }
        if (b.id === 'NAU' && STRAIT_MAP[p.straitId]) sCounts[STRAIT_MAP[p.straitId].neighbor].escorts++;
      }
      if (p.orders.includes('blockade')) {

        if (hasFreePassage) b.stats.cred = clamp(b.stats.cred - 3, 0, 100);
        if (!(b.id === 'ERF' && p.straitId === 'natl')) b.stats.stability = clamp(b.stats.stability - 2, 5, 100);
        next.tension = clamp(next.tension + 5, 10, 100);
        const bPower = ((combo && combo.name === 'Iron Cordon') ? 2 : 1) + (cabinetModifiers(next,id).blockadeStrength||0);
        if (sCounts[p.straitId]) { sCounts[p.straitId].blockades += bPower; sCounts[p.straitId].actors.push(b.name); }
        if (id !== meId) aiFeed.push(`ADMIRALTY · ${b.name} blockaded ${STRAIT_MAP[p.straitId].title}${combo ? ' (' + combo.name + ')' : ''}.`);
      }
    });
    applyPortDefenseAndTradeModifiers(next, plans, sCounts);
    applyPhase2MilitaryModifiers(next, plans, sCounts, phase2Interventions, economicAftermath);
    const tfEscort = {}, tfBlockade = {};
    applyPhase3MilitaryModifiers(next, plans, tfEscort, tfBlockade, () => (draw(next) % 10000) / 10000, addPhase3Aftermath);
    STRAITS_DEF.forEach(sd => {
      if (tfEscort[sd.id]) sCounts[sd.id].escorts += tfEscort[sd.id];
      if (tfBlockade[sd.id]) sCounts[sd.id].blockades += tfBlockade[sd.id];
    });
    evt = 'Naval squadrons maintain routine patrol lines across all six chokepoints.'; loc = next.straits[mp.straitId] || next.straits.malacca;
    STRAITS_DEF.forEach(sd => {
      const st = next.straits[sd.id], c = sCounts[sd.id];
      st.status = (c.blockades > 0 && c.escorts > 0) ? (c.blockades > c.escorts ? 'blockaded' : 'contested')
                : c.blockades > 0 ? 'blockaded' : c.escorts > 0 ? 'escorted' : 'open';
      if (sd.id === mp.straitId && (mp.orders.includes('escort') || mp.orders.includes('blockade'))) {
        evt = mp.orders.includes('blockade') ? `Your warships close ${st.title}; global freight reroutes.` : `Your convoy holds ${st.title} open for shipping.`;
        loc = st;
      } else if (st.status === 'blockaded' && evt.startsWith('Naval')) {
        evt = `${c.actors[0] || 'A rival fleet'} blockades ${st.title}.`; loc = st;
      }
    });
    tiers.push({ n: 'IV', c: RED, name: 'MILITARY', event: evt, x: loc.x, y: loc.y });

    // TIER V: ECONOMY, COMBOS & CAUSAL DEPENDENCY GRAPH RIPPLE EVALUATION!
    const marketRoll=nextUint32(next.rng); next.rng=marketRoll.nextRng;
    const marketShift=marketRoll.value%5-2;
    next.marketShift=marketShift;
    const cascade = STRAITS_DEF.map(sd => {
      const st = next.straits[sd.id];
      st.trade = st.status === 'blockaded' ? Math.max(4, Math.trunc(st.baseTrade * 0.35))
               : st.status === 'contested' ? Math.trunc(st.baseTrade * 0.72)
               : st.status === 'escorted'  ? Math.trunc(st.baseTrade * 1.15) : st.baseTrade;
      st.trade=Math.max(0,st.trade+marketShift+(tradeDeltas[sd.id]||0)+portTradeBonusForStrait(next,sd.id));
      const diff = st.trade - st.prevTrade;
      return { id: sd.id, name: sd.name, trade: st.trade, change: diff === 0 ? '–' : diff > 0 ? '+' + diff : String(diff),
                w: Math.min(100, Math.round((st.trade / 28) * 100)) + '%', color: STATE_STYLE[st.status].color, tc: diff < 0 ? RED : diff > 0 ? TEAL : '#9AA3B8' };
    });
    keys.forEach(id => {
      const p = plans[id], b = next.blocs[id], combo = comboFor(p.orders[0], p.orders[1]);
      if (p.orders.includes('invest')) {
        b.stats.treasury = clamp(b.stats.treasury + 4 + (cabinetModifiers(next,id).investTreasuryBonus||0), 0, 140);
        b.stats.stability = clamp(b.stats.stability + 3 + (cabinetModifiers(next,id).investStabilityBonus||0), 5, 100);
      }
      if (combo) {
        if (combo.name === 'Prosperity Engine') { b.stats.treasury = clamp(b.stats.treasury + 5, 0, 140); b.stats.stability = clamp(b.stats.stability + 3, 5, 100); }
        if (combo.name === 'Safe Conduct')      { b.stats.treasury = clamp(b.stats.treasury + 4, 0, 140); b.stats.influence = clamp(b.stats.influence + 3, 0, 99); }
        if (combo.name === 'Fortress State')    { b.stats.stability = clamp(b.stats.stability + 4, 5, 100); b.stats.military = clamp(b.stats.military + 2, 5, 99); }
        if (combo.name === 'Iron Cordon')       { b.stats.military = clamp(b.stats.military + 3, 5, 99); }
        if (id !== meId && aiFeed.length < 5) aiFeed.push(`FUSION · ${b.name} fused ${combo.name}.`);
      }
      if (b.id === 'PRC' && next.straits.malacca.status !== 'blockaded') b.stats.treasury = clamp(b.stats.treasury + 2, 0, 140);
      if (b.id === 'NAC' && next.straits.suez.status !== 'blockaded')    b.stats.influence = clamp(b.stats.influence + 2, 0, 99);
      if (b.id === 'GEB' && (next.straits.hormuz.status === 'blockaded' || next.straits.hormuz.status === 'contested')) b.stats.treasury = clamp(b.stats.treasury + 5, 0, 140);
      const homeSt = next.straits[b.homeId];
      if (homeSt) b.stats.treasury = clamp(b.stats.treasury + Math.trunc(homeSt.trade / 6) + (cabinetModifiers(next,id).homeIncomeBonus||0), 0, 140);
      const decay=2;
      Object.keys(b.grudges).forEach(k => { b.grudges[k] = Math.max(0, b.grudges[k] - decay - (cabinetModifiers(next,k).grudgeDecayBonus||0)); });
      b.power = computePower(b);
    });

    resolvePhase1Economy(next, plans, humanIds, addCausalNode, aiFeed, economicAftermath, phase2Interventions);
    resolvePhase2EconomyAndSoftPower(next, plans, humanIds, addCausalNode, aiFeed, economicAftermath);
    resolvePhase3PostEconomy(next, plans, () => (draw(next) % 10000) / 10000, addPhase3Aftermath);
    keys.forEach(id => { next.blocs[id].power = computePower(next.blocs[id]); });

    // Delayed consequences use the frozen rule thresholds and effect sizes.
    const ranked=Object.values(next.blocs).sort((a,b)=>b.power-a.power||a.id.localeCompare(b.id)).map(b=>b.id);
    const signed=n=>(n>=0?'+':'')+n;
    const cgRoll=draw(next)%100;
    for(const node of next.decisionGraph){
      if(node.fired)continue;
      const actorId=node.actorId||primaryId, actor=next.blocs[actorId];
      const age=next.turn-node.turn, vengeance=CAUSAL_RULES.superpowerVengeance, dividend=CAUSAL_RULES.coalitionDividend;
      let to=null,color=RED;
      if(['ATTACKED_COUNCIL','BLAMED_RIVAL'].includes(node.tag)&&age>=vengeance.minTurnDelay&&node.targetId!==actorId&&ranked.slice(0,vengeance.topRankCutoff).includes(node.targetId)){
        changeStats(next,actor,{treasury:vengeance.treasuryDelta,influence:vengeance.influenceDelta});
        to=`SUPERPOWER RECKONING: ${next.blocs[node.targetId].name} entered the Top ${vengeance.topRankCutoff} (${signed(vengeance.treasuryDelta)} TR, ${signed(vengeance.influenceDelta)} INF).`;
      }else if(node.tag==='PACT_ALLY'&&age>=dividend.minTurnDelay&&node.targetId!==actorId&&ranked.slice(0,dividend.topRankCutoff).includes(node.targetId)){
        changeStats(next,actor,{treasury:dividend.treasuryDelta,influence:dividend.influenceDelta});color=TEAL;
        to=`COALITION DIVIDEND: ${next.blocs[node.targetId].name} entered the Top ${dividend.topRankCutoff} (${signed(dividend.treasuryDelta)} TR, ${signed(dividend.influenceDelta)} INF).`;
      }else if(age>=2&&['SECRET_DEAL','SHADOW_OP'].includes(node.tag)&&cgRoll<CAUSAL_RULES.whistleblowerChancePct&&!cabinetModifiers(next,actorId).blocksWhistleblower){
        changeStats(next,actor,{cred:CAUSAL_RULES.whistleblowerCredDelta});color=VIOLET;
        to=`WHISTLEBLOWER CHAIN: Private logs surfaced (${signed(CAUSAL_RULES.whistleblowerCredDelta)} CRED).`;
      }else if(age>=2&&node.tag==='WAR_PROFITEER'&&cgRoll<CAUSAL_RULES.insuranceBacklashChancePct){
        changeStats(next,actor,{treasury:CAUSAL_RULES.insuranceTreasuryDelta});color=AMBER;
        to=`INSURANCE BACKLASH: Underwriters applied a surcharge (${signed(CAUSAL_RULES.insuranceTreasuryDelta)} TR).`;
      }
      if(to){node.fired=true;const ripple={from:node.label,to,color};causalRipples.push(ripple);next.consequenceHistory.push({turn:next.turn,...ripple});break;}
    }
    for(const id of humanIds){
      const hawks=next.decisionGraph.filter(n=>n.tag==='HAWK_STRIKE'&&!n.fired&&(n.actorId||primaryId)===id);
      if(hawks.length>=CAUSAL_RULES.armsRaceHawkThreshold){
        hawks[0].fired=true;next.tension=clamp(next.tension+CAUSAL_RULES.armsRaceTensionDelta,10,100);
        const ripple={from:`${next.blocs[id].code}: ${hawks.length} Hawkish Moves`,to:`ARMS RACE DOMINO: Rivals accelerated fleet builds (+${CAUSAL_RULES.armsRaceTensionDelta} Global Tension).`,color:RED};
        causalRipples.push(ripple);next.consequenceHistory.push({turn:next.turn,...ripple});
      }
    }
    meId=primaryId;me=next.blocs[meId];cab=cabinetFor(meId);
    for(const id of humanIds){const cap=cabinetModifiers(next,id).credLossCap;if(cap!==undefined)next.blocs[id].stats.cred=Math.max(next.blocs[id].stats.cred,state.blocs[id].stats.cred-cap);}
    next.lastPlans=clone(plans);
    // Final power recalc & history push
    keys.forEach(id => {
      next.blocs[id].power = computePower(next.blocs[id]);
      next.powerHistory[id].push(next.blocs[id].power);
    });
    if(next.canals){
      const c=next.canals, traffic=next.contracts.filter(x=>x.lanes.includes('panama')).length;
      if(next.turn<=9)c.peak=Math.max(c.peak,traffic);
      if(next.turn>=5&&next.turn<=9&&traffic>=3&&!c.relief)next.straits.panama.status='contested';
      if(next.turn>=10&&['suez','panama'].every(id=>['open','escorted'].includes(next.straits[id].status)))c.restored++;
    }
    evaluateVictoryTracks(next, true);
    if(next.simulation===2&&next.victory?.winnerId&&!next.decidedAt)next.decidedAt=next.turn;
    if (next.turn >= next.maxTurns && !next.victory.winnerId) finalizeTurn15Winner(next);
    STRAITS_DEF.forEach((sd, i) => next.straitHistory[i].push(next.straits[sd.id].status[0]));

    const myCombo = comboFor(mp.orders[0], mp.orders[1]);
    const mySt = next.straits[mp.straitId] || next.straits.malacca;
    tiers.push({
      n: 'V', c: AMBER, name: 'ECONOMY',
      event: myCombo ? `${myCombo.name} fuses — ${mySt.title} settles at ${mySt.trade} trade volume.` : `Global clearing settles; ${mySt.title} clears ${mySt.trade} volume.`,
      x: mySt.x, y: mySt.y
    });

    // Build clean, deduplicated structured Rival Moves ledger (6 distinct rival councils)
    const rivalLedger = [];
    const seenRivals = new Set();
    Object.entries(plans).forEach(([id, p]) => {
      if (id === meId || seenRivals.has(id)) return;
      seenRivals.add(id);
      const b = next.blocs[id], o0 = ORDER_MAP[p.orders[0]] || {name:"Hold",kind:"DOMESTIC"}, o1 = ORDER_MAP[p.orders[1]] || {name:"Reserve",kind:"DOMESTIC"};
      const combo = comboFor(p.orders[0], p.orders[1]);
      const tgtStr = (o0.kind === 'STRAIT' || o1.kind === 'STRAIT') ? STRAIT_MAP[p.straitId].title : (next.blocs[p.rivalId]?.code || 'RIVAL');
      const priority = p.orders.includes('blockade') ? 3 : combo ? 2 : 1;
      rivalLedger.push({
        id: b.id, code: b.code, name: b.name, flag: b.flag, priority,
        tag: combo ? combo.name.toUpperCase() : (p.orders.includes('blockade') ? 'BLOCKADE' : p.orders.includes('espionage') ? 'INTEL' : 'MANEUVER'),
        tagCol: p.orders.includes('blockade') ? RED : combo ? TEAL : p.orders.includes('espionage') ? VIOLET : AMBER,
        summary: `${o0.name} + ${o1.name} → ${tgtStr}`
      });
    });
    rivalLedger.sort((a, b) => b.priority - a.priority);

    const blocked = Object.values(next.straits).find(st => st.status === 'blockaded');
    const holdingEntry = Object.entries(next.victory?.holds || {}).find(([, h]) => h.count >= 1);
    const victorySecTitle = next.victory?.winnerId
      ? `Victory Claimed: ${next.blocs[next.victory.winnerId].name}`
      : holdingEntry
        ? `${next.blocs[holdingEntry[0]].name} Holds Victory Track (1/2)`
        : null;
    const victorySecBody = next.victory?.winnerId
      ? next.victory.winReason
      : holdingEntry
        ? `${next.blocs[holdingEntry[0]].name} satisfies ${holdingEntry[1].track} leadership and wins if they hold one more turn.`
        : null;
    next.turnCaptions.push(causalRipples.length > 0 ? causalRipples[0].to.slice(0, 72) : myCombo ? `${me.name} fuses ${myCombo.name} at ${mySt.title}.` : blocked ? `${blocked.title} blockaded; freight reroutes.` : `Lanes settle at Turn ${next.turn}.`);
    next.lastResolution = {
      turn: next.turn, defconPrev: getDefcon(next.prevTension), defconNow: getDefcon(next.tension),
      ultReports, plans:clone(plans), tiers, cascade, aiFeed: aiFeed.slice(0, 6), rivalLedger: rivalLedger.slice(0, 6), ministryBriefs, causalRipples, bluffReport, incidentLog, blackSwanLog,
      economicAftermath: economicAftermath[meId] || [],
      economicAftermathMap: economicAftermath,
      dispatch: {
        leadTitle: causalRipples.length > 0 ? 'Past Decisions Echo Across the Table' : (myCombo ? `${me.name} fuses ${myCombo.name}` : `${me.name} moves on ${mySt.title}`),
        leadBody: causalRipples.length > 0 ? `${causalRipples[0].from} ──▶ ${causalRipples[0].to}` : `${tiers[3].event} Markets price ${mySt.title} at ${mySt.trade} volume.`,
        sec1Title: blackSwanLog ? blackSwanLog.split(' — ')[0] : (blocked ? `${blocked.title} stays sealed` : 'Sea lanes hold under escort'),
        sec1Body: blackSwanLog ? blackSwanLog.split(' — ')[1] : (blocked ? `Insurers triple war-risk premiums through ${blocked.title}.` : 'All major corridors clear cargo, though spot fuel quotes remain volatile.'),
        sec2Title: victorySecTitle || (incidentLog ? 'Cabinet Scandal Rocks Ministry' : (next.turn < 5 ? 'Countdown to Summit I (Turn 5)' : next.turn < 10 ? 'Blocs lobby for Summit II (Turn 10)' : 'Final stretch for first chair')),
        sec2Body: victorySecBody || incidentLog || `Global tension stands at ${next.tension} (DEFCON ${getDefcon(next.tension)}). ${Object.values(next.blocs).sort((a,b) => b.power - a.power)[0].name} leads the table.`
      }
    };
    next.phase = 'RESOLUTION';
    next.hash = computeStateHash(next);
    return next;
  }

  function advanceAfterResolution(state) {
    const next = clone(state);
    const summitTurns = getSummitTurns(next.maxTurns || 15);
    if (summitTurns.includes(next.turn)) { next.phase = 'SUMMIT'; }
    else if (next.turn >= next.maxTurns) { finalizeTurn15Winner(next); next.phase = 'DEBRIEF'; }
    else {
      next.turn++;
      if(next.canals&&next.turn===10&&next.canals.peak>=3&&!next.canals.relief){
        for(const b of Object.values(next.blocs))b.stats.treasury=Math.max(0,b.stats.treasury-3);
      }
      selectCrisis(next);
      next.phase = 'CABLE';
    }
    next.hash = computeStateHash(next);
    return next;
  }

  function computeSummitStances(state) {
    const stances = {};
    const summits = getSummitTurns(state.maxTurns || 15);
    const summitIdx = summits.indexOf(state.turn);
    Object.values(state.blocs).forEach(b => {
      if ((state.humanIds||[state.humanId]).includes(b.id)){stances[b.id]='OPEN';return;}
      const previous=state.lastPlans?.[b.id]?.orders||[];
      const taxVote=4-(previous.includes('proxy')||previous.includes('espionage')?8:0)+(b.personality==='DIPLOMAT'?3:0)-(b.personality==='HAWK'?3:0);
      const passageVote=3+(state.straits[b.homeId].status==='blockaded'?7:0)-(previous.includes('blockade')?10:0)-(b.id==='GEB'?6:0);
      const utility=summitIdx===0?taxVote:summitIdx===1?passageVote:(b.personality==='DIPLOMAT'||b.personality==='MERCHANT'?4:-2);
      stances[b.id]=utility>1?'AYE':utility< -1?'NAY':'OPEN';
    });
    return stances;
  }

  function confirmSummitVote(state, humanVote) {
    const next = clone(state), def = getSummitDef(next.turn, next.maxTurns || 15), stances = computeSummitStances(next);
    let aye = 0, nay = 0;
    Object.values(next.blocs).forEach(b => {
      const w=summitWeight(next,b.id);
      const v = typeof humanVote==='object' && humanVote[b.id] ? humanVote[b.id] : b.id === next.humanId && typeof humanVote==='string' ? humanVote : stances[b.id] || 'OPEN';
      if (v === 'AYE') aye += w; else if (v === 'NAY') nay += w;
    });
    if(next.canals&&next.turn===5)next.canals.relief=aye>nay;
    if (aye > nay && !next.charters.includes(def.charterId)) {
      next.charters.push(def.charterId);
      if (def.charterId === 'STRATEGIC_RESERVES') {
        next.tension = clamp(next.tension - 4, 10, 100);
        for (const id of Object.keys(next.blocs)) {
          if (next.supplyChains?.[id]?.stockpiles) {
            next.supplyChains[id].stockpiles.energy = clamp(next.supplyChains[id].stockpiles.energy + 10, 0, 100);
            next.supplyChains[id].stockpiles.grain = clamp(next.supplyChains[id].stockpiles.grain + 10, 0, 100);
          }
        }
      } else if (def.charterId === 'INFRASTRUCTURE_ACCORD') {
        for (const gp of Object.values(next.geoProjects || {})) {
          if (!gp.ownerId) {
            for (const id of Object.keys(gp.progressByBloc || {})) {
              gp.progressByBloc[id] = (gp.progressByBloc[id] || 0) + 3;
            }
          }
        }
      }
      recordChronicle(next, {
        category: 'SUMMIT',
        title: `Summit ${def.num} enacted ${def.title}`,
        detail: `Passed ${aye} AYE to ${nay} NAY. ${def.passText}`,
        tone: 'positive'
      });
    }
    addCausalNode(next, 'SUMMIT_VOTE', null, `T${next.turn}: ${typeof humanVote==='object'?Object.entries(humanVote).sort().map(([id,v])=>id+' '+v).join(', '):'Voted '+humanVote} on ${def.title}`);
    next.summitResult = { title: def.title, passed: aye > nay, aye, nay };
    if(next.simulation===2)(next.publicVotes??=[]).push({turn:next.turn,...next.summitResult});
    next.turn++;
    selectCrisis(next);
    next.phase = 'CABLE';
    next.hash = computeStateHash(next);
    return next;
  }

  function createMatch(seed, players, difficulty='Standard', mode='RELAY', options = {}) {
    const roster=[...players].sort((a,b)=>a.nationId.localeCompare(b.nationId));
    if(roster.length<1||roster.length>4||new Set(roster.map(p=>p.nationId)).size!==roster.length||roster.some(p=>!BLOC_MAP[p.nationId]))throw new Error('Invalid roster');
    const s=createInitialState(seed,roster[0].nationId,difficulty,mode,roster[0].cabinet,{...options,seats:roster.map(p=>p.nationId)});
    s.humanIds=roster.map(p=>p.nationId);s.cabinets={};s.playerMeta={};
    for(const p of roster) {
      const b=s.blocs[p.nationId];b.isHuman=true;
      s.cabinets[p.nationId]=clone(p.cabinet||s.cabinet);
      s.playerMeta[p.nationId]={compromised:[],redPhoneCd:0,crackedRivals:[]};
      if(p.nationId!==s.humanId)for(const cid of Object.values(s.cabinets[p.nationId])) {
        const m=MINISTER_MAP[cid];if(m?.bonus)for(const [k,v]of Object.entries(m.bonus))b.stats[k]=clamp(b.stats[k]+v,5,140);
      }
      b.power=computePower(b);s.powerHistory[b.id]=[b.power];
    }
    evaluateVictoryTracks(s, false);
    prepareTurnAIPlans(s);s.hash=computeStateHash(s);return s;
  }
  function beginMatchTurn(state) {
    let s=clone(state);
    if(s.phase==='RESOLUTION')s=advanceAfterResolution(s);
    if(s.phase!=='CABLE')throw new Error('Turn is not accepting orders');
    if(s.turn>1 && s.aiPreparedTurn!==s.turn)prepareTurnAIPlans(s);
    s.aiPreparedTurn=s.turn;s.hash=computeStateHash(s);return s;
  }
  function previewCable(state,nationId,choice) {
    const s=viewFor(beginMatchTurn(state),nationId);
    // Every chair consumes one roll in canonical nation order. Preview
    // only this chair's roll without inspecting any other player's plan.
    if(s.simulation===2)for(let i=0;i<s.humanIds.indexOf(nationId);i++)s.rng=nextUint32(s.rng).nextRng;
    return applyCableChoice(s,choice,false);
  }
  function pickAICrisis(state,id) {
    const b=state.blocs[id],crisis=CRISIS_DECK.find(c=>c.id===state.activeCrisisId)||CRISIS_DECK[0];
    return [...crisis.options].sort((a,c)=>{
      const value=o=>{const d=o.d;return (d.treasury||0)*(b.stats.treasury<AI_CONFIG.reserveTreasury?3:1)+(d.stability||0)*(b.stats.stability<AI_CONFIG.lowStabilityThreshold?4:1)+(d.influence||0)*2+(d.military||0)+(d.cred||0)-(d.tension||0)*(state.tension>70?2:.2);};
      return value(c)-value(a);
    })[0].key;
  }
  function resolveMatch(state,submissions) {
    let s=beginMatchTurn(state);const primary=s.humanId,plans={};
    for(const id of s.humanIds) {
      const sub=submissions[id]||{...pickAIOrders(s,id),crisisChoice:pickAICrisis(s,id),ult:false,stake:5,intent:'HONOUR',redPhone:null,purge:s.playerMeta[id].compromised.length>0&&s.blocs[id].stats.treasury>=10};
      validatePlan(sub,id);
      s.humanId=id;s.cabinet=s.cabinets[id];Object.assign(s,s.playerMeta[id]);s.phase='CABLE';
      s=applyCableChoice(s,sub.crisisChoice,false);
      if(s.simulation===2)s.playerMeta[id].lastCableTwist=s.lastCableTwist;
      if(sub.purge&&s.compromised.length){s=purgeCompromisedMinister(s,s.compromised[0]);s.playerMeta[id].compromised=s.compromised;}
      plans[id]={...sub,orders:[...sub.orders]};
    }
    s.humanId=primary;s.cabinet=s.cabinets[primary];Object.assign(s,s.playerMeta[primary]);
    for(const id of s.humanIds)if(!plans[id])plans[id]=pickAIOrders(s,id);
    s=resolveTurn(s,plans[primary],plans);s.hash=computeStateHash(s);return s;
  }
  function validatePlan(p,nationId) {
    if(!p||(p.purge!==undefined&&typeof p.purge!=='boolean')||!['A','B','C'].includes(p.crisisChoice)||!Array.isArray(p.orders)||p.orders.length>2||new Set(p.orders).size!==p.orders.length||p.orders.some(o=>!ORDER_MAP[o])||!STRAIT_MAP[p.straitId]||!BLOC_MAP[p.rivalId]||p.rivalId===nationId||![5,10,15].includes(p.stake)||!['HONOUR','BLUFF'].includes(p.intent)||typeof p.ult!=='boolean'||(p.redPhone!=null&&!['treasury','defense','intel','foreign'].includes(p.redPhone)))throw new Error('Invalid turn orders');
    if (p.contract !== undefined && p.contract !== null) {
      const c = p.contract;
      if (!c || typeof c !== 'object' || !PORT_MAP[c.originId] || !PORT_MAP[c.destId] || c.originId === c.destId || !CARGO_MAP[c.cargoId] || ![2, 3, 4].includes(c.duration) || !COVERAGE_MAP[c.coverage]) {
        throw new Error('Invalid shipping contract');
      }
    }
    if (p.portProject !== undefined && p.portProject !== null && !PORT_UPGRADE_MAP[p.portProject]) {
      throw new Error('Invalid port upgrade project');
    }
    if (p.treatyProposal !== undefined && p.treatyProposal !== null) {
      const tp = p.treatyProposal;
      const def = tp && TREATY_TYPE_MAP[tp.type];
      if(tp.straitId&&(!STRAIT_MAP[tp.straitId]||tp.type!=='PASSAGE'||![1,2,3].includes(tp.duration)))throw new Error('Invalid passage terms');
      if (!def || !BLOC_MAP[tp.partnerId] || tp.partnerId === nationId || !def.allowedComp.includes(tp.compensation)) {
        throw new Error('Invalid treaty proposal');
      }
      if (tp.type === 'VOTE_COMMITMENT' && tp.stance != null && !['AYE', 'NAY'].includes(tp.stance)) {
        throw new Error('Invalid vote commitment stance');
      }
    }
    if (p.treatyResponses !== undefined && p.treatyResponses !== null) {
      if (typeof p.treatyResponses !== 'object' || Array.isArray(p.treatyResponses)) throw new Error('Invalid treaty responses');
      const entries = Object.entries(p.treatyResponses);
      if (entries.length > 8 || entries.some(([k, v]) => !/^OF\d{1,6}$/.test(k) || !['ACCEPT', 'DECLINE','COUNTER_3','COUNTER_5','TERM_1','TERM_2','TERM_3'].includes(v))) {
        throw new Error('Invalid treaty responses');
      }
    }
    if (p.doctrinePick !== undefined && p.doctrinePick !== null) {
      const dp = p.doctrinePick;
      if (!dp || !DOCTRINE_MAP[dp.doctrineId] || (dp.branchId != null && DOCTRINE_BRANCH_MAP[dp.branchId]?.doctrineId !== dp.doctrineId)) {
        throw new Error('Invalid doctrine selection');
      }
    }
    if (p.congressProposal !== undefined && p.congressProposal !== null) {
      const cp = p.congressProposal;
      if (!cp || !CONGRESS_RESOLUTION_MAP[cp.type]) throw new Error('Invalid Congress motion');
      if (cp.type === 'EMBARGO' && (!BLOC_MAP[cp.targetId] || cp.targetId === nationId)) throw new Error('Invalid embargo target');
      if (cp.type === 'DEMILITARIZED_LANE' && !STRAIT_MAP[cp.targetId]) throw new Error('Invalid demilitarized lane target');
      if (cp.type === 'REPEAL' && (typeof cp.targetId !== 'string' || !/^CR\d{1,6}$/.test(cp.targetId))) throw new Error('Invalid repeal target');
    }
    if (p.congressVote !== undefined && p.congressVote !== null && !['AYE', 'NAY', 'ABSTAIN'].includes(p.congressVote)) {
      throw new Error('Invalid Congress vote');
    }
    if (p.authorityAction !== undefined && p.authorityAction !== null) {
      const aa = p.authorityAction;
      if (!aa || !INDEPENDENT_PORT_MAP[aa.authId] || aa.kind !== 'PATRONAGE') throw new Error('Invalid authority action');
    }
    if (p.megaprojectAction !== undefined && p.megaprojectAction !== null) {
      const ma = p.megaprojectAction;
      if (!ma || !['PROPOSE', 'CONTRIBUTE'].includes(ma.kind)) throw new Error('Invalid megaproject action');
      if (ma.kind === 'PROPOSE' && !MEGAPROJECT_MAP[ma.projectId]) throw new Error('Invalid megaproject ID');
      if (ma.kind === 'CONTRIBUTE' && ![3, 6].includes(ma.amount)) throw new Error('Invalid megaproject contribution');
    }
    if (p.specialistAction !== undefined && p.specialistAction !== null) {
      const sa = p.specialistAction;
      if (!sa || !['RECRUIT', 'INTERVENE'].includes(sa.kind)) throw new Error('Invalid specialist action');
      if (sa.kind === 'RECRUIT' && !SPECIALIST_MAP[sa.specialistId]) throw new Error('Invalid specialist career');
    }
    if (p.researchAction !== undefined && p.researchAction !== null) {
      if (!p.researchAction || !TECH_MAP[p.researchAction.techId]) throw new Error('Invalid research target');
    }
    if (p.supplyAction !== undefined && p.supplyAction !== null) {
      const sa = p.supplyAction;
      if (!sa || !['STOCKPILE', 'RELEASE_RESERVE'].includes(sa.kind) || !COMMODITY_MAP[sa.commodity]) throw new Error('Invalid supply action');
    }
    if (p.taskforceAction !== undefined && p.taskforceAction !== null) {
      const tf = p.taskforceAction;
      if (!tf || ![0, 1].includes(tf.tfIndex) || !STRAIT_MAP[tf.straitId] || !TASKFORCE_MISSION_MAP[tf.mission]) throw new Error('Invalid taskforce action');
    }
    if (p.worldShockAction !== undefined && p.worldShockAction !== null) {
      if (!p.worldShockAction || typeof p.worldShockAction.shockId !== 'string' || !/^WS\d{1,6}$/.test(p.worldShockAction.shockId)) throw new Error('Invalid world shock intervention');
    }
    if (p.geoProjectAction !== undefined && p.geoProjectAction !== null) {
      const gp = p.geoProjectAction;
      if (!gp || !GEO_PROJECT_MAP[gp.projectId] || ![4, 7].includes(gp.amount)) throw new Error('Invalid geography project contribution');
    }
    if (p.legacyAction !== undefined && p.legacyAction !== null) {
      const la = p.legacyAction;
      if (!la || typeof la.legacyId !== 'string' || !/^LG\d{1,6}$/.test(la.legacyId) || !['SALVAGE', 'PRESERVE', 'PUBLISH'].includes(la.choice)) throw new Error('Invalid maritime legacy choice');
    }
    if (p.covertAction !== undefined && p.covertAction !== null) {
      const ca = p.covertAction;
      if (!ca || !COVERT_OP_MAP[ca.opType]) throw new Error('Invalid covert operation');
      if (ca.opType !== 'COUNTERINTEL' && (!BLOC_MAP[ca.targetId] || ca.targetId === nationId)) throw new Error('Invalid covert target');
    }
    return p;
  }
  function resolveMatchVote(state,submissions) {
    const summits = getSummitTurns(state.maxTurns || 15);
    if(!summits.includes(state.turn)||state.phase!=='RESOLUTION')throw new Error('No summit is due');
    return confirmSummitVote(state,Object.fromEntries(Object.entries(submissions).map(([id,s])=>[id,s.vote])));
  }
  function viewFor(state,nationId) {
    if(!state.humanIds?.includes(nationId))throw new Error('Not a player in this match');
    const s=clone(state);s.humanId=nationId;s.cabinet=s.cabinets[nationId];Object.assign(s,s.playerMeta[nationId]);
    s.covertOps = filterCovertForViewer(s, nationId);
    if(s.lastResolution) {
      const r=s.lastResolution,p=r.plans[nationId],b=s.blocs[nationId];
      r.ministryBriefs=r.ministryBriefs.filter(m=>m.blocId===nationId);
      r.bluffReport=r.ultReports[nationId];
      r.economicAftermath=r.economicAftermathMap?.[nationId]||[];
      r.rivalLedger=Object.entries(r.plans).filter(([id])=>id!==nationId).map(([id,p])=>({id,code:s.blocs[id].code,name:s.blocs[id].name,flag:s.blocs[id].flag,priority:1,tag:'ORDERS',tagCol:TEAL,summary:p.orders.map(o=>ORDER_MAP[o].name).join(' + ')})).slice(0,6);
      r.dispatch.leadTitle=b.name+' completes its turn';r.dispatch.leadBody=p? p.orders.map(o=>ORDER_MAP[o].name).join(' + ')+'. Global tension: '+s.tension : 'Orders resolved.';
    }
    return s;
  }

  function runSelfTests() {
    const cab=Object.fromEntries(MINISTRIES_DEF.map(m=>[m.id,m.chars[0].id]));
    let a = applyCableChoice(createInitialState(20261208, 'PRC', 'Standard', 'SOLO', cab), 'A');
    let b = applyCableChoice(createInitialState(20261208, 'PRC', 'Standard', 'SOLO', cab), 'A');
    const p = { orders: ['sanction', 'escort'], straitId: 'malacca', rivalId: 'EAR', ult: true, stake: 10, intent: 'BLUFF' };
    a = resolveTurn(a, p); b = resolveTurn(b, p);

    // Verify theater-matched Turn 1 crisis for Malacca Nusantara (homeId = malacca)
    const t1Crisis = CRISIS_DECK.find(c => c.id === createInitialState(20261208, 'PRC', 'Standard', 'SOLO', cab).activeCrisisId);
    const theaterMatch = t1Crisis && t1Crisis.straitId === 'malacca';

    let sim = createInitialState(20261208, 'PRC', 'Hardcore', 'SOLO', cab);
    const seenCrises = new Set();
    for (let t = 0; t < 15; t++) {
      seenCrises.add(sim.activeCrisisId);
      sim = advanceAfterResolution(resolveTurn(applyCableChoice(sim, t < 3 ? 'A' : 'B'), { orders: t < 2 ? ['sanction', 'escort'] : ['pact', 'escort'], straitId: 'malacca', rivalId: 'EAR', ult: false, stake: 5, intent: 'HONOUR' }));
      if (sim.phase === 'SUMMIT') sim = confirmSummitVote(sim, 'AYE');
    }
    const statsOk = Object.values(sim.blocs).every(bl => Object.values(bl.stats).every(v => Number.isInteger(v) && !Number.isNaN(v)));
    const winner = Object.values(sim.blocs).sort((x, y) => y.power - x.power)[0];
    return {
      detPass: a.hash === b.hash, simPass: sim.phase === 'DEBRIEF' && statsOk,
      theaterMatch, uniqueCrises: seenCrises.size,
      ministryReports: a.lastResolution.ministryBriefs.length,
      causalNodes: sim.decisionGraph.length,
      triggeredRipples: sim.consequenceHistory.length,
      winner: winner.name, finalHash: sim.hash
    };
  }

  return {
    matchesConditions, cabinetModifiers, summitWeight, orderCost, computeStateHash, pickAIOrders,
    validatePlan, createMatch, beginMatchTurn, previewCable, resolveMatch, resolveMatchVote, viewFor,
    createInitialState, applyCableChoice, purgeCompromisedMinister, resolveTurn, advanceAfterResolution,
    computeSummitStances, confirmSummitVote, getDefcon, comboFor, getRivalIntel, runSelfTests,
    previewContract, assessTreatyOffer, getConcentration, portUpgradeCost, portUpgradeUpkeep,
    contractCoverageCost, maxContractsFor, activeTreatiesFor, evaluateVictoryTracks, compareTieBreak,
    computeDelegates, computeResilience, computeSoftPowerSway, assessCongressMotion, assessVoteCommitment,
    specialistRank, isBlocEmbargoed, isLaneDemilitarized, activeResolutionOf,
    hasTech, hasGeoProject, geoProjectOwner, straitDistance, filterCovertForViewer, spawnLegacySite
  };
})();


export { Engine };
