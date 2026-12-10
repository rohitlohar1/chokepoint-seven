import * as THREE from 'three';
import * as topojson from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-110m.json';
import { STRAITS_DEF, STATE_STYLE, TEAL, BLUE, AMBER } from '../game/data.js';

// Real geographic coordinates (lat, lon in degrees) for the 6 chokepoints & ports
const STRAIT_LATLON = {
  panama:  [9.0,  -79.5],
  natl:    [47.5, -24.0],
  suez:    [30.0,  32.5],
  hormuz:  [26.5,  56.3],
  malacca: [2.5,  101.5],
  taiwan:  [24.0, 119.5]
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

const LAND_SHADES = ['#244B63', '#1F4258', '#29536C', '#21475E', '#2B5770', '#1D3E54'];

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
  oceanGrad.addColorStop(0.0, '#071428');
  oceanGrad.addColorStop(0.25, '#0B1F3D');
  oceanGrad.addColorStop(0.5, '#0E284D');
  oceanGrad.addColorStop(0.75, '#0B1F3D');
  oceanGrad.addColorStop(1.0, '#071428');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle lat/lon tactical graticule over ocean
  ctx.strokeStyle = 'rgba(91, 140, 255, 0.16)';
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * W;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * H;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(47, 214, 181, 0.28)';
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
  ctx.strokeStyle = 'rgba(138, 198, 232, 0.58)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  if (borders.type === 'MultiLineString') traceMultiLine(ctx, borders.coordinates, W, H);
  else if (borders.type === 'LineString') traceGeoRing(ctx, borders.coordinates, W, H, false);
  ctx.stroke();

  // Double-pass luminous coastline so continents & islands pop unmistakably
  ctx.save();
  ctx.strokeStyle = 'rgba(47, 214, 181, 0.34)';
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  if (coastlines.type === 'MultiLineString') traceMultiLine(ctx, coastlines.coordinates, W, H);
  else if (coastlines.type === 'LineString') traceGeoRing(ctx, coastlines.coordinates, W, H, false);
  ctx.stroke();

  ctx.strokeStyle = '#6FF2D8';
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
  ectx.fillStyle = '#030812';
  ectx.fillRect(0, 0, EW, EH);

  countries.features.forEach((feat) => {
    const g = feat.geometry;
    if (!g) return;
    ectx.fillStyle = '#122E40';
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
  ectx.strokeStyle = 'rgba(92, 160, 196, 0.42)';
  ectx.lineWidth = 0.7;
  ectx.beginPath();
  if (borders.type === 'MultiLineString') traceMultiLine(ectx, borders.coordinates, EW, EH);
  ectx.stroke();

  ectx.strokeStyle = '#38DFBF';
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
function mountFallbackGlobe(container, opts) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block;cursor:grab';
  container.innerHTML = '';
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let rot = 0.8, raf = 0, disposed = false, paused = false;
  let straitStatuses = {}, selectedStrait = opts.selectedStrait || 'malacca';
  const { diffCanvas } = getEarthMapCanvases();

  const draw = () => {
    if (disposed) return;
    if (!paused) {
      const w = container.clientWidth || 400, h = container.clientHeight || 260;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.42;

      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      const offsetX = ((rot / (Math.PI * 2)) % 1) * (r * 4);
      ctx.drawImage(diffCanvas, cx - r * 2 - offsetX, cy - r, r * 4, r * 2);
      ctx.drawImage(diffCanvas, cx + r * 2 - offsetX, cy - r, r * 4, r * 2);
      ctx.restore();

      ctx.strokeStyle = 'rgba(47,214,181,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();

      for (const [id, [lat, lon]] of Object.entries(STRAIT_LATLON)) {
        const rad = Math.PI / 180;
        const x3 = Math.cos(lat * rad) * Math.sin(lon * rad + rot);
        const y3 = Math.sin(lat * rad);
        const z3 = Math.cos(lat * rad) * Math.cos(lon * rad + rot);
        if (z3 < -0.1) continue;
        const px = cx + x3 * r, py = cy - y3 * r;
        const col = STATE_STYLE[straitStatuses[id] || 'open']?.color || TEAL;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(px, py, id === selectedStrait ? 6 : 4, 0, Math.PI * 2); ctx.fill();
      }
      rot += 0.004;
    }
    raf = requestAnimationFrame(draw);
  };
  draw();
  return {
    updateState(state, sel) {
      selectedStrait = sel || selectedStrait;
      if (state?.straits) {
        for (const [id, st] of Object.entries(state.straits)) straitStatuses[id] = st.status;
      }
    },
    focusStrait(id) { selectedStrait = id; },
    setLayers() {},
    setPaused(p) { paused = Boolean(p); },
    dispose() { disposed = true; cancelAnimationFrame(raf); }
  };
}

export function mountTacticalGlobe(container, options = {}) {
  const {
    compact = false,
    autoSpin = true,
    onPickStrait = null,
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
  scene.add(new THREE.HemisphereLight(0xdff2ff, 0x183052, 1.45));
  const keyLight = new THREE.DirectionalLight(0xf6fbff, 2.25);
  keyLight.position.set(4.2, 3.0, 5.0);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x70a4ff, 0.75);
  fillLight.position.set(-4.0, 2.5, 3.2);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0x2fd6b5, 1.25);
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
    bumpScale: 0.022,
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
        gl_FragColor = vec4(0.22, 0.86, 0.74, 1.0) * intensity * 0.88;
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
  const orbitMat = new THREE.MeshBasicMaterial({ color: 0x5b8cff, transparent: true, opacity: 0.2 });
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
    if (!compact) {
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

  function addArc(targetGroup, ll1, ll2, colorHex, elevate = 0.22, opacity = 0.75, withPacket = true) {
    const p1 = latLonToVec3(ll1[0], ll1[1], 1.012);
    const p2 = latLonToVec3(ll2[0], ll2[1], 1.012);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    const dist = p1.distanceTo(p2);
    mid.normalize().multiplyScalar(1.04 + Math.min(0.38, dist * elevate));

    const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
    const pts = curve.getPoints(36);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(colorHex), transparent: true, opacity });
    targetGroup.add(new THREE.Line(geo, mat));
    arcResources.push(geo, mat);

    if (withPacket) {
      const pGeo = new THREE.SphereGeometry(0.015, 8, 8);
      const pMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
      const packet = new THREE.Mesh(pGeo, pMat);
      targetGroup.add(packet);
      arcResources.push(pGeo, pMat);
      animatedPackets.push({ mesh: packet, curve, t: Math.random(), speed: 0.16 + Math.random() * 0.12 });
    }
  }

  const baselinePairs = [
    ['BAL', 'ROT'], ['ROT', 'PSA'], ['PSA', 'FUJ'], ['FUJ', 'SIN'], ['SIN', 'KAO'], ['KAO', 'BAL']
  ];
  function rebuildArcs(state) {
    clearArcs();
    for (const [a, b] of baselinePairs) {
      addArc(lanesGroup, PORT_LATLON[a], PORT_LATLON[b], '#2FD6B5', 0.14, 0.34, false);
    }
    const contracts = (state?.contracts || []).slice(0, 12);
    if (contracts.length) {
      for (const c of contracts) {
        const ll1 = PORT_LATLON[c.originId], ll2 = PORT_LATLON[c.destId];
        if (!ll1 || !ll2) continue;
        const isOwn = c.ownerId === state.humanId;
        addArc(routesGroup, ll1, ll2, isOwn ? '#2FD6B5' : '#FFB627', 0.24, isOwn ? 0.92 : 0.55, true);
      }
    } else {
      addArc(routesGroup, PORT_LATLON.SIN, PORT_LATLON.ROT, '#2FD6B5', 0.24, 0.65, true);
      addArc(routesGroup, PORT_LATLON.FUJ, PORT_LATLON.KAO, '#FFB627', 0.22, 0.65, true);
      addArc(routesGroup, PORT_LATLON.BAL, PORT_LATLON.ROT, '#5B8CFF', 0.22, 0.65, true);
    }
    applyLayers();
  }

  function applyLayers() {
    lanesGroup.visible = activeLayers.lanes !== false;
    routesGroup.visible = activeLayers.contracts !== false;
    labelGroup.visible = activeLayers.ports !== false;
  }
  rebuildArcs(null);

  // Orbit, zoom & smooth fly-to state
  const initRot = latLonToRotation(...(STRAIT_LATLON[initialStrait] || STRAIT_LATLON.malacca));
  let curRotY = initRot.rotY, curRotX = initRot.rotX;
  let targetRotY = initRot.rotY, targetRotX = initRot.rotX;
  let dragging = false, moved = false, lastX = 0, lastY = 0, idleTimer = 0;
  let userZoomScale = 1.0, baseCameraZ = 4.2, paused = false;

  globeGroup.rotation.set(curRotX, curRotY, 0);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const onPointerDown = (e) => {
    dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY;
    renderer.domElement.style.cursor = 'grabbing';
    renderer.domElement.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    lastX = e.clientX; lastY = e.clientY;
    targetRotY += dx * 0.008;
    targetRotX = Math.max(-0.95, Math.min(0.95, targetRotX + dy * 0.006));
    idleTimer = 4.5;
  };
  const onPointerUp = (e) => {
    if (!dragging) return;
    dragging = false;
    renderer.domElement.style.cursor = 'grab';
    if (!moved && onPickStrait) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(beaconMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.straitId) {
        const sid = hits[0].object.userData.straitId;
        focusStrait(sid);
        onPickStrait(sid);
      }
    }
  };
  const onWheel = (e) => {
    if (compact) return;
    e.preventDefault();
    userZoomScale = Math.max(0.68, Math.min(1.25, userZoomScale + e.deltaY * 0.0005));
    camera.position.z = baseCameraZ * userZoomScale;
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

  // Fit entire globe + halo + orbital ring inside container without clipping top/bottom/sides
  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return; // Never resize to 0x0 when tab is display:none!
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const boundingRadius = compact ? 1.2 : 1.28;
    const distH = boundingRadius / Math.sin(vFovRad / 2);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
    const distW = boundingRadius / Math.sin(Math.min(Math.PI * 0.48, hFovRad / 2));
    baseCameraZ = Math.max(distH, distW);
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

  function updateState(state, selectedStrait) {
    if (state?.straits) {
      for (const [id, st] of Object.entries(state.straits)) {
        const b = beaconsById[id];
        if (!b) continue;
        const hex = STATE_STYLE[st.status]?.color || TEAL;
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

  const timer = new THREE.Timer();
  timer.connect(document);
  const tmpVec = new THREE.Vector3();
  const camDir = new THREE.Vector3(0, 0, 1);

  renderer.setAnimationLoop(() => {
    timer.update();
    if (paused || !container.clientWidth || !container.clientHeight) return;
    const dt = Math.min(0.05, timer.getDelta());
    const elapsed = timer.getElapsed();

    if (idleTimer > 0) idleTimer -= dt;
    if (autoSpin && !dragging && idleTimer <= 0) {
      targetRotY += dt * (compact ? 0.2 : 0.08);
    }

    const damp = 1 - Math.exp(-7 * dt);
    curRotY += (targetRotY - curRotY) * damp;
    curRotX += (targetRotX - curRotX) * damp;
    globeGroup.rotation.set(curRotX, curRotY, 0);
    globeGroup.updateMatrixWorld();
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
      pkt.t = (pkt.t + dt * pkt.speed) % 1;
      pkt.curve.getPoint(pkt.t, pkt.mesh.position);
    }

    renderer.render(scene, camera);
  });

  return {
    focusStrait,
    updateState,
    setLayers(layers) {
      activeLayers = { ...activeLayers, ...layers };
      applyLayers();
    },
    setPaused(p) {
      paused = Boolean(p);
      if (!paused) resize();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      timer.disconnect();
      ro?.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      clearArcs();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      renderer.dispose();
    }
  };
}
