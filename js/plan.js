// plan.js — rzut z góry (SVG). Bez lokalizacji: układ mostu (oś x w prawo, prawa strona mostu w dół).
// Z lokalizacją z Geoportalu: rzut leży na ortofotomapie i warstwie działek, północ u góry.
import { geometry, round, CAP_W } from './calc.js';
import { bands } from './section.js';
import { metresPerPx } from './elevation.js';
import { to3857 } from './site.js';
import { ROAD_W } from './osm.js';
import { renderCulvertPlan } from './culvertdraw.js';
import { drawNetsPlan } from './netdraw.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const fmt = v => round(v, 2).toString().replace('.', ',');
const ORTO = 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution';
const KIEG = 'https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaEwidencjiGruntow';

// Przekształcenie (x wzdłuż mostu, z w prawo) -> punkt rysunku. Zwraca też rozmiar sceny.
function frameFor(m, g, margin) {
  const t = Math.tan(g.skew * Math.PI / 180);
  const sk = (x, z) => [x + z * t, z];                       // skos: podpory i końce płyty ukośnie
  if (m.site) {
    const A = to3857(m.site.a.lat, m.site.a.lon), Bm = to3857(m.site.b.lat, m.site.b.lon);
    const dx = Bm.x - A.x, dy = Bm.y - A.y, len = Math.hypot(dx, dy) || 1;
    const k = len / (m.site.length || g.L || 1);              // metry Mercatora na metr rzeczywisty
    const ux = dx / len, uy = dy / len, rx = uy, ry = -ux;
    const P = (x, z) => { const [xs, zs] = sk(x, z); return [A.x + (xs * ux + zs * rx) * k, A.y + (xs * uy + zs * ry) * k]; };
    return { P, k, geo: true };
  }
  return { P: (x, z) => { const [xs, zs] = sk(x, z); return [xs, -zs]; }, k: 1, geo: false };   // y w górę = lewa strona
}

