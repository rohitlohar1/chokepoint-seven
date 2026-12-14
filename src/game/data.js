import DEFAULT_RULES from '../../public/chokepoint-data.json' with { type: 'json' };
// =========================================================================
// 1. CACHED MAP BLOB + DATA (12 BLOCS, 4 MINISTRIES x 5 MINISTERS, 16 CRISES)
// =========================================================================
const MAP_SVG_URI = new URL('../assets/world-map.svg',import.meta.url).href;

const TEAL = '#2FD6B5', BLUE = '#5B8CFF', AMBER = '#FFB627', RED = '#FF5436', VIOLET = '#B58CFF', BONE = '#F2EFE6';

// theater: 'INDO_PAC' | 'MID_MED' | 'ATL_AM' (drives theater-weighted opening crisis deck!)
const MANDATES_DEF = {
  ESCORT_SPECIALIST: {
    archetype: 'ESCORT_SPECIALIST',
    title: 'Escort Specialist',
    advantage: 'Escorted shipping contracts cost −1 Treasury/turn and Naval Repair Yards cost −2 Treasury to build.',
    drawback: 'Container Terminals incur +1 Treasury/turn extra upkeep.'
  },
  INSURANCE_HUB: {
    archetype: 'INSURANCE_HUB',
    title: 'Insurance Hub',
    advantage: 'Insured contracts cost −1 Treasury/turn and earn +1 Treasury/turn underwriting margin.',
    drawback: 'Lose 2 Credibility whenever an unescorted global strait is blockaded.'
  },
  MARITIME_SENTINEL: {
    archetype: 'MARITIME_SENTINEL',
    title: 'Maritime Sentinel',
    advantage: 'High-Tech contracts pay +1 Treasury/turn and reduce enemy covert damage by 1.',
    drawback: 'Uninsured contracts crossing contested lanes lose 1 extra Treasury/turn.'
  },
  RESOURCE_EXPORTER: {
    archetype: 'RESOURCE_EXPORTER',
    title: 'Resource Exporter',
    advantage: 'Crude/LNG and Grain contracts pay +1 Treasury/turn.',
    drawback: 'Concentration shocks cost 2 extra Treasury when exposed lanes close.'
  },
  MERCHANT_SYNDICATE: {
    archetype: 'MERCHANT_SYNDICATE',
    title: 'Merchant Syndicate',
    advantage: 'Treaty proposals gain +10 diplomatic goodwill and 3–4T contracts grant +1 Influence on completion.',
    drawback: 'Blockade orders cost +2 extra Treasury.'
  },
  CANAL_OPERATOR: {
    archetype: 'CANAL_OPERATOR',
    title: 'Canal Operator',
    advantage: 'Earn up to +2 Treasury/turn transit fees whenever active foreign contracts cross your home strait.',
    drawback: 'Home strait blockades inflict 2 extra Stability loss.'
  }
};

const STRAIT_TO_PORT = { natl: 'ROT', panama: 'BAL', suez: 'PSA', hormuz: 'FUJ', malacca: 'SIN', taiwan: 'KAO' };

const BLOCS_DEF = [
  { id: 'NAU', code: 'AMC', name: 'Americas Compact',      home: 'N. ATLANTIC', homeId: 'natl',    homePortId: 'ROT', mandate: MANDATES_DEF.ESCORT_SPECIALIST,  theater: 'ATL_AM',   capXY: [275, 195], passive: 'Deep Water',      text: 'Your escorts also shield the neighbouring strait.', radar: [8,9,7,7,6,9], flag: 'linear-gradient(90deg,#5B8CFF 50%,#F2EFE6 50%)', stats: { treasury: 44, military: 32, stability: 68, influence: 23, intel: 16, cred: 74 }, personality: 'HAWK' },
  { id: 'EUF', code: 'EMU', name: 'Euro-Med Union',        home: 'SUEZ',        homeId: 'suez',    homePortId: 'PSA', mandate: MANDATES_DEF.INSURANCE_HUB,      theater: 'MID_MED',  capXY: [575, 165], passive: 'Standard Setter', text: 'Every trade pact pays you 1 extra Treasury.',       radar: [9,5,6,8,7,5], flag: 'linear-gradient(#5B8CFF 33%,#FFB627 33% 66%,#5B8CFF 66%)', stats: { treasury: 46, military: 20, stability: 66, influence: 22, intel: 14, cred: 78 }, personality: 'DIPLOMAT' },
  { id: 'ERF', code: 'EUR', name: 'Eurasian Directorate',  home: 'N. ATLANTIC', homeId: 'natl',    homePortId: 'ROT', mandate: MANDATES_DEF.MARITIME_SENTINEL,  theater: 'ATL_AM',   capXY: [715, 130], passive: 'Cold Reach',      text: 'Blockading the North Atlantic costs no Stability.', radar: [5,9,8,6,5,6], flag: 'linear-gradient(160deg,#F2EFE6 50%,#FF5436 50%)', stats: { treasury: 32, military: 31, stability: 58, influence: 16, intel: 18, cred: 62 }, personality: 'HAWK' },
  { id: 'GEB', code: 'AGC', name: 'Arabian Gulf Council',  home: 'HORMUZ',      homeId: 'hormuz',  homePortId: 'FUJ', mandate: MANDATES_DEF.RESOURCE_EXPORTER,  theater: 'MID_MED',  capXY: [708, 275], passive: 'Spigot',          text: 'When Hormuz is disrupted, your Treasury rises.',    radar: [9,5,6,6,6,5], flag: 'conic-gradient(#FFB627 25%,#4A5578 0 50%,#FFB627 0 75%,#4A5578 0)', stats: { treasury: 48, military: 22, stability: 62, influence: 18, intel: 13, cred: 66 }, personality: 'MERCHANT' },
  { id: 'EAR', code: 'EPM', name: 'East Pacific Mandate',  home: 'TAIWAN',      homeId: 'taiwan',  homePortId: 'KAO', mandate: MANDATES_DEF.ESCORT_SPECIALIST,  theater: 'INDO_PAC', capXY: [935, 225], passive: 'Shipyard',        text: 'Mobilize yields 1 extra Military.',                 radar: [8,9,7,6,6,7], flag: 'radial-gradient(circle,#F2EFE6 20px,#FF5436 21px)', stats: { treasury: 44, military: 33, stability: 63, influence: 24, intel: 16, cred: 68 }, personality: 'HAWK' },
  { id: 'SAU', code: 'BDL', name: 'Bharat–Deccan League',  home: 'MALACCA',     homeId: 'malacca', homePortId: 'SIN', mandate: MANDATES_DEF.MERCHANT_SYNDICATE, theater: 'INDO_PAC', capXY: [805, 285], passive: 'Non-Aligned',     text: 'Sanctions against you are halved.',                 radar: [7,7,6,7,6,6], flag: 'linear-gradient(#FFB627 50%,#2FD6B5 50%)', stats: { treasury: 39, military: 26, stability: 64, influence: 17, intel: 14, cred: 72 }, personality: 'DIPLOMAT' },
  { id: 'PRC', code: 'NUS', name: 'Malacca Nusantara',     home: 'MALACCA',     homeId: 'malacca', homePortId: 'SIN', mandate: MANDATES_DEF.INSURANCE_HUB,      theater: 'INDO_PAC', capXY: [910, 380], passive: 'Toll Keeper',     text: '+2 Treasury every turn Malacca stays open.',        radar: [8,4,5,6,7,5], flag: 'linear-gradient(90deg,#2FD6B5 25%,#070A12 25% 50%,#2FD6B5 50% 75%,#070A12 75%)', stats: { treasury: 38, military: 21, stability: 64, influence: 17, intel: 12, cred: 70 }, personality: 'MERCHANT' },
  { id: 'LVM', code: 'BLA', name: 'Bosphorus–Levant Axis', home: 'SUEZ',        homeId: 'suez',    homePortId: 'PSA', mandate: MANDATES_DEF.CANAL_OPERATOR,     theater: 'MID_MED',  capXY: [650, 215], passive: 'Gatekeeper',      text: 'One free reveal of traffic through Suez.',          radar: [5,7,8,6,5,6], flag: 'radial-gradient(circle,#FF5436 12px,#F2EFE6 13px 26px,#5B8CFF 27px)', stats: { treasury: 33, military: 25, stability: 59, influence: 13, intel: 17, cred: 64 }, personality: 'OPPORTUNIST' },
  { id: 'SAP', code: 'MAP', name: 'Mercosur–Andes Pact',   home: 'PANAMA',      homeId: 'panama',  homePortId: 'BAL', mandate: MANDATES_DEF.RESOURCE_EXPORTER,  theater: 'ATL_AM',   capXY: [375, 435], passive: 'Breadbasket',     text: 'Stability never falls more than 2 in a turn.',      radar: [6,4,4,5,9,4], flag: 'linear-gradient(60deg,#5B8CFF 33%,#F2EFE6 33% 66%,#FF5436 66%)', stats: { treasury: 35, military: 17, stability: 76, influence: 11, intel: 10, cred: 74 }, personality: 'MERCHANT' },
  { id: 'ACB', code: 'PAA', name: 'Pan-African Assembly',  home: 'SUEZ',        homeId: 'suez',    homePortId: 'PSA', mandate: MANDATES_DEF.MERCHANT_SYNDICATE, theater: 'MID_MED',  capXY: [635, 365], passive: 'Bloc Vote',       text: '+1 summit vote for every 2 Influence.',             radar: [5,4,5,9,6,5], flag: 'conic-gradient(from 45deg,#2FD6B5 25%,#FFB627 0 50%,#FF5436 0 75%,#B58CFF 0)', stats: { treasury: 31, military: 16, stability: 62, influence: 19, intel: 12, cred: 72 }, personality: 'DIPLOMAT' },
  { id: 'NAC', code: 'NMA', name: 'Nile–Maghreb Accord',   home: 'SUEZ',        homeId: 'suez',    homePortId: 'PSA', mandate: MANDATES_DEF.CANAL_OPERATOR,     theater: 'MID_MED',  capXY: [590, 265], passive: 'Canal Rights',    text: '+2 Influence while Suez stays open.',               radar: [6,5,5,7,6,4], flag: 'linear-gradient(90deg,#B58CFF 33%,#F2EFE6 33% 66%,#B58CFF 66%)', stats: { treasury: 34, military: 19, stability: 60, influence: 12, intel: 11, cred: 66 }, personality: 'OPPORTUNIST' },
  { id: 'IPC', code: 'ACA', name: 'Aukus–Coral Alliance',  home: 'TAIWAN',      homeId: 'taiwan',  homePortId: 'KAO', mandate: MANDATES_DEF.MARITIME_SENTINEL,  theater: 'INDO_PAC', capXY: [1015, 455], passive: 'Listening Posts', text: 'Your espionage cannot be traced.',                  radar: [4,5,9,5,7,6], flag: 'linear-gradient(135deg,#FF8A70 30%,#2FD6B5 30% 70%,#FF8A70 70%)', stats: { treasury: 30, military: 20, stability: 68, influence: 8, intel: 22, cred: 74 }, personality: 'DIPLOMAT' }
];
const BLOC_MAP = Object.fromEntries(BLOCS_DEF.map(b => [b.id, b]));

