// view3d.js — widok 3D mostu (Three.js). Oś X wzdłuż mostu, Y w górę, Z w poprzek.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/addons/OrbitControls.js';
import { geometry, CAP_W, SURFACING, steelDims, abutmentShape, pierShape, pierWallPlan, bearingZs, boxDims, WRM } from './calc.js';
import { bands } from './section.js';
import { orthoFrame } from './site.js';
import { culvertShape, CULVERT_ASSUMED } from './culvert.js';
import { culvertFront, culvertLong, waterDepth } from './culvertdraw.js';
import { createAtmosphere, createTraffic, buildTrees, waterMaterial, waterPlane, flowWater } from './scene.js';
import { paintHex } from './paint.js';

const MAT = {
  concrete: new THREE.MeshStandardMaterial({ color: 0xcfcfc8, roughness: 0.85 }),
  concreteDark: new THREE.MeshStandardMaterial({ color: 0xaaaca5, roughness: 0.95 }),
  girder: new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.85 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x2d6f8e, roughness: 0.42, metalness: 0.25 }),     // kolor z projektu (js/paint.js)
  asphalt: new THREE.MeshStandardMaterial({ color: 0x505456, roughness: 1 }),
  walk: new THREE.MeshStandardMaterial({ color: 0x9c8f82, roughness: 1 }),
  barrier: new THREE.MeshStandardMaterial({ color: 0xd7dade, roughness: 0.4, metalness: 0.6 }),
  rail: new THREE.MeshStandardMaterial({ color: 0x2d6f8e, roughness: 0.42, metalness: 0.25 }),
  grass: new THREE.MeshStandardMaterial({ color: 0x7fa65a, roughness: 1 }),
  earth: new THREE.MeshStandardMaterial({ color: 0xa48e6e, roughness: 1 }),
  earthSide: new THREE.MeshStandardMaterial({ color: 0x8a7155, roughness: 1, side: THREE.DoubleSide }),
  // nasyp obsiany trawą (skarpy nasypu to nie goła ziemia — inaczej wyglądają jak dół przy przyczółku)
  embank: new THREE.MeshStandardMaterial({ color: 0x7c9f58, roughness: 1, side: THREE.DoubleSide }),
  // nasyp ze stożkami: kolor z wierzchołków (kostka na stożku przy przyczółku, trawa dalej)
  fill: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }),
  bearing: new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.6, metalness: 0.3 }),
  water: waterMaterial({ color: 0x2f6f86, opacity: 0.93 }),
  waterSurface: waterMaterial({ color: 0x2a6788, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  road: new THREE.MeshStandardMaterial({ color: 0x585c5e, roughness: 1 }),
  mark: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  terrainColors: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
};

const FAR = 700;   // zasięg umownego, płaskiego krajobrazu w metrach (dalej zasłania go mgła)

// Jak pokazać teren z Geoportalu: 'kolory' (łąka / skarpy / brzeg wg wysokości i nachylenia) albo 'zdjecie' (ortofotomapa).
let terrainStyle = localStorage.getItem('qm-terrain') === 'zdjecie' ? 'zdjecie' : 'kolory';
export function getTerrainStyle() { return terrainStyle; }

// Proste kolory terenu: każdy wierzchołek dostaje barwę zależną od wysokości nad wodą i od nachylenia.
// Kolory Three.js są liniowe, a podajemy je w sRGB — stąd setHex(…, SRGBColorSpace).
const C = hex => new THREE.Color().setHex(hex, THREE.SRGBColorSpace);
const COL = { bed: C(0x7a6a48), shore: C(0xc2ad7e), meadow: C(0x7fb35a), high: C(0x4f8a3c), slope: C(0x9c7a50) };
function colorize(geo, waterY) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); }
  const ref = waterY ?? lo;                     // od czego liczymy „wysoko”
  const col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), up = n.getY(i);       // up = 1 płasko, mniej = stromo
    const t = Math.min(1, Math.max(0, (y - ref) / Math.max(1, hi - ref)));
    c.copy(COL.meadow).lerp(COL.high, t);       // niżej jasna łąka, wyżej ciemniejsza zieleń
    const steep = Math.min(1, Math.max(0, (0.93 - up) / 0.25));
    c.lerp(COL.slope, steep * 0.85);            // strome skarpy brązowe (goła ziemia)
    if (waterY != null && y < waterY + 0.4) c.copy(y < waterY - 0.2 ? COL.bed : COL.shore);  // dno i pas brzegu
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
}