export function renderPlan(svg, m) {
  if (m.type === 'przepust') return renderCulvertPlan(svg, m);
  const g = geometry(m);
  svg.innerHTML = '';
  const margin = Math.max(25, g.L * 0.12);
  const F = frameFor(m, g, margin);
  // zakres rysunku: most + margines
  const corners = [[-margin, -margin], [-margin, margin], [g.L + margin, -margin], [g.L + margin, margin]].map(([x, z]) => F.P(x, z));
  const minX = Math.min(...corners.map(c => c[0])), maxX = Math.max(...corners.map(c => c[0]));
  const minY = Math.min(...corners.map(c => c[1])), maxY = Math.max(...corners.map(c => c[1]));
  const W = maxX - minX, H = maxY - minY;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const u = metresPerPx(svg, W, H);
  svg.style.setProperty('--u', u.toFixed(4));
  const S = ([X, Y]) => [X - minX, maxY - Y];                 // do współrzędnych SVG (y w dół)
  const pt = (x, z) => S(F.P(x, z));
  const poly = (pts, cls) => el('path', { d: 'M' + pts.map(p => p.join(',')).join(' L') + ' Z', class: cls }, svg);
  const line = (a, b, cls) => el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: cls }, svg);
  const txt = (p, s, cls) => { const t = el('text', { x: p[0], y: p[1], class: cls }, svg); t.textContent = s; return t; };

  // tło: ortofotomapa + działki (Geoportal) albo trawa
  if (F.geo) {
    const px = Math.min(2048, Math.round(W / u)), py = Math.min(2048, Math.round(H / u));
    const bbox = [minX, minY, maxX, maxY].map(v => v.toFixed(1)).join(',');
    const q = (base, layers, f, extra = '') => `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layers}&STYLES=&CRS=EPSG:3857&BBOX=${bbox}&WIDTH=${px}&HEIGHT=${py}&FORMAT=${f}${extra}`;
    el('image', { href: q(ORTO, 'Raster', 'image/jpeg'), x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none' }, svg);
    el('image', { href: q(KIEG, 'dzialki,numery_dzialek', 'image/png', '&TRANSPARENT=true'), x: 0, y: 0, width: W, height: H, preserveAspectRatio: 'none', class: 'plan-parcels' }, svg);
  } else {
    el('rect', { x: 0, y: 0, width: W, height: H, class: 'plan-grass' }, svg);
  }

  // przeszkoda pod mostem (pas wzdłuż kierunku podpór) — bez ortofotomapy rysujemy ją umownie
  const ob = m.obstacle || { type: 'brak' };
  if (ob.type !== 'brak' && !F.geo) {
    const a = ob.center - ob.width / 2, b = ob.center + ob.width / 2;
    poly([pt(a, -margin), pt(b, -margin), pt(b, margin), pt(a, margin)], ob.type === 'rzeka' ? 'plan-river' : 'plan-road');
  }
  // prawdziwa rzeka i drogi z OpenStreetMap (zapisane przy pobieraniu terenu)
  const osm = F.geo && m.site.osm;
  if (osm) {
    // przycięte do ramki rysunku (inaczej długa rzeka wystaje poza zdjęcie, w puste pole obok)
    // zagnieżdżony <svg> sam obcina wszystko poza swoją ramką (bez clipPath i id, które w raporcie się dublują)
    const grp = el('svg', { x: 0, y: 0, width: W, height: H, viewBox: `0 0 ${W} ${H}`, overflow: 'hidden', class: 'plan-osm' }, svg);
    const ll = ([lat, lon]) => { const p = to3857(lat, lon); return S([p.x, p.y]); };
    const path = (pts, close) => 'M' + pts.map(p => ll(p).map(v => v.toFixed(2)).join(',')).join(' L') + (close ? ' Z' : '');
    osm.areas.forEach(a => el('path', { d: path(a.pts, true), class: 'plan-osm-water' }, grp));
    osm.rivers.forEach(r => el('path', { d: path(r.pts), class: 'plan-osm-river', style: `stroke-width:${(r.tags.waterway === 'river' ? 6 : 2.5) * F.k}` }, grp));
    osm.roads.forEach(r => {
      const w = (ROAD_W[r.tags.highway] || 5) * F.k;
      el('path', { d: path(r.pts), class: 'plan-osm-road', style: `stroke-width:${w}` }, grp);
      el('path', { d: path(r.pts), class: 'plan-osm-axis' }, grp);
    });
  }
  // zasięg wody (średni / powódź) wzdłuż osi: wąski pas przy moście — z mapy wiemy tylko, gdzie woda przecina oś,
  // a nie jaki kształt ma rzeka dalej (ten pokazuje OpenStreetMap, jeśli jest)
  if (g.water && !(osm && osm.areas.length + osm.rivers.length && g.water.mode === 'nmt')) {
    const a = Math.max(-margin, g.water.from), b = Math.min(g.L + margin, g.water.to);
    const zw = g.B / 2 + Math.max(4, margin * 0.35);
    if (b > a) {
      poly([pt(a, -zw), pt(b, -zw), pt(b, zw), pt(a, zw)], 'plan-flood');
      txt(pt((a + b) / 2, -zw - 1.5), `zasięg wody ${g.water.label}`, 'lbl small center plan-flood-t');
    }
  }

  // przyczółki
  const hb = g.B / 2 + 0.5;
  poly([pt(-3, -hb), pt(0, -hb), pt(0, hb), pt(-3, hb)], 'plan-abut');
  poly([pt(g.L, -hb), pt(g.L + 3, -hb), pt(g.L + 3, hb), pt(g.L, hb)], 'plan-abut');
  // pomost
  const B2 = g.B / 2;
  poly([pt(0, -B2), pt(g.L, -B2), pt(g.L, B2), pt(0, B2)], 'plan-deck');
  // pasy: chodniki i jezdnia
  let z = -B2;
  bands(m).forEach(([kind, bw]) => {
    if (kind === 'walk') poly([pt(0, z), pt(g.L, z), pt(g.L, z + bw), pt(0, z + bw)], 'plan-walk');
    if (kind === 'lane' || kind === 'shoulder') poly([pt(0, z), pt(g.L, z), pt(g.L, z + bw), pt(0, z + bw)], 'plan-asphalt');
    z += bw;
  });
  // linie rozdzielające pasy ruchu
  if (!g.isFoot && m.lanes > 1) {
    let zl = -B2 + CAP_W + m.sidewalkL + m.shoulder;
    for (let i = 1; i < m.lanes; i++) { zl += m.laneWidth; line(pt(0, zl), pt(g.L, zl), 'plan-lane'); }
  }
  // podpory pośrednie (pod pomostem — rysujemy przerywanym obrysem)
  g.supports.slice(1, -1).forEach((x, i) => {
    const pierT = g.isFoot ? 0.6 : 1.0, pw = Math.max(1.0, g.B * (g.isFoot ? 0.5 : 0.6)) / 2;
    poly([pt(x - pierT / 2, -pw), pt(x + pierT / 2, -pw), pt(x + pierT / 2, pw), pt(x - pierT / 2, pw)], 'plan-pier');
    txt(pt(x, B2 + 3), `P${i + 1}`, 'lbl small center plan-t');
  });
  // oś mostu
  line(pt(-margin * 0.6, 0), pt(g.L + margin * 0.6, 0), 'plan-axis');
  drawNetsPlan(svg, m, { pt, u, half: B2 + Math.max(4, margin * 0.3), xMin: -margin, xMax: g.L + margin });
  // wymiary przęseł wzdłuż lewej krawędzi
  g.spans.forEach((s, i) => {
    const a = g.supports[i], b = g.supports[i + 1];
    if (s / (u / F.k) > 48) txt(pt((a + b) / 2, -B2 - 2.5), `${fmt(s)} m`, 'lbl small center plan-t');
  });
  txt(pt(-1.5, -hb - 3), 'początek', 'lbl small center plan-t');

  // strzałka północy (gdy rzut na mapie) i podziałka
  if (F.geo) {
    const ax = W - u * 30, ay = u * 50;
    el('path', { d: `M${ax},${ay - u * 26} l${u * 8},${u * 20} l${-u * 8},${-u * 6} l${-u * 8},${u * 6} Z`, class: 'plan-north' }, svg);
    txt([ax, ay + u * 12], 'N', 'lbl small center plan-t');
  }
  const nice = [5, 10, 20, 50, 100, 200, 500][[5, 10, 20, 50, 100, 200, 500].findIndex(v => v * F.k / u > 90)] || 500;
  const sx = u * 16, sy = H - u * 16, len = nice * F.k;
  line([sx, sy], [sx + len, sy], 'plan-scale');
  line([sx, sy - u * 4], [sx, sy + u * 4], 'plan-scale'); line([sx + len, sy - u * 4], [sx + len, sy + u * 4], 'plan-scale');
  txt([sx + len / 2, sy - u * 6], `${nice} m`, 'lbl small center plan-t');
  if (g.skew > 0) txt([u * 16, u * 22], `skos ${fmt(g.skew)}°`, 'lbl small plan-t');
}