let MINISTRIES_DEF = structuredClone(DEFAULT_RULES.ministries);
let MINISTER_MAP = {};
const STRAITS_DEF = [
  { id: 'hormuz',  title: 'Hormuz',         name: 'HORMUZ',      theater: 'MID_MED',  x: '62.89%', y: '48.91%', svgXY: [755, 283], baseTrade: 18, shift: 'translate(-20%,16px)', cropLeft: -630, cropTop: -175, neighbor: 'suez',    path: 'M733,277C733,277,749,280,755,283C760,287,762,291,767,296C773,303,782,312,790,321C799,331,811,349,820,355C826,358,837,358,837,358' },
  { id: 'malacca', title: 'Malacca',        name: 'MALACCA',     theater: 'INDO_PAC', x: '75.28%', y: '63.22%', svgXY: [903, 365], baseTrade: 24, shift: 'translate(-50%,18px)', cropLeft: -778, cropTop: -255, neighbor: 'taiwan',  path: 'M837,358C837,358,871,352,883,355C892,357,897,363,903,365C908,367,912,371,917,370C923,368,928,354,933,345C940,334,953,310,953,310' },
  { id: 'suez',    title: 'Suez',           name: 'SUEZ',        theater: 'MID_MED',  x: '56.22%', y: '46.42%', svgXY: [675, 268], baseTrade: 16, shift: 'translate(-70%,-36px)', cropLeft: -550, cropTop: -162, neighbor: 'hormuz', path: 'M820,355C820,355,770,333,750,331C736,329,723,339,713,334C704,330,699,317,693,307C686,295,684,278,675,268C665,259,648,255,633,250C618,245,599,238,583,238C570,238,555,250,547,246C538,242,532,222,533,211C535,201,553,182,553,182' },
  { id: 'panama',  title: 'Panama',         name: 'PANAMA',      theater: 'ATL_AM',   x: '25.08%', y: '59.63%', svgXY: [301, 345], baseTrade: 11, shift: 'translate(-50%,18px)', cropLeft: -176, cropTop: -235, neighbor: 'natl',    path: 'M327,238C327,238,325,281,320,300C316,316,311,337,301,345C292,351,281,351,267,348C242,344,203,312,167,300C126,285,33,270,33,270' },
  { id: 'taiwan',  title: 'Taiwan',         name: 'TAIWAN',      theater: 'INDO_PAC', x: '80.50%', y: '50.38%', svgXY: [966, 292], baseTrade: 19, shift: 'translate(-20%,-36px)', cropLeft: -840, cropTop: -182, neighbor: 'malacca', path: 'M953,310C953,310,962,298,966,292C971,286,973,279,980,274C989,267,1003,263,1017,258C1032,253,1047,250,1067,246C1093,240,1160,229,1160,229' },
  { id: 'natl',    title: 'North Atlantic', name: 'N. ATLANTIC', theater: 'ATL_AM',   x: '38.33%', y: '25.68%', svgXY: [460, 148], baseTrade: 20, shift: 'translate(-50%,-36px)', cropLeft: -335, cropTop: -40,  neighbor: 'panama',  path: 'M553,182C553,182,523,163,507,160C491,158,476,160,460,166C439,173,416,194,393,206C371,218,327,238,327,238' }
];
const STRAIT_MAP = Object.fromEntries(STRAITS_DEF.map(s => [s.id, s]));

const STATE_STYLE = {
  open:      { color: TEAL,  dash: '2 12',  anim: 'flow 1.4s linear infinite', cell: ['#17453F', ''] },
  escorted:  { color: BLUE,  dash: '12 16', anim: 'flow 1.6s linear infinite', cell: ['#5B8CFF', '●'] },
  contested: { color: AMBER, dash: '2 12',  anim: 'flow 3.8s linear infinite', cell: ['#FFB627', '◇'] },
  blockaded: { color: RED,   dash: '5 9',   anim: 'none',                      cell: ['#FF5436', '■'] }
};

