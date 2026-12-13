import { escapeHTML as esc } from './relay-room.js';

const rank = { AYE:0, ABSTAIN:1, NAY:2 };
const labels = { AYE:'Aye', ABSTAIN:'Abstain', NAY:'Nay', OPEN:'Uncommitted' };

// Each arc is one delegation. Each brass stud along its rim is one vote.
export function chamber(delegations, voting) {
  const total=delegations.reduce((n,d)=>n+d.del,0);
  const tally={AYE:0,NAY:0,ABSTAIN:0,OPEN:0};
  const sorted=[...delegations].sort((a,b)=>voting?rank[a.vote]-rank[b.vote]:0);
  const point=(r,angle)=>[320-r*Math.cos(angle),311-r*Math.sin(angle)];
  let used=0;
  const seats=sorted.map(d=>{
    tally[d.vote]+=d.del;
    const from=Math.PI*used/total;
    used+=d.del;
    const to=Math.PI*used/total;
    const middle=(from+to)/2;
    const [x,y]=point(215,middle);
    const path=`M${point(298,from)} A298 298 0 0 1 ${point(298,to)} L${point(149,to)} A149 149 0 0 0 ${point(149,from)}Z`;
    const studs=Array.from({length:d.del},(_,i)=>{
      const [a,b]=point(272,from+(i+.5)*Math.PI/total);
      return `<circle cx="${a}" cy="${b}" r="${Math.min(6,290/total)}"/>`;
    }).join('');
    return `<g data-seat="${esc(d.id)}" class="seat ${d.vote} ${d.isMe?'own':''}" role="button" tabindex="0" aria-label="${esc(d.name)}, ${d.del} delegates, ${labels[d.vote]}">
      <path d="${path}"/>${studs}<text x="${x}" y="${y+6}" font-size="${Math.min(19,145*d.del/total*5)}">${esc(d.code)}</text></g>`;
  }).join('');
  const lead=tally.AYE>tally.NAY;
  const result=voting?(lead?'Passes':'Fails'):'Delegates';
  return `<section class="chamber">
    <div class="session-tag">${voting?'Projected vote':'Assembly seats'}</div>
    <svg viewBox="0 0 640 327" role="group" aria-label="Delegates by nation">
      <path d="M13 311 A307 307 0 0 1 627 311 M178 311 A142 142 0 0 1 462 311" stroke="#bd9559" fill="none"/>
      ${seats}
      <text x="320" y="231" class="result-key">${voting?'FORECAST':'IN SESSION'}</text>
      <text x="320" y="286" class="verdict">${voting?result:total+' seats'}</text>
    </svg>
    ${voting?`<div class="tally" aria-live="polite">${['AYE','ABSTAIN','NAY'].map(v=>`<span class="${v}"><i></i>${labels[v]} <b>${tally[v]}</b></span>`).join('')}</div>
    <p>More Ayes than Nays passes the motion. A tie defeats it.</p>`:''}
    <div class="seat-note" aria-live="polite">${sorted.map(d=>`<div data-delegation="${esc(d.id)}" ${d.isMe?'':'hidden'}><b>${esc(d.name)} · ${d.del} votes</b> ${voting?labels[d.vote]+' · '+esc(d.reason):'Select a delegation to see its voting power.'}</div>`).join('')}</div>
  </section>`;
}

export function bindChamber(root){
  function inspect(e){
    const seat=e.target.closest('[data-seat]');
    if(!seat)return;
    const parent=seat.closest('.chamber');
    parent.querySelectorAll('[data-seat]').forEach(el=>el.classList.toggle('inspected',el===seat));
    parent.querySelectorAll('[data-delegation]').forEach(el=>el.hidden=el.dataset.delegation!==seat.dataset.seat);
  }
  for(const event of ['pointerover','click','focusin'])root.addEventListener(event,inspect);
  root.addEventListener('keydown',e=>{
    if(e.target.closest('[data-seat]')&&['Enter',' '].includes(e.key)){e.preventDefault();inspect(e)}
  });
}
