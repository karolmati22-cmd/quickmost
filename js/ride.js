// ride.js — „Próba obciążeniowa”: pojazd jedzie po moście, a rysunek pokazuje na żywo ugięcie, moment i reakcje.
// Liczymy z tych samych linii wpływu co reszta statyki (js/fe.js): wynik = suma (nacisk osi × wynik dla siły 1 kN w tym miejscu).
// To obciążenie charakterystyczne, bez współczynników i bez ciężaru własnego — pokazuje sam wpływ pojazdu.
import { unitCases } from './fe.js';
import { geometry } from './calc.js';

// Naciski osi [kN] i położenie osi za przednią [m]. Ciężarówki: dopuszczalna masa 32 t i 40 t, podział na osie przyjęty typowo.
// Pojazd służbowy na kładce: Q_SV z PN-EN 1991-2, 5.6.3 (80 + 40 kN co 3 m).
const T32 = { axles: [0, -1.9, -5.2, -6.6], P: [65, 65, 92, 92] };
const T40 = { axles: [0, -3.6, -9.2, -10.5, -11.8], P: [66, 92, 78, 78, 78] };
const QSV = { axles: [0, -3], P: [80, 40] };

export function rideVehicles(m) {
  const g = geometry(m);
  if (g.isFoot) return [{ id: 'qsv', label: 'Pojazd służbowy 12 t', one: QSV, dxs: [0], rows: 1 }];
  const two = m.lanes >= 2 ? 2 : 1;
  return [
    { id: 't32', label: 'Ciężarówka 32 t', one: T32, dxs: [0], rows: 1 },
    { id: 't40', label: 'Zestaw 40 t', one: T40, dxs: [0], rows: 1 },
    { id: 'proba', label: `${2 * two} ciężarówki po 32 t`, one: T32, dxs: [0, -11], rows: two },
  ];
}
// wszystkie osie pojazdu (albo grupy) jako [przesunięcie, siła]
export const rideAxles = v => v.dxs.flatMap(dx => v.one.axles.map((a, i) => [dx + a, v.one.P[i] * v.rows]));
export const rideLength = v => -Math.min(...rideAxles(v).map(a => a[0]));

export function rideSetup(m, env) {
  const g = geometry(m);
  const Us = g.isFrame ? [unitCases(g.spans), unitCases(g.spans, true)] : [unitCases(g.spans)];   // rama: średnia z dwóch schematów, jak w calc.js
  return { g, Us, xs: Us[0].xs, EI: env.section.EI * g.n };
}

// Stan mostu, gdy przednia oś stoi w x: ugięcia [m], momenty [kNm], reakcje [kN]
export function rideState(S, v, x) {
  const { Us, xs, EI, g } = S, N = xs.length;
  const y = new Float64Array(N), M = new Float64Array(N), R = new Float64Array(g.supports.length);
  rideAxles(v).forEach(([dx, P]) => {
    const p = x + dx;
    if (p < 0 || p > g.L) return;
    let lo = 0, hi = N - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= p) lo = mid; else hi = mid; }
    const w = (p - xs[lo]) / (xs[hi] - xs[lo]);
    Us.forEach(U => [[lo, 1 - w], [hi, w]].forEach(([n, k]) => {
      const c = U.point[n], f = P * k / Us.length;
      if (!f) return;
      for (let i = 0; i < N; i++) { y[i] += f * c.y[i] / EI; M[i] += f * c.M[i]; }
      for (let i = 0; i < R.length; i++) R[i] += f * c.R[i];
    }));
  });
  return { y, M, R };
}

// Cały przejazd z góry: największe wartości (do skali rysunku) i położenie, w którym moment jest największy
export function rideRun(S, v, steps = 90) {
  const from = 0, to = S.g.L + rideLength(v), N = S.xs.length;
  const out = { from, to, y: 0, M: 0, Mn: 0, R: 0, xWorst: 0 };
  for (let k = 0; k <= steps; k++) {
    const x = from + (to - from) * k / steps, s = rideState(S, v, x);
    for (let i = 0; i < N; i++) {
      if (s.y[i] > out.y) out.y = s.y[i];
      if (s.M[i] > out.M) { out.M = s.M[i]; out.xWorst = x; }
      if (s.M[i] < out.Mn) out.Mn = s.M[i];
    }
    for (const r of s.R) out.R = Math.max(out.R, r);
  }
  return out;
}

// ---------- Rysunek na elewacji ----------
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
const txt = (parent, x, y, s, cls) => { const t = el('text', { x, y, class: cls }, parent); t.textContent = s; return t; };
const pl = (v, d = 0) => v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d });

function drawTruck(grp, one, x, Y, H, lev) {
  const T = one.axles, back = T[T.length - 1] - 1, y = Y(lev), R = 0.48;
  const box = (x0, x1, y0, y1, cls) => el('rect', { x: x + x0, y: y - H(y1), width: x1 - x0, height: H(y1 - y0), class: cls }, grp);
  box(back, -1.05, 1.0, 3.6, 'rd-box'); box(-0.9, 1.2, 0.8, 3.1, 'rd-cab'); box(0.45, 1.2, 1.95, 2.8, 'rd-glass'); box(back, 1.2, 0.75, 1.0, 'rd-frame');
  T.forEach(a => el('ellipse', { cx: x + a, cy: y - H(R), rx: R, ry: H(R), class: 'rd-wheel' }, grp));
}