const ORDERS_DEF = [
  { id: 'invest',    name: 'Invest',       color: TEAL,   cost: 4, effect: 'Grow Treasury and Stability at home.', kind: 'DOMESTIC', icon: 'M4 20V12M10 20V8M16 20V4M2 20h20' },
  { id: 'pact',      name: 'Trade Pact',   color: TEAL,   cost: 2, effect: 'Shared income with one capital.',      kind: 'RIVAL',    icon: 'M9 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M15 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10' },
  { id: 'escort',    name: 'Escort',       color: BLUE,   cost: 5, effect: 'Keep a strait open.',                  kind: 'STRAIT',   icon: 'M3 15h18l-3 5H6zM12 15V3l7 9h-7' },
  { id: 'sanction',  name: 'Sanction',     color: AMBER,  cost: 3, effect: 'Cut a rival’s income.',                kind: 'RIVAL',    icon: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M6 6l12 12' },
  { id: 'mobilize',  name: 'Mobilize',     color: RED,    cost: 6, effect: 'Raise Military. Raises tension.',      kind: 'DOMESTIC', icon: 'M12 3l8 4v5c0 5-3.5 8-8 9c-4.5-1-8-4-8-9V7zM8 14l4-4l4 4' },
  { id: 'blockade',  name: 'Blockade',     color: RED,    cost: 7, effect: 'Choke trade through a strait.',        kind: 'STRAIT',   icon: 'M3 7h18v7H3zM7 7l4 7M13 7l4 7M6 14v6M18 14v6' },
  { id: 'proxy',     name: 'Covert Proxy', color: VIOLET, cost: 5, effect: 'Erode a rival’s Stability unseen.',    kind: 'RIVAL',    icon: 'M3 8c6-3 12-3 18 0l-2 8c-3 2-5-2-7-2s-4 4-7 2zM7 11h2M15 11h2' },
  { id: 'espionage', name: 'Espionage',    color: VIOLET, cost: 3, effect: 'Crack rival sealed orders.',           kind: 'RIVAL',    icon: 'M2 12s4-7 10-7s10 7 10 7s-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6' }
];
const ORDER_MAP = Object.fromEntries(ORDERS_DEF.map(o => [o.id, o]));

const COMBOS_DEF = [
  { a: 'invest',   b: 'pact',      name: 'Prosperity Engine', text: 'Pact income compounds with home investment (+5 Treasury, +3 Stability).' },
  { a: 'proxy',    b: 'espionage', name: 'Shadow Coup',       text: 'The proxy strikes where intelligence says it hurts (−6 rival Stability).' },
  { a: 'mobilize', b: 'blockade',  name: 'Iron Cordon',       text: 'Your blockade holds against one escort (+3 Military).' },
  { a: 'escort',   b: 'pact',      name: 'Safe Conduct',      text: 'Escorted lanes pay both partners a bonus (+4 Treasury, +3 Influence).' },
  { a: 'sanction', b: 'blockade',  name: 'Total Siege',       text: 'Sanctioned rivals lose double trade (−6 rival Treasury).' },
  { a: 'invest',   b: 'mobilize',  name: 'Fortress State',    text: 'Rearm without losing Stability (+4 Stability, +2 Military).' }
];

const DEFCON_META = {
  4: { color: BLUE, mood: 'CALM', label: 'DEFCON 4' },
  3: { color: AMBER, mood: 'ALERT', label: 'DEFCON 3' },
  2: { color: '#FF8A3D', mood: 'CRISIS', label: 'DEFCON 2' },
  1: { color: RED, mood: 'BRINK', label: 'DEFCON 1' }
};

// 16 UNIQUE THEATER-TAGGED CRISES (TAILORED TO INITIAL BLOC THEATER + ZERO REPEATS!)
let CRISIS_DECK = [], BLACK_SWANS = [], AI_CONFIG = {}, CABLE_TWISTS = [], CAUSAL_RULES = {}, SYNERGIES = [];

// Validate the complete rules snapshot before mutating any live bindings.
const SIM_VERSION = '14.0.0';
const AI_SETTING_KEYS=['wildGambitChancePct','grudgeRetaliationThreshold','hardcorePowerGap','homeReliefChancePct','lowStabilityThreshold','blackSwanChancePct','gambits','decisionNoiseStandard','decisionNoiseHardcore','decisionNoiseChaos','forecastWeight','alliancePenalty','reserveTreasury'];
const CAUSAL_SETTING_KEYS=['superpowerVengeance','coalitionDividend','whistleblowerChancePct','insuranceBacklashChancePct','armsRaceHawkThreshold','whistleblowerCredDelta','insuranceTreasuryDelta','armsRaceTensionDelta'];
const STAT_KEYS = ['treasury','military','stability','influence','intel','cred'];
const MODIFIER_KEYS = ['costAll',...ORDERS_DEF.map(o=>'cost'+o.id[0].toUpperCase()+o.id.slice(1)), 'investTreasuryBonus','pactTreasuryBonus','homeIncomeBonus','sanctionIncome','investStabilityBonus','blockadeStrength','mobilizeTensionDelta','escortStabilityBonus','escortCredBonus','mobilizeMilitaryBonus','proxyDamageBonus','confidenceBonus','bluffDetectionDelta','exposedBluffMultiplier','compromiseRiskMultiplier','blocksWhistleblower','espionageIntelBonus','revealTargets','summitVoteBonus','pactInfluenceBonus','grudgeDecayBonus','ultimatumInfluenceBonus','ultimatumCredBonus','credLossCap','cableStabilityBonus','cableInfluenceBonus'];
const fail = message => { throw new Error(message); };
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const integer = (v,lo,hi) => Number.isInteger(v) && v>=lo && v<=hi;
const keysOnly = (v,keys) => object(v) && Object.keys(v).every(k=>keys.includes(k));
const text = v => typeof v==='string' && v.length>0;
const shortText = (v,max=200) => text(v)&&v.length<=max;
const identifier = v => typeof v==='string' && /^[A-Za-z0-9_-]{1,48}$/.test(v);
const color = v => typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v);
function deltas(v,extra=[],limit=30,ranges=false) {
  return keysOnly(v,[...STAT_KEYS,...extra]) && Object.values(v).every(n=>integer(n,-limit,limit) || ranges&&Array.isArray(n)&&n.length===2&&n.every(x=>integer(x,-limit,limit))&&n[0]<=n[1]);
}
function conditions(v={}) {
  const numeric={minTurn:[1,15],maxTurn:[1,15],minTension:[0,100],maxTension:[0,100],minStability:[0,100],maxStability:[0,100],minTreasury:[0,140],maxTreasury:[0,140]};
  if(!keysOnly(v,[...Object.keys(numeric),'straitId','straitStatuses','requiredTags','excludedTags','turnParity','anyBlockaded']))return false;
  for(const [k,bounds]of Object.entries(numeric))if(v[k]!==undefined&&!integer(v[k],...bounds))return false;
  for(const suffix of ['Turn','Tension','Stability','Treasury'])if(v['min'+suffix]!==undefined&&v['max'+suffix]!==undefined&&v['min'+suffix]>v['max'+suffix])return false;
  if(v.straitId!==undefined&&v.straitId!=='HOME'&&!STRAIT_MAP[v.straitId])return false;
  if(v.straitStatuses!==undefined&&(!v.straitId||!Array.isArray(v.straitStatuses)||!v.straitStatuses.length||v.straitStatuses.some(s=>!Object.hasOwn(STATE_STYLE,s))))return false;
  for(const k of ['requiredTags','excludedTags'])if(v[k]!==undefined&&(!Array.isArray(v[k])||v[k].length>10||v[k].some(t=>!identifier(t))))return false;
  return (v.turnParity===undefined||['ODD','EVEN'].includes(v.turnParity))&&(v.anyBlockaded===undefined||typeof v.anyBlockaded==='boolean');
}
function effects(list,global=false) {
  if(!Array.isArray(list)||list.length>8)return false;
  return list.every(e=>{
    if(!object(e))return false;
    if(e.type==='STATS')return keysOnly(e,['type','target','deltas'])&&(global?['ALL','AFFECTED']:['SELF','RIVAL']).includes(e.target)&&deltas(e.deltas,[],20,true);
    if(e.type==='TENSION')return keysOnly(e,['type','delta'])&&deltas({tension:e.delta},['tension'],20,true);
    if(e.type==='TRADE')return global&&keysOnly(e,['type','target','delta'])&&(['RANDOM','ALL','LOWEST'].includes(e.target)||STRAIT_MAP[e.target])&&deltas({trade:e.delta},['trade'],10,true);
    if(global)return false;
    if(e.type==='GRUDGE')return keysOnly(e,['type','target','delta'])&&['RIVAL','ALL_RIVALS'].includes(e.target)&&integer(e.delta,-20,20);
    if(e.type==='REVEAL')return keysOnly(e,['type','count'])&&integer(e.count,1,11);
    return ['PURGE','BLUFF_SHIELD'].includes(e.type)&&keysOnly(e,['type']);
  });
}
function validateExternalData(input) {
  if(!object(input))fail('Invalid rules data');
  if(input.engineVersion!==SIM_VERSION)fail('This match uses a different simulation version (expected '+SIM_VERSION+')');
  // Bound recursive work as well as bytes; these values are rendered by the UI.
  let nodes=0;
  const scan=(v,key='',depth=0)=>{
    if(++nodes>40000||depth>16)fail('Rules are too complex');
    if(typeof v==='string'){
      const plain=key==='title'?v.replace(/<br\s*\/?>/gi,''):v;
      if(v.length>2000||/</.test(plain))fail('Rules contain unsafe text');
    }else if(typeof v==='number'&&!Number.isFinite(v))fail('Invalid rule number');
    else if(v&&typeof v==='object')for(const [k,x]of Object.entries(v)){
      if(['__proto__','constructor','prototype'].includes(k))fail('Invalid rule key');scan(x,k,depth+1);
    }
  };scan(input);
  if(new TextEncoder().encode(JSON.stringify(input)).length>128*1024)fail('Rules exceed the 128 KB relay limit');
  const cfg=structuredClone(input);
  if(!keysOnly(cfg,['_readme','version','engineVersion','crises','blackSwans','cableTwists','ministries','aiConfig','causalRules','synergies']))fail('Unknown rules setting');
  if(!Array.isArray(cfg.crises)||cfg.crises.length<15||cfg.crises.length>100)fail('At least 15 crises required');
  const ids=new Set();
  for(const c of cfg.crises){
    if(!keysOnly(c,['id','theater','straitId','station','time','title','p1','suspectId','p2Pre','p2Post','conf','p3','options','weight','cooldownTurns','conditions','followUpOnly'])||!identifier(c.id)||ids.has(c.id)||!STRAIT_MAP[c.straitId]||c.theater!==STRAIT_MAP[c.straitId].theater||!BLOC_MAP[c.suspectId])fail('Invalid crisis ID or target');
    ids.add(c.id);
    for(const k of ['title','station','time','p1','p2Pre','p2Post','p3','conf'])if(!text(c[k]))fail('Missing crisis text');
    if(!['LOW','MEDIUM','HIGH'].includes(c.conf)||!conditions(c.conditions)||c.weight!==undefined&&!integer(c.weight,1,20)||c.cooldownTurns!==undefined&&!integer(c.cooldownTurns,0,15)||c.followUpOnly!==undefined&&typeof c.followUpOnly!=='boolean')fail('Invalid crisis eligibility');
    if(!Array.isArray(c.options)||c.options.length!==3||new Set(c.options.map(o=>o?.key)).size!==3)fail('Invalid crisis options');
    for(const o of c.options){
      if(!keysOnly(o,['key','c','title','text','cost','d','tag','risk','followUp'])||!['A','B','C'].includes(o.key)||!color(o.c)||!identifier(o.tag)||!deltas(o.d,['tension','grudge'],50))fail('Invalid directive effects');
      for(const k of ['title','text','cost','risk'])if(!shortText(o[k],k==='title'?160:500)||o[k].includes('<'))fail('Missing or unsafe directive text');
      if(o.followUp&&(!keysOnly(o.followUp,['crisisId','delayTurns'])||!identifier(o.followUp.crisisId)||!integer(o.followUp.delayTurns,1,10)))fail('Invalid follow-up crisis');
    }
  }
  if(cfg.crises.filter(c=>!c.followUpOnly&&!Object.keys(c.conditions||{}).length).length<15)fail('At least 15 unconditional crises required');
  for(const c of cfg.crises)for(const o of c.options)if(o.followUp&&!ids.has(o.followUp.crisisId))fail('Unknown follow-up crisis');
  if(!Array.isArray(cfg.blackSwans)||!cfg.blackSwans.length||cfg.blackSwans.length>50)fail('Invalid events');
  const eventIds=new Set();
  for(const e of cfg.blackSwans){
    // Explicit legacy event shapes remain importable; snapshots always store effects.
    if(!e.effects&&e.kind){const old={WEATHER:[{type:'TRADE',target:'RANDOM',delta:[-6,-3]}],BOOM:[{type:'STATS',target:'ALL',deltas:{treasury:3}}],LEAK:[{type:'STATS',target:'ALL',deltas:{intel:2}}],TENSION:[{type:'TENSION',delta:6}],CALM:[{type:'TENSION',delta:-7},{type:'STATS',target:'ALL',deltas:{stability:2}}]};e.effects=old[e.kind];}
    if(!keysOnly(e,['id','title','text','kind','weight','cooldownTurns','conditions','effects'])||!identifier(e.id)||eventIds.has(e.id)||!shortText(e.title,160)||e.title.includes('<')||!shortText(e.text,500)||!effects(e.effects,true)||!conditions(e.conditions)||e.weight!==undefined&&!integer(e.weight,1,20)||e.cooldownTurns!==undefined&&!integer(e.cooldownTurns,0,15))fail('Invalid event effects or eligibility');
    eventIds.add(e.id);
  }
  let previous=-1;
  if(!Array.isArray(cfg.cableTwists)||cfg.cableTwists.length>20)fail('Invalid cable twists');
  for(const t of cfg.cableTwists){if(!keysOnly(t,['maxRoll','title','text','d'])||!integer(t.maxRoll,0,100)||t.maxRoll<=previous||!text(t.title)||t.title.includes('<')||!text(t.text)||!deltas(t.d,['tension'],30))fail('Invalid cable twists');previous=t.maxRoll;}
  const ministryIds=['treasury','defense','intel','foreign'], ministerIds=new Set();
  if(!Array.isArray(cfg.ministries)||cfg.ministries.length!==4||new Set(cfg.ministries.map(m=>m?.id)).size!==4)fail('Four ministries required');
  for(const m of cfg.ministries){
    if(!keysOnly(m,['id','name','color','skill','chars'])||!ministryIds.includes(m.id)||!text(m.name)||!text(m.skill)||!color(m.color)||!Array.isArray(m.chars)||!m.chars.length||m.chars.length>8)fail('Invalid ministry');
    for(const c of m.chars){
      if(!keysOnly(c,['id','name','tag','perk','flaw','risk','bonus','redPhone','modifiers','directiveEffects','passives'])||!identifier(c.id)||ministerIds.has(c.id)||!integer(c.risk,0,100)||!deltas(c.bonus,[],10)||!keysOnly(c.modifiers,MODIFIER_KEYS)||!effects(c.directiveEffects)||!Array.isArray(c.passives)||c.passives.length>4)fail('Invalid minister abilities');
      ministerIds.add(c.id);
      for(const k of ['name','tag','perk','flaw','redPhone'])if(!text(c[k])||c[k].includes('<'))fail('Invalid minister text');
      for(const [k,v]of Object.entries(c.modifiers)){
        if(['compromiseRiskMultiplier','exposedBluffMultiplier'].includes(k)){if(!Number.isFinite(v)||v<0||v>3)fail('Invalid minister multiplier');}
        else if(!integer(v,-30,30)||['blocksWhistleblower','revealTargets'].includes(k)&&![0,1].includes(v)||['credLossCap','blockadeStrength'].includes(k)&&v<0)fail('Invalid minister modifier');
      }
      for(const a of c.passives)if(!keysOnly(a,['text','effects','chancePct','conditions','cooldownTurns'])||!shortText(a.text)||!effects(a.effects)||!conditions(a.conditions)||a.chancePct!==undefined&&!integer(a.chancePct,0,100)||a.cooldownTurns!==undefined&&!integer(a.cooldownTurns,0,15))fail('Invalid passive ability');
    }
  }
  if(!keysOnly(cfg.aiConfig,AI_SETTING_KEYS)||AI_SETTING_KEYS.some(k=>!Object.hasOwn(cfg.aiConfig,k)))fail('Invalid AI setting');
  for(const [k,v]of Object.entries(cfg.aiConfig)){
    if(k==='gambits'){if(!Array.isArray(v)||v.length>20||v.some(p=>!Array.isArray(p)||p.length!==2||new Set(p).size!==2||p.some(id=>!ORDER_MAP[id])))fail('Invalid gambits');}
    else if(!integer(v,0,k==='reserveTreasury'?140:100))fail('Invalid AI setting');
  }
  const cr=cfg.causalRules;
  if(!keysOnly(cr,CAUSAL_SETTING_KEYS)||CAUSAL_SETTING_KEYS.some(k=>!Object.hasOwn(cr,k)))fail('Invalid causal rules');
  for(const k of ['superpowerVengeance','coalitionDividend']){
    const r=cr[k];if(!keysOnly(r,['minTurnDelay','topRankCutoff','treasuryDelta','influenceDelta'])||!integer(r.minTurnDelay,1,10)||!integer(r.topRankCutoff,1,12)||!integer(r.treasuryDelta,-20,20)||!integer(r.influenceDelta,-20,20))fail('Invalid consequence settings');
  }
  for(const k of ['whistleblowerChancePct','insuranceBacklashChancePct'])if(!integer(cr[k],0,100))fail('Invalid consequence chance');
  if(!integer(cr.armsRaceHawkThreshold,1,15)||!integer(cr.whistleblowerCredDelta,-20,0)||!integer(cr.insuranceTreasuryDelta,-20,0)||!integer(cr.armsRaceTensionDelta,0,20))fail('Invalid consequence effects');
  cfg.synergies ||= [];
  if(!Array.isArray(cfg.synergies)||cfg.synergies.length>20)fail('Invalid synergies');
  const synergyIds=new Set();
  for(const s of cfg.synergies){if(!keysOnly(s,['id','ministers','orders','text','effects'])||!identifier(s.id)||synergyIds.has(s.id)||!text(s.text)||!Array.isArray(s.ministers)||s.ministers.length<2||s.ministers.length>4||s.ministers.some(id=>!ministerIds.has(id))||!Array.isArray(s.orders)||s.orders.length>2||s.orders.some(id=>!ORDER_MAP[id])||!effects(s.effects))fail('Invalid synergy');synergyIds.add(s.id);}
  return cfg;
}
function applyExternalData(input) {
  const cfg=validateExternalData(input);
  CRISIS_DECK=cfg.crises; BLACK_SWANS=cfg.blackSwans; CABLE_TWISTS=cfg.cableTwists; AI_CONFIG=cfg.aiConfig; CAUSAL_RULES=cfg.causalRules; MINISTRIES_DEF=cfg.ministries; SYNERGIES=cfg.synergies;
  MINISTER_MAP=Object.fromEntries(MINISTRIES_DEF.flatMap(m=>m.chars.map(c=>[c.id,{...c,ministryId:m.id,ministryName:m.name,color:m.color}])));
  return true;
}
function exportRules(){return structuredClone({engineVersion:SIM_VERSION,crises:CRISIS_DECK,blackSwans:BLACK_SWANS,cableTwists:CABLE_TWISTS,aiConfig:AI_CONFIG,causalRules:CAUSAL_RULES,ministries:MINISTRIES_DEF,synergies:SYNERGIES});}
applyExternalData(DEFAULT_RULES);

