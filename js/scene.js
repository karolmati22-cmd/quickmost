// scene.js — otoczenie modelu 3D: niebo i pora dnia, woda, drzewa, latarnie, ruch na moście.
// Sam most buduje view3d.js; tutaj jest tylko to, co sprawia, że scena wygląda jak prawdziwe miejsce.
// Nic z tego pliku nie wpływa na obliczenia ani na koszt.
import * as THREE from 'three';
import { CAP_W, abutmentShape } from './calc.js';

const RGB = hex => new THREE.Color().setHex(hex, THREE.SRGBColorSpace);

// ---------- Niebo i światło ----------
// Klatki kluczowe dnia: godzina, kolor nieba u góry, przy horyzoncie, kolor słońca, siła słońca, siła światła z nieba, „noc” 0–1
const DAY = [
  [0, 0x071026, 0x22385a, 0xa9c0ff, 0.9, 0.6, 1],
  [5, 0x0c1a38, 0x3d4a6b, 0x9db8ff, 0.4, 0.4, 0.85],
  [6.5, 0x4a78ad, 0xf3c09a, 0xffc08a, 1.5, 0.7, 0.15],
  [9, 0x3b86cf, 0xcfe6f2, 0xfff1dc, 2.5, 0.95, 0],
  [13, 0x2f7fd0, 0xd6eaf4, 0xffffff, 2.7, 1.0, 0],
  [17, 0x3a78bd, 0xf0e2cb, 0xffe6c2, 2.5, 1.0, 0],
  [19.2, 0x3d62a3, 0xf9ab74, 0xffb274, 2.1, 1.15, 0.2],
  [20.6, 0x1c2a5c, 0xb0667a, 0xff9a7a, 0.7, 0.8, 0.8],
  [22, 0x071026, 0x22385a, 0xa9c0ff, 0.9, 0.6, 1],
  [24, 0x071026, 0x22385a, 0xa9c0ff, 0.9, 0.6, 1],
].map(([h, top, hor, sun, si, hi, night]) => ({ h, top: RGB(top), hor: RGB(hor), sun: RGB(sun), si, hi, night }));

export function dayState(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < DAY.length - 2 && DAY[i + 1].h <= h) i++;
  const a = DAY[i], b = DAY[i + 1], t = (h - a.h) / (b.h - a.h);
  const mix = (p, q) => p + (q - p) * t;
  return { top: a.top.clone().lerp(b.top, t), hor: a.hor.clone().lerp(b.hor, t), sun: a.sun.clone().lerp(b.sun, t),
    si: mix(a.si, b.si), hi: mix(a.hi, b.hi), night: mix(a.night, b.night) };
}

// Kierunek do słońca (w dzień) albo do księżyca (w nocy)
export function sunDirection(hour) {
  const day = hour > 5.7 && hour < 20.8;
  if (!day) return new THREE.Vector3(-0.45, 0.75, 0.5).normalize();
  const t = (hour - 5.7) / 15.1;                           // 0 = wschód, 1 = zachód
  const elev = Math.max(0.07, Math.sin(t * Math.PI) * 1.0), az = Math.PI * (0.12 + 0.76 * t);
  return new THREE.Vector3(-Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev)).normalize();
}

