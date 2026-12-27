// culvertdraw.js — rysunki przepustu: widok na wlot (zamiast elewacji mostu), przekrój podłużny jak karta Z1-1
// (zamiast przekroju poprzecznego pomostu), rzut z góry i DXF. Wszystkie korzystają z tych samych obrysów
// (culvertFront / culvertLong), więc rysunek, DXF i 3D mają te same wymiary.
import { geometry, round } from './calc.js';
import { culvertShape, culvertSection, CULVERT_ASSUMED as A } from './culvert.js';
import { metresPerPx } from './elevation.js';
import { drawNetsElevation, drawNetsPlan } from './netdraw.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const fmt = v => round(v, 2).toString().replace('.', ',');
const circ = (xc, yc, r, n = 48) => Array.from({ length: n }, (_, i) => [xc + r * Math.cos(2 * Math.PI * i / n), yc + r * Math.sin(2 * Math.PI * i / n)]);
const rectP = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
// głębokość wody w przepuście na rysunku — tylko umownie (hydraulika w kolejnej wersji);
// nie wyżej niż teren przy cieku (dno przepustu jest 0,3 m pod terenem), inaczej woda „zalałaby” rysunek
export const waterDepth = it => Math.min(0.25 * it.H, A.embed - 0.05);

// ---------- Obrysy w metrach (wspólne dla SVG, DXF i 3D) ----------
// Widok na wlot: x wzdłuż drogi, y = rzędna (poziom 0 = teren przy lewym końcu, jak w moście)
export function culvertFront(m) {
  const g = geometry(m), s = culvertShape(m, g), it = s.it, sec = culvertSection(s);
  const xc = s.xc, sh = pts => pts.map(([x, y]) => [x + xc, y]);
  const hwW = s.Bz + 2 * A.headWing, headBot = s.bottom - A.headFoot;
  const opening = sec.circle ? circ(xc, sec.circle.yc, sec.circle.r) : sh(sec.open);
  const outer = sec.circle ? circ(xc, sec.circle.yc, sec.circle.R) : sh(sec.outer);
  const foots = sec.foots.map(([a, b, y0, y1]) => rectP(xc + a, y0, xc + b, y1));
  const bed = it.kind === 'ramowy' ? null : rectP(xc - s.Bz / 2 - 0.5, s.bottom - A.bed, xc + s.Bz / 2 + 0.5, s.bottom);
  const head = rectP(xc - hwW / 2, headBot, xc + hwW / 2, s.headTop);
  const ob = m.obstacle || { type: 'brak' };
  // dno cieku przed wlotem: koryto o szerokości cieku, brzegi 1:1 do terenu
  const bedAt = x => {
    const gr = g.groundAt(x);
    if (ob.type !== 'rzeka') return gr;
    return Math.min(gr, s.invert + Math.max(0, Math.abs(x - xc) - ob.width / 2));
  };
  return { g, s, it, sec, xc, hwW, headBot, opening, outer, foots, bed, head, bedAt, ob };
}

// Przekrój podłużny (wzdłuż przepustu): z = 0 w osi drogi, y = rzędna
export function culvertLong(m) {
  const g = geometry(m), s = culvertShape(m, g), it = s.it;
  const L2 = s.Lp / 2, B2 = g.B / 2, t = A.headT, headBot = s.bottom - A.headFoot;
  const ob = m.obstacle || { type: 'brak' };
  const bedY = ob.type === 'rzeka' ? s.invert : s.ground;        // w osi cieku teren = dno cieku
  const yOpen = s.invert + it.H;
  return {
    g, s, it, L2, B2, t, bedY, headBot,
    embank: [[-L2, s.headTop], [-B2, s.deck], [B2, s.deck], [L2, s.headTop], [L2, bedY], [-L2, bedY]],
    top: rectP(-L2, yOpen, L2, s.top),                               // przecięta płyta / ścianka górna
    bottom: it.kind === 'ramowy' ? null : rectP(-L2, s.bottom, L2, s.invert),
    voidR: rectP(-L2, s.invert, L2, yOpen),
    foots: it.kind === 'ramowy' ? [rectP(-L2, s.bottom, L2, s.invert)] : [],   // ławy (za płaszczyzną przekroju)
    bed: it.kind === 'ramowy' ? null : rectP(-L2 - t, s.bottom - A.bed, L2 + t, s.bottom),
    heads: [-1, 1].flatMap(k => {
      const a = Math.min(k * L2, k * (L2 + t)), b = Math.max(k * L2, k * (L2 + t));
      return [rectP(a, yOpen, b, s.headTop), rectP(a, headBot, b, s.invert)];
    }),
    road: [-B2, B2],
  };
}