export function createView3D(container, { hour = 10.5, page = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  renderer.toneMapping = THREE.NeutralToneMapping;   // jasne miejsca nie „przepalają się” do bieli, a kolory zostają wierne
  renderer.toneMappingExposure = 0.92;
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;
  if (page) { controls.enableZoom = false; controls.enablePan = false; renderer.domElement.style.touchAction = 'pan-y'; }   // strona startowa: kółko i palec przewijają stronę

  const air = createAtmosphere(scene, renderer);
  const traffic = createTraffic(scene);
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  traffic.setEnabled(!calm);
  air.setHour(hour, { now: true });
  let model = null, mode = 'orbit', onMode = null, tRide = 0, clock = performance.now(), time = 0;

  let bridge = null;
  let fitted = false;
  let lastL = 0, lastType = '';

  let fixed = null;      // stały rozmiar obrazu na czas nagrywania filmu (inaczej film miałby wielkość okienka)
  function resize() {
    const [w, h] = fixed || [container.clientWidth, container.clientHeight];
    if (!w || !h) return; // widok ukryty (np. podczas drukowania) — zostaw ostatni rozmiar
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function update(m) {
    model = m;
    const col = paintHex(m.paint);
    MAT.steel.color.setHex(col); MAT.rail.color.setHex(col);
    if (bridge) { scene.remove(bridge); disposeGroup(bridge); }
    bridge = buildBridge(m);
    scene.add(bridge);
    const g = geometry(m);
    air.setExtent(new THREE.Vector3(g.L / 2, 0, 0), g.L / 2 + 55);
    const cul = m.type === 'przepust' ? culvertShape(m, g).deck : null;
    traffic.build(g, m, { far: g.terrain ? 38 : FAR - 60, culvertTop: cul });
    traffic.setNight(air.state.night);
    // kamerę ustawiamy od nowa tylko przy pierwszym widoku albo dużej zmianie długości
    const type = m.type === 'przepust' ? 'p' : 'm';
    if (!fitted || Math.abs(g.L - lastL) > g.L * 0.5 || type !== lastType) { fit(g, m); fitted = true; }
    lastL = g.L; lastType = type;
  }

  function fit(g, m) {
    setMode('orbit');
    air.follow(camera);
    if (m && m.type === 'przepust') {
      // przepust: kamera z ukosa na wlot (od strony +z), blisko — obiekt ma kilkanaście metrów
      const s = culvertShape(m, g), d = Math.max(18, s.Lp * 1.1), z0 = s.Lp / 2;
      scene.fog.near = d * 4; scene.fog.far = Math.max(420, d * 12); camera.far = 2000; camera.updateProjectionMatrix();
      camera.position.set(s.xc - d * 0.6, s.deck + d * 0.3, z0 + d * 0.9);
      controls.target.set(s.xc, s.invert + s.it.H / 2, z0 * 0.5);
      controls.update();
      return;
    }
    const d = Math.max(30, g.L * 0.82);
    // mgła i zasięg kamery rosną z mostem (inaczej długi most "znika" we mgle)
    scene.fog.near = d * 1.8; scene.fog.far = Math.max(520, d * 5);
    camera.far = Math.max(2000, d * 6); camera.updateProjectionMatrix();
    camera.position.set(g.L / 2 - d * 0.62, g.underside + Math.max(7, d * 0.17), d * 0.72);
    controls.target.set(g.L / 2, g.underside + d * 0.03, 0);
    controls.update();
  }

  // Tryby kamery: 'orbit' = myszka, 'fly' = powolny oblot, 'ride' = przejazd po moście z oczu kierowcy
  let saved = null;
  function setMode(next, speed = 1.6) {     // speed: 60 / speed = liczba sekund na okrążenie
    if (next === mode) return;
    if (mode === 'ride' && saved) { camera.position.copy(saved.p); controls.target.copy(saved.t); camera.fov = 40; camera.updateProjectionMatrix(); }
    if (next === 'ride') { saved = { p: camera.position.clone(), t: controls.target.clone() }; tRide = 0; camera.fov = 58; camera.updateProjectionMatrix(); }
    mode = next;
    controls.enabled = mode !== 'ride';
    controls.autoRotate = mode === 'fly'; controls.autoRotateSpeed = speed;
    if (onMode) onMode(mode);
  }
  renderer.domElement.addEventListener('pointerdown', () => { if (mode !== 'orbit') setMode('orbit'); });
  function rideCamera(dt) {
    const g = geometry(model), run = g.terrain ? 34 : 70, len = g.L + 2 * run;
    tRide += dt * Math.min(45, Math.max(g.isFoot ? 4 : 9, len / 16));
    if (tRide > len - 6) { setMode('orbit'); return; }
    const t = Math.tan(g.skew * Math.PI / 180), z = traffic.laneZ, x = -run + tRide, eye = g.isFoot ? 1.7 : 2.1;
    camera.position.set(x, traffic.levelAt(x - z * t) + eye, z);
    camera.lookAt(x + 24, traffic.levelAt(x + 24 - z * t) + eye - 0.9, z * 0.8);
  }
  function draw() { air.follow(camera); renderer.render(scene, camera); }

  function loop() {
    requestAnimationFrame(loop);
    const now = performance.now(), dt = Math.min(0.1, (now - clock) / 1000);
    clock = now;
    if (!container.clientWidth || !container.clientHeight || document.hidden) return;   // niewidoczny widok nie zużywa baterii
    time += dt;
    if (!calm) flowWater(time);
    traffic.tick(time);
    if (mode === 'ride') rideCamera(dt); else controls.update(dt);
    draw();
  }
  loop();

  return {
    update,
    setTerrainStyle: (style, m) => { terrainStyle = style; localStorage.setItem('qm-terrain', style); update(m); },
    resetCamera: m => fit(geometry(m), m),
    toPNG: () => { draw(); return renderer.domElement.toDataURL('image/png'); },
    // obraz do raportu i arkusza: zawsze w świetle dziennym, niezależnie od pory ustawionej na ekranie
    toDayPNG() {
      const h = air.state.hour;
      if (air.state.night < 0.2) return this.toPNG();
      this.setHour(11, true); const png = this.toPNG(); this.setHour(h, true);
      return png;
    },
    setHour(h, now = false) { air.setHour(h, { now }); traffic.setNight(air.state.night); },
    get hour() { return air.state.hour; },
    setTraffic: on => traffic.setEnabled(on),
    get traffic() { return traffic.enabled; },
    setTest: (v, x) => traffic.setTest(v, x),
    setMode, get mode() { return mode; },
    onMode: f => { onMode = f; },
    canvas: renderer.domElement,
    setFixedSize(size) { fixed = size; renderer.setPixelRatio(size ? 1 : Math.min(2, window.devicePixelRatio)); resize(); draw(); },
    look: (p, t) => { camera.position.set(...p); controls.target.set(...t); controls.update(); },
  };
}

function box(w, h, d, mat, x, y, z, parent) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Pas terenu: wysokość zależy od x (profil), w poprzek mostu (z) płasko.
// frame (opcjonalnie) = ortofotomapa z Geoportalu: wtedy teren dostaje teksturę zdjęcia lotniczego.
function terrainMesh(heightAt, x0, x1, step, width, frame, waterY) {
  const xs = [];
  for (let x = x0; x < x1; x += step) xs.push(x);
  xs.push(x1);
  const pos = [], idx = [], uv = [];
  xs.forEach(x => {
    const y = heightAt(x);
    pos.push(x, y, -width / 2, x, y, width / 2);
    if (frame) uv.push(...frame.uvAt(x, -width / 2), ...frame.uvAt(x, width / 2));
  });
  for (let i = 0; i < xs.length - 1; i++) {
    const a = 2 * i, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (frame) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  let mat = MAT.grass;
  if (frame && terrainStyle === 'zdjecie') mat = orthoMaterial(frame.url);
  else if (frame) { colorize(geo, waterY); mat = MAT.terrainColors; }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// Siatka terenu z NMT: wierzchołki (x, h, z) z site.grid; wiersz z = 0 (oś mostu) bierzemy z dokładniejszego profilu,
// żeby podpory stały dokładnie na terenie. frame = ortofotomapa (tekstura).
function gridMesh(sg, frame, profileAt, waterY) {
  const { x0, x1, nx, z0, z1, nz, h } = sg;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nz; j++) {
    const z = z0 + (z1 - z0) * j / (nz - 1);
    for (let i = 0; i < nx; i++) {
      const x = x0 + (x1 - x0) * i / (nx - 1);
      const y = Math.abs(z) < 1e-6 ? profileAt(x) : h[j * nx + i];
      pos.push(x, y, z);
      uv.push(...frame.uvAt(x, z));
    }
  }
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, c, d, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  let mat;
  if (terrainStyle === 'zdjecie') mat = orthoMaterial(frame.url);
  else { colorize(geo, waterY); mat = MAT.terrainColors; }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  // Boki bryły terenu (jak makieta): od krawędzi siatki w dół do wspólnej podstawy.
  // Bez nich teren to cienka „kartka” i z boku nie widać rzeźby doliny.
  const ys = [];
  for (let k = 1; k < pos.length; k += 3) ys.push(pos[k]);
  const base = Math.min(...ys) - 4;
  const vtx = (i, j) => { const k = 3 * (j * nx + i); return [pos[k], pos[k + 1], pos[k + 2]]; };
  const edges = [
    Array.from({ length: nx }, (_, i) => vtx(i, 0)),
    Array.from({ length: nx }, (_, i) => vtx(i, nz - 1)),
    Array.from({ length: nz }, (_, j) => vtx(0, j)),
    Array.from({ length: nz }, (_, j) => vtx(nx - 1, j)),
  ];
  const sp = [], si = [];
  edges.forEach(line => {
    const o = sp.length / 3;
    line.forEach(([x, y, z]) => sp.push(x, y, z, x, base, z));
    for (let i = 0; i < line.length - 1; i++) { const a = o + 2 * i; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const sg2 = new THREE.BufferGeometry();
  sg2.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sg2.setIndex(si);
  sg2.computeVertexNormals();
  const skirt = new THREE.Mesh(sg2, MAT.earthSide);
  const grp = new THREE.Group();
  grp.add(mesh, skirt);
  return grp;
}

// Nasyp dojazdowy: od xs w kierunku s (−1 w lewo, +1 w prawo) na długości len; korona na wysokości top,
// pół-szerokość korony hw, skarpy 1:1,5 do terenu gr(x). Przekroje co 1 m połączone w bryłę.
// Wysokość terenu w punkcie (x, z): z siatki NMT (interpolacja dwuliniowa), a bez niej — profil wzdłuż osi
function groundFn(sg, gr) {
  if (!sg) return (x) => gr(x);
  const { x0, x1, nx, z0, z1, nz, h } = sg;
  return (x, z) => {
    const fi = Math.min(nx - 1.001, Math.max(0, (x - x0) / (x1 - x0) * (nx - 1)));
    const fj = Math.min(nz - 1.001, Math.max(0, (z - z0) / (z1 - z0) * (nz - 1)));
    const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const H = (ii, jj) => h[jj * nx + ii];
    return (H(i, j) * (1 - u) + H(i + 1, j) * u) * (1 - v) + (H(i, j + 1) * (1 - u) + H(i + 1, j + 1) * u) * v;
  };
}

// Nasyp przy przyczółku jako powierzchnia nad terenem: korona drogi za ścianką zaplecza (między skrzydłami)
// i stożek 1:1,5 (WR-M-11 6.3 (8)) — przed przyczółkiem schodzi pod ławą podłożyskową, z boków otacza skrzydła.
// Wysokość nasypu w punkcie = korona − odległość od „prostokąta korony” / 1,5, więc narożniki same wychodzą
// jako ćwiartki stożka. Pod przęsłem i przy przyczółku skarpa jest umocniona (kostka), dalej — trawa.
function abutmentFill(g, a, ground, hw, lenE) {
  const s = a.s, crown = x => g.levelAt(x) - SURFACING;
  const fill = (x, z) => {
    const du = Math.max(0, s * (a.xc - x)), dz = Math.max(0, Math.abs(z) - hw);
    let y = crown(du > 0 ? a.xc : x) - Math.hypot(du, dz) / WRM.slope;
    if (s * (x - a.xWallB) >= 0 && Math.abs(z) <= hw) y = Math.max(y, crown(x));
    return y;
  };
  const xA = a.xToe - s * 1, xB = a.xWallB + s * lenE;
  const H = Math.max(1, a.deckTop - Math.min(a.base, g.groundAt(a.xToe)));
  const W = hw + WRM.slope * H + 2;
  const nx = Math.ceil(Math.abs(xB - xA) / 0.5), nz = Math.ceil(2 * W / 0.5);
  const pos = [], col = [], idx = [], keep = [];
  // trawa nasypu w odcieniu łąki z terenu (COL.meadow / MAT.grass) — brzeg nasypu nie odcina się jak łata
  const paved = new THREE.Color(0xa19a8c), grass = new THREE.Color(0x7fa65a);
  for (let j = 0; j <= nz; j++) {
    const z = -W + 2 * W * j / nz;
    for (let i = 0; i <= nx; i++) {
      const x = xA + (xB - xA) * i / nx;
      const gz = ground(x, z), f = fill(x, z);
      const above = f > gz + 0.02;
      // wierzchołek pod terenem kładziemy tuż pod nim — krawędź nasypu wychodzi wtedy gładko na linii przecięcia z terenem
      pos.push(x, above ? f : gz - 0.12, z);
      keep.push(above);
      // kostka tam, gdzie skarpa jest pod pomostem (bez deszczu, WR-M-11 6.7) — reszta nasypu obsiana trawą
      const c = s * (x - a.xc) < 0 && Math.abs(z) <= hw + 1.5 ? paved : grass;
      col.push(c.r, c.g, c.b);
    }
  }
  const row = nx + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const p = j * row + i, q = p + 1, r = p + row, t = r + 1;
      if (keep[p] || keep[q] || keep[r] || keep[t]) idx.push(p, r, q, q, r, t);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, MAT.fill);
  mesh.receiveShadow = true;
  return mesh;
}

// Bryła z poziomego obrysu (punkty [x, z] w planie) wyciągnięta pionowo od y0 do y1 — filar ze zaostrzonymi końcami
function prismUp(plan, y0, y1, mat) {
  const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.05, y1 - y0), bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);                 // (x, y, głębokość) -> (x, głębokość, −y)
  geo.translate(0, y0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

// Bryła z obrysu w płaszczyźnie poprzecznej (punkty [z, y]) o grubości t wzdłuż mostu, środek w x = xc — głowica słupa
function prismAcross(pts, t, xc, mat) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);                  // (z, y, głębokość) -> (głębokość, y, −z)
  geo.translate(xc - t / 2, 0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

// Płaska bryła: wielokąt w płaszczyźnie x–y (punkty [x, y]) o grubości t, środek grubości w z = zc
function prism(pts, t, zc, mat) {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  geo.translate(0, 0, zc - t / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

// Okrągły słup (oś pionowa)
function cyl(r, h, mat, x, y, z, parent) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Tekstury ortofotomapy pamiętamy po adresie — przebudowa modelu (np. przy przeciąganiu) nie pobiera ich ponownie.
const orthoCache = new Map();
export const orthoState = { loaded: 0, failed: 0 };   // do testów
function orthoMaterial(url) {
  if (!orthoCache.has(url)) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x8fae6b, roughness: 1 });   // zieleń, zanim przyjdzie zdjęcie
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(url, tex => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      // zdjęcie lekko przyciemnione: przy pełnej bieli słońce + niebo „przepalają” je prawie do białego
      mat.map = tex; mat.color.set(0xb4b4b4); mat.needsUpdate = true;
      orthoState.loaded++;
    }, undefined, () => { orthoState.failed++; });
    if (orthoCache.size > 6) orthoCache.clear();
    orthoCache.set(url, mat);
  }
  return orthoCache.get(url);
}

function disposeGroup(g) {
  g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
}

export function buildBridge(m) {
  const g = geometry(m);
  const outer = new THREE.Group();     // teren (nie ścinany przy skosie — zdjęcie lotnicze musi zostać prawdziwe)
  const grp = new THREE.Group();       // most i przeszkoda (ścinane przy skosie)
  outer.add(grp);
  const L = g.L, B = g.B;
  const ob = m.obstacle || { type: 'brak' };

  const gr = g.groundAt;
  const photo = g.terrain && m.site;   // teren z Geoportalu -> ortofotomapa jako tekstura
  if (g.terrain) {
    const sg = m.site && m.site.grid;
    if (sg) {
      // Prawdziwa siatka terenu z NMT wokół mostu (dolina, skarpy, koryto) + ortofotomapa
      const frame = orthoFrame(m.site, sg.x0, sg.x1, Math.max(Math.abs(sg.z0), Math.abs(sg.z1)));
      outer.add(gridMesh(sg, frame, gr, g.water ? g.waterRel : null));
    } else {
      // Starszy projekt (tylko profil wzdłuż osi): pas terenu wyciągnięty w poprzek
      const frame = photo ? orthoFrame(m.site, -60, L + 60, 100) : null;
      outer.add(terrainMesh(gr, -60, L + 60, Math.max(0.5, (L + 120) / 300), 200, frame, g.water ? g.waterRel : null));
    }
    // Woda jako osobna powierzchnia na wybranym poziomie (średni / Q10% / Q1% / Q0,2% / własny).
    // Teren wyższy niż woda sam ją przykrywa, więc widać dokładnie zalaną część doliny.
    if (g.water) {
      // w poprzek cały pas terenu, wzdłuż — tylko zasięg wody (za wałami teren bywa niżej, ale nie jest zalewany)
      const gx0 = sg ? sg.x0 : -60, gx1 = sg ? sg.x1 : L + 60, zw = sg ? Math.max(Math.abs(sg.z0), Math.abs(sg.z1)) : 100;
      const x0 = Math.max(gx0, g.water.from), x1 = Math.min(gx1, g.water.to);
      const wmesh = waterPlane(x1 - x0, 2 * zw, MAT.waterSurface);
      wmesh.position.set((x0 + x1) / 2, g.waterRel, 0);
      outer.add(wmesh);
    }
    if (ob.type === 'rzeka' && !photo) {
      const a = ob.center - ob.width / 2, b = ob.center + ob.width / 2;
      let zl = Infinity;
      for (let x = a; x <= b; x += 0.5) zl = Math.min(zl, gr(x));
      box(ob.width, 0.1, 200, MAT.water, ob.center, zl + 0.15, 0, grp);
    }
  } else if (ob.type === 'rzeka') {
    // teren płaski aż po horyzont; brzegi pochylone tak samo jak na elewacji
    const a = ob.center - ob.width / 2, b = ob.center + ob.width / 2;
    const culv = m.type === 'przepust', dip = culv ? CULVERT_ASSUMED.embed + 0.2 : 2.7, run = culv ? 0.2 : 3;
    [[a, -FAR, 1], [b, L + FAR, -1]].forEach(([e, far, s]) => grp.add(prism(s > 0
      ? [[far, 0], [e - run / 2, 0], [e + run / 2, -dip], [far, -dip]] : [[e + run / 2, 0], [far, 0], [far, -dip], [e - run / 2, -dip]], 2 * FAR, 0, MAT.grass)));
    grp.children.forEach(o => { o.castShadow = false; });
    if (m.type === 'przepust') {
      // przepust: płytki potok — dno 0,3 m pod terenem (jak dno przepustu); wodę dokłada culvert3D
      box(ob.width, 0.2, 2 * FAR, MAT.earth, ob.center, -CULVERT_ASSUMED.embed - 0.1, 0, grp);
    } else {
      box(ob.width + 1, 0.2, 2 * FAR, MAT.earth, ob.center, -2.7, 0, grp);
      const w = waterPlane(ob.width + 1.4, 2 * FAR, MAT.water); w.position.set(ob.center, -0.65, 0); grp.add(w);
    }
  } else {
    box(L + 2 * FAR, 0.2, 2 * FAR, MAT.grass, L / 2, -0.1, 0, grp).castShadow = false;
  }
  if ((ob.type === 'droga' || ob.type === 'droga_as') && !photo) {   // na zdjęciu lotniczym droga już jest
    const z0 = gr(ob.center);
    const half = g.terrain ? 100 : FAR;
    box(ob.width, 0.06, 2 * half, MAT.road, ob.center, z0 + 0.03, 0, grp);
    for (let z = -Math.min(half, 180); z < Math.min(half, 180); z += 6) box(0.15, 0.07, 3, MAT.mark, ob.center, z0 + 0.06, z, grp).castShadow = false;
  }
  if (!g.terrain) outer.add(buildTrees(g, m));

  // Przepust zamiast mostu: osobna bryła (bez przyczółków, podpór i pomostu)
  if (m.type === 'przepust') { grp.add(culvert3D(m)); return outer; }

  // Przyczółki wg kart Z8 (wymiary z calc.abutmentShape — te same co na elewacji, w DXF i w ilościach):
  // ława fundamentowa, korpus z ławą podłożyskową, ścianką zaplecza i wspornikiem, łożyska na ciosach,
  // skrzydła podwieszone (Z8-SM) i nasyp ze stożkami 1:1,5 (WR-M-11 6.3)
  const mid = (p, q) => (p + q) / 2, len = (p, q) => Math.abs(q - p);
  const ground2 = groundFn(g.terrain && m.site && m.site.grid, gr);
  const bz = bearingZs(g);
  const bearings = (x, y0, h) => g.isFrame
    // rama zintegrowana: zamiast łożysk ciągły blok betonu — płyta połączona z podporą na całej szerokości
    ? box(1.0, h, B - 2 * CAP_W, MAT.concrete, x, y0 + h / 2, 0, grp)
    : bz.forEach(zz => {                                  // cios (cokół) + łożysko pod każdym dźwigarem
      box(0.7, h - 0.08, 0.7, MAT.concreteDark, x, y0 + (h - 0.08) / 2, zz, grp);
      box(0.5, 0.08, 0.5, MAT.bearing, x, y0 + h - 0.04, zz, grp);
    });
  [-1, 1].forEach(s => {
    const a = abutmentShape(g, s);
    const wA = B;                                          // szerokość przyczółka = szerokość pomostu
    box(len(a.footA, a.footB), a.footH, wA + 1.7, MAT.concreteDark, mid(a.footA, a.footB), a.base - a.footH / 2, 0, grp);
    grp.add(prism(a.outline, wA, 0, MAT.concrete));
    bearings(a.xe, a.shelf, a.seat - a.shelf);
    // skrzydła w linii gzymsów (zewnętrzne lico = krawędź pomostu)
    [-1, 1].forEach(side => grp.add(prism(a.wing, a.wingT, side * (wA / 2 - a.wingT / 2), MAT.concrete)));
    const lenE = 40;
    grp.add(abutmentFill(g, a, ground2, wA / 2 - a.wingT, lenE));
    // jezdnia na nasypie: od końca płyty (nad ścianką zaplecza) w głąb nasypu
    box(lenE, SURFACING, B, MAT.asphalt, a.xDeckEnd + s * lenE / 2, a.lev - SURFACING / 2, 0, grp);
    if (!g.terrain) approach(grp, a.xDeckEnd + s * (lenE - 1), s, B, a.lev);   // dalej droga biegnie nasypem aż do mgły
  });

  // Podpory pośrednie wg kart Z9: ława fundamentowa, ściana (zaostrzone końce) albo słupy, oczep / głowica, łożyska
  g.supports.slice(1, -1).forEach((x, i) => {
    const p = pierShape(m, g, i);
    box(p.foot.b, p.foot.h, p.foot.L, MAT.concreteDark, x, p.footTop - p.foot.h / 2, 0, grp);
    const shaftTop = p.top - p.capH;
    if (p.form === 'sciana') grp.add(prismUp(pierWallPlan(p), p.footTop, p.top, MAT.concrete));
    else p.zs.forEach(zz => cyl(p.d / 2, Math.max(0.05, shaftTop - p.footTop), MAT.concrete, x, mid(shaftTop, p.footTop), zz, grp));
    if (p.head) {
      // głowica słupa kładki (Z9-FSK): rozszerza się od Ø1,0 do 2,40 m, potem pionowo
      const hw = p.head.w / 2, r = p.d / 2, yF = p.top - p.head.h + p.head.flare;
      grp.add(prismAcross([[-r, shaftTop], [r, shaftTop], [hw, yF], [hw, p.top], [-hw, p.top], [-hw, yF]], p.head.l, x, MAT.concrete));
    } else if (p.capH > 0) box(p.capW, p.capH, p.capL, MAT.concreteDark, x, p.top - p.capH / 2, 0, grp);
    bearings(x, p.top, g.bottomAt(x) - p.top);
  });

  // Ustrój nośny budujemy poziomo z niweletą na wysokości 0, potem obracamy o kąt spadku i podnosimy.
  const sup = new THREE.Group();
  sup.rotation.z = Math.atan(g.grade / 100);
  sup.position.y = m.deckLevel;
  grp.add(sup);
  const top = 0, sub = -g.depth;

  // Dźwigary i płyta sięgają za oś łożysk do ścianki zaplecza (koniec płyty wg kart Z8: 0,45 m, kładka 0,15 m)
  const LD = L + 2 * abutmentShape(g, 1).deckEnd;
  const usable = B - 2 * CAP_W;
  const slabTop = top - SURFACING, slabBot = slabTop - g.slab;
  const gh = slabBot - sub;
  if (g.isBox) {
    // skrzynka: płyta dolna + dwa pochylone środniki (pryzmat w poprzek osi mostu); komora pusta w środku
    const b = boxDims(g);
    for (let i = 0; i < g.n; i++) {
      const zc = -B / 2 + b.s * (i + 0.5);
      box(LD, b.tb, b.bb, MAT.girder, L / 2, sub + b.tb / 2, zc, sup);
      [-1, 1].forEach(sd => {
        const web = [[zc + sd * (b.bb / 2), sub], [zc + sd * (b.bb / 2 - b.tw), sub], [zc + sd * (b.bt / 2 - b.tw), slabBot], [zc + sd * (b.bt / 2), slabBot]];
        sup.add(prismAcross(web.map(([zz, y]) => [-zz, y]), LD, L / 2, MAT.girder));   // prismAcross odwraca oś z
      });
    }
  }
  for (let i = 0; i < (g.isSlab || g.isBox ? 0 : g.n); i++) {   // most płytowy: sama płyta
    const z = -usable / 2 + usable * (i + 0.5) / g.n;
    if (m.type === 'zelbet') box(LD, gh, 0.5, MAT.girder, L / 2, sub + gh / 2, z, sup);
    else if (m.type === 'sprezony') {
      const bw = Math.min(0.9, usable / g.n - 0.05);
      box(LD, gh, 0.2, MAT.girder, L / 2, sub + gh / 2, z, sup);
      box(LD, 0.25, bw, MAT.girder, L / 2, sub + 0.125, z, sup);
    } else {
      const { bf, tf, tw } = steelDims(g.h, g.slab);
      box(LD, gh - 2 * tf, Math.max(0.02, tw), MAT.steel, L / 2, sub + gh / 2, z, sup);
      box(LD, tf, bf, MAT.steel, L / 2, sub + tf / 2, z, sup);
      box(LD, tf, bf, MAT.steel, L / 2, slabBot - tf / 2, z, sup);
    }
  }
  // Płyta
  box(LD, g.slab, B, MAT.concrete, L / 2, slabTop - g.slab / 2, 0, sup);

  // Pasy: nawierzchnia / chodniki / kapy
  let z = -B / 2;
  bands(m).forEach(([kind, bw]) => {
    const zc = z + bw / 2;
    if (kind === 'lane' || kind === 'shoulder') box(LD, SURFACING, bw, MAT.asphalt, L / 2, top - SURFACING / 2, zc, sup);
    else box(LD, 0.2 + SURFACING, bw, kind === 'cap' ? MAT.concrete : MAT.walk, L / 2, top + 0.1 - SURFACING / 2, zc, sup);
    z += bw;
  });
  // Linie pasów
  if (!g.isFoot && m.lanes > 1) {
    let zl = -B / 2 + CAP_W + m.sidewalkL + m.shoulder;
    for (let i = 1; i < m.lanes; i++) {
      zl += m.laneWidth;
      for (let x = 1; x < L; x += 6) box(3, 0.01, 0.12, MAT.mark, x + 1.5, top + 0.005, zl, sup);
    }
  }
  // Bariery
  if (!g.isFoot && m.lanes > 0) {
    const zl = -B / 2 + CAP_W + m.sidewalkL + 0.1, zr = B / 2 - CAP_W - m.sidewalkR - 0.1;
    [zl, zr].forEach(zz => {
      box(L, 0.3, 0.08, MAT.barrier, L / 2, top + 0.6, zz, sup);
      for (let x = 0; x <= L; x += 2) box(0.12, 0.75, 0.12, MAT.barrier, x, top + 0.375, zz, sup);
    });
  }
  // Balustrady
  [-B / 2 + 0.15, B / 2 - 0.15].forEach(zz => {
    box(L, 0.06, 0.08, MAT.rail, L / 2, top + 0.2 + 1.1, zz, sup);
    box(L, 0.03, 0.03, MAT.rail, L / 2, top + 0.2 + 0.55, zz, sup);
    for (let x = 0; x <= L; x += 2.5) box(0.06, 1.1, 0.06, MAT.rail, x, top + 0.2 + 0.55, zz, sup);
  });
  // Most skośny: całą scenę ścinamy w planie (x' = x + z·tg skosu) — podpory, przyczółki, końce płyty
  // i przeszkoda pod mostem układają się ukośnie, a przęsła mierzone wzdłuż osi mostu się nie zmieniają.
  if (g.skew > 0) {
    const t = Math.tan(g.skew * Math.PI / 180);
    grp.matrixAutoUpdate = false;
    grp.matrix.set(1, 0, t, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
  }
  return outer;
}

// Daleki odcinek drogi na nasypie (tylko przy umownym, płaskim terenie)
function approach(parent, x0, s, B, top) {
  const len = FAR - 50, y = top - SURFACING, hw = B / 2, xc = x0 + s * len / 2;
  const e = prismAcross([[-hw - WRM.slope * y, -0.1], [hw + WRM.slope * y, -0.1], [hw, y], [-hw, y]], len, xc, MAT.embank);
  parent.add(e);
  box(len, SURFACING, B, MAT.asphalt, xc, top - SURFACING / 2, 0, parent);
}

// Przepust w 3D — z tych samych obrysów co rysunki (culvertdraw.js). Oś przepustu = oś z (w poprzek drogi).
function culvert3D(m) {
  const F = culvertFront(m), P = culvertLong(m), { g, s, it, xc } = F;
  const out = new THREE.Group();
  const v2 = pts => pts.map(([x, y]) => new THREE.Vector2(x, y));
  // bryła z obrysu w płaszczyźnie x–y (z otworem lub bez) wyciągnięta wzdłuż z od z0 na długość len
  const slab = (pts, hole, z0, len, mat) => {
    const sh = new THREE.Shape(v2(pts));
    if (hole) sh.holes.push(new THREE.Path(v2(hole)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 1 });
    geo.translate(0, 0, z0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    out.add(mesh);
    return mesh;
  };
  const L2 = P.L2, t = P.t;
  // korpus przepustu: rura / skrzynka z otworem; rama Z1-5 jest otwarta od dołu (obrys Π) + ławy
  slab(F.outer, it.kind === 'ramowy' ? null : F.opening, -L2, s.Lp, MAT.concrete);
  F.foots.forEach(f => box(f[1][0] - f[0][0], f[2][1] - f[0][1], s.Lp, MAT.concreteDark, (f[0][0] + f[1][0]) / 2, (f[0][1] + f[2][1]) / 2, 0, out));
  if (F.bed) box(F.bed[1][0] - F.bed[0][0], CULVERT_ASSUMED.bed, s.Lp + 2 * t, MAT.earth, xc, s.bottom - CULVERT_ASSUMED.bed / 2, 0, out);
  // głowice: ścianka czołowa z otworem na obu końcach
  [-1, 1].forEach(k => slab(F.head, F.opening, k > 0 ? L2 : -L2 - t, t, MAT.concrete));
  // nasyp: nad przepustem między głowicami (trapez korony i skarp do wierzchu głowic) ...
  const top = s.deck - SURFACING, hwW = F.hwW;
  if (top - s.headTop > 0.05) out.add(prismAcross([[-L2, s.headTop], [L2, s.headTop], [P.B2, top], [-P.B2, top]], hwW, xc, MAT.embank));
  // ... i po bokach głowic pełny nasyp 1:1,5 do terenu, po 40 m w każdą stronę
  const lenE = 40;
  let yb = Infinity;
  for (let x = xc - hwW / 2 - lenE; x <= xc + hwW / 2 + lenE; x += 1) yb = Math.min(yb, g.groundAt(x));
  yb -= 0.3;
  const zt = P.B2 + CULVERT_ASSUMED.slope * (top - yb);
  [-1, 1].forEach(k => out.add(prismAcross([[-zt, yb], [zt, yb], [P.B2, top], [-P.B2, top]], lenE, xc + k * (hwW / 2 + lenE / 2), MAT.embank)));
  // jezdnia na nasypie (z linią środkową)
  if (!g.terrain) [-1, 1].forEach(k => approach(out, xc + k * (hwW / 2 + lenE - 1), k, 2 * P.B2, s.deck));
  const lenR = hwW + 2 * lenE;
  box(lenR, SURFACING, 2 * P.B2, MAT.asphalt, xc, s.deck - SURFACING / 2, 0, out);
  if (!g.isFoot && m.lanes > 1) for (let x = xc - lenR / 2 + 1; x < xc + lenR / 2 - 3; x += 6) box(3, 0.01, 0.12, MAT.mark, x + 1.5, s.deck + 0.005, 0, out);
  // woda w przepuście i w korycie (umownie płytka — hydraulika w kolejnej wersji)
  const ob = m.obstacle || { type: 'brak' };
  if (ob.type === 'rzeka') {
    const d = waterDepth(it);
    const w = waterPlane(Math.max(0.3, Math.min(ob.width, it.B) - 0.06), g.terrain ? s.Lp + 2 * t + 80 : 2 * FAR, MAT.water);
    w.position.set(xc, s.invert + d, 0); out.add(w);
  }
  return out;
}