const SUMMIT_DEFS = {
  5:  { num: 'I',  motion: 'MOTION 05-A · TABLED BY AUKUS–CORAL ALLIANCE', title: 'The Covert Restraint Charter', passText: 'Covert Proxy and Espionage orders cost 3 extra Treasury and incur −3 Credibility if detected.', failText: 'Rules stay as they are. Shadow operations remain cheap and deniable.', charterId: 'COVERT_RESTRAINT' },
  10: { num: 'II', motion: 'MOTION 10-A · TABLED BY EURO-MED UNION',       title: 'The Free Passage Convention',    passText: 'Every blockade costs its author 4 Treasury and 3 Credibility each turn.',                       failText: 'Rules stay as they are. Blockades carry no standing penalty.',            charterId: 'FREE_PASSAGE' }
};

const CAMPAIGN_PRESETS_DEF = [
  { id: 'SHORT', maxTurns: 15, name: '15-Turn Crisis (Classic)', summits: [5, 10], victoryMinTurn: 9, stages: [{ name: 'Opening', from: 1, to: 5 }, { name: 'Crisis', from: 6, to: 10 }, { name: 'Endgame', from: 11, to: 15 }], summary: 'Original crisp 15-turn showdown with Summits at T5 & T10.' },
  { id: 'LONG',  maxTurns: 30, name: '30-Turn Campaign',         summits: [6, 12, 18, 24], victoryMinTurn: 18, stages: [{ name: 'Foundations', from: 1, to: 10 }, { name: 'Coalitions', from: 11, to: 20 }, { name: 'Hegemony', from: 21, to: 30 }], summary: 'Full strategic arc for port networks, research trees, and geography projects.' },
  { id: 'EPIC',  maxTurns: 45, name: '45-Turn Grand Era',        summits: [9, 18, 27, 36], victoryMinTurn: 27, stages: [{ name: 'Foundations', from: 1, to: 15 }, { name: 'Coalitions', from: 16, to: 30 }, { name: 'Hegemony', from: 31, to: 45 }], summary: 'Long-form maritime history with multi-generation treaties, legacies, and tech eras.' }
];
const CAMPAIGN_PRESET_MAP = Object.fromEntries(CAMPAIGN_PRESETS_DEF.map(p => [p.maxTurns, p]));

