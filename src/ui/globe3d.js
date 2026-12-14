import { SEA_COLORS } from './atlas.js';
import * as THREE from 'three';
import * as topojson from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-110m.json';
import { STRAITS_DEF, TEAL, BLUE, AMBER } from '../game/data.js';

// Real geographic coordinates (lat, lon in degrees) for the 6 chokepoints & ports
const STRAIT_LATLON = {
  panama:  [9.0,  -79.5],
  natl:    [47.5, -24.0],
  suez:    [30.0,  32.5],
  hormuz:  [26.5,  56.3],
  malacca: [2.5,  101.5],
  taiwan:  [24.0, 119.5]
};

// Representative centers of the game's fictional blocs.
const BLOC_LATLON = {
  NAU:[41,-98], EUF:[48,9], ERF:[57,66], GEB:[24,46],
  EAR:[36,111], SAU:[21,78], PRC:[-5,111], LVM:[38,35],
  SAP:[-20,-58], ACB:[2,19], NAC:[28,11], IPC:[-25,135]
};

const PORT_LATLON = {
  BAL: [8.95,  -79.55],
  ROT: [51.9,    4.5],
  PSA: [31.25,  32.3],
  FUJ: [25.12,  56.33],
  SIN: [1.26,  103.82],
  KAO: [22.61, 120.28]
};

// Geographic region & major country labels baked onto the world texture for clear orientation
const MAP_REGION_LABELS = [
  ['CANADA', 58, -106, 13],
  ['USA', 39, -99, 15],
  ['MEXICO', 23, -102, 11],
  ['BRAZIL', -11, -52, 15],
  ['ARGENTINA', -36, -65, 11],
  ['EUROPE', 50, 13, 13],
  ['UK', 54, -2, 10],
  ['RUSSIA', 62, 92, 16],
  ['AFRICA', 8, 21, 15],
  ['EGYPT', 26, 29, 10],
  ['S. AFRICA', -29, 24, 11],
  ['SAUDI ARABIA', 24, 45, 11],
  ['IRAN', 33, 53, 10],
  ['INDIA', 22, 79, 14],
  ['CHINA', 36, 103, 15],
  ['JAPAN', 37, 139, 11],
  ['INDONESIA', -3, 115, 11],
  ['AUSTRALIA', -25, 134, 15],
  ['GREENLAND', 73, -42, 11]
];

const LAND_SHADES = ['#656e60', '#596456', '#707569', '#646855', '#727765', '#545f57'];

// Exact match to Three.js SphereGeometry UV-to-XYZ mapping (verified against three@0.187)
function latLonToVec3(lat, lon, radius = 1) {
  const theta = (90 - lat) * (Math.PI / 180);
  const phi = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(theta) * Math.cos(phi),
     radius * Math.cos(theta),
     radius * Math.sin(theta) * Math.sin(phi)
  );
}

function latLonToRotation(lat, lon) {
  const v = latLonToVec3(lat, lon, 1).normalize();
  const rotY = -Math.atan2(v.x, v.z);
  const rotX = Math.asin(Math.max(-0.72, Math.min(0.72, v.y))) * 0.78;
  return { rotY, rotX };
}

// Project [lon, lat] to equirectangular canvas coordinates
function lonLatToXY(lon, lat, w, h) {
  return [((lon + 180) / 360) * w, ((90 - lat) / 180) * h];
}

// Trace GeoJSON polygon ring safely across the ±180° antimeridian
function traceGeoRing(ctx, ring, w, h, closePath = true) {
  if (!ring || ring.length < 2) return;
  let prevLon = ring[0][0];
  let [x0, y0] = lonLatToXY(prevLon, ring[0][1], w, h);
  ctx.moveTo(x0, y0);
  for (let i = 1; i < ring.length; i++) {
    const lon = ring[i][0], lat = ring[i][1];
    const [x, y] = lonLatToXY(lon, lat, w, h);
    if (Math.abs(lon - prevLon) > 180) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
    prevLon = lon;
  }
  if (closePath) ctx.closePath();
}

function traceMultiLine(ctx, lines, w, h) {
  for (const line of lines) {
    traceGeoRing(ctx, line, w, h, false);
  }
}

// Cache decoded Natural Earth 110m geometry & generated PBR canvas sources once per session
let CACHED_GEO = null;
function getWorldGeo() {
  if (CACHED_GEO) return CACHED_GEO;
  const countries = topojson.feature(countriesAtlas, countriesAtlas.objects.countries);
  const borders = topojson.mesh(countriesAtlas, countriesAtlas.objects.countries, (a, b) => a !== b);
  const coastlines = topojson.mesh(countriesAtlas, countriesAtlas.objects.countries, (a, b) => a === b);
  CACHED_GEO = { countries, borders, coastlines };
  return CACHED_GEO;
}