// Sterownik przejazdu. svg = elewacja; getModel/getEnv = bieżący projekt; onState(stan) = odczyty dla paska; onPos(v, x) = pojazd w 3D
export function createRide(svg, { getModel, getEnv, onState = () => {}, onPos = () => {} }) {
  let v = null, S = null, run = null, key = '', x = 0, playing = false, raf = 0, last = 0, ext = null;
  function prepare() {
    const m = getModel(), list = rideVehicles(m);
    v = list.find(q => q.id === (v && v.id)) || list[0];
    const k = JSON.stringify([m.type, m.spans, m.girderH, m.girderCount, m.slabThk, m.lanes, m.laneWidth, m.shoulder, m.sidewalkL, m.sidewalkR, m.deckLevel, m.grade, v.id]);
    if (k === key) return;
    key = k; S = rideSetup(m, getEnv()); run = rideRun(S, v);
    ext = { max: new Float64Array(S.xs.length), min: new Float64Array(S.xs.length) };
    x = Math.min(x, run.to);
  }
  function draw() {
    const view = svg.__view, world = svg.querySelector('#world');
    if (!view || !world) return;
    prepare();
    const { g, xs } = S, { Y, H, u, yBot, momH } = view;
    const s = rideState(S, v, x);
    let grp = world.querySelector('#ride');
    if (grp) grp.remove();
    grp = el('g', { id: 'ride' }, world);
    v.dxs.forEach(dx => { const p = x + dx; if (p > -12 && p < g.L + 14) drawTruck(grp, v.one, p, Y, H, g.levelAt(Math.min(g.L, Math.max(0, p)))); });
    // linia ugięcia pod dźwigarem, powiększona tak, żeby największe ugięcie przejazdu miało 34 piksele
    const mag = run.y > 0 ? 34 * u / run.y : 0;
    const base = xs.map(X => Y(g.bottomAt(X)) + u * 3);
    const line = xs.map((X, i) => `${X},${base[i] + s.y[i] * mag}`).join(' L');
    el('path', { d: `M${xs[0]},${base[0]} L${line} L${xs[xs.length - 1]},${base[base.length - 1]} Z`, class: 'rd-defl-a' }, grp);
    el('path', { d: 'M' + line, class: 'rd-defl' }, grp);
    let iy = 0, im = 0, rm = 0;
    for (let i = 0; i < xs.length; i++) { if (s.y[i] > s.y[iy]) iy = i; if (s.M[i] > s.M[im]) im = i; ext.max[i] = Math.max(ext.max[i], s.M[i]); ext.min[i] = Math.min(ext.min[i], s.M[i]); }
    for (let i = 0; i < s.R.length; i++) if (s.R[i] > s.R[rm]) rm = i;
    if (s.y[iy] > run.y * 0.15) txt(grp, xs[iy], base[iy] + s.y[iy] * mag + u * 15, `${pl(s.y[iy] * 1000, 1)} mm`, 'lbl center rd-t');
    // moment: bieżący wykres i „ślad” dotychczasowych wartości — tak powstaje obwiednia
    if (momH) {
      const mid = yBot + momH / 2, k = momH * 0.4 / Math.max(run.M, -run.Mn, 1);
      const area = a => `M${xs.map((X, i) => `${X},${mid + a[i] * k}`).join(' L')} L${g.L},${mid} L0,${mid} Z`;
      el('path', { d: area(ext.max), class: 'rd-env' }, grp); el('path', { d: area(ext.min), class: 'rd-env' }, grp);
      el('path', { d: area(s.M), class: 'rd-mom' }, grp);
      el('line', { x1: 0, y1: mid, x2: g.L, y2: mid, class: 'm-axis' }, grp);
      if (s.M[im] > run.M * 0.15) txt(grp, xs[im], Math.min(mid + s.M[im] * k + u * 14, yBot + momH - u * 3), `${pl(s.M[im])} kNm`, 'lbl small center rd-t');
      const right = xs[im] < g.L / 2;              // podpis po stronie, na której nie ma teraz opisu momentu
      txt(grp, right ? g.L : 0, yBot + momH - u * 6, 'Moment od samego pojazdu; tło = ślad całego przejazdu', 'lbl small muted rd-cap' + (right ? ' end' : ''));
    }
    onPos(v, x);
    onState({ v, x, from: run.from, to: run.to, y: s.y[iy] * 1000, yMax: run.y * 1000, M: s.M[im], MMax: run.M, R: s.R[rm], sup: rm, nSup: s.R.length, mag: mag ? mag / u : 0, playing, maxSpan: g.maxSpan });
  }
  function tick(now) {
    if (!playing) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    x += dt * Math.max(5, (run.to - run.from) / 11);          // cały most w około 11 sekund
    if (x > run.to + 4) x = run.from;
    draw(); raf = requestAnimationFrame(tick);
  }
  const api = {
    get active() { return svg.classList.contains('riding'); },
    vehicles: () => rideVehicles(getModel()),
    start({ play = true, at = null } = {}) {
      svg.classList.add('riding'); key = ''; prepare();
      x = at != null ? at : play ? run.from : run.xWorst;
      playing = false; if (play) api.play(); else draw();
    },
    stop() { playing = false; cancelAnimationFrame(raf); svg.classList.remove('riding'); const q = svg.querySelector('#ride'); if (q) q.remove(); onPos(null, 0); },
    play() { if (playing) return; playing = true; last = performance.now(); raf = requestAnimationFrame(tick); },
    pause() { playing = false; cancelAnimationFrame(raf); draw(); },
    toggle() { if (playing) api.pause(); else api.play(); },
    seek(p) { playing = false; cancelAnimationFrame(raf); x = p; draw(); },
    worst() { api.seek(run.xWorst); },
    setVehicle(id) { v = api.vehicles().find(q => q.id === id) || v; key = ''; draw(); },
    redraw() { if (api.active) draw(); },                     // po przerysowaniu elewacji (np. przesunięto podporę)
  };
  return api;
}