function getSummitTurns(maxTurns = 15) {
  return (CAMPAIGN_PRESET_MAP[maxTurns] || CAMPAIGN_PRESET_MAP[15]).summits;
}
function getVictoryMinTurn(maxTurns = 15) {
  return (CAMPAIGN_PRESET_MAP[maxTurns] || CAMPAIGN_PRESET_MAP[15]).victoryMinTurn;
}
function getCampaignStage(turn, maxTurns = 15) {
  const preset = CAMPAIGN_PRESET_MAP[maxTurns] || CAMPAIGN_PRESET_MAP[15];
  return preset.stages.find(st => turn >= st.from && turn <= st.to) || preset.stages[preset.stages.length - 1];
}
function getSummitDef(turn, maxTurns = 15) {
  if (SUMMIT_DEFS[turn] && maxTurns === 15) return SUMMIT_DEFS[turn];
  const summits = getSummitTurns(maxTurns);
  const idx = summits.indexOf(turn);
  const romans = ['I', 'II', 'III', 'IV'];
  if (idx === 0) return { ...SUMMIT_DEFS[5], num: romans[0], motion: `MOTION ${String(turn).padStart(2, '0')}-A · TABLED BY AUKUS–CORAL ALLIANCE` };
  if (idx === 1) return { ...SUMMIT_DEFS[10], num: romans[1], motion: `MOTION ${String(turn).padStart(2, '0')}-A · TABLED BY EURO-MED UNION` };
  if (idx === 2) return { num: romans[2], motion: `MOTION ${String(turn).padStart(2, '0')}-A · TABLED BY BHARAT–DECCAN LEAGUE`, title: 'The Strategic Reserve Compact', passText: 'Every bloc receives +10 Energy/Grain stockpiles and −4 Global Tension; blockade shocks weaken.', failText: 'Supply chains remain purely bilateral; stockpiles absorb full market shocks.', charterId: 'STRATEGIC_RESERVES' };
  return { num: romans[3] || 'IV', motion: `MOTION ${String(turn).padStart(2, '0')}-A · TABLED BY AMERICAS COMPACT`, title: 'The Open Sea Infrastructure Accord', passText: 'Active geography projects gain +3 pts and Congress Delegates +1 for compliant chairs.', failText: 'Mega-infrastructure remains fiercely contested with no shared multilateral subsidy.', charterId: 'INFRASTRUCTURE_ACCORD' };
}

// =========================================================================
// 1B. PHASE 1: PORT NETWORK, SHIPPING CONTRACTS, UPGRADES, TREATIES & VICTORY
// =========================================================================
const PORTS_DEF = [
  { id: 'BAL', name: 'Balboa–Colón', straitId: 'panama',  xy: [305, 340], region: 'Panama Canal' },
  { id: 'ROT', name: 'Rotterdam',    straitId: 'natl',    xy: [548, 175], region: 'North Atlantic' },
  { id: 'PSA', name: 'Port Said',    straitId: 'suez',    xy: [670, 260], region: 'Suez Corridor' },
  { id: 'FUJ', name: 'Fujairah',     straitId: 'hormuz',  xy: [748, 286], region: 'Strait of Hormuz' },
  { id: 'SIN', name: 'Singapore',    straitId: 'malacca', xy: [904, 368], region: 'Strait of Malacca' },
  { id: 'KAO', name: 'Kaohsiung',    straitId: 'taiwan',  xy: [970, 290], region: 'Taiwan Strait' }
];
const PORT_MAP = Object.fromEntries(PORTS_DEF.map(p => [p.id, p]));
const PORT_RING = PORTS_DEF.map(p => p.id);

function computeRouteLanes(originId, destId) {
  if (!PORT_MAP[originId] || !PORT_MAP[destId] || originId === destId) return [];
  const a = PORT_RING.indexOf(originId), b = PORT_RING.indexOf(destId), n = PORT_RING.length;
  const cw = (b - a + n) % n, ccw = (a - b + n) % n;
  const step = cw <= ccw ? 1 : -1, hops = Math.min(cw, ccw);
  const lanes = [];
  for (let i = 0; i <= hops; i++) {
    const pid = PORT_RING[(a + i * step + n) % n];
    const sid = PORT_MAP[pid].straitId;
    if (!lanes.includes(sid)) lanes.push(sid);
  }
  return lanes;
}

const CARGOS_DEF = [
  { id: 'energy',     name: 'Crude & LNG',       color: AMBER,  baseYield: 3, stabYield: 0, completionInf: 0, completionInt: 0, upfrontCost: 4, blockadeLossPct: 70, contestedLossPct: 35, commodity: 'energy',   summary: 'High cash yield & Oil/LNG replenishment; sensitive to chokepoint closures.' },
  { id: 'containers', name: 'Container Freight', color: TEAL,   baseYield: 2, stabYield: 0, completionInf: 1, completionInt: 0, upfrontCost: 3, blockadeLossPct: 55, contestedLossPct: 25, commodity: null,       summary: 'Steady profit; compounds with Container Terminals.' },
  { id: 'semis',      name: 'High-Tech & Semis', color: VIOLET, baseYield: 4, stabYield: 0, completionInf: 2, completionInt: 1, upfrontCost: 5, blockadeLossPct: 75, contestedLossPct: 40, commodity: 'semis',    summary: 'Peak margin, Semiconductor supply & Intel bonus; fragile under siege.' },
  { id: 'grain',      name: 'Strategic Grain',   color: BLUE,   baseYield: 1, stabYield: 2, completionInf: 1, completionInt: 0, upfrontCost: 3, blockadeLossPct: 40, contestedLossPct: 20, commodity: 'grain',    summary: 'Resilient food supply that boosts domestic Stability every turn.' },
  { id: 'minerals',   name: 'Critical Minerals', color: '#E07A5F', baseYield: 3, stabYield: 0, completionInf: 1, completionInt: 1, upfrontCost: 4, blockadeLossPct: 65, contestedLossPct: 30, commodity: 'minerals', summary: 'Feeds defense readiness, clean-fuel tech & port fabrication stockpiles.' }
];
const CARGO_MAP = Object.fromEntries(CARGOS_DEF.map(c => [c.id, c]));

const COVERAGE_DEF = [
  { id: 'UNINSURED', name: 'Uninsured',     turnCost: 0, color: AMBER, summary: 'Zero fee; full loss and stability shock if any lane is blockaded.' },
  { id: 'INSURED',   name: 'Insured',       turnCost: 2, color: TEAL,  summary: 'Underwriters reimburse 75% of disruption losses and block stability shock.' },
  { id: 'ESCORTED',  name: 'Convoy Escort', turnCost: 3, color: BLUE,  summary: 'Reduces route disruption by one severity tier and deters raids.' }
];
const COVERAGE_MAP = Object.fromEntries(COVERAGE_DEF.map(c => [c.id, c]));

const PORT_UPGRADES_DEF = [
  { id: 'terminal',  name: 'Container Terminal', short: 'TERM', color: TEAL,  cost: 12, buildTurns: 3, upkeep: 2, focus: 'Throughput',  effect: '+1 TR/turn on home-port contracts, +1 contract slot (max 4), +2 home lane trade.', tradeOff: 'Ongoing upkeep; adds no naval defense.' },
  { id: 'yard',      name: 'Naval Repair Yard',  short: 'YARD', color: BLUE,  cost: 13, buildTurns: 3, upkeep: 2, focus: 'Naval Reach', effect: '−2 TR Escort/Blockade cost, +1 passive home escort defense, +1 Military/turn.',   tradeOff: '3-turn build time; no direct trade payout.' },
  { id: 'warehouse', name: 'Bonded Warehouse',   short: 'BOND', color: AMBER, cost: 10, buildTurns: 2, upkeep: 1, focus: 'Resilience',  effect: 'Halves home-port blockade losses, −1 TR/turn insurance fee, +2 Stability under siege.', tradeOff: 'Lower profit ceiling during peacetime.' }
];
const PORT_UPGRADE_MAP = Object.fromEntries(PORT_UPGRADES_DEF.map(u => [u.id, u]));