let CACHED_MAP_CANVASES = null;
function getEarthMapCanvases() {
  if (CACHED_MAP_CANVASES) return CACHED_MAP_CANVASES;
  const { countries, borders, coastlines } = getWorldGeo();

  // 1. Albedo / Diffuse Map (2048x1024 sRGB)
  const W = 2048, H = 1024;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = W; diffCanvas.height = H;
  const ctx = diffCanvas.getContext('2d');

  // Deep naval ocean gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, H);
  oceanGrad.addColorStop(0.0, '#061017');
  oceanGrad.addColorStop(0.25, '#0e222a');
  oceanGrad.addColorStop(0.5, '#183741');
  oceanGrad.addColorStop(0.75, '#0e222a');
  oceanGrad.addColorStop(1.0, '#061017');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle lat/lon tactical graticule over ocean
  ctx.strokeStyle = 'rgba(154, 201, 210, 0.16)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * W;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * H;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(182, 204, 192, 0.28)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();

  // Fill every country polygon with high-contrast slate-teal tones
  countries.features.forEach((feat, idx) => {
    const g = feat.geometry;
    if (!g) return;
    const shade = LAND_SHADES[(Number(feat.id) || idx) % LAND_SHADES.length];
    ctx.fillStyle = shade;
    ctx.beginPath();
    if (g.type === 'Polygon') {
      for (const ring of g.coordinates) traceGeoRing(ctx, ring, W, H, true);
    } else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates) {
        for (const ring of poly) traceGeoRing(ctx, ring, W, H, true);
      }
    }
    ctx.fill();
  });

  // Crisp national borders between countries
  ctx.strokeStyle = 'rgba(224, 208, 161, 0.58)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  if (borders.type === 'MultiLineString') traceMultiLine(ctx, borders.coordinates, W, H);
  else if (borders.type === 'LineString') traceGeoRing(ctx, borders.coordinates, W, H, false);
  ctx.stroke();

  // Double-pass luminous coastline so continents & islands pop unmistakably
  ctx.save();
  ctx.strokeStyle = 'rgba(182, 204, 192, 0.34)';
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  if (coastlines.type === 'MultiLineString') traceMultiLine(ctx, coastlines.coordinates, W, H);
  else if (coastlines.type === 'LineString') traceGeoRing(ctx, coastlines.coordinates, W, H, false);
  ctx.stroke();

  ctx.strokeStyle = '#bbb694';
  ctx.lineWidth = 1.45;
  ctx.stroke();
  ctx.restore();

  // Crisp subtle region/country labels on land
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [label, lat, lon, size] of MAP_REGION_LABELS) {
    const [x, y] = lonLatToXY(lon, lat, W, H);
    ctx.font = `700 ${size}px "IBM Plex Mono", monospace`;
    ctx.fillStyle = 'rgba(7, 12, 24, 0.85)';
    ctx.fillText(label, x + 1, y + 1);
    ctx.fillStyle = 'rgba(218, 238, 248, 0.82)';
    ctx.fillText(label, x, y);
  }
  ctx.restore();

  // 2. Emissive Map (1024x512 sRGB) — keeps countries & coastlines luminous even on shadow limb
  const EW = 1024, EH = 512;
  const emisCanvas = document.createElement('canvas');
  emisCanvas.width = EW; emisCanvas.height = EH;
  const ectx = emisCanvas.getContext('2d');
  ectx.fillStyle = '#030607';
  ectx.fillRect(0, 0, EW, EH);

  countries.features.forEach((feat) => {
    const g = feat.geometry;
    if (!g) return;
    ectx.fillStyle = '#292921';
    ectx.beginPath();
    if (g.type === 'Polygon') {
      for (const ring of g.coordinates) traceGeoRing(ectx, ring, EW, EH, true);
    } else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates) {
        for (const ring of poly) traceGeoRing(ectx, ring, EW, EH, true);
      }
    }
    ectx.fill();
  });
  ectx.strokeStyle = 'rgba(210, 181, 139, 0.42)';
  ectx.lineWidth = 0.7;
  ectx.beginPath();
  if (borders.type === 'MultiLineString') traceMultiLine(ectx, borders.coordinates, EW, EH);
  ectx.stroke();

  ectx.strokeStyle = '#d6b780';
  ectx.lineWidth = 1.2;
  ectx.beginPath();
  if (coastlines.type === 'MultiLineString') traceMultiLine(ectx, coastlines.coordinates, EW, EH);
  ectx.stroke();

  // 3. Scalar Bump Map & Roughness Map (1024x512 NoColorSpace)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = EW; bumpCanvas.height = EH;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#242424'; // ocean base
  bctx.fillRect(0, 0, EW, EH);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = EW; roughCanvas.height = EH;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#606060'; // smooth specular ocean (~0.38 roughness)
  rctx.fillRect(0, 0, EW, EH);

  countries.features.forEach((feat) => {
    const g = feat.geometry;
    if (!g) return;
    const drawPolys = (c) => {
      c.beginPath();
      if (g.type === 'Polygon') {
        for (const ring of g.coordinates) traceGeoRing(c, ring, EW, EH, true);
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          for (const ring of poly) traceGeoRing(c, ring, EW, EH, true);
        }
      }
      c.fill();
    };
    bctx.fillStyle = '#E8E8E8'; // raised landmasses
    drawPolys(bctx);
    rctx.fillStyle = '#D8D8D8'; // matte land (~0.85 roughness)
    drawPolys(rctx);
  });

  CACHED_MAP_CANVASES = { diffCanvas, emisCanvas, bumpCanvas, roughCanvas };
  return CACHED_MAP_CANVASES;
}

