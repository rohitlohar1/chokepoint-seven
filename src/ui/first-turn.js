import { setDeskView } from './strategy-desk.js';
import '../styles/first-turn.css';

// Chapters follow the actual screen. Only desk navigation changes during a tour.
const chapters = {
  nations: [
    ['.grid.nations','Choose a starting position','Every nation has a home route and a permanent advantage. Select a flag to compare your opening resources and see the route on the globe.'],
    ['.nation','Read your advantage','Treasury pays for orders, stability protects your government and influence helps you negotiate. Your national ability applies throughout the campaign.'],
    ['.row','Set the difficulty','Standard is a good first campaign. Choose Cabinet opens the next step without starting the simulation.']
  ],
  cabinet: [
    ['.ministries','Four seats to fill','Treasury, defense, intelligence and foreign affairs each have one minister. A cabinet is already selected. Open a ministry to change its appointment.'],
    ['.candidates','Compare candidates','Select a portrait to appoint that minister. Check the benefit and compromise risk below before you commit.'],
    ['[data-act="launch"]','Take the chair','Begin campaign starts your first morning and replaces the local autosave. Use the menu to return to an existing campaign first if needed.']
  ],
  cable: [
    ['.paper','Your morning cable','Read the incident and check the confidence rating. A suspected nation may be innocent. You will choose a response, plan orders, then see what changed.'],
    ['.option[aria-pressed=true]','Weigh three responses','Pick A, B or C by clicking or pressing its key. The highlighted choice is your draft. Check the costs and risks under each response.'],
    ['.forecast','Check the forecast','The first number is your current value. The second includes immediate changes and cabinet bonuses. Future events and rival decisions can still change the result.'],
    ['[data-act="send-cable"]','Send your response','This applies your choice immediately and opens the situation room. You still have time to issue orders before the turn ends.']
  ],
  office: [
    ['.stations section','Welcome to the situation room','The desk shows the selected route, its trade volume and how many orders you have drafted. Your treasury and global tension are at the top.'],
    ['.world','World table','Click the route summary or model ship to pick a shipping route, choose a counterpart and draft up to two orders.'],
    ['.wire','Read the wire','The shipping wire shows route conditions and the latest available news. Check for closed routes before committing to trade.'],
    ['.phone','Call a minister','Choose one optional cabinet directive. Read its trade-offs and check the cooldown before using it.'],
    ['.files','Open state dossiers','Manage contracts, ports, diplomacy, research and national objectives here. These decisions can cost treasury in addition to your two orders.'],
    ['[data-scene="detail"]','Explore the strategy desk','Open Strategy desk for the full map, intelligence, victory tracks and order slip. Its tour walks through each tab. The highlighted button takes you to your next decision.']
  ],
  orders: [
    ['.routes','Select a route','Pick a lane here or on the globe. Open and escorted routes carry trade. Contested and blockaded routes put trade at risk.'],
    ['#counterpart','Choose a counterpart','Trade pacts and other rival orders use this nation. Route orders use the selected lane. Domestic orders apply to you.'],
    ['.grid.orders','Draft up to two orders','Click a card or press 1–8. Each costs one action point and the listed treasury. Click again to remove it. A third replaces the oldest. Try Invest and Trade Pact to see their combined bonus.'],
    ['[data-scene="review"]','Review before signing','Check the route, counterpart and costs. If extra deals or a vote need attention you will see the full strategy desk. Reviewing does not submit anything.']
  ],
  phone: [['.report','Emergency directives','Select one minister to queue a directive, or tap again to cancel. The effect resolves with your orders. A compromised minister may cause problems. Check the cabinet drawer for options.']],
  files: [['.report','Pick a dossier','Open a subject to work on it at the strategy desk. Changes you stage follow you back to the room. Check Staged before signing.']],
  news: [['.bulletin','Shipping bulletin','Scan the routes for disruptions. After the first resolution you can also browse the stories from the previous turn.']],
  review: [
    ['.paper','Check the order sheet','Check the counterpart and each order. The first treasury number is your order cost, the second is your available balance. Edit orders takes you back.'],
    ['[data-act="seal-transmit"]','Sign only when ready','This ends your turn. All nations act together, so the result may depend on rival choices. This guide never signs for you.']
  ],
  broadcast: [
    ['.bulletin h2','See what changed','Your orders and rival decisions have resolved. The numbered stories cover the main events. Read the current status of each shipping route below.'],
    ['[data-scene="detail"]','Investigate the outcome','Open Full report for the sequence of events, trade changes and rival actions. Compare these with the orders you signed.'],
    ['[data-act="continue-res"]','Ready for the next turn','Continue takes you to the next morning or a scheduled summit. Your completed turn is saved. Use Guide to revisit any screen.']
  ],
  desk: [
    ['header','The strategy desk','The timeline marks your current turn and upcoming summits. DEFCON follows global tension. The numbered lighting controls preview alert levels without changing the world.',1],
    ['.table-standings-list','Compare the councils','The list ranks nations by power. Your nation is on ivory. Select a rival to target it with orders and see its intelligence report.',0],
    ['.table-left-rail>div:last-child','Read the intelligence','TR is treasury, MIL military, STB stability, INF influence, INT intelligence and CRD credibility. The intercept below describes the selected rival. Low confidence means it may be wrong.',0],
    ['.turn-bar','Plan at your own pace','The highlighted button points to a suggested next decision. Counterpart opens the councils. Review orders lets you inspect your ballot, cabinet and staged deals or end with actions unused.',1],
    ['.p1-desk-tabs','Seven ways to act','The tabs open different parts of government. Badges flag active business and decisions. We will visit each one, then restore your starting view.',1],
    ['#table-map-stage','Choose your theater','Select a strait to direct route orders. Switch between the chart and globe and toggle lanes, routes and ports. The strip below the map explains your selection.',1,'ORDERS'],
    ['.table-hand-row','Spend your two actions','Each card costs one action point. Click or use keys 1–8. A second compatible order unlocks a combination bonus. Remove a card by selecting it again.',1,'ORDERS'],
    ['#p1-pane-CONTRACTS','Build a trade route','Choose different origin and destination ports, cargo, duration and coverage. Compare the projected return with the upfront cost and exposure before staging a contract.',1,'CONTRACTS'],
    ['#p1-pane-PORTS','Invest and negotiate','Inbox shows incoming proposals. Use New offer to negotiate and Active to check agreements. Home port upgrades cost treasury and have ongoing upkeep.',1,'PORTS'],
    ['.chamber','Read the assembly','Each dot is one delegate. Your delegation has an ivory outline. Select a section to inspect a nation. During a vote, teal supports the motion, coral opposes it and gold abstains.',1,'CONGRESS'],
    ['.motion','Make your vote count','Aye is the default when a motion is due. Change your ballot to see the forecast. Ties fail. With no motion on the floor you can sponsor one for next turn or skip it.',1,'CONGRESS'],
    ['#p1-pane-DOCTRINE','Shape national policy','Review the long-term benefits of each policy and its branches. Specialist careers provide additional advantages. Check costs and prerequisites before choosing.',1,'DOCTRINE'],
    ['#p1-pane-CAMPAIGN','Plan beyond this turn','Fund research, manage supplies and check fleet assignments. Other sections cover shocks, projects, legacies and covert operations. Review any active warnings first.',1,'CAMPAIGN'],
    ['#p1-body-VICTORY .p1-track-card','Understand victory','Each track lists several requirements. The percentage measures progress, not your chance to win. Compare your score with the leader and check when consecutive holds start counting.',1,'VICTORY'],
    ['#p1-body-VICTORY>.p1-grid-2:last-child','Know your mandate','Your mandate gives a permanent benefit and drawback. The secondary objective below the tracks offers a separate reward. Look for orders that advance both goals.',1,'VICTORY'],
    ['.table-right-rail>div:nth-child(2)','Verify your order slip','These slots show the orders and their targets. The counter shows remaining action points. Use × to remove a draft before you transmit.',2],
    ['#slip-combo','Check for synergy','Two compatible orders activate the bonus shown here. Other pairs still resolve individually.',2],
    ['#slip-pane-CABINET','Cabinet line','Select a portrait for an emergency directive. Check the cooldown and any compromise alerts. The selected directive resolves alongside your orders.',2,null,'CABINET'],
    ['#slip-pane-ULTIMATUM','Make a demand','An ultimatum is optional. Check the selected rival, stake and whether you plan to honour the threat or bluff. Leave it off if you are unsure.',2,null,'ULTIMATUM'],
    ['#slip-pane-STAGED','Audit extra actions','Review pending contracts, upgrades, votes and other commitments. These can spend treasury even after both order slots are full. Return to the relevant tab to edit them.',2,null,'STAGED'],
    ['[data-act="seal-transmit"]','Finish your plan','Confirm end turn submits your plan. In solo play the turn resolves immediately. In multiplayer you wait for other players. Your original view will now be restored.',2]
  ]
};
const storageKey='cp-field-guide';
const names={desk:'Strategy desk',office:'Situation room',cable:'Morning cable',orders:'World table',broadcast:'Turn report',review:'Authorization',phone:'Cabinet line',files:'Dossiers',news:'Wire',nations:'Nations',cabinet:'Cabinet'};