const TREATY_TYPES_DEF = [
  { id: 'PASSAGE',         name: 'Passage Rights',    color: TEAL,   duration: 4, defaultComp: 3, allowedComp: [0, 3, 5], summary: '+1 TR/turn on contracts crossing partner home strait.', breachCred: 10, breachInf: 4, breachGrudge: 22, breachSummary: 'Blockading or sanctioning partner breaks treaty (−10 CRED, −4 INF, +22 Grudge).' },
  { id: 'ESCORT',          name: 'Joint Escort Pact', color: BLUE,   duration: 3, defaultComp: 3, allowedComp: [3, 5],    summary: 'Partner escorts reduce your contract disruption by one tier; +1 CRED & +1 INF/turn.', breachCred: 12, breachInf: 5, breachGrudge: 25, breachSummary: 'Blockade, Proxy, or Sanction breaks treaty (−12 CRED, −5 INF, +25 Grudge).' },
  { id: 'NON_AGGRESSION',  name: 'Non-Aggression',    color: VIOLET, duration: 4, defaultComp: 0, allowedComp: [0, 2],    summary: 'Mutual pledge against hostile orders; +2 Stability & +1 Influence on signing.', breachCred: 14, breachInf: 6, breachGrudge: 28, breachSummary: 'Any hostile order breaks treaty (−14 CRED, −6 INF, +28 Grudge).' },
  { id: 'VOTE_COMMITMENT', name: 'Vote Commitment',   color: AMBER,  duration: 2, defaultComp: 2, allowedComp: [2, 4],    summary: 'Binds partner to vote AYE/NAY with you on the active Congress floor motion.', breachCred: 12, breachInf: 5, breachGrudge: 24, breachSummary: 'Voting against pledged stance breaks treaty (−12 CRED, −5 INF, +24 Grudge).' }
];
const TREATY_TYPE_MAP = Object.fromEntries(TREATY_TYPES_DEF.map(t => [t.id, t]));

const VICTORY_MIN_TURN = 9;
const VICTORY_HOLD_TURNS = 2;
const VICTORY_TRACKS_DEF = [
  { id: 'TRADE',     name: 'Trade Leadership',      color: TEAL,   summary: 'Treasury ≥ 90, ≥ 2 active routes (or ≥ 26 cumulative route profit), ≥ 2 operational port upgrades, and #1 Trade Index.' },
  { id: 'DIPLOMACY', name: 'Diplomatic Leadership', color: VIOLET, summary: 'Influence ≥ 42, Credibility ≥ 80, ≥ 2 active negotiated treaties, no breach in 4 turns, and #1 Diplomatic Index.' },
  { id: 'SECURITY',  name: 'Maritime Security',     color: BLUE,   summary: 'Military ≥ 50, Stability ≥ 72, home strait open/escorted ≥ 3 consecutive turns, Naval Repair Yard operational, and #1 Security Index.' },
  { id: 'INFLUENCE', name: 'Coalition Influence',   color: AMBER,  summary: 'Soft Power ≥ 52, sway over ≥ 5 blocs (Soft Power > rival Resilience), ≥ 6 Congress Delegates, and #1 Soft Power Index.' }
];
const VICTORY_TRACK_MAP = Object.fromEntries(VICTORY_TRACKS_DEF.map(v => [v.id, v]));

// =========================================================================
// 1C. PHASE 2: MARITIME CONGRESS, DOCTRINES, AUTHORITIES, MEGAPROJECTS, SPECIALISTS
// =========================================================================
const DOCTRINES_DEF = [
  {
    id: 'OPEN_SEAS', name: 'Open Seas', color: TEAL,
    coreEffect: '+1 TR/turn per active contract, +2 Congress Delegates, +2 Soft Power/turn.',
    tradeOff: 'Blockades cost +3 TR and −3 Credibility; −5 Domestic Resilience.',
    branches: [
      { id: 'OPEN_FREE_PORTS',  name: 'Free Port Network',     effect: '+1 extra contract slot and +3 standing/turn on Independent Authorities where you trade.' },
      { id: 'OPEN_MEDIA_REACH', name: 'Global Maritime Press', effect: '+3 Soft Power/turn and +1 extra Congress Delegate per active treaty.' }
    ]
  },
  {
    id: 'SOVEREIGN_INDUSTRY', name: 'Sovereign Industry', color: AMBER,
    coreEffect: 'Port upgrades cost −2 TR and build 1 turn faster; +2 Stability/turn; +10 Domestic Resilience.',
    tradeOff: '−1 Congress Delegate; −6 diplomatic goodwill with Open Seas blocs.',
    branches: [
      { id: 'SOV_STATE_INSURER', name: 'Sovereign Underwriting', effect: 'Contract insurance is free (0 TR/turn); Bonded Warehouses earn +1 TR/turn.' },
      { id: 'SOV_AUTARKY',       name: 'Strategic Stockpiles',   effect: '+12 extra Domestic Resilience and halves blockade shock on home routes.' }
    ]
  },
  {
    id: 'SECURITY_COMPACT', name: 'Security Compact', color: BLUE,
    coreEffect: 'Escorts cost −1 TR, +2 Military/turn, +1 escort defense on treaty corridors.',
    tradeOff: '+1 Global Tension on Mobilize/Blockade; −1 Soft Power/turn unless funding aid.',
    branches: [
      { id: 'SEC_FORWARD_BASES', name: 'Forward Patrol Accord', effect: 'Escorting any lane grants +6 Independent Authority standing and +1 Credibility.' },
      { id: 'SEC_DETERRENCE',    name: 'Coalition Deterrence',  effect: '+2 Congress Delegates at DEFCON 1–3 and −2 enemy covert stability damage.' }
    ]
  }
];
const DOCTRINE_MAP = Object.fromEntries(DOCTRINES_DEF.map(d => [d.id, d]));
const DOCTRINE_BRANCH_MAP = Object.fromEntries(DOCTRINES_DEF.flatMap(d => d.branches.map(b => [b.id, { ...b, doctrineId: d.id, color: d.color }])));

const CONGRESS_RESOLUTIONS_DEF = [
  { id: 'EMBARGO',            name: 'Targeted Trade Embargo',  color: RED,    duration: 4, cost: 3, targetKind: 'BLOC',       summary: 'Cuts target bloc contract revenue by 40% and blocks new contracts while active.', enforcement: 'Violators signing treaties with embargoed bloc lose −3 Credibility.' },
  { id: 'DEMILITARIZED_LANE', name: 'Demilitarized Sea Lane',  color: BLUE,   duration: 4, cost: 3, targetKind: 'STRAIT',     summary: 'Blockading this strait costs +6 TR & −6 Credibility; reduces Global Tension by 2/turn.', enforcement: 'Automatic treasury & credibility sanctions on blockade.' },
  { id: 'INSPECTION_REGIME',  name: 'Maritime Inspection Rule',color: VIOLET, duration: 4, cost: 3, targetKind: 'GLOBAL',     summary: 'Covert Proxy and Espionage suffer −4 Credibility on use; compliant chairs gain +1 Intel/turn.', enforcement: 'Mandatory cargo manifests audited by Congress.' },
  { id: 'EMERGENCY_AID',      name: 'Emergency Maritime Aid',  color: TEAL,   duration: 3, cost: 2, targetKind: 'GLOBAL',     summary: '2 TR/turn assessment funds +4 Stability & +3 TR for disrupted blocs; +4 Soft Power/turn.', enforcement: 'Unfunded chairs lose −3 Credibility per missed turn.' },
  { id: 'REPEAL',             name: 'Repeal Active Resolution',color: AMBER,  duration: 0, cost: 3, targetKind: 'RESOLUTION', summary: 'Repeals an enacted Maritime Congress resolution immediately upon majority vote.', enforcement: 'Requires majority of cast Congress delegates.' }
];
const CONGRESS_RESOLUTION_MAP = Object.fromEntries(CONGRESS_RESOLUTIONS_DEF.map(r => [r.id, r]));

const INDEPENDENT_PORTS_DEF = [
  { id: 'AUTH_SINGAPORE', name: 'Malacca Maritime Authority', short: 'MMA', straitId: 'malacca', xy: [904, 396], focus: 'Bunkering & Clearing',   friendlyBonus: '+1 TR/turn on Malacca contracts',      alignedBonus: '+1 Congress Delegate & free passage', requestText: 'Escort Malacca or run protected contracts through Malacca.' },
  { id: 'AUTH_SUEZ',      name: 'Red Sea Pilotage Guild',     short: 'RPG', straitId: 'suez',    xy: [670, 290], focus: 'Canal Pilotage & Safety', friendlyBonus: '−1 TR upfront on new contracts',       alignedBonus: '+1 Congress Delegate & +2 Soft Power/T', requestText: 'Keep Suez unblocked and hold Credibility ≥ 75.' },
  { id: 'AUTH_PANAMA',    name: 'Isthmus Canal Commission',   short: 'ICC', straitId: 'panama',  xy: [305, 370], focus: 'Inter-Ocean Logistics',   friendlyBonus: '+1 Stability & +2 Soft Power/turn',    alignedBonus: '+1 Congress Delegate & +1 TR/turn',    requestText: 'Move Grain or Container routes through Panama.' }
];
const INDEPENDENT_PORT_MAP = Object.fromEntries(INDEPENDENT_PORTS_DEF.map(a => [a.id, a]));