// Create a crisp floating tactical label sprite (SRGBColorSpace, toneMapped: false)
function makeLabelSprite(title, accentHex, selected = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  function redraw(text, color, isSel) {
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    const textW = Math.ceil(ctx.measureText(text).width);
    const padX = 16;
    const boxW = Math.min(246, Math.max(96, textW + padX * 2 + 16));
    const boxH = 40;
    const x = (256 - boxW) / 2;
    const y = (64 - boxH) / 2;

    ctx.fillStyle = isSel ? 'rgba(11, 20, 38, 0.96)' : 'rgba(7, 12, 24, 0.88)';
    ctx.fillRect(x, y, boxW, boxH);
    ctx.strokeStyle = isSel ? '#F2EFE6' : color;
    ctx.lineWidth = isSel ? 3 : 2;
    ctx.strokeRect(x, y, boxW, boxH);

    // Status accent bar
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 8, boxH);

    ctx.fillStyle = isSel ? '#FFFFFF' : '#E8EEF8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 16, y + boxH / 2 + 1);
  }

  redraw(title, accentHex, selected);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.36, 0.09, 1);
  sprite.renderOrder = 10;

  return {
    sprite,
    tex,
    mat,
    update(text, color, isSel) {
      redraw(text, color, isSel);
      tex.needsUpdate = true;
    }
  };
}

// Graceful Canvas 2D fallback if WebGL is unavailable
const laneStops = ['panama','natl','suez','hormuz','malacca','taiwan'];

// Stylized sea corridors between the six game locations.
const via={
  panama:[[15,-77],[18,-74],[22,-70],[31,-52]],
  natl:[[36,-7],[36,-4],[38,5],[36,12],[34,22],[32,32]],
  suez:[[27,34],[13,43],[12,48],[17,60],[24,60]],
  hormuz:[[24,59],[5,73],[5,81],[6,94],[5,99]],
  malacca:[[1.1,103.8],[2,105],[13,114],[21,118]],
  taiwan:[[21,123],[25,148],[22,175],[18,-155],[10,-100],[6,-81]]
};
const corridors=laneStops.map((id,i)=>({
  id, stops:[STRAIT_LATLON[id],...via[id],STRAIT_LATLON[laneStops[(i+1)%laneStops.length]]]
}));