export function createFieldGuide(u,patchTable){
  let chapter, step, original, active=false, auto=true, frame;
  const seen=new Set();
  try {auto=localStorage.getItem(storageKey)!=='off'} catch {}
  const modal=document.createElement('dialog');
  modal.className='field-guide';
  modal.setAttribute('aria-labelledby','guide-heading');
  modal.innerHTML='<div class="guide-ring"></div><section><div class="guide-label"></div><h2 id="guide-heading"></h2><p></p><progress></progress><footer><button data-guide="skip">Skip tour</button><button data-guide="prev">Back</button><button data-guide="next">Next →</button></footer></section>';
  document.body.append(modal);
  const find=sel=>modal.querySelector(sel);
  const target=()=>document.querySelector('#app '+chapters[chapter][step][0]);
  const panel=find('section');
  function position(){
    if(!modal.open)return;
    const box=target()?.getBoundingClientRect();
    const w=modal.clientWidth,h=modal.clientHeight;
    const width=panel.offsetWidth,height=panel.offsetHeight;
    const ring=find('.guide-ring');
    const visible=box&&box.width&&box.height&&box.bottom>0&&box.right>0&&box.top<h&&box.left<w;
    ring.hidden=!visible;
    if(!visible){
      panel.style.left=(w-width)/2+'px';panel.style.top=(h-height)/2+'px';return;
    }
    const left=Math.max(4,box.left-4),top=Math.max(4,box.top-4);
    const right=Math.min(w-4,box.right+4),bottom=Math.min(h-4,box.bottom+4);
    Object.assign(ring.style,{left:left+'px',top:top+'px',width:right-left+'px',height:bottom-top+'px'});
    const x=right+width+28<w?right+14:left>width+28?left-width-14:Math.max(10,Math.min(w-width-10,(left+right-width)/2));
    const y=x>right||x+width<left?(top+bottom-height)/2:top>height+28?top-height-14:bottom+height+28<h?bottom+14:(top+bottom)/2>h/2?12:h-height-12;
    panel.style.left=x+'px';panel.style.top=Math.max(10,Math.min(h-height-10,y))+'px';
  }
  function show(){
    const steps=chapters[chapter];
    const [,heading,body,view,tab,slip]=steps[step];
    if(chapter==='desk'){
      setDeskView(view);
      if(tab||slip){
        if(tab)u.tableTab=tab;
        if(tab==='CONGRESS')u.congressSubTab='FLOOR';
        if(slip)u.slipTab=slip;
        patchTable();
      }
    }
    find('.guide-label').textContent=names[chapter]+'   /   '+(step+1)+' of '+steps.length;
    find('h2').textContent=heading;
    find('p').textContent=body;
    find('progress').max=steps.length;
    find('progress').value=step+1;
    find('[data-guide=prev]').disabled=!step;
    find('[data-guide=next]').textContent=step===steps.length-1?'Got it': 'Next →';
    if(!modal.open)modal.showModal();
    target()?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    position();
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(position);
    find('[data-guide=next]').focus({preventScroll:true});
  }
  function remember(){
    auto=false;
    try{localStorage.setItem(storageKey,'off')}catch{}
  }
  function close(skip){
    modal.close();
    if(original&&document.querySelector('#app .strategy')){
      u.tableTab=original.tab;
      u.congressSubTab=original.congress;
      u.slipTab=original.slip;
      setDeskView(original.view);
      patchTable();
    }
    original=null;
    if(active&&(skip||chapter==='broadcast')){remember();active=false}
  }
  function open(key){
    if(!chapters[key]||modal.open)return;
    chapter=key;
    seen.add(key);
    step=0;
    if(key==='desk')original={tab:u.tableTab,congress:u.congressSubTab,slip:u.slipTab,view:document.querySelector('#app .strategy').dataset.view};
    show();
  }
  function next(){
    if(step+1===chapters[chapter].length)return close(false);
    step++;show();
  }
  modal.addEventListener('cancel',e=>{e.preventDefault();close(true)});
  modal.addEventListener('click',e=>{
    const key=e.target.dataset.guide;
    if(key==='next')next();
    if(key==='prev'&&step>0){step--;show()}
    if(key==='skip')close(true);
  });
  modal.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='ArrowRight')next();
    if(e.key==='ArrowLeft'&&step>0){step--;show()}
  });
  window.addEventListener('resize',position);
  window.addEventListener('scroll',position,true);
  modal.setAttribute('aria-describedby','guide-body');
  find('p').id='guide-body';
  find('h2').setAttribute('aria-live','polite');
  const current=()=>document.querySelector('#app .strategy')?'desk':Object.keys(chapters).find(k=>document.querySelector('#app .film.'+k));
  document.addEventListener('click',e=>{
    if(e.target.closest('[data-guide-open]'))open(current());
    if(e.target.closest('[data-guide-start]')){active=true;seen.clear()}
  },true);
  return {
    sync(){
      const key=current();
      if(!key||u.coachActive||u.mode!=='SOLO')return;
      if(key==='cable'&&u.state.turn===1&&auto)active=true;
      if(u.state?.turn>1&&active){remember();active=false}
      if(key==='nations'&&!active)return;
      if(active&&(!u.state||u.state.turn===1)&&!seen.has(key)){
        requestAnimationFrame(()=>{if(current()===key&&!seen.has(key))open(key)});
      }
    },
    reset(){modal.close();original=null;active=false;seen.clear()},
    get open(){return modal.open}
  };
}