const MEGAPROJECTS_DEF = [
  {
    id: 'MEGA_DISASTER_FLEET', name: 'Global Disaster-Response Fleet', color: TEAL, goal: 24, duration: 4,
    summary: 'Joint emergency salvage and relief fleet approved by Maritime Congress.',
    goldText: 'Gold (≥8 pts, #1): +10 Soft Power, +6 Influence, +2 Delegates, halves Black Swan shocks.',
    silverText: 'Silver (≥4 pts): +6 Soft Power, +3 Influence, +1 Delegate.',
    bronzeText: 'Bronze (≥2 pts): +3 Soft Power, +2 Stability.'
  },
  {
    id: 'MEGA_GREEN_CORRIDOR', name: 'Green Shipping Corridor', color: BLUE, goal: 24, duration: 4,
    summary: 'Zero-emission bunkering network linking the six global chokepoint hubs.',
    goldText: 'Gold (≥8 pts, #1): +10 Soft Power, +2 TR/turn on Container/Grain routes, +2 Delegates.',
    silverText: 'Silver (≥4 pts): +6 Soft Power, +1 TR/turn on Container/Grain routes, +1 Delegate.',
    bronzeText: 'Bronze (≥2 pts): +3 Soft Power, +4 Treasury.'
  },
  {
    id: 'MEGA_CABLE_NETWORK', name: 'Shared Subsea Cable Network', color: VIOLET, goal: 24, duration: 4,
    summary: 'Redundant oceanic fiber backbone with open verification protocols.',
    goldText: 'Gold (≥8 pts, #1): +8 Intel, +8 Soft Power, +2 Delegates.',
    silverText: 'Silver (≥4 pts): +5 Intel, +5 Soft Power, +1 Delegate.',
    bronzeText: 'Bronze (≥2 pts): +3 Intel, +2 Soft Power.'
  }
];
const MEGAPROJECT_MAP = Object.fromEntries(MEGAPROJECTS_DEF.map(m => [m.id, m]));

const SPECIALISTS_DEF = [
  {
    id: 'ADMIRAL', name: 'Fleet Admiral', color: BLUE, recruitCost: 4,
    sustained: '+1 passive escort defense on your targeted strait (+2 at Rank 3) and +1 Military/turn.',
    interventionName: 'Taskforce Breakthrough',
    intervention: 'Clears blockades on your targeted strait (+3 escort strength this turn), +5 Military & +4 Credibility.'
  },
  {
    id: 'NEGOTIATOR', name: 'Treaty Negotiator', color: VIOLET, recruitCost: 4,
    sustained: '+1 Congress Delegate (+2 at Rank 2+) and +10 treaty & vote-commitment goodwill.',
    interventionName: 'Shuttle Accord',
    intervention: '+6 Influence, +6 Credibility, −15 grudge with targeted rival, and +3 Delegates this turn.'
  },
  {
    id: 'LOGISTICS', name: 'Logistics Director', color: TEAL, recruitCost: 4,
    sustained: '+1 TR/turn on active contracts (+2 at Rank 3) and −1 turn build time on new port projects.',
    interventionName: 'Emergency Reroute',
    intervention: 'Instantly finishes your active port project (or grants +10 TR) and shields routes this turn.'
  },
  {
    id: 'PUBLIC_DIPLOMAT', name: 'Public Diplomat', color: AMBER, recruitCost: 4,
    sustained: '+3 Soft Power/turn (+5 at Rank 3) and +5 standing/turn with Independent Authorities.',
    interventionName: 'Global Maritime Broadcast',
    intervention: '+14 Soft Power, +14 standing with all Independent Authorities, and −6 Global Tension.'
  }
];
const SPECIALIST_MAP = Object.fromEntries(SPECIALISTS_DEF.map(s => [s.id, s]));

const SECONDARY_OBJECTIVES_DEF = [
  { id: 'OBJ_DIVERSIFY', name: 'Diversified Ledger', text: 'Hold active shipping contracts crossing at least 3 distinct straits simultaneously.', rewardText: '+8 Treasury, +4 Influence, +5 Credibility' },
  { id: 'OBJ_WORD',      name: 'Ironclad Word',      text: 'Maintain at least 1 active negotiated treaty for 3 turns without breaching any treaty.', rewardText: '+8 Treasury, +4 Influence, +5 Credibility' },
  { id: 'OBJ_HUB',       name: 'Port Magnate',       text: 'Complete 2 operational upgrades at your home port.', rewardText: '+8 Treasury, +4 Influence, +5 Credibility' },
  { id: 'OBJ_GUARDIAN',  name: 'Corridor Guardian',  text: 'Execute Escort orders on 3 different turns while keeping your home strait unblocked.', rewardText: '+8 Treasury, +4 Influence, +5 Credibility' },
  { id: 'OBJ_UNDERWRITE',name: 'Risk Manager',       text: 'Complete 2 insured or escorted shipping contracts to full term.', rewardText: '+8 Treasury, +4 Influence, +5 Credibility' },
  { id: 'OBJ_CRED',      name: 'Trusted Chair',      text: 'Reach Credibility ≥ 84 with zero active treaty breaches.', rewardText: '+8 Treasury, +4 Influence, +5 Credibility' }
];
const SECONDARY_OBJECTIVE_MAP = Object.fromEntries(SECONDARY_OBJECTIVES_DEF.map(o => [o.id, o]));

// =========================================================================
// 1D. PHASE 3: RESEARCH, SUPPLY CHAINS, TASKFORCES, WORLD SHOCKS, COVERT OPS,
//     MARITIME LEGACIES, GEOGRAPHY PROJECTS & CURATED SCENARIOS
// =========================================================================
const STRATEGIC_COMMODITIES_DEF = [
  { id: 'energy',   name: 'Oil & LNG',          color: AMBER,    short: 'OIL',  shortageEffect: '−3 Treasury & −2 Stability when below 25.' },
  { id: 'grain',    name: 'Food & Grain',       color: BLUE,     short: 'FOOD', shortageEffect: '−3 Stability & −2 Soft Power when below 25.' },
  { id: 'semis',    name: 'Semiconductors',     color: VIOLET,   short: 'SEMI', shortageEffect: '−2 Intel & −2 Military readiness when below 25.' },
  { id: 'minerals', name: 'Critical Minerals',  color: '#E07A5F', short: 'MIN',  shortageEffect: '−2 Treasury & −1 Military when below 25.' }
];
const COMMODITY_MAP = Object.fromEntries(STRATEGIC_COMMODITIES_DEF.map(c => [c.id, c]));

const RESEARCH_BRANCHES_DEF = [
  {
    id: 'LOGISTICS', name: 'Maritime Logistics', color: TEAL,
    techs: [
      { id: 'AUTO_CONVOYS',     tier: 1, cost: 8,  requires: null,             name: 'Autonomous Convoys',  summary: '−1 TR escort/insurance fee on contracts and +1 TR/turn on every active route.' },
      { id: 'PREDICTIVE_YARDS', tier: 2, cost: 12, requires: 'AUTO_CONVOYS',   name: 'Predictive Drydocks', summary: 'Port upgrades build 1 turn faster; naval taskforces repair 1 turn faster and recover +15 readiness.' }
    ]
  },
  {
    id: 'SECURITY', name: 'Maritime Security', color: BLUE,
    techs: [
      { id: 'MARITIME_RADAR',   tier: 1, cost: 8,  requires: null,             name: 'Horizon Radar Net',   summary: '+2 effective taskforce defense/escort strength and +15% covert sabotage detection.' },
      { id: 'AEGIS_CORRIDOR',   tier: 2, cost: 12, requires: 'MARITIME_RADAR', name: 'Aegis Escort Grid',   summary: 'Taskforce-escorted lanes ignore piracy disruption and cut Escort Tension drift.' }
    ]
  },
  {
    id: 'INTELLIGENCE', name: 'Intelligence & Cyber', color: VIOLET,
    techs: [
      { id: 'SIGINT_FUSION',    tier: 1, cost: 8,  requires: null,             name: 'SIGINT Fusion',       summary: '+2 Intel/turn and +20% counterintelligence detection against enemy covert cells.' },
      { id: 'DEEP_COVER',       tier: 2, cost: 12, requires: 'SIGINT_FUSION',  name: 'Deep Cover Networks', summary: '−1 turn preparation time and −20% exposure risk on covert operations.' }
    ]
  },
  {
    id: 'ENERGY', name: 'Energy Resilience', color: AMBER,
    techs: [
      { id: 'ALT_FUELS',        tier: 1, cost: 8,  requires: null,             name: 'Alternative Fuels',   summary: 'Naval taskforces burn 35% less fuel at sea; −25% Oil stockpile drain during closures.' },
      { id: 'GRID_AUTONOMY',    tier: 2, cost: 12, requires: 'ALT_FUELS',      name: 'Supply Substitution', summary: 'Unlocks strategic substitution: halves supply shortage penalties and adds +8 Domestic Resilience.' }
    ]
  }
];
const TECHS_DEF = RESEARCH_BRANCHES_DEF.flatMap(b => b.techs.map(t => ({ ...t, branchId: b.id, branchName: b.name, color: b.color })));
const TECH_MAP = Object.fromEntries(TECHS_DEF.map(t => [t.id, t]));

const STRAIT_ADJACENCY = {
  panama:  ['natl', 'taiwan'],
  natl:    ['panama', 'suez'],
  suez:    ['natl', 'hormuz'],
  hormuz:  ['suez', 'malacca'],
  malacca: ['hormuz', 'taiwan'],
  taiwan:  ['malacca', 'panama']
};

