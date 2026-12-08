import DEFAULT_RULES from '../../public/chokepoint-data.json' with { type: 'json' };
// =========================================================================
// 1. CACHED MAP BLOB + DATA (12 BLOCS, 4 MINISTRIES x 5 MINISTERS, 16 CRISES)
// =========================================================================
const MAP_SVG_URI = new URL('../assets/world-map.svg',import.meta.url).href;

const TEAL = '#2FD6B5', BLUE = '#5B8CFF', AMBER = '#FFB627', RED = '#FF5436', VIOLET = '#B58CFF', BONE = '#F2EFE6';

// theater: 'INDO_PAC' | 'MID_MED' | 'ATL_AM' (drives theater-weighted opening crisis deck!)
const BLOCS_DEF = [
  { id: 'NAU', code: 'AMC', name: 'Americas Compact',      home: 'N. ATLANTIC', homeId: 'natl',    theater: 'ATL_AM',   capXY: [275, 195], passive: 'Deep Water',      text: 'Your escorts also shield the neighbouring strait.', radar: [8,9,7,7,6,9], flag: 'linear-gradient(90deg,#5B8CFF 50%,#F2EFE6 50%)', stats: { treasury: 44, military: 32, stability: 68, influence: 23, intel: 16, cred: 74 }, personality: 'HAWK' },
  { id: 'EUF', code: 'EMU', name: 'Euro-Med Union',        home: 'SUEZ',        homeId: 'suez',    theater: 'MID_MED',  capXY: [575, 165], passive: 'Standard Setter', text: 'Every trade pact pays you 1 extra Treasury.',       radar: [9,5,6,8,7,5], flag: 'linear-gradient(#5B8CFF 33%,#FFB627 33% 66%,#5B8CFF 66%)', stats: { treasury: 46, military: 20, stability: 66, influence: 22, intel: 14, cred: 78 }, personality: 'DIPLOMAT' },
  { id: 'ERF', code: 'EUR', name: 'Eurasian Directorate',  home: 'N. ATLANTIC', homeId: 'natl',    theater: 'ATL_AM',   capXY: [715, 130], passive: 'Cold Reach',      text: 'Blockading the North Atlantic costs no Stability.', radar: [5,9,8,6,5,6], flag: 'linear-gradient(160deg,#F2EFE6 50%,#FF5436 50%)', stats: { treasury: 32, military: 31, stability: 58, influence: 16, intel: 18, cred: 62 }, personality: 'HAWK' },
  { id: 'GEB', code: 'AGC', name: 'Arabian Gulf Council',  home: 'HORMUZ',      homeId: 'hormuz',  theater: 'MID_MED',  capXY: [708, 275], passive: 'Spigot',          text: 'When Hormuz is disrupted, your Treasury rises.',    radar: [9,5,6,6,6,5], flag: 'conic-gradient(#FFB627 25%,#4A5578 0 50%,#FFB627 0 75%,#4A5578 0)', stats: { treasury: 48, military: 22, stability: 62, influence: 18, intel: 13, cred: 66 }, personality: 'MERCHANT' },
  { id: 'EAR', code: 'EPM', name: 'East Pacific Mandate',  home: 'TAIWAN',      homeId: 'taiwan',  theater: 'INDO_PAC', capXY: [935, 225], passive: 'Shipyard',        text: 'Mobilize yields 1 extra Military.',                 radar: [8,9,7,6,6,7], flag: 'radial-gradient(circle,#F2EFE6 20px,#FF5436 21px)', stats: { treasury: 44, military: 33, stability: 63, influence: 24, intel: 16, cred: 68 }, personality: 'HAWK' },
  { id: 'SAU', code: 'BDL', name: 'Bharat–Deccan League',  home: 'MALACCA',     homeId: 'malacca', theater: 'INDO_PAC', capXY: [805, 285], passive: 'Non-Aligned',     text: 'Sanctions against you are halved.',                 radar: [7,7,6,7,6,6], flag: 'linear-gradient(#FFB627 50%,#2FD6B5 50%)', stats: { treasury: 39, military: 26, stability: 64, influence: 17, intel: 14, cred: 72 }, personality: 'DIPLOMAT' },
  { id: 'PRC', code: 'NUS', name: 'Malacca Nusantara',     home: 'MALACCA',     homeId: 'malacca', theater: 'INDO_PAC', capXY: [910, 380], passive: 'Toll Keeper',     text: '+2 Treasury every turn Malacca stays open.',        radar: [8,4,5,6,7,5], flag: 'linear-gradient(90deg,#2FD6B5 25%,#070A12 25% 50%,#2FD6B5 50% 75%,#070A12 75%)', stats: { treasury: 38, military: 21, stability: 64, influence: 17, intel: 12, cred: 70 }, personality: 'MERCHANT' },
  { id: 'LVM', code: 'BLA', name: 'Bosphorus–Levant Axis', home: 'SUEZ',        homeId: 'suez',    theater: 'MID_MED',  capXY: [650, 215], passive: 'Gatekeeper',      text: 'One free reveal of traffic through Suez.',          radar: [5,7,8,6,5,6], flag: 'radial-gradient(circle,#FF5436 12px,#F2EFE6 13px 26px,#5B8CFF 27px)', stats: { treasury: 33, military: 25, stability: 59, influence: 13, intel: 17, cred: 64 }, personality: 'OPPORTUNIST' },
  { id: 'SAP', code: 'MAP', name: 'Mercosur–Andes Pact',   home: 'PANAMA',      homeId: 'panama',  theater: 'ATL_AM',   capXY: [375, 435], passive: 'Breadbasket',     text: 'Stability never falls more than 2 in a turn.',      radar: [6,4,4,5,9,4], flag: 'linear-gradient(60deg,#5B8CFF 33%,#F2EFE6 33% 66%,#FF5436 66%)', stats: { treasury: 35, military: 17, stability: 76, influence: 11, intel: 10, cred: 74 }, personality: 'MERCHANT' },
  { id: 'ACB', code: 'PAA', name: 'Pan-African Assembly',  home: 'SUEZ',        homeId: 'suez',    theater: 'MID_MED',  capXY: [635, 365], passive: 'Bloc Vote',       text: '+1 summit vote for every 2 Influence.',             radar: [5,4,5,9,6,5], flag: 'conic-gradient(from 45deg,#2FD6B5 25%,#FFB627 0 50%,#FF5436 0 75%,#B58CFF 0)', stats: { treasury: 31, military: 16, stability: 62, influence: 19, intel: 12, cred: 72 }, personality: 'DIPLOMAT' },
  { id: 'NAC', code: 'NMA', name: 'Nile–Maghreb Accord',   home: 'SUEZ',        homeId: 'suez',    theater: 'MID_MED',  capXY: [590, 265], passive: 'Canal Rights',    text: '+2 Influence while Suez stays open.',               radar: [6,5,5,7,6,4], flag: 'linear-gradient(90deg,#B58CFF 33%,#F2EFE6 33% 66%,#B58CFF 66%)', stats: { treasury: 34, military: 19, stability: 60, influence: 12, intel: 11, cred: 66 }, personality: 'OPPORTUNIST' },
  { id: 'IPC', code: 'ACA', name: 'Aukus–Coral Alliance',  home: 'TAIWAN',      homeId: 'taiwan',  theater: 'INDO_PAC', capXY: [1015, 455], passive: 'Listening Posts', text: 'Your espionage cannot be traced.',                  radar: [4,5,9,5,7,6], flag: 'linear-gradient(135deg,#FF8A70 30%,#2FD6B5 30% 70%,#FF8A70 70%)', stats: { treasury: 30, military: 20, stability: 68, influence: 8, intel: 22, cred: 74 }, personality: 'DIPLOMAT' }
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

// =========================================================================
// 2. DETERMINISTIC ENGINE: THEATER DECK, CAUSAL DEPENDENCY GRAPH, AUTONOMOUS MINISTRIES
// =========================================================================

export { MAP_SVG_URI, BLOCS_DEF, BLOC_MAP, MINISTRIES_DEF, MINISTER_MAP, STRAITS_DEF, STRAIT_MAP, ORDERS_DEF, ORDER_MAP, COMBOS_DEF, STATE_STYLE, DEFCON_META, CRISIS_DECK, BLACK_SWANS, AI_CONFIG, CABLE_TWISTS, CAUSAL_RULES, SYNERGIES, SUMMIT_DEFS, TEAL, RED, BLUE, AMBER, VIOLET, BONE, applyExternalData, validateExternalData, exportRules };
