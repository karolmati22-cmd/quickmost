// section.js — przekrój poprzeczny pomostu (SVG) z wymiarami.
import { geometry, round, CAP_W, SURFACING, steelDims } from './calc.js';
import { metresPerPx } from './elevation.js';
import { renderCulvertSection } from './culvertdraw.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const fmt = v => round(v, 2).toString().replace('.', ',');

// Pasy przekroju od lewej krawędzi: [rodzaj, szerokość]
export function bands(m) {
  const g = geometry(m);
  const b = [['cap', CAP_W]];
  if (m.sidewalkL > 0) b.push(['walk', m.sidewalkL]);
  if (!g.isFoot && m.lanes > 0) {
    b.push(['shoulder', m.shoulder]);
    for (let i = 0; i < m.lanes; i++) b.push(['lane', m.laneWidth]);
    b.push(['shoulder', m.shoulder]);
  }
  if (m.sidewalkR > 0) b.push(['walk', m.sidewalkR]);
  b.push(['cap', CAP_W]);
  return b;
}

export function renderSection(svg, m) {
  if (m.type === 'przepust') return renderCulvertSection(svg, m);
  const g = geometry(m);
  svg.innerHTML = '';
  const B = g.B;
  const yTop = -2.2, hView = g.depth + 2.2 + 2.0;
  // --u = metry na 1 piksel ekranu (napisy mają stałą wielkość na ekranie); margines mieści napis "h=..."
  let pad = 1.2;
  let u = metresPerPx(svg, B + 2 * pad, hView);
  for (let i = 0; i < 3; i++) { // dwa-trzy przybliżenia: margines zależy od skali i odwrotnie
    pad = Math.max(1.2, 0.6 + u * 75);
    u = metresPerPx(svg, B + 2 * pad, hView);
  }
  svg.setAttribute('viewBox', `${-B / 2 - pad} ${yTop} ${B + 2 * pad} ${hView}`);
  svg.style.setProperty('--u', u.toFixed(4));
  const w = el('g', {}, svg);
  const Y = y => -y;
  const slabTop = -SURFACING, slabBot = slabTop - g.slab, girBot = -g.depth;

  // płyta
  el('rect', { x: -B / 2, y: Y(slabTop), width: B, height: g.slab, class: 'deck-slab' }, w);

  // dźwigary
  const usable = B - 2 * CAP_W;
  for (let i = 0; i < (g.isSlab ? 0 : g.n); i++) {   // most płytowy: brak dźwigarów — cała płyta jest nośna
    const z = -usable / 2 + usable * (i + 0.5) / g.n;
    const hh = slabBot - girBot;
    if (m.type === 'zelbet') {
      el('rect', { x: z - 0.25, y: Y(slabBot), width: 0.5, height: hh, class: 'girder' }, w);
    } else if (m.type === 'sprezony') {
      const bw = Math.min(0.9, usable / g.n - 0.05);
      el('path', { d: `M${z - 0.1},${Y(slabBot)} L${z + 0.1},${Y(slabBot)} L${z + 0.1},${Y(girBot + 0.25)} L${z + bw / 2},${Y(girBot + 0.15)} L${z + bw / 2},${Y(girBot)} L${z - bw / 2},${Y(girBot)} L${z - bw / 2},${Y(girBot + 0.15)} L${z - 0.1},${Y(girBot + 0.25)} Z`, class: 'girder' }, w);
    } else {
      const { bf, tf } = steelDims(g.h, g.slab);
      el('path', { d: `M${z - bf / 2},${Y(slabBot)} h${bf} v${tf} h${-(bf / 2 - 0.01)} V${Y(girBot + tf)} h${bf / 2 - 0.01} v${tf} h${-bf} v${-tf} h${bf / 2 - 0.01} V${Y(slabBot - tf)} h${-(bf / 2 - 0.01)} Z`, class: 'steel' }, w);
    }
  }

  // pasy: nawierzchnia, chodniki, kapy, bariery, balustrady
  let z = -B / 2;
  const list = bands(m);
  const dimY = Y(-g.depth - 1.0);
  list.forEach(([kind, bw], i) => {
    if (kind === 'lane' || kind === 'shoulder') {
      el('rect', { x: z, y: Y(0), width: bw, height: SURFACING, class: 'asphalt' }, w);
      if (kind === 'lane' && list[i + 1] && list[i + 1][0] === 'lane') el('line', { x1: z + bw, y1: Y(0) - 0.25, x2: z + bw, y2: Y(0), class: 'lane-mark' }, w);
    } else {
      // chodnik i kapa podniesione o 0,2 m
      el('rect', { x: z, y: Y(0.2), width: bw, height: 0.2 + SURFACING, class: kind === 'cap' ? 'concrete' : 'walk' }, w);
    }
    // wymiar
    if (bw > 0.01) {
      el('line', { x1: z, y1: dimY, x2: z + bw, y2: dimY, class: 'dim' }, w);
      el('line', { x1: z, y1: dimY - 0.15, x2: z, y2: dimY + 0.15, class: 'dim' }, w);
      if (bw >= 0.9) {
        const t = el('text', { x: z + bw / 2, y: dimY - 0.15, class: 'lbl center tiny' }, w);
        t.textContent = fmt(bw);
      }
    }
    z += bw;
  });
  el('line', { x1: z, y1: dimY - 0.15, x2: z, y2: dimY + 0.15, class: 'dim' }, w);
  const tot = el('text', { x: 0, y: dimY + 0.8, class: 'lbl center small' }, w);
  tot.textContent = `B = ${fmt(B)} m`;

  // balustrady na krawędziach
  [-B / 2 + 0.15, B / 2 - 0.15].forEach(zz => {
    el('line', { x1: zz, y1: Y(0.2), x2: zz, y2: Y(1.3), class: 'post thick' }, w);
    el('line', { x1: zz - 0.1, y1: Y(1.3), x2: zz + 0.1, y2: Y(1.3), class: 'rail' }, w);
  });
  // bariery przy jezdni (most drogowy)
  if (!g.isFoot && m.lanes > 0) {
    const zl = -B / 2 + CAP_W + m.sidewalkL, zr = B / 2 - CAP_W - m.sidewalkR;
    [zl + 0.05, zr - 0.05].forEach(zz => {
      el('rect', { x: zz - 0.06, y: Y(0.95), width: 0.12, height: 0.95, class: 'barrier' }, w);
    });
  }
  // wysokość konstrukcji
  const zx = B / 2 + 0.5;
  el('line', { x1: zx, y1: Y(0), x2: zx, y2: Y(girBot), class: 'dim' }, w);
  const ht = el('text', { x: zx + 0.15, y: Y(girBot / 2), class: 'lbl tiny' }, w);
  ht.textContent = `h=${fmt(g.h)}`;
  const nt = el('text', { x: -B / 2, y: Y(1.7), class: 'lbl small muted' }, w);
  nt.textContent = g.isSlab ? `płyta pełna, grubość ${fmt(g.h)} m` : `${g.n} dźwigar${g.n === 1 ? '' : g.n < 5 ? 'e' : 'y'}, rozstaw ~${fmt(usable / g.n)} m`;
}
