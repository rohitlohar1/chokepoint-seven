// Keep geographic anchors fixed. Move the labels, with leader lines back to the anchors.
export const SEA_COLORS = {
  open: '#77d9bd', escorted: '#8ebfff', contested: '#ffc36e', blockaded: '#ff795f'
};

// Keep manual panning until the selection or available viewport changes.
export function syncChart(chart, viewport, id) {
  const width = viewport.clientWidth;
  if (!width || !chart.clientWidth) {
    delete viewport.dataset.focus;
    return;
  }
  layoutPins(chart);
  const key = [id, width, chart.clientWidth].join('/');
  if (viewport.dataset.focus === key) return;
  const anchor = chart.querySelector('.strait-btn[aria-pressed="true"]');
  if (!anchor) return;
  viewport.scrollLeft = chart.clientWidth * parseFloat(anchor.style.left) / 100 - width / 2;
  viewport.dataset.focus = key;
}

export function layoutPins(frame, projection) {
  const width = frame.clientWidth, height = frame.clientHeight;
  if (!width || !height) return;
  const pins = [...frame.querySelectorAll('.sea-name,.p1-port-pin,.cap-pin')];
  const priority = p => p.dataset.pickStrait ? (p.getAttribute('aria-pressed') === 'true' ? -1 : 0) : p.dataset.pickPort ? 1 : 2;
  pins.sort((a,b) => priority(a)-priority(b));
  const taken = [];
  const lines = [];
  const items = pins.map(pin => {
    const id = pin.dataset.pickStrait || pin.dataset.pickPort || pin.dataset.mapCap;
    const point = projection ? projection[id] : [
      parseFloat(pin.style.left) * width / 100, parseFloat(pin.style.top) * height / 100
    ];
    if (!point) return {pin};
    const [x,y] = point;
    const radius = pin.dataset.pickStrait ? 14 : 3;
    taken.push([x-radius,y-radius,x+radius,y+radius]);
    return {pin,x,y,w:pin.offsetWidth,h:pin.offsetHeight};
  });
  // Place straits first, then ports and flags. Search outward from each anchor.
  for (const {pin,x,y,w,h} of items) {
    pin.style.visibility = x == null ? 'hidden' : 'visible';
    if (x == null) continue;
    let left, top, placed = false;
    const isCap = pin.hasAttribute('data-map-cap');
    const gap = pin.dataset.pickStrait ? 19 : 8;
    const offsets = [[0,gap],[0,-gap-h],[w/2+gap,-h/2],[-w/2-gap,-h/2]];
    if (isCap) offsets.unshift([0,-h/2]);
    outer: for (let r=0; r<height; r+=h+4) {
      for (const dx of r ? [0,r,-r] : [0]) {
        for (const [a,b] of offsets) {
          left = Math.round(Math.max(4,Math.min(width-w-4,x-w/2+a+dx)));
          top = Math.round(y+b+(b<0?-r:r));
          if (top<4 || top+h>height-4) continue;
          if (!taken.some(([l,t,right,bottom]) =>
            left<right+3 && left+w>l-3 && top<bottom+3 && top+h>t-3 &&
            !(isCap && l===x-3 && t===y-3))) { placed = true; break outer; }
        }
      }
    }
    if (!placed) {
      pin.style.visibility = 'hidden';
      continue;
    }
    taken.push([left,top,left+w,top+h]);
    pin.style.transform = 'none';
    if (projection) {
      pin.style.left = left+'px';
      pin.style.top = top+'px';
    } else {
      pin.style.translate = (left-x)+'px '+(top-y)+'px';
    }
    if (isCap && Math.abs(left+w/2-x)<1 && Math.abs(top+h/2-y)<1) continue;
    const ink = pin.style.getPropertyValue('--sea') || '#cfc8ac';
    lines.push(`<path d="M${x},${y}L${left+w/2},${top+h/2}" stroke="${ink}" opacity=".65"/>`);
    if (!pin.dataset.pickStrait) lines.push(`<circle cx="${x}" cy="${y}" r="2" fill="${ink}"/>`);
  }
  frame.querySelector('.leaders').innerHTML = lines.join('');
}