// ---------- SVG: widok na wlot ----------
export function renderCulvertElevation(svg, m, { interactive = true, dig = false } = {}) {
  const F = culvertFront(m), { g, s, it, xc } = F;
  svg.innerHTML = '';
  const half = Math.max(9, F.hwW / 2 + 6);
  const x0 = xc - half, w = 2 * half;
  const yLow = Math.min(F.headBot, s.bottom - A.bed) - 1.2, yTop = s.deck + 2.2;
  svg.dataset.kv = 1;
  const Y = y => -y;
  svg.setAttribute('viewBox', `${x0} ${Y(yTop)} ${w} ${yTop - yLow}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const u = metresPerPx(svg, w, yTop - yLow);
  svg.style.setProperty('--u', u.toFixed(4));
  const world = el('g', { id: 'world' }, svg);
  const path = (pts, cls) => el('path', { d: 'M' + pts.map(([x, y]) => `${x},${Y(y)}`).join(' L') + ' Z', class: cls }, world);
  const txt = (x, y, str, cls) => { const t = el('text', { x, y: Y(y), class: cls }, world); t.textContent = str; return t; };

  // teren / dno cieku (próbki), nasyp za głowicą aż do niwelety
  const step = Math.max(0.1, w / 400);
  const prof = [];
  for (let x = x0; x <= x0 + w + 1e-9; x += step) prof.push([x, F.bedAt(x)]);
  path([...prof.map(([x]) => [x, Math.min(s.deck - 0.1, g.levelAt(x) - 0.1)]).reverse(), ...prof], 'embankment');
  path(F.head, 'concrete');                                                // głowica (ścianka czołowa)
  path(F.opening, 'culvert-in');                                           // otwór przepustu
  path([...prof, [x0 + w, yLow], [x0, yLow]], 'ground');
  el('path', { d: 'M' + prof.map(([x, y]) => `${x},${Y(y)}`).join(' L'), class: 'ground-line' }, world);
  // woda (umownie) w korycie i w przepuście
  if (F.ob.type === 'rzeka') {
    const yw = s.invert + waterDepth(it);
    const wet = prof.filter(([, y]) => y < yw);
    if (wet.length > 1) path([...wet, [wet[wet.length - 1][0], yw], [wet[0][0], yw]], 'water');
  } else if (F.ob.type === 'droga' || F.ob.type === 'droga_as') {
    path(rectP(xc - F.ob.width / 2, s.invert, xc + F.ob.width / 2, s.invert + 0.1), 'road-under');
  }
  // elementy ukryte za głowicą i w gruncie — linią przerywaną (jak na rysunku technicznym)
  path(F.outer, 'hidden-line');
  F.foots.forEach(f => path(f, 'hidden-line'));
  if (F.bed) path(F.bed, 'hidden-line');
  path(F.head, 'hidden-line');
  drawNetsElevation(world, m, { Y, u, groundAt: g.groundAt, xMin: x0, xMax: x0 + w, yTop: Y(yTop), dig });
  // jezdnia na nasypie
  path([[x0, s.deck], [x0 + w, s.deck], [x0 + w, s.deck - 0.1], [x0, s.deck - 0.1]].map(([x, y]) => [x, y - s.deck + g.levelAt(x)]), 'asphalt');

  // wymiary i opisy
  const xd = xc + F.hwW / 2 + 0.9;
  el('line', { x1: xd, y1: Y(s.top), x2: xd, y2: Y(s.deck), class: 'dim' }, world);
  [s.top, s.deck].forEach(y => el('line', { x1: xd - u * 5, y1: Y(y), x2: xd + u * 5, y2: Y(y), class: 'dim' }, world));
  txt(xd + u * 6, (s.top + s.deck) / 2, `hn = ${fmt(s.hn)} m`, 'lbl small');
  const yb = F.headBot - 0.45;
  el('line', { x1: xc - it.B / 2, y1: Y(yb), x2: xc + it.B / 2, y2: Y(yb), class: 'dim' }, world);
  [xc - it.B / 2, xc + it.B / 2].forEach(x => el('line', { x1: x, y1: Y(yb) - u * 5, x2: x, y2: Y(yb) + u * 5, class: 'dim' }, world));
  txt(xc, yb + u * 4, `B = ${fmt(it.B)} m`, 'lbl small center');
  txt(xc, s.invert + it.H / 2, it.kind === 'okragly' ? `Ø${fmt(it.B)}` : `${fmt(it.B)}×${fmt(it.H)}`, 'lbl small center culvert-t');
  txt(x0 + u * 8, s.deck + 1.2, `${s.kind.label} ${it.label} — karta ${s.kind.card} (WR-M-21-1)`, 'lbl small');
  txt(x0 + u * 8, yLow + u * 8, 'widok na wlot; linia przerywana = części ukryte w nasypie', 'lbl small muted');
  txt(xc - F.hwW / 2 - 0.3, s.invert, `dno ${fmt(s.invert)}`, 'lbl small muted end');

  // uchwyt niwelety (przeciąganie zmienia wysokość drogi nad przepustem)
  if (interactive) {
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const hs = u * (coarse ? 20 : 14), hx = x0 + w - 2;
    const gh = el('g', { 'data-handle': 'cdeck', 'data-idx': 0, class: 'handle vertical', transform: `translate(${hx},${Y(g.levelAt(hx))}) scale(${hs})` }, world);
    el('circle', { cx: 0, cy: 0, r: 0.9 }, gh);
    el('path', { d: 'M0,-0.5 l-0.33,0.33 m0.33,-0.33 l0.33,0.33 M0,0.5 l-0.33,-0.33 m0.33,0.33 l0.33,-0.33', class: 'arrows' }, gh);
    el('title', {}, gh).textContent = 'Niweleta nad przepustem: przeciągnij w górę/dół';
    txt(hx, g.levelAt(hx) + 1.2, `+${fmt(s.deck)}`, 'lbl small center');
  }
}

// ---------- SVG: przekrój podłużny (jak karta Z1-1) ----------
export function renderCulvertSection(svg, m) {
  const P = culvertLong(m), { s, it, L2, B2 } = P;
  svg.innerHTML = '';
  const half = L2 + P.t + 3;
  const yLow = Math.min(P.headBot, s.bottom - A.bed) - 1.4, yTop = s.deck + 1.8;
  const w = 2 * half, h = yTop - yLow;
  svg.setAttribute('viewBox', `${-half} ${-yTop} ${w} ${h}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const u = metresPerPx(svg, w, h);
  svg.style.setProperty('--u', u.toFixed(4));
  const gW = el('g', {}, svg);
  const Y = y => -y;
  const path = (pts, cls) => el('path', { d: 'M' + pts.map(([x, y]) => `${x},${Y(y)}`).join(' L') + ' Z', class: cls }, gW);
  const txt = (x, y, str, cls) => { const t = el('text', { x, y: Y(y), class: cls }, gW); t.textContent = str; return t; };

  path(P.embank, 'embankment');
  path(rectP(-half, yLow, half, P.bedY), 'ground');
  el('line', { x1: -half, y1: Y(P.bedY), x2: half, y2: Y(P.bedY), class: 'ground-line' }, gW);
  if (P.bed) path(P.bed, 'bed');
  P.foots.forEach(f => path(f, 'hidden-line'));
  path(P.voidR, 'culvert-in');
  if ((m.obstacle || {}).type === 'rzeka') path(rectP(-half, s.invert, half, s.invert + waterDepth(it)), 'water');
  path(P.top, 'concrete');
  if (P.bottom) path(P.bottom, 'concrete');
  P.heads.forEach(r => path(r, 'concrete'));
  path(rectP(-B2, s.deck - 0.1, B2, s.deck), 'asphalt');

  // wymiary: długość przepustu, naziom, korona drogi, skarpa
  const yd = yLow + 0.55;
  const dimH = (a, b, y, label) => {
    el('line', { x1: a, y1: Y(y), x2: b, y2: Y(y), class: 'dim' }, gW);
    [a, b].forEach(x => el('line', { x1: x, y1: Y(y) - u * 5, x2: x, y2: Y(y) + u * 5, class: 'dim' }, gW));
    txt((a + b) / 2, y + u * 4, label, 'lbl small center');
  };
  dimH(-L2, L2, yd, `L = ${fmt(s.Lp)} m${s.nElem ? ` (${s.nElem} × 0,99)` : ''}`);
  dimH(-B2, B2, s.deck + 0.9, `korona ${fmt(2 * B2)} m`);
  el('line', { x1: 0, y1: Y(s.top), x2: 0, y2: Y(s.deck), class: 'dim clr' }, gW);
  txt(u * 5, (s.top + s.deck) / 2, `hn ${fmt(s.hn)}`, 'lbl small');
  if (L2 - B2 > 1) txt(-(B2 + L2) / 2 - u * 4, (s.deck + s.headTop) / 2 + u * 2, '1:1,5', 'lbl small end muted');
}

// ---------- SVG: rzut z góry (schematyczny, także przy terenie z Geoportalu) ----------
export function renderCulvertPlan(svg, m) {
  const F = culvertFront(m), P = culvertLong(m), { g, s, it, xc } = F;
  svg.innerHTML = '';
  const Ze = P.B2 + A.slope * Math.max(0, s.deck - s.ground);      // podnóże skarpy nasypu (poza przepustem)
  const halfZ = Math.max(P.L2 + 6, Ze + 3), halfX = Math.max(halfZ * 1.4, F.hwW / 2 + 8);
  const W = 2 * halfX, H = 2 * halfZ;
  svg.setAttribute('viewBox', `${xc - halfX} ${-halfZ} ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const u = metresPerPx(svg, W, H);
  svg.style.setProperty('--u', u.toFixed(4));
  const R = (x0, z0, x1, z1, cls) => el('rect', { x: Math.min(x0, x1), y: Math.min(z0, z1), width: Math.abs(x1 - x0), height: Math.abs(z1 - z0), class: cls }, svg);
  const txt = (x, z, str, cls) => { const t = el('text', { x, y: z, class: cls }, svg); t.textContent = str; return t; };
  R(xc - halfX, -halfZ, xc + halfX, halfZ, 'plan-grass');
  R(xc - halfX, -Ze, xc + halfX, Ze, 'plan-embank');                     // nasyp ze skarpami
  const ob = F.ob;
  if (ob.type === 'rzeka') {                                             // ciek przed i za przepustem
    const a = xc - ob.width / 2, b = xc + ob.width / 2, zt = P.L2 + P.t;
    R(a, -halfZ, b, -zt, 'plan-river'); R(a, zt, b, halfZ, 'plan-river');
  } else if (ob.type === 'droga' || ob.type === 'droga_as') {
    const a = xc - ob.width / 2, b = xc + ob.width / 2, zt = P.L2 + P.t;
    R(a, -halfZ, b, -zt, 'plan-road'); R(a, zt, b, halfZ, 'plan-road');
  }
  R(xc - halfX, -P.B2, xc + halfX, P.B2, 'plan-asphalt');                // jezdnia
  R(xc - s.Bz / 2, -P.L2, xc + s.Bz / 2, P.L2, 'plan-pier');             // przepust pod nasypem (przerywany)
  [-1, 1].forEach(k => R(xc - F.hwW / 2, k * P.L2, xc + F.hwW / 2, k * (P.L2 + P.t), 'plan-abut'));   // głowice
  el('line', { x1: xc - halfX, y1: 0, x2: xc + halfX, y2: 0, class: 'plan-axis' }, svg);
  drawNetsPlan(svg, m, { pt: (x, z) => [x, z], u, half: Math.min(halfZ - 1, P.L2 + 3), xMin: xc - halfX, xMax: xc + halfX });
  txt(xc + F.hwW / 2 + 1, -P.L2 - 0.6, `przepust ${it.label}, L = ${fmt(s.Lp)} m`, 'lbl small plan-t');
  txt(xc - halfX + u * 10, halfZ - u * 10, m.site ? 'rzut schematyczny (bez mapy) — przepust w osi cieku' : 'rzut schematyczny', 'lbl small plan-t');
}

// ---------- DXF ----------
// d = { line, poly, rect, text, dimH } z dxf.js. Widok na wlot w (0,0) = teren przy lewym końcu, przekrój podłużny pod nim.
export function culvertDXF(d, m) {
  const F = culvertFront(m), P = culvertLong(m), { g, s, it, xc } = F;
  const TH = 0.25;
  const half = Math.max(9, F.hwW / 2 + 6), x0 = xc - half, x1 = xc + half;
  const prof = [];
  for (let x = x0; x <= x1 + 1e-9; x += 0.25) prof.push([x, F.bedAt(x)]);
  d.poly('QM_TEREN', prof);
  d.poly('QM_TEREN', [[x0, g.levelAt(x0)], [x1, g.levelAt(x1)]]);                    // niweleta (jezdnia na nasypie)
  d.poly('QM_KONSTR', F.head, true);
  d.poly('QM_KONSTR', F.opening, true);
  d.poly('QM_KONSTR', F.outer, true);
  F.foots.forEach(f => d.poly('QM_KONSTR', f, true));
  if (F.bed) d.poly('QM_KONSTR', F.bed, true);
  if (F.ob.type === 'rzeka') d.line('QM_PRZESZKODA', xc - F.ob.width / 2, s.invert + waterDepth(it), xc + F.ob.width / 2, s.invert + waterDepth(it));
  d.dimH(xc - it.B / 2, xc + it.B / 2, F.headBot - 0.6, `B = ${fmt(it.B)} m`, TH);
  d.text('QM_OPIS', xc + F.hwW / 2 + 0.5, (s.top + s.deck) / 2, TH, `hn = ${fmt(s.hn)} m`);
  d.text('QM_OPIS', x0, s.deck + 2, TH * 1.6, `${m.name} — przepust ${it.label}, karta ${s.kind.card} (WR-M-21-1), widok na wlot`);
  // przekrój podłużny pod spodem, oś drogi w x = xc
  const dy = (s.deck - Math.min(F.headBot, s.bottom - A.bed)) + 6;
  const sh = pts => pts.map(([z, y]) => [xc + z, y - dy]);
  d.poly('QM_TEREN', sh(P.embank), true);
  d.poly('QM_KONSTR', sh(P.top), true);
  if (P.bottom) d.poly('QM_KONSTR', sh(P.bottom), true);
  P.foots.forEach(f => d.poly('QM_KONSTR', sh(f), true));
  if (P.bed) d.poly('QM_KONSTR', sh(P.bed), true);
  P.heads.forEach(r => d.poly('QM_KONSTR', sh(r), true));
  d.dimH(xc - P.L2, xc + P.L2, P.headBot - dy - 0.8, `L = ${fmt(s.Lp)} m`, TH);
  d.text('QM_OPIS', xc - P.L2, s.deck - dy + 1.2, TH * 1.6, 'Przekrój podłużny przepustu');
  d.text('QM_OPIS', x0, P.headBot - dy - 2.5, TH, 'QuickMost — koncepcja, wymiary w metrach. Nie jest projektem budowlanym.');
}
