// view3d.js — widok 3D mostu (Three.js). Oś X wzdłuż mostu, Y w górę, Z w poprzek.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/addons/OrbitControls.js';
import { geometry, CAP_W, SURFACING, steelDims, abutmentShape, pierShape } from './calc.js';
import { bands } from './section.js';
import { orthoFrame } from './site.js';

const MAT = {
  concrete: new THREE.MeshStandardMaterial({ color: 0xc9c6bf, roughness: 0.9 }),
  concreteDark: new THREE.MeshStandardMaterial({ color: 0xa9a59c, roughness: 0.95 }),
  girder: new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 0.85 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x3d6e8f, roughness: 0.5, metalness: 0.4 }),
  asphalt: new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 1 }),
  walk: new THREE.MeshStandardMaterial({ color: 0x9c8f82, roughness: 1 }),
  barrier: new THREE.MeshStandardMaterial({ color: 0xd7dade, roughness: 0.4, metalness: 0.6 }),
  rail: new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.5, metalness: 0.5 }),
  grass: new THREE.MeshStandardMaterial({ color: 0x8fae6b, roughness: 1 }),
  earth: new THREE.MeshStandardMaterial({ color: 0xa48e6e, roughness: 1 }),
  earthSide: new THREE.MeshStandardMaterial({ color: 0x8a7155, roughness: 1, side: THREE.DoubleSide }),
  // nasyp obsiany trawą (skarpy nasypu to nie goła ziemia — inaczej wyglądają jak dół przy przyczółku)
  embank: new THREE.MeshStandardMaterial({ color: 0x93a866, roughness: 1, side: THREE.DoubleSide }),
  water: new THREE.MeshStandardMaterial({ color: 0x4a90c2, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }),
  waterSurface: new THREE.MeshStandardMaterial({ color: 0x2f6fa8, roughness: 0.15, metalness: 0.15, transparent: true, opacity: 0.72,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  road: new THREE.MeshStandardMaterial({ color: 0x4a4c50, roughness: 1 }),
  mark: new THREE.MeshBasicMaterial({ color: 0xffffff }),
  terrainColors: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
};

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

export function createView3D(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdfe9f2);
  scene.fog = new THREE.Fog(0xdfe9f2, 250, 600);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7d6b, 1.3));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  scene.add(sun.target);

  let bridge = null;
  let fitted = false;
  let lastL = 0;

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return; // widok ukryty (np. podczas drukowania) — zostaw ostatni rozmiar
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  function update(m) {
    if (bridge) { scene.remove(bridge); disposeGroup(bridge); }
    bridge = buildBridge(m);
    scene.add(bridge);
    const g = geometry(m);
    const ext = g.L + 40;
    sun.position.set(g.L * 0.3, 80, 60);
    sun.target.position.set(g.L / 2, 0, 0);
    const sc = sun.shadow.camera;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.far = 300; sc.updateProjectionMatrix();
    // kamerę ustawiamy od nowa tylko przy pierwszym widoku albo dużej zmianie długości
    if (!fitted || Math.abs(g.L - lastL) > g.L * 0.5) { fit(g); fitted = true; }
    lastL = g.L;
  }

  function fit(g) {
    const d = Math.max(30, g.L * 0.9);
    // mgła i zasięg kamery rosną z mostem (inaczej długi most "znika" we mgle)
    scene.fog.near = d * 1.5; scene.fog.far = d * 4;
    camera.far = Math.max(2000, d * 6); camera.updateProjectionMatrix();
    camera.position.set(g.L / 2 - d * 0.55, g.underside + d * 0.35, d * 0.8);
    controls.target.set(g.L / 2, g.underside * 0.6, 0);
    controls.update();
  }

  function loop() {
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  loop();

  return {
    update,
    setTerrainStyle: (style, m) => { terrainStyle = style; localStorage.setItem('qm-terrain', style); update(m); },
    resetCamera: m => fit(geometry(m)),
    toPNG: () => { renderer.render(scene, camera); return renderer.domElement.toDataURL('image/png'); },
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
function embankment(gr, xs, s, len, top, hw) {
  const pos = [], idx = [];
  const n = Math.max(2, Math.round(len));
  for (let i = 0; i <= n; i++) {
    const x = xs + s * len * i / n;
    const ground = gr(x) - 0.3;                         // lekko pod terenem, żeby nie było szpary
    const h = Math.max(0, top - ground), bw = hw + 1.5 * h;
    // 4 punkty przekroju: lewy dół, lewa korona, prawa korona, prawy dół
    pos.push(x, ground, -bw, x, top, -hw, x, top, hw, x, ground, bw);
  }
  for (let i = 0; i < n; i++) {
    const a = 4 * i, b = a + 4;
    for (let k = 0; k < 3; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
  }
  // czoło nasypu przy przyczółku (zamknięcie przekroju)
  idx.push(0, 1, 2, 0, 2, 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, MAT.embank);
  mesh.receiveShadow = true;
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
  const ext = L + 120;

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
      const wmesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 2 * zw), MAT.waterSurface);
      wmesh.rotation.x = -Math.PI / 2;
      wmesh.position.set((x0 + x1) / 2, g.waterRel, 0);
      wmesh.receiveShadow = true;
      outer.add(wmesh);
    }
    if (ob.type === 'rzeka' && !photo) {
      const a = ob.center - ob.width / 2, b = ob.center + ob.width / 2;
      let zl = Infinity;
      for (let x = a; x <= b; x += 0.5) zl = Math.min(zl, gr(x));
      box(ob.width, 0.1, 200, MAT.water, ob.center, zl + 0.15, 0, grp);
    }
  } else if (ob.type === 'rzeka') {
    // teren płaski (z wycięciem na rzekę robimy po prostu dwa pasy + koryto)
    const a = ob.center - ob.width / 2, b = ob.center + ob.width / 2;
    box(a + 60, 0.2, 200, MAT.grass, (a - 60) / 2, -0.1, 0, grp);
    box(L + 60 - b, 0.2, 200, MAT.grass, (b + L + 60) / 2, -0.1, 0, grp);
    box(ob.width, 0.2, 200, MAT.earth, ob.center, -2.6, 0, grp);
    box(ob.width - 1, 0.1, 200, MAT.water, ob.center, -0.7, 0, grp);
  } else {
    box(ext, 0.2, 200, MAT.grass, L / 2, -0.1, 0, grp);
  }
  if ((ob.type === 'droga' || ob.type === 'droga_as') && !photo) {   // na zdjęciu lotniczym droga już jest
    const z0 = gr(ob.center);
    box(ob.width, 0.06, 200, MAT.road, ob.center, z0 + 0.03, 0, grp);
    for (let z = -100; z < 100; z += 6) box(0.15, 0.07, 3, MAT.mark, ob.center, z0 + 0.04, z, grp);
  }

  // Przyczółki + nasypy (każdy koniec na swojej wysokości — spadek podłużny i teren); wymiary z calc.abutmentShape
  const mid = (p, q) => (p + q) / 2, len = (p, q) => Math.abs(q - p);
  [-1, 1].forEach(s => {
    const a = abutmentShape(g, s);
    const wB = B + 0.4;                                   // korpus szerszy od płyty o gzymsy
    // fundament
    box(len(a.footA, a.footB), a.footH, wB + 1.2, MAT.concreteDark, mid(a.footA, a.footB), a.base - a.footH / 2, 0, grp);
    // korpus do ławy podłożyskowej (na niej stoją łożyska i koniec przęsła)
    box(len(a.xFront, a.xBack), a.seat - a.base, wB, MAT.concrete, mid(a.xFront, a.xBack), mid(a.seat, a.base), 0, grp);
    // ścianka zaplecza: za końcem płyty, do spodu nawierzchni — trzyma nasyp
    const wallTop = a.lev - SURFACING;
    if (wallTop > a.seat) box(len(a.xWallA, a.xWallB), wallTop - a.seat, wB, MAT.concrete, mid(a.xWallA, a.xWallB), mid(wallTop, a.seat), 0, grp);
    // skrzydła równoległe do osi, w linii gzymsów; od ścianki zaplecza (za końcem płyty) do końca skarpy nasypu
    const wingTop = a.lev + 0.15;
    // kształt trapezu (jak na elewacji): przy przyczółku do fundamentu, na końcu tylko 0,5 m w grunt
    const endBot = Math.min(gr(a.xWingEnd), a.lev) - 0.5;
    const outline = [[a.xWallA, a.base], [a.xWallA, wingTop], [a.xWingEnd, g.levelAt(a.xWingEnd) + 0.15], [a.xWingEnd, endBot]];
    [-1, 1].forEach(side => grp.add(prism(outline, a.wingT, side * (wB / 2 - a.wingT / 2), MAT.concrete)));
    // nasyp drogowy za ścianką: korona między skrzydłami, skarpy 1:1,5 (obsiane trawą) schodzące do terenu
    const lenE = 40;
    grp.add(embankment(gr, a.xWallB, s, lenE, a.lev - SURFACING, wB / 2));
    box(lenE, SURFACING, B, MAT.asphalt, a.xWallB + s * lenE / 2, a.lev - SURFACING / 2, 0, grp);
  });

  // Podpory pośrednie (stoją na terenie): ściana albo słupy, na górze oczep, na dole fundament
  g.supports.slice(1, -1).forEach((x, i) => {
    const z = gr(x), sub = Math.max(0.2, g.pierHeights[i]), p = pierShape(m, g, i);
    const top = z + sub;
    box(p.capW, p.capH, B * 0.95, MAT.concreteDark, x, top - p.capH / 2, 0, grp);
    const colH = Math.max(0.1, sub - p.capH) + 1;        // + 1 m w gruncie, do fundamentu
    const yc = top - p.capH - colH / 2;
    if (p.form === 'slupy') p.zs.forEach(zz => cyl(p.d / 2, colH, MAT.concrete, x, yc, zz, grp));
    else box(p.t, colH, p.w, MAT.concrete, x, yc, 0, grp);
    box(4, 1.5, B * 0.8, MAT.concreteDark, x, z - 1.75, 0, grp);
  });

  // Ustrój nośny budujemy poziomo z niweletą na wysokości 0, potem obracamy o kąt spadku i podnosimy.
  const sup = new THREE.Group();
  sup.rotation.z = Math.atan(g.grade / 100);
  sup.position.y = m.deckLevel;
  grp.add(sup);
  const top = 0, sub = -g.depth;

  // Dźwigary
  const usable = B - 2 * CAP_W;
  const slabTop = top - SURFACING, slabBot = slabTop - g.slab;
  const gh = slabBot - sub;
  for (let i = 0; i < (g.isSlab ? 0 : g.n); i++) {   // most płytowy: sama płyta
    const z = -usable / 2 + usable * (i + 0.5) / g.n;
    if (m.type === 'zelbet') box(L, gh, 0.5, MAT.girder, L / 2, sub + gh / 2, z, sup);
    else if (m.type === 'sprezony') {
      const bw = Math.min(0.9, usable / g.n - 0.05);
      box(L, gh, 0.2, MAT.girder, L / 2, sub + gh / 2, z, sup);
      box(L, 0.25, bw, MAT.girder, L / 2, sub + 0.125, z, sup);
    } else {
      const { bf, tf, tw } = steelDims(g.h, g.slab);
      box(L, gh - 2 * tf, Math.max(0.02, tw), MAT.steel, L / 2, sub + gh / 2, z, sup);
      box(L, tf, bf, MAT.steel, L / 2, sub + tf / 2, z, sup);
      box(L, tf, bf, MAT.steel, L / 2, slabBot - tf / 2, z, sup);
    }
  }
  // Płyta
  box(L + 0.6, g.slab, B, MAT.concrete, L / 2, slabTop - g.slab / 2, 0, sup);

  // Pasy: nawierzchnia / chodniki / kapy
  let z = -B / 2;
  bands(m).forEach(([kind, bw]) => {
    const zc = z + bw / 2;
    if (kind === 'lane' || kind === 'shoulder') box(L + 0.6, SURFACING, bw, MAT.asphalt, L / 2, top - SURFACING / 2, zc, sup);
    else box(L + 0.6, 0.2 + SURFACING, bw, kind === 'cap' ? MAT.concrete : MAT.walk, L / 2, top + 0.1 - SURFACING / 2, zc, sup);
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
