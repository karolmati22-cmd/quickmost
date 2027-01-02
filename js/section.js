// section.js — przekrój poprzeczny pomostu (SVG) z wymiarami.
import { paintCss } from './paint.js';
import { geometry, round, CAP_W, SURFACING, steelDims, boxDims } from './calc.js';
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
  // --u = metry na 1 piksel ekranu (napisy mają stałą wielkość na ekranie). Po prawej margines na napis "h=...",
  // po lewej tylko wąski pas — dzięki temu sam przekrój zajmuje większość szerokości panelu
  let padL = 0.5, padR = 1.2;
  let u = metresPerPx(svg, B + padL + padR, hView);
  for (let i = 0; i < 3; i++) { // dwa-trzy przybliżenia: margines zależy od skali i odwrotnie
    padL = Math.max(0.4, u * 14);
    padR = Math.max(1.0, 0.5 + u * 46);
    u = metresPerPx(svg, B + padL + padR, hView);
  }
  svg.setAttribute('viewBox', `${-B / 2 - padL} ${yTop} ${B + padL + padR} ${hView}`);
  svg.style.setProperty('--u', u.toFixed(4));
  svg.style.setProperty('--steel', paintCss(m.paint));
  const w = el('g', {}, svg);
  const Y = y => -y;
  const slabTop = -SURFACING, slabBot = slabTop - g.slab, girBot = -g.depth;

  // płyta
  el('rect', { x: -B / 2, y: Y(slabTop), width: B, height: g.slab, class: 'deck-slab' }, w);

  // dźwigary
  const usable = B - 2 * CAP_W;
  if (g.isBox) {
    // skrzynka: obrys zewnętrzny (środniki pochylone, od bt u góry do bb u dołu) minus komora — reguła evenodd
    const b = boxDims(g);
    for (let i = 0; i < g.n; i++) {
      const zc = -B / 2 + b.s * (i + 0.5);
      const out = [[zc - b.bt / 2, slabBot], [zc + b.bt / 2, slabBot], [zc + b.bb / 2, girBot], [zc - b.bb / 2, girBot]];
      const hc = 0.25;   // skosy w narożach komory
      const iT = slabBot, iB = girBot + b.tb, it = b.bt / 2 - b.tw, ib = b.bb / 2 - b.tw;
      const inn = [[zc - it + hc, iT], [zc + it - hc, iT], [zc + it, iT - hc], [zc + ib, iB + hc * 0.6], [zc + ib - hc, iB], [zc - ib + hc, iB], [zc - ib, iB + hc * 0.6], [zc - it, iT - hc]];
      const d = pts => 'M' + pts.map(([x, y]) => `${x},${Y(y)}`).join(' L') + ' Z';
      el('path', { d: d(out) + ' ' + d(inn), class: 'girder', 'fill-rule': 'evenodd' }, w);
    }
  }
  for (let i = 0; i < (g.isSlab || g.isBox ? 0 : g.n); i++) {   // most płytowy: brak dźwigarów — cała płyta jest nośna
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
  nt.textContent = g.isFrame ? `rama, płyta pełna ${fmt(g.h)} m`
    : g.isSlab ? `płyta pełna, grubość ${fmt(g.h)} m`
    : g.isBox ? `${g.n === 1 ? 'skrzynka' : `${g.n} skrzynki`}, dół ${fmt(boxDims(g).bb)} m`
    : `${g.n} dźwigar${g.n === 1 ? '' : g.n < 5 ? 'e' : 'y'}, rozstaw ~${fmt(usable / g.n)} m`;
}