const TASKFORCE_MISSIONS_DEF = [
  { id: 'DOCKED',   name: 'Docked / Refit', color: '#9AA3B8', fuelBurn: 0,  readinessDelta: 30, summary: 'Refuels (+40) and restores readiness (+30) at home port.' },
  { id: 'ESCORT',   name: 'Escort Group',   color: BLUE,      fuelBurn: 14, readinessDelta: -8, summary: 'Protects shipping on lane, counters piracy & dampens blockade losses.' },
  { id: 'RECON',    name: 'Recon Group',    color: VIOLET,    fuelBurn: 10, readinessDelta: -5, summary: '+1 Intel/turn, detects covert plots & telegraphs lane shocks early.' },
  { id: 'BLOCKADE', name: 'Blockade Group', color: RED,       fuelBurn: 20, readinessDelta: -14, summary: 'Pressures rival freight on lane (−20% revenue) and contests enemy escorts.' }
];
const TASKFORCE_MISSION_MAP = Object.fromEntries(TASKFORCE_MISSIONS_DEF.map(m => [m.id, m]));

const MAX_ACTIVE_WORLD_SHOCKS = 2;
const WORLD_SHOCKS_DEF = [
  { id: 'PIRACY_SURGE',  name: 'Persistent Piracy Surge', color: RED,    interventionCost: 4, duration: 3, summary: 'Unescorted routes through this strait lose 30% revenue and +10% hull risk until patrolled or defused.' },
  { id: 'CLIMATE_STORM', name: 'Extreme Monsoon & Surge', color: AMBER,  interventionCost: 4, duration: 2, summary: 'Cuts strait trade volume by 6 and drains −6 Food/Oil stockpiles for regional chairs unless relieved.' },
  { id: 'PORT_STRIKE',   name: 'Port Dockworkers Strike', color: VIOLET, interventionCost: 4, duration: 2, summary: 'Halts port project progress and reduces container/semis output on this corridor until settled.' },
  { id: 'CABLE_OUTAGE',  name: 'Subsea Cable Disruption', color: BLUE,   interventionCost: 4, duration: 2, summary: 'Cuts Intel (−2/turn) and Soft Power (−2/turn) on dependent lanes until repair vessels intervene.' }
];
const WORLD_SHOCK_MAP = Object.fromEntries(WORLD_SHOCKS_DEF.map(w => [w.id, w]));

const COVERT_OPS_DEF = [
  { id: 'SURVEILLANCE', name: 'Maritime Surveillance', color: VIOLET, cost: 3, prepTurns: 2, baseExposure: 18, summary: 'Uncovers target reserve budget, doctrine intent, and stockpiles; +4 Intel on completion.' },
  { id: 'COUNTERINTEL', name: 'Counterintelligence',   color: TEAL,   cost: 3, prepTurns: 1, baseExposure: 8,  summary: 'Sweeps home ministries and ports for enemy cells (+35% detection) and shields against sabotage.' },
  { id: 'SABOTAGE',     name: 'Port / Cable Sabotage', color: RED,    cost: 5, prepTurns: 2, baseExposure: 34, summary: 'Delays target port project (+1 turn) and drains −6 TR & −10 commodity stockpile; high exposure risk.' }
];
const COVERT_OP_MAP = Object.fromEntries(COVERT_OPS_DEF.map(c => [c.id, c]));

const LEGACY_TYPES_DEF = [
  { id: 'WRECK',    name: 'Naval Wreck Site',      color: AMBER,  summary: 'Recover hull tech (+7 TR, +2 research) via Salvage, honor via Preserve, or Publish inquiry.' },
  { id: 'MEMORIAL', name: 'Rescue & Aid Memorial', color: TEAL,   summary: 'Preserve (+6 Soft Power, +4 Stability), Salvage surplus (+6 TR), or Publish record.' },
  { id: 'DOSSIER',  name: 'Investigation Dossier', color: VIOLET, summary: 'Publish evidence (+5 Credibility, +4 Intel, −5 culprit Credibility), Preserve, or Salvage.' }
];
const LEGACY_TYPE_MAP = Object.fromEntries(LEGACY_TYPES_DEF.map(l => [l.id, l]));

const GEO_PROJECTS_DEF = [
  {
    id: 'GEO_CANAL_EXPANSION', name: 'Pan-Suez Super-Canal Expansion', color: TEAL, goal: 18, straits: ['suez', 'panama'],
    summary: 'Permanently boosts Suez & Panama base trade (+6), doubles canal capacity, and grants owner +4 TR/turn & +1 Delegate.'
  },
  {
    id: 'GEO_BYPASS_RAIL', name: 'Trans-Continental Bypass Railway', color: AMBER, goal: 18, straits: ['malacca', 'hormuz'],
    summary: 'Overland rail corridor permanently halves blockade losses across Malacca & Hormuz; owner gains +3 TR/turn on Container/Semis routes.'
  },
  {
    id: 'GEO_ENERGY_TERMINAL', name: 'Atlantic Alternative Energy Hub', color: BLUE, goal: 18, straits: ['natl'],
    summary: 'Permanently boosts North Atlantic trade (+5), generates +12 Oil/LNG equivalent per turn for owner, and halves Climate Storms.'
  }
];
const GEO_PROJECT_MAP = Object.fromEntries(GEO_PROJECTS_DEF.map(g => [g.id, g]));

const SCENARIOS_DEF = [
  { id: 'STANDARD',            name: 'Global Chokepoint (Standard)', seed: null,   defaultTurns: 15, summary: 'Balanced maritime order with open seas and full freedom of strategy.' },
  { id:'TWO_CANALS',name:'The Two Canal Crisis',seed:501975,defaultTurns:15,summary:'Suez opens contested. Reach three simultaneous Panama contracts before turn 10 and risk congestion. Pass turn 5 relief to avoid a 3 TR levy. Restore both canals for four of the last six turns.' },
  { id: 'HORMUZ_SHOCK',        name: 'Hormuz Energy Shock',          seed: 301947, defaultTurns: 30, summary: 'Global Oil stockpiles begin depleted with Hormuz contested and high Tension. Secure energy or build the Alternative Energy Hub.' },
  { id: 'SEMICONDUCTOR_SIEGE', name: 'Semiconductor Supply Siege',   seed: 448219, defaultTurns: 30, summary: 'Taiwan Strait opens contested with acute Semiconductor & Mineral shortages. Build supply substitution or the Bypass Railway.' },
  { id: 'COALITION_COLD_WAR',  name: 'Congress Coalition Cold War',  seed: 772105, defaultTurns: 30, summary: 'Rival blocs begin with polarized Policy Doctrines and contested Independent Authorities. Master Maritime Congress to prevail.' }
];
const SCENARIO_MAP = Object.fromEntries(SCENARIOS_DEF.map(sc => [sc.id, sc]));

// =========================================================================
// 2. DETERMINISTIC ENGINE: THEATER DECK, CAUSAL DEPENDENCY GRAPH, AUTONOMOUS MINISTRIES
// =========================================================================

export {
  MAP_SVG_URI, BLOCS_DEF, BLOC_MAP, MANDATES_DEF, STRAIT_TO_PORT,
  MINISTRIES_DEF, MINISTER_MAP, STRAITS_DEF, STRAIT_MAP, ORDERS_DEF, ORDER_MAP,
  COMBOS_DEF, STATE_STYLE, DEFCON_META, CRISIS_DECK, BLACK_SWANS, AI_CONFIG,
  CABLE_TWISTS, CAUSAL_RULES, SYNERGIES, SUMMIT_DEFS,
  CAMPAIGN_PRESETS_DEF, CAMPAIGN_PRESET_MAP, getSummitTurns, getVictoryMinTurn, getCampaignStage, getSummitDef,
  PORTS_DEF, PORT_MAP, PORT_RING, computeRouteLanes,
  CARGOS_DEF, CARGO_MAP, COVERAGE_DEF, COVERAGE_MAP,
  PORT_UPGRADES_DEF, PORT_UPGRADE_MAP, TREATY_TYPES_DEF, TREATY_TYPE_MAP,
  VICTORY_MIN_TURN, VICTORY_HOLD_TURNS, VICTORY_TRACKS_DEF, VICTORY_TRACK_MAP,
  DOCTRINES_DEF, DOCTRINE_MAP, DOCTRINE_BRANCH_MAP,
  CONGRESS_RESOLUTIONS_DEF, CONGRESS_RESOLUTION_MAP,
  INDEPENDENT_PORTS_DEF, INDEPENDENT_PORT_MAP,
  MEGAPROJECTS_DEF, MEGAPROJECT_MAP,
  SPECIALISTS_DEF, SPECIALIST_MAP,
  SECONDARY_OBJECTIVES_DEF, SECONDARY_OBJECTIVE_MAP,
  STRATEGIC_COMMODITIES_DEF, COMMODITY_MAP,
  RESEARCH_BRANCHES_DEF, TECHS_DEF, TECH_MAP,
  STRAIT_ADJACENCY, TASKFORCE_MISSIONS_DEF, TASKFORCE_MISSION_MAP,
  MAX_ACTIVE_WORLD_SHOCKS, WORLD_SHOCKS_DEF, WORLD_SHOCK_MAP,
  COVERT_OPS_DEF, COVERT_OP_MAP,
  LEGACY_TYPES_DEF, LEGACY_TYPE_MAP,
  GEO_PROJECTS_DEF, GEO_PROJECT_MAP,
  SCENARIOS_DEF, SCENARIO_MAP,
  TEAL, RED, BLUE, AMBER, VIOLET, BONE,
  applyExternalData, validateExternalData, exportRules
};