// One pointer controller for both renderers. Count total travel so slow
// drags and lifting one finger after a pinch never trigger a selection.
function bindOrbit(canvas,{rotate,zoom,pick,reset}) {
  const points=new Map();
  let moved=false, distance=0;
  canvas.tabIndex=0;
  canvas.setAttribute('aria-label','World globe. Arrow keys rotate, plus and minus zoom, Home recenters.');
  const span=()=>{
    const [a,b]=points.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  canvas.onpointerdown=e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    moved=points.size>1;
    distance=0;
    canvas.style.cursor='grabbing';
  };
  canvas.onpointermove=e=>{
    const point=points.get(e.pointerId);
    if(!point)return;
    const before=points.size===2?span():0;
    const dx=e.clientX-point.x,dy=e.clientY-point.y;
    point.x=e.clientX;
    point.y=e.clientY;
    distance+=Math.hypot(dx,dy);
    if(distance>5)moved=true;
    if(points.size===1&&moved)rotate(dx,dy);
    if(before>0)zoom((before-span())/Math.max(140,before));
  };
  const release=e=>{
    const tap=points.has(e.pointerId)&&!moved;
    points.delete(e.pointerId);
    if(!points.size)canvas.style.cursor='grab';
    if(tap&&e.type==='pointerup')pick(e);
  };
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=release;
  canvas.onwheel=e=>{
    if(!e.deltaY)return;
    e.preventDefault();
    zoom(THREE.MathUtils.clamp(e.deltaY*(e.deltaMode?0.025:0.00075),-.15,.15));
  };
  canvas.onkeydown=e=>{
    const moves={ArrowLeft:[-34,0],ArrowRight:[34,0],ArrowUp:[0,-30],ArrowDown:[0,30]};
    if(moves[e.key])rotate(...moves[e.key]);
    else if(e.key==='Home')reset();
    else if(['+','=','-'].includes(e.key))zoom(e.key==='-' ? .12 : -.12);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
}

function mountFallbackGlobe(container, opts) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block;cursor:grab;touch-action:none';
  container.replaceChildren(canvas);
  const ctx = canvas.getContext('2d');
  const { diffCanvas } = getEarthMapCanvases();
  const { width: W, height: H } = diffCanvas;
  const pixels = new Uint32Array(diffCanvas.getContext('2d').getImageData(0,0,W,H).data.buffer);
  const rad = Math.PI / 180;
  const colors = {};
  let selected = opts.selectedStrait || 'malacca', layers = opts.layers || {lanes:true}, contracts = [];
  let longitude = 0, scale = 1, points = {}, paused = false, raf = 0;
  let image, offsets, output;

  // Cache the inverse projection. Rotation only shifts the texture column.
  function prepare(size) {
    image = ctx.createImageData(size,size);
    output = new Uint32Array(image.data.buffer);
    offsets = new Int32Array(size*size).fill(-1);
    for (let row=0; row<size; row++) {
      const y = 1 - (2*row+1)/size;
      const v = Math.floor((.5 - Math.asin(y)/Math.PI)*H);
      for (let col=0; col<size; col++) {
        const x = (2*col+1)/size - 1;
        const z2 = 1 - x*x - y*y;
        if (z2 < 0) continue;
        const u = Math.floor((.5 + Math.atan2(x,Math.sqrt(z2))/(2*Math.PI))*W);
        offsets[row*size+col] = v*W+u;
      }
    }
  }

  function draw() {
    raf = 0;
    const w = container.clientWidth, h = container.clientHeight;
    if (paused || !w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const cx = w/2, cy = h/2, r = Math.max(1,Math.round(Math.min(w,h)*.42*scale));
    if (image?.width !== 2*r) prepare(2*r);
    const shift = Math.round(longitude*W/360);
    // The 2048-wide source texture wraps at the international date line.
    for (let i=0; i<offsets.length; i++) {
      const offset = offsets[i];
      if (offset >= 0) output[i] = pixels[(offset & ~(W-1)) + ((offset+shift) & (W-1))];
    }
    ctx.clearRect(0,0,w,h);
    ctx.putImageData(image,Math.round(cx-r),Math.round(cy-r));
    ctx.strokeStyle = '#77d9bd88';
    ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.stroke();

    points = {};
    for (const [id,[lat,lon]] of Object.entries({...STRAIT_LATLON,...PORT_LATLON,...BLOC_LATLON})) {
      const angle = (lon-longitude)*rad;
      if (Math.cos(angle) < 0) continue;
      const x = cx + r*Math.cos(lat*rad)*Math.sin(angle), y = cy - r*Math.sin(lat*rad);
      if (x>0 && x<w && y>0 && y<h) points[id] = [x,y];
    }
    function connect(a,b,color) {
      if (!points[a] || !points[b]) return;
      ctx.strokeStyle = color;
      ctx.beginPath(); ctx.moveTo(...points[a]); ctx.lineTo(...points[b]); ctx.stroke();
    }
    ctx.setLineDash([4,4]);
    if (layers.lanes) for(const {id,stops} of corridors) {
      ctx.beginPath();
      ctx.strokeStyle=colors[id] || SEA_COLORS.open;
      let visible=false;
      for(const [lat,lon] of stops){
        const angle=(lon-longitude)*rad;
        if(Math.cos(angle)<0){visible=false;continue}
        const x=cx+r*Math.cos(lat*rad)*Math.sin(angle),y=cy-r*Math.sin(lat*rad);
        if(visible)ctx.lineTo(x,y);
        else ctx.moveTo(x,y);
        visible=true;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (layers.contracts) for (const c of contracts) {
      connect(c.originId,c.destId,c.coverage === 'ESCORTED' ? BLUE : c.coverage === 'INSURED' ? TEAL : AMBER);
    }
    for (const id of laneStops) {
      if (!points[id]) continue;
      ctx.fillStyle = colors[id] || SEA_COLORS.open;
      ctx.beginPath(); ctx.arc(...points[id],id===selected ? 6 : 4,0,Math.PI*2); ctx.fill();
    }
    opts.onProject?.(points);
    if (opts.autoSpin !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches && canvas.style.cursor!=='grabbing') { longitude += .22; invalidate(); }
  }
  function invalidate() {
    if (!paused && !raf) raf = requestAnimationFrame(draw);
  }
  function zoom(action) {
    scale = action === 'reset' ? 1 : THREE.MathUtils.clamp(scale+(action==='in' ? .15 : -.15),.7,1.6);
    invalidate();
  }
  bindOrbit(canvas,{
    rotate(dx){longitude-=dx*180/(image?.width||300);invalidate();},
    zoom(delta){scale=THREE.MathUtils.clamp(scale-delta,.7,1.6);invalidate();},
    reset(){longitude=STRAIT_LATLON[selected][1];zoom('reset');},
    pick(e){
      const rect = canvas.getBoundingClientRect();
      const id = laneStops.find(key => points[key] &&
        Math.hypot(e.clientX-rect.left-points[key][0],e.clientY-rect.top-points[key][1])<14);
      if (id) opts.onPickStrait?.(id);
    }
  });
  const observer = new ResizeObserver(invalidate);
  observer.observe(container);
  return {
    updateState(state, sel, statusOf = st => st.status) {
      selected = sel || selected;
      contracts = (state?.contracts || []).filter(c=>c.ownerId===state.humanId);
      for (const [id,st] of Object.entries(state?.straits || {})) colors[id] = SEA_COLORS[statusOf(st)];
      invalidate();
    },
    focusStrait(id) { selected = id; longitude = STRAIT_LATLON[id][1]; invalidate(); },
    zoom,
    setLayers(value) { layers = value; invalidate(); },
    setPaused(p) { paused = Boolean(p); invalidate(); },
    dispose() { paused = true; observer.disconnect(); cancelAnimationFrame(raf); canvas.remove(); }
  };
}

export function mountTacticalGlobe(container, options = {}) {
  const {
    compact = false,
    autoSpin = true,
    onPickStrait = null,
    onProject = null,
    selectedStrait: initialStrait = 'malacca',
    layers: initialLayers = { lanes: true, contracts: true, ports: true }
  } = options;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return mountFallbackGlobe(container, options);
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;cursor:grab;touch-action:none';

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(compact ? 36 : 33, 1, 0.1, 50);
  camera.position.set(0, 0.06, 3.8);
  camera.lookAt(0, 0, 0);

  // Three-point PBR lighting (per threejs-lighting) so countries & relief read cleanly from every angle
  scene.add(new THREE.HemisphereLight(0xfff6e2, 0x26393e, 1.45));
  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
  keyLight.position.set(4.2, 3.0, 5.0);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x9cd9ef, 0.75);
  fillLight.position.set(-4.0, 2.5, 3.2);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0xffa367, 1.25);
  rimLight.position.set(-4.5, -1.5, -3.5);
  scene.add(rimLight);

  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  const geometries = [];
  const materials = [];
  const textures = [];

  // 1. High-Contrast Natural Earth PBR Planet
  const { diffCanvas, emisCanvas, bumpCanvas, roughCanvas } = getEarthMapCanvases();
  const maxAniso = renderer.capabilities.getMaxAnisotropy ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;

  const earthTex = new THREE.CanvasTexture(diffCanvas);
  earthTex.colorSpace = THREE.SRGBColorSpace;
  earthTex.anisotropy = maxAniso;

  const emisTex = new THREE.CanvasTexture(emisCanvas);
  emisTex.colorSpace = THREE.SRGBColorSpace;
  emisTex.anisotropy = Math.min(4, maxAniso);

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  // Scalar data keeps default NoColorSpace (per threejs-textures)
  const roughTex = new THREE.CanvasTexture(roughCanvas);

  const earthGeo = new THREE.SphereGeometry(1, 72, 54);
  const earthMat = new THREE.MeshStandardMaterial({
    map: earthTex,
    emissiveMap: emisTex,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.42,
    bumpMap: bumpTex,
    bumpScale: 0.012,
    roughnessMap: roughTex,
    roughness: 1.0, // multiplied by roughnessMap (green channel)
    metalness: 0.08
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  globeGroup.add(earthMesh);
  geometries.push(earthGeo);
  materials.push(earthMat);
  textures.push(earthTex, emisTex, bumpTex, roughTex);

  // 2. Atmospheric Fresnel rim halo
  const atmoGeo = new THREE.SphereGeometry(1.1, 48, 36);
  const atmoMat = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      void main() {
        float intensity = pow(0.64 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.8);
        gl_FragColor = vec4(0.42, 0.68, 0.75, 1.0) * intensity * 0.54;
      }
    `,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false
  });
  scene.add(new THREE.Mesh(atmoGeo, atmoMat));
  geometries.push(atmoGeo); materials.push(atmoMat);

  // 3. Subtle orbital tracking ring
  const orbitGeo = new THREE.TorusGeometry(1.18, 0.0024, 8, 96);
  const orbitMat = new THREE.MeshBasicMaterial({ color: 0xcaab80, transparent: true, opacity: 0.2 });
  const orbitRing = new THREE.Mesh(orbitGeo, orbitMat);
  orbitRing.rotation.x = Math.PI * 0.42;
  orbitRing.rotation.y = 0.22;
  scene.add(orbitRing);
  geometries.push(orbitGeo); materials.push(orbitMat);

  // 4. Subtle starfield
  const starCount = compact ? 120 : 220;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const r = 5.5 + Math.random() * 6;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xc3cadb, size: 0.028, transparent: true, opacity: 0.48 });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);
  geometries.push(starGeo); materials.push(starMat);

  // 5. Clickable 3D Chokepoint Beacons + Floating Tactical Labels
  const beaconMeshes = [];
  const beaconsById = {};
  const coreGeo = new THREE.SphereGeometry(0.025, 16, 16);
  const ringGeo = new THREE.RingGeometry(0.032, 0.048, 24);
  const spireGeo = new THREE.CylinderGeometry(0.0035, 0.01, 0.08, 8);
  geometries.push(coreGeo, ringGeo, spireGeo);

  const labelGroup = new THREE.Group();
  globeGroup.add(labelGroup);

  for (const sd of STRAITS_DEF) {
    const [lat, lon] = STRAIT_LATLON[sd.id];
    const pos = latLonToVec3(lat, lon, 1.008);
    const normal = pos.clone().normalize();
    const grp = new THREE.Group();
    grp.position.copy(pos);
    grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

    const col = new THREE.Color(TEAL);
    const coreMat = new THREE.MeshBasicMaterial({ color: col });
    const ringMat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const spireMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 });
    materials.push(coreMat, ringMat, spireMat);

    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 0.018;
    core.userData.straitId = sd.id;

    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.y = 0.04;
    spire.userData.straitId = sd.id;

    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    ring.userData.straitId = sd.id;

    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), hitMat);
    hit.userData.straitId = sd.id;
    geometries.push(hit.geometry); materials.push(hitMat);

    grp.add(core, spire, ring, hit);
    globeGroup.add(grp);
    beaconMeshes.push(hit, core);

    // Floating tactical label positioned cleanly above beacon
    let labelObj = null;
    if (!compact && !onProject) {
      labelObj = makeLabelSprite(sd.title.toUpperCase(), TEAL, sd.id === initialStrait);
      const labelPos = latLonToVec3(lat, lon, 1.135);
      labelObj.sprite.position.copy(labelPos);
      labelObj.sprite.userData.straitId = sd.id;
      labelGroup.add(labelObj.sprite);
      beaconMeshes.push(labelObj.sprite);
      materials.push(labelObj.mat);
      textures.push(labelObj.tex);
    }

    beaconsById[sd.id] = {
      id: sd.id,
      title: sd.title.toUpperCase(),
      localNormal: normal.clone(),
      grp, coreMat, ringMat, spireMat, ring, spire,
      labelObj,
      selected: sd.id === initialStrait,
      statusHex: TEAL
    };
  }

  // 6. Shipping lanes & contract route arcs (controlled by LANES | ROUTES | PORTS toggles)
  const lanesGroup = new THREE.Group();
  const routesGroup = new THREE.Group();
  globeGroup.add(lanesGroup, routesGroup);
  let animatedPackets = [];
  const arcResources = [];
  let activeLayers = { ...initialLayers };

  function clearArcs() {
    for (const r of arcResources) r.dispose();
    arcResources.length = 0;
    while (lanesGroup.children.length) lanesGroup.remove(lanesGroup.children[0]);
    while (routesGroup.children.length) routesGroup.remove(routesGroup.children[0]);
    animatedPackets = [];
  }

  // All freighters share one tapered hull and one deckhouse geometry.
  // Local +Z points toward the bow, +Y points away from the globe.
  const hull=new THREE.BoxGeometry(.027,.014,.076,1,1,4);
  const vertex=hull.attributes.position;
  for(let i=0;i<vertex.count;i++){
    if(vertex.getZ(i)>.03)vertex.setX(i,vertex.getX(i)*.18);
  }
  hull.computeVertexNormals();
  const bridge=new THREE.BoxGeometry(.023,.014,.017);
  const ivory=new THREE.MeshBasicMaterial({color:0xfff3ce});
  geometries.push(hull,bridge);
  materials.push(ivory);
  const basis=new THREE.Matrix4(),up=new THREE.Vector3(),side=new THREE.Vector3(),forward=new THREE.Vector3();

  function addArc(targetGroup, stops, colorHex, elevate, opacity) {
    const pts=[];
    for(let i=1;i<stops.length;i++){
      const a=latLonToVec3(...stops[i-1]),b=latLonToVec3(...stops[i]);
      const angle=a.angleTo(b);
      if(angle<.00001)continue;
      const axis=a.clone().cross(b).normalize();
      const count=Math.ceil(angle*32);
      for(let j=0;j<count;j++){
        const t=j/count;
        pts.push(a.clone().applyAxisAngle(axis,angle*t)
          .multiplyScalar(1.014+Math.sin(Math.PI*t)*elevate*Math.min(1,angle)));
      }
    }
    if(!pts.length)return;
    pts.push(latLonToVec3(...stops.at(-1),1.014));
    const curve=new THREE.CatmullRomCurve3(pts);
    const geo=new THREE.BufferGeometry().setFromPoints(pts);
    const mat=new THREE.LineBasicMaterial({color:colorHex,transparent:true,opacity});
    targetGroup.add(new THREE.Line(geo,mat));
    const paint=new THREE.MeshBasicMaterial({color:colorHex});
    const mesh=new THREE.Mesh(hull,paint);
    const cabin=new THREE.Mesh(bridge,ivory);
    cabin.position.set(0,.012,-.019);
    mesh.add(cabin);
    targetGroup.add(mesh);
    arcResources.push(geo,mat,paint);
    animatedPackets.push({mesh,curve,t:(.23+animatedPackets.length*.37)%1,speed:.095/curve.getLength()});
  }

  let arcKey;
  function rebuildArcs(state) {
    const signature=JSON.stringify([laneStops.map(id=>beaconsById[id].statusHex),
      state?.contracts?.filter(c=>c.ownerId===state.humanId).map(c=>[c.originId,c.destId,c.coverage])]);
    if(signature===arcKey)return;
    arcKey=signature;
    clearArcs();
    for(const {id,stops} of corridors)addArc(lanesGroup,stops,beaconsById[id].statusHex,.012,.75);
    for (const c of state?.contracts || []) {
      if (c.ownerId !== state.humanId) continue;
      const start = PORT_LATLON[c.originId], end = PORT_LATLON[c.destId];
      if (!start || !end) continue;
      const color = c.coverage === 'ESCORTED' ? BLUE : c.coverage === 'INSURED' ? TEAL : AMBER;
      addArc(routesGroup, [start,end], color, 0.21, 0.95);
    }
    applyLayers();
  }

  function applyLayers() {
    lanesGroup.visible = activeLayers.lanes !== false;
    routesGroup.visible = activeLayers.contracts !== false;

  }
  rebuildArcs(null);

  // Orbit, zoom & smooth fly-to state
  const initRot = latLonToRotation(...(STRAIT_LATLON[initialStrait] || STRAIT_LATLON.malacca));
  let curRotY = initRot.rotY, curRotX = initRot.rotX;
  let targetRotY = initRot.rotY, targetRotX = initRot.rotX;
  let idleTimer = 0, focused = initialStrait;
  const systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const reduceMotion={get matches(){return systemMotion.matches||document.documentElement.classList.contains('still');}};
  let projectionDirty = true;
  let userZoomScale = 1.0, baseCameraZ = 4.2, paused = false;

  globeGroup.rotation.set(curRotX, curRotY, 0);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  bindOrbit(renderer.domElement,{
    rotate(dx,dy){
      targetRotY+=dx*.008;
      targetRotX=THREE.MathUtils.clamp(targetRotX+dy*.006,-1.3,1.3);
      idleTimer=4.5;
    },
    zoom(delta){
      userZoomScale=THREE.MathUtils.clamp(userZoomScale+delta,.48,1.25);
      camera.position.z=baseCameraZ*userZoomScale;
      projectionDirty=true;
    },
    reset(){userZoomScale=1;resize();focusStrait(focused);},
    pick(e){
      if(!onPickStrait)return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(beaconMeshes, false).filter(({object}) => {
        const b = beaconsById[object.userData.straitId];
        return object.visible && b.localNormal.clone().applyQuaternion(globeGroup.quaternion).dot(camera.position)>1;
      });
      if (hits.length > 0 && hits[0].object.userData.straitId) {
        const sid = hits[0].object.userData.straitId;
        focusStrait(sid);
        onPickStrait(sid);
      }
    }
  });

  // Fit entire globe + halo + orbital ring inside container without clipping top/bottom/sides
  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return; // Never resize to 0x0 when tab is display:none!
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const boundingRadius = compact ? 1.2 : 1.19;
    const distH = boundingRadius / Math.sin(vFovRad / 2);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
    const distW = boundingRadius / Math.sin(Math.min(Math.PI * 0.48, hFovRad / 2));
    baseCameraZ = Math.max(distH, distW);
    projectionDirty = true;
    camera.position.z = baseCameraZ * userZoomScale;
    renderer.setSize(w, h, false);
  }
  resize();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  ro?.observe(container);

  function refreshLabel(b) {
    if (!b.labelObj) return;
    const suffix = b.trade ? ` ${b.trade}` : '';
    b.labelObj.update(`${b.title}${suffix}`, b.statusHex, b.selected);
  }

  function focusStrait(straitId) {
    const ll = STRAIT_LATLON[straitId];
    focused=straitId;
    projectionDirty=true;
    if (!ll) return;
    const target = latLonToRotation(ll[0], ll[1]);
    const diff = Math.atan2(Math.sin(target.rotY - targetRotY), Math.cos(target.rotY - targetRotY));
    targetRotY += diff;
    targetRotX = target.rotX;
    idleTimer = 6.0;
    for (const [id, b] of Object.entries(beaconsById)) {
      const was = b.selected;
      b.selected = (id === straitId);
      if (was !== b.selected) refreshLabel(b);
    }
  }

  function updateState(state, selectedStrait, statusOf = st => st.status) {
    projectionDirty = true;
    if (state?.straits) {
      for (const [id, st] of Object.entries(state.straits)) {
        const b = beaconsById[id];
        if (!b) continue;
        const hex = SEA_COLORS[statusOf(st)] || TEAL;
        b.statusHex = hex;
        b.trade = st.trade;
        b.coreMat.color.set(hex);
        b.ringMat.color.set(hex);
        b.spireMat.color.set(hex);
        b.selected = (id === selectedStrait);
        refreshLabel(b);
      }
    }
    rebuildArcs(state);
  }

  const anchors = Object.entries({...STRAIT_LATLON,...PORT_LATLON,...BLOC_LATLON})
    .map(([id,ll]) => [id, latLonToVec3(...ll,1.01)]);

  function projectAnchors() {
    const points = {};
    const w = container.clientWidth, h = container.clientHeight;
    camera.updateMatrixWorld();
    for (const [id,anchor] of anchors) {
      tmpVec.copy(anchor).applyQuaternion(globeGroup.quaternion);
      if (tmpVec.dot(camera.position) < 1) continue;
      tmpVec.project(camera);
      if (Math.abs(tmpVec.x)>0.99 || Math.abs(tmpVec.y)>0.94) continue;
      points[id] = [(1+tmpVec.x)*w/2,(1-tmpVec.y)*h/2];
    }
    onProject(points);
    projectionDirty = false;
  }

  const timer = new THREE.Timer();
  timer.connect(document);
  const tmpVec = new THREE.Vector3();
  const camDir = new THREE.Vector3(0, 0, 1);

  renderer.setAnimationLoop(() => {
    timer.update();
    if (paused || !container.clientWidth || !container.clientHeight) return;
    const dt = Math.min(0.05, timer.getDelta());
    const elapsed = reduceMotion.matches ? 0 : timer.getElapsed();
    if(reduceMotion.matches && !projectionDirty)return;

    if (idleTimer > 0) idleTimer -= dt;
    if (autoSpin && !reduceMotion.matches && renderer.domElement.style.cursor!=='grabbing' && idleTimer <= 0) {
      targetRotY += dt * (compact ? 0.2 : 0.08);
    }

    const damp = reduceMotion.matches ? 1 : 1 - Math.exp(-8 * dt);
    if (Math.abs(targetRotY-curRotY)+Math.abs(targetRotX-curRotX)>0.0001) projectionDirty = true;
    curRotY += (targetRotY - curRotY) * damp;
    curRotX += (targetRotX - curRotX) * damp;
    globeGroup.rotation.set(curRotX, curRotY, 0);
    globeGroup.updateMatrixWorld();
    if (onProject && projectionDirty) projectAnchors();
    else projectionDirty=false;
    orbitRing.rotation.z += dt * 0.06;
    stars.rotation.y += dt * 0.01;

    // Pulse beacons & fade back-hemisphere labels cleanly
    let idx = 0;
    for (const b of Object.values(beaconsById)) {
      const phase = (elapsed * 1.35 + idx * 0.55) % 1;
      const scale = b.selected ? 1.1 + phase * 1.3 : 0.85 + phase * 0.8;
      b.ring.scale.set(scale, scale, 1);
      b.ringMat.opacity = (1 - phase) * (b.selected ? 0.95 : 0.65);
      b.spire.scale.y = b.selected ? 1.6 : 1.0;

      if (b.labelObj) {
        tmpVec.copy(b.localNormal).applyQuaternion(globeGroup.quaternion);
        const facing = tmpVec.dot(camDir);
        const vis = facing > 0.08;
        b.labelObj.sprite.visible = vis;
        if (vis) {
          b.labelObj.mat.opacity = Math.min(1, (facing - 0.08) * 3.2);
          const sc = b.selected ? 0.42 : 0.34;
          b.labelObj.sprite.scale.set(sc, sc * 0.25, 1);
        }
      }
      idx++;
    }

    for (const pkt of animatedPackets) {
      if(!pkt.mesh.parent.visible)continue;
      if(!reduceMotion.matches)pkt.t=(pkt.t+dt*pkt.speed)%1;
      pkt.curve.getPointAt(pkt.t,pkt.mesh.position);
      up.copy(pkt.mesh.position).normalize();
      pkt.curve.getTangentAt(pkt.t,forward);
      side.crossVectors(up,forward).normalize();
      up.crossVectors(forward,side);
      pkt.mesh.quaternion.setFromRotationMatrix(basis.makeBasis(side,up,forward));
    }

    renderer.render(scene, camera);
  });

  return {
    focusStrait,
    snapshot(){return {focused,x:targetRotX,y:targetRotY,zoom:userZoomScale,layers:{...activeLayers}};},
    restore(snapshot){
      if(!snapshot||snapshot.focused!==focused)return;
      targetRotX=curRotX=snapshot.x;
      targetRotY=curRotY=snapshot.y;
      userZoomScale=snapshot.zoom;
      activeLayers={...snapshot.layers};
      applyLayers();resize();projectionDirty=true;
    },
    zoom(action) {
      userZoomScale = action === 'reset' ? 1 :
        THREE.MathUtils.clamp(userZoomScale + (action === 'in' ? -0.12 : 0.12),0.48,1.25);
      resize();
    },
    updateState,
    setLayers(layers) {
      activeLayers = { ...activeLayers, ...layers };
      applyLayers();
    },
    setPaused(p) {
      if(paused===Boolean(p))return;
      paused = Boolean(p);
      if (!paused) resize();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      timer.disconnect();
      ro?.disconnect();
      clearArcs();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      renderer.dispose();
    }
  };
}