export function createAtmosphere(scene, renderer) {
  const uniforms = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, night: { value: 0 } };
  const skyMat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vD; uniform vec3 top, hor, sunCol, sunDir; uniform float night;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec3 d = normalize(vD);
        float h = max(d.y, 0.0);
        vec3 c = mix(hor, top, pow(h, 0.45));
        float s = max(dot(d, sunDir), 0.0);
        c += sunCol * (pow(s, 900.0) * 1.6 + pow(s, 24.0) * 0.16 * (1.0 - night));
        if (d.y > 0.02) {
          vec2 q = d.xz / (d.y + 0.14) * 1.1;
          float n = noise(q) * 0.55 + noise(q * 2.3 + 4.0) * 0.3 + noise(q * 5.1) * 0.15;
          float k = smoothstep(0.52, 0.82, n) * smoothstep(0.02, 0.2, d.y);
          c = mix(c, mix(vec3(1.0), sunCol, 0.45) * mix(1.0, 0.12, night), k * 0.55 * (1.0 - night * 0.6));
          vec2 g = floor(d.xz / (d.y + 0.4) * 260.0);
          c += step(0.9955, hash(g)) * night * smoothstep(0.05, 0.3, d.y) * (1.0 - k) * 0.8;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }` });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMat);
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x6f7a5c, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.14;       // bez tego na trawie i wodzie wychodziły pasy (płaszczyzna cieniowała samą siebie)
  scene.add(hemi, sun, sun.target);
  scene.fog = new THREE.Fog(0xffffff, 250, 900);

  // Odbicia nieba w wodzie i stali: mała mapa otoczenia zrobiona z samego nieba
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(), envSky = new THREE.Mesh(sky.geometry, skyMat);
  envSky.scale.setScalar(50); envScene.add(envSky);
  let env = null, envTimer = 0;
  function bakeEnv() {
    const old = env;
    env = pm.fromScene(envScene, 0, 0.1, 100);
    scene.environment = env.texture;
    if (old) old.dispose();
  }

  const st = { hour: 13, night: 0 };
  let center = new THREE.Vector3(), reach = 100;
  function placeSun() {
    const d = sunDirection(st.hour);
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(d, reach * 2 + 60);
    const sc = sun.shadow.camera;
    sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach; sc.near = 1; sc.far = reach * 4 + 200;
    sc.updateProjectionMatrix();
  }
  return {
    state: st,
    setHour(h, { now = false } = {}) {
      st.hour = h;
      const k = dayState(h);
      st.night = k.night;
      uniforms.top.value.copy(k.top); uniforms.hor.value.copy(k.hor); uniforms.sunCol.value.copy(k.sun);
      uniforms.sunDir.value.copy(sunDirection(h)); uniforms.night.value = k.night;
      hemi.color.copy(k.top).lerp(new THREE.Color(1, 1, 1), 0.55); hemi.intensity = k.hi;
      hemi.groundColor.setHex(0x6f7a5c).lerp(new THREE.Color(0x1a2740), k.night);
      sun.color.copy(k.sun); sun.intensity = k.si;
      scene.fog.color.copy(k.hor);
      scene.environmentIntensity = 0.55 + 0.25 * k.night;
      placeSun();
      clearTimeout(envTimer);
      if (now || !env) bakeEnv(); else envTimer = setTimeout(bakeEnv, 60);   // przy przesuwaniu suwaka nie częściej niż trzeba
    },
    setExtent(c, r) { center = c; reach = r; placeSun(); },
    follow(camera) { sky.position.copy(camera.position); sky.scale.setScalar(camera.far * 0.5); },
  };
}

// ---------- Woda ----------
// Powtarzalna mapa nierówności z kilku fal; przesuwana w czasie daje ruch zmarszczek
function rippleTexture() {
  const N = 128, data = new Uint8Array(N * N * 4);
  const waves = [[1, 2, .5], [3, 1, .35], [-2, 4, .3], [5, 3, .2], [-4, -7, .16], [9, -5, .1], [7, 11, .08]];
  const T = Math.PI * 2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let dx = 0, dy = 0;
    waves.forEach(([a, b, k], n) => { const c = Math.cos(T * (a * i + b * j) / N + n * 1.7) * k; dx += c * a; dy += c * b; });
    const nx = -dx * 0.16, ny = -dy * 0.16, l = Math.hypot(nx, ny, 1), o = 4 * (j * N + i);
    data[o] = (nx / l * .5 + .5) * 255; data[o + 1] = (ny / l * .5 + .5) * 255; data[o + 2] = (1 / l * .5 + .5) * 255; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const ripples = rippleTexture();
export function waterMaterial(opts) {
  return new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0.25, transparent: true, normalMap: ripples, normalScale: new THREE.Vector2(0.45, 0.45), ...opts });
}
export function waterPlane(w, l, mat) {
  const geo = new THREE.PlaneGeometry(w, l);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 14, p.getY(i) / 14);   // fala zawsze tej samej wielkości w metrach
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2; mesh.receiveShadow = true;
  return mesh;
}
export function flowWater(t) { ripples.offset.set(t * 0.012, t * 0.03); }

// ---------- Drzewa (tylko przy umownym, płaskim terenie — na prawdziwym z Geoportalu byłyby nieprawdą) ----------
function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; }
const TREE = {
  trunk: new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 1 }),
  crown: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }),
};
export function buildTrees(g, m) {
  const r = rng(4242), grp = new THREE.Group(), pts = [];
  const ob = m.obstacle || { type: 'brak' }, t = Math.tan((g.skew || 0) * Math.PI / 180);
  const clear = g.B / 2 + 1.5 * Math.max(m.deckLevel, 2) + 7;
  for (let k = 0; k < 900 && pts.length < 190; k++) {
    const x = -240 + r() * (g.L + 480), side = r() < 0.5 ? -1 : 1, z = side * (clear + Math.pow(r(), 1.6) * 240), s = 0.75 + r() * 0.7;
    if (ob.type !== 'brak' && Math.abs(x - z * t - ob.center) < ob.width / 2 + 9) continue;
    const d = Math.max(40, g.L * 0.82);          // wolne pole przed kamerą, żeby drzewo nie zasłoniło mostu
    if (z > 0 && z < d * 1.15 && x > g.L / 2 - d * 1.1 && x < g.L / 2 + d * 0.5) continue;
    if (pts.some(p => Math.hypot(p.x - x, p.z - z) < 5)) continue;
    pts.push({ x, z, s, c: r() });
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 3, 6), TREE.trunk, pts.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.6, 1), TREE.crown, pts.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), a = RGB(0x4f8a46), b = RGB(0x86a84a), c = new THREE.Color();
  pts.forEach((p, i) => {
    q.setFromEuler(e.set(0, p.c * 6.28, 0));
    trunk.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, 1.4 * p.s, p.z), q, new THREE.Vector3(p.s, p.s, p.s)));
    crown.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, 5 * p.s, p.z), q, new THREE.Vector3(p.s, p.s * (1.05 + p.c * 0.5), p.s)));
    crown.setColorAt(i, c.copy(a).lerp(b, p.c));
  });
  trunk.castShadow = crown.castShadow = true; crown.receiveShadow = true;
  grp.add(trunk, crown);
  return grp;
}

// ---------- Ruch i latarnie ----------
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.15, ...o });

export function createTraffic(scene) {
  const root = new THREE.Group(), cars = new THREE.Group(), lamps = new THREE.Group();
  root.add(cars, lamps); scene.add(root);
  const glow = glowTexture();
  const pool = (color, opacity) => new THREE.MeshBasicMaterial({ map: glow, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const MT = {
    glass: std(0x1b2a33, { roughness: 0.15, metalness: 0.5 }), tyre: std(0x17191b, { roughness: 1 }), white: std(0xe9ece9), sign: std(0xffc81f),
    head: new THREE.MeshBasicMaterial({ color: 0xfff3d0 }), tail: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
    beam: pool(0xffe6b0, 0.8), lampPool: pool(0xffcf87, 0.95), lampHead: new THREE.MeshBasicMaterial({ color: 0xffe2ad }), post: std(0x39443f, { metalness: 0.5 }),
    skin: std(0xd9a47c),
    halo: new THREE.SpriteMaterial({ map: glow, color: 0xffd9a0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  };
  const paints = [0xc43c2f, 0x2a63a8, 0xe7e9e6, 0x3c4348, 0x9fb0b5, 0x1f7a5b, 0xd8b23a].map(c => std(c));
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const part = (parent, mat, w, h, d, x, y, z, shadow = true) => {
    const b = new THREE.Mesh(unit, mat); b.scale.set(w, h, d); b.position.set(x, y, z); b.castShadow = shadow; parent.add(b); return b;
  };
  const circle = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
  const lights = (v, front, back, w, y) => {       // światła i plama światła na jezdni — widoczne po zmroku
    const l = new THREE.Group();
    [-1, 1].forEach(s => { part(l, MT.head, 0.08, 0.16, 0.34, front, y, s * w, false); part(l, MT.tail, 0.08, 0.14, 0.3, back, y + 0.05, s * w, false); });
    [-1, 1].forEach(s => { const hl = new THREE.Sprite(MT.halo); hl.scale.setScalar(0.9); hl.position.set(front + 0.1, y, s * w); l.add(hl); });
    const b = new THREE.Mesh(circle, MT.beam); b.scale.set(9, 1, 2.6); b.position.set(front + 8, 0.06, 0); l.add(b);
    v.add(l); v.userData.lights = l;
  };
  function car(paint) {
    const v = new THREE.Group();
    part(v, paint, 4.3, 0.62, 1.78, 0, 0.66, 0); part(v, MT.glass, 2.2, 0.55, 1.56, -0.2, 1.22, 0); part(v, paint, 1.9, 0.08, 1.5, -0.2, 1.52, 0);
    [-1.35, 1.35].forEach(x => part(v, MT.tyre, 0.64, 0.62, 1.84, x, 0.32, 0, false));
    lights(v, 2.16, -2.16, 0.62, 0.72); return v;
  }
  // ciężarówka: osie w tych samych miejscach co w obliczeniach „Próby obciążeniowej” (przód pojazdu w x = 0)
  function truck(paint, axles = [0, -1.9, -5.2, -6.6], boxMat = MT.white) {
    const v = new THREE.Group(), back = axles[axles.length - 1] - 1;
    part(v, paint, 2.1, 2.3, 2.45, 0.1, 1.95, 0); part(v, MT.glass, 0.1, 0.9, 2.1, 1.16, 2.35, 0, false);
    const len = -1.1 - back; part(v, boxMat, len, 2.5, 2.5, back + len / 2, 2.35, 0); part(v, MT.tyre, 1.2 - back, 0.25, 2.2, (1.1 + back) / 2, 0.95, 0, false);
    axles.forEach(x => part(v, MT.tyre, 0.95, 0.95, 2.4, x, 0.48, 0, false));
    lights(v, 1.2, back - 0.05, 0.9, 0.95); return v;
  }
  function person(paint) {
    const v = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.95, 3, 8), paint); b.position.y = 0.72; b.castShadow = true;
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), MT.skin); h.position.y = 1.6;
    v.add(b, h); return v;
  }

  let g = null, t = 0, de = 0.5, list = [], range = [0, 1], on = true, test = null, lane = 0, laneW = 3.5, top0 = null, night = 0;
  const level = x => (top0 != null ? top0 : g.levelAt(Math.min(g.L + de, Math.max(-de, x))));
  const place = (v, x, z, dir) => {
    v.position.set(x, level(x - z * t), z);
    const on2 = x > -de && x < g.L + de && top0 == null;
    v.rotation.set(0, dir > 0 ? 0 : Math.PI, 0); v.rotation.z = on2 ? Math.atan(g.grade / 100) * dir : 0;
  };
  function clear(grp) { grp.traverse(o => { if (o.geometry && !o.isSprite && o.geometry !== unit && o.geometry !== circle) o.geometry.dispose(); }); grp.clear(); }

  function build(gm, m, { far = 40, culvertTop = null } = {}) {
    g = gm; t = Math.tan((g.skew || 0) * Math.PI / 180); top0 = culvertTop; de = culvertTop != null ? 0 : abutmentShape(g, 1).deckEnd;
    clear(cars); clear(lamps); list = [];
    range = [-far, g.L + far];
    const len = range[1] - range[0], r = rng(77);
    const z0 = -g.B / 2 + CAP_W + (g.isFoot ? 0 : m.sidewalkL + m.shoulder);
    const n = g.isFoot ? 2 : Math.max(0, m.lanes), lw = g.isFoot ? (g.B - 2 * CAP_W) / 2 : m.laneWidth;
    laneW = lw; lane = n ? z0 + lw * (n - 0.5) : 0;            // prawy pas dla jadących w stronę +x
    for (let i = 0; i < n; i++) {
      const z = z0 + lw * (i + 0.5), dir = n === 1 || i >= n / 2 ? 1 : -1;
      const v = g.isFoot ? 1.1 + r() * 0.5 : 13 + r() * 5, gap = g.isFoot ? 11 : 62;
      const cnt = Math.min(9, Math.max(1, Math.round(len / gap)));
      for (let k = 0; k < cnt; k++) {
        const paint = paints[Math.floor(r() * paints.length)];
        const o = g.isFoot ? person(paint) : r() < 0.24 ? truck(paint) : car(paint);
        cars.add(o); list.push({ o, z: z + (g.isFoot ? (r() - 0.5) * lw * 0.5 : 0), dir, v, x0: (k + r() * 0.5) * len / cnt, len });
      }
    }
    // latarnie: naprzemiennie po obu stronach, tylko jako dekoracja po zmroku (nie ma ich w kosztorysie)
    if (culvertTop == null && n) {
      const step = g.isFoot ? 16 : 26, cnt = Math.max(2, Math.round(g.L / step)), H = g.isFoot ? 4 : 8;
      for (let i = 0; i <= cnt; i++) {
        const x = g.L * i / cnt, s = i % 2 ? 1 : -1, z = s * (g.B / 2 - 0.2), y = level(x), xs = x + z * t, arm = g.isFoot ? 0.5 : 1.7;
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, H, 8), MT.post); p.position.set(xs, y + H / 2, z);
        lamps.add(p); part(lamps, MT.post, 0.08, 0.08, arm, xs, y + H, z - s * arm / 2, false); part(lamps, MT.lampHead, 0.34, 0.09, 0.7, xs, y + H - 0.06, z - s * arm, false);
        const hl = new THREE.Sprite(MT.halo); hl.scale.setScalar(g.isFoot ? 1.6 : 2.6); hl.position.set(xs, y + H - 0.1, z - s * arm); lamps.add(hl);
        const d = new THREE.Mesh(circle, MT.lampPool); const R = Math.min(g.B * 0.62, 8); d.scale.set(R * 1.3, 1, R); d.position.set(xs, y + 0.03, z - s * Math.min(arm + 1, g.B / 2)); lamps.add(d);
      }
    }
    if (test) { const c = test; setTest(null); setTest(c.cfg, c.x); }   // nowy most: pojazdy próby budujemy od nowa
    setNight(night);
  }
  function setNight(k) {
    night = k;
    lamps.visible = k > 0.3;
    list.forEach(c => { if (c.o.userData.lights) c.o.userData.lights.visible = k > 0.2; });
    if (test) test.o.forEach(q => { q.o.userData.lights.visible = k > 0.2; });
  }
  // próba obciążeniowa: jeden pojazd, zwykły ruch wstrzymany (tak jak na prawdziwej próbie)
  function setTest(cfg, x = 0) {
    const drop = () => { if (test) test.o.forEach(q => root.remove(q.o)); };
    if (!cfg) { drop(); test = null; cars.visible = on; return; }
    if (!test || test.cfg.id !== cfg.id || test.cfg.rows !== cfg.rows) {
      drop();
      const o = [];
      cfg.dxs.forEach(dx => { for (let r = 0; r < cfg.rows; r++) { const q = truck(MT.sign, cfg.one.axles); root.add(q); o.push({ o: q, dx, r }); } });
      test = { cfg, o, x }; setNight(night);
    }
    test.x = x; cars.visible = false;
    test.o.forEach(q => place(q.o, x + q.dx, g.isFoot ? 0 : lane - q.r * laneW, 1));
  }
  return {
    build, setNight, setTest,
    get enabled() { return on; },
    get laneZ() { return lane; },
    levelAt: x => level(x),
    setEnabled(v) { on = v; cars.visible = on && !test; },
    tick(time) {
      if (!g || !cars.visible) return;
      list.forEach(c => {
        const s = ((c.x0 + time * c.v) % c.len + c.len) % c.len;
        place(c.o, c.dir > 0 ? range[0] + s : range[1] - s, c.z, c.dir);
      });
    },
    dispose() { scene.remove(root); },
  };
}
