// netdraw.js — sieci uzbrojenia na elewacji i na rzucie (SVG). Osobny plik, bo używają go rysunki mostu i przepustu.
import { netList, foundations } from './sieci.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent.appendChild(e);
  return e;
};
const SHORT = { woda: 'woda', kan: 'kanalizacja', elektr: 'prąd', gaz: 'gaz', cieplo: 'ciepło', tele: 'telekom', inna: 'sieć' };
const ASSUMED = 1.2;      // głębokość na rysunku, gdy nieznana [m] — tylko symbol
const tip = (e, n) => { el('title', {}, e).textContent = `Sieć ${n.label}, x ≈ ${String(Math.round(n.x * 10) / 10).replace('.', ',')} m`
  + (n.src === 'gesut' ? ' (GESUT, położenie przybliżone)' : ' (wpis ręczny)') + (n.over ? ', napowietrzna' : n.depth == null ? ', głębokość nieznana' : `, ${String(n.depth).replace('.', ',')} m pod terenem`); };

// Elewacja: pas niepewności, symbol przewodu i podpis. dig = pokaż też zarys wykopów.
export function drawNetsElevation(parent, m, { Y, u, groundAt, xMin, xMax, yTop, dig = false }) {
  if (dig) foundations(m).forEach(z => {
    const p = [[z.da, groundAt(z.da)], [z.a - 1, z.bottom], [z.b + 1, z.bottom], [z.db, groundAt(z.db)]];
    el('path', { d: 'M' + p.map(([x, y]) => `${x},${Y(y)}`).join(' L'), class: 'dig-line' }, parent);
  });
  const nets = netList(m).filter(n => n.x1 >= xMin && n.x0 <= xMax);
  let last = -Infinity, row = 0;
  nets.forEach(n => {
    const grp = el('g', { class: 'net', 'data-net': n.id }, parent);
    tip(grp, n);
    const gr = groundAt(n.x), y = n.over ? yTop + u * 7 : Y(gr - (n.depth == null ? ASSUMED : n.depth));
    if (n.src === 'gesut') {
      const a = Math.max(xMin, n.x0), b = Math.min(xMax, n.x1);
      el('rect', { x: a, y: Y(gr), width: Math.max(0, b - a), height: Y(gr - 2.4) - Y(gr), fill: n.color, class: 'net-band' }, grp);
    }
    if (n.over) el('line', { x1: n.x, y1: y, x2: n.x, y2: Y(gr), stroke: n.color, class: 'net-over' }, grp);
    el('circle', { cx: n.x, cy: y, r: u * 5, fill: n.color, class: 'net-dot' }, grp);
    // podpisy sąsiadów schodkowo, żeby na siebie nie wchodziły
    row = n.x - last < u * 70 ? (row + 1) % 3 : 0;
    last = n.x;
    const t = el('text', { x: n.x + u * 8, y: y + u * (4 + row * 12), class: 'lbl small net-t', fill: n.color }, grp);
    t.textContent = SHORT[n.kind];
  });
}

// Rzut: krótki odcinek w poprzek osi (kierunku sieci poza osią nie znamy). pt(x, z) -> punkt rysunku
export function drawNetsPlan(svg, m, { pt, u, half, xMin, xMax }) {
  netList(m).filter(n => n.x >= xMin && n.x <= xMax).forEach((n, i) => {
    const grp = el('g', { class: 'net', 'data-net': n.id }, svg);
    tip(grp, n);
    const a = pt(n.x, -half), b = pt(n.x, half);
    el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'net-halo' }, grp);
    el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: n.color, class: 'net-line' + (n.src === 'gesut' ? ' approx' : '') }, grp);
    const t = el('text', { x: b[0] + u * 5, y: b[1] + u * (4 + (i % 2) * 12), class: 'lbl small net-t', fill: n.color }, grp);
    t.textContent = SHORT[n.kind];
  });
}
