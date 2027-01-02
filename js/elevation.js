// elevation.js — widok z boku (SVG) z uchwytami do przeciągania + wykres momentów.
// Rysunek jest modelem: przeciągnięcie podpory zmienia rozpiętości przęseł w projekcie.
import { geometry, round, abutmentShape, pierShape, bridgeHydro, joints } from './calc.js';
import { culvertShape } from './culvert.js';
import { renderCulvertElevation } from './culvertdraw.js';
import { drawNetsElevation } from './netdraw.js';
import { paintCss } from './paint.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
};
const fmt = v => round(v, 2).toString().replace('.', ',');

// Stan przeciągania jest trzymany tutaj, a nie na elemencie uchwytu,
// bo po każdej zmianie cały rysunek rysuje się od nowa.
let drag = null;

export function setupElevation(svg, getModel, onChange, opts = {}) {
  svg.addEventListener('pointerdown', ev => {
    const h = ev.target.closest('[data-handle]');
    if (!h) return;
    ev.preventDefault();
    svg.setPointerCapture(ev.pointerId);
    drag = { kind: h.dataset.handle, idx: Number(h.dataset.idx || 0), start: getModel() };
    svg.classList.add('dragging');
  });
  svg.addEventListener('pointermove', ev => {
    if (!drag) return;
    const p = toModel(svg, ev);
    const m = JSON.parse(JSON.stringify(drag.start));
    if (drag.kind === 'pier') {
      const i = drag.idx; // podpora między przęsłem i a i+1
      const g = geometry(m);
      const left = g.supports[i], right = g.supports[i + 2];
      const x = Math.min(right - 3, Math.max(left + 3, snap(p.x, ev)));
      m.spans[i] = round(x - left, 2);
      m.spans[i + 1] = round(right - x, 2);
    } else if (drag.kind === 'end') {
      const g = geometry(m);
      const last = m.spans.length - 1;
      m.spans[last] = round(Math.max(3, snap(p.x, ev) - g.supports[last]), 2);
    } else if (drag.kind === 'deck' || drag.kind === 'deckL') {
      // dwa uchwyty niwelety: lewy zmienia wysokość na lewym końcu, prawy — na prawym; spadek wynika z różnicy
      const g = geometry(m);
      const y = Math.max(1, Math.min(60, snap(p.y, ev, 0.1)));
      const left = g.levelAt(0), right = g.levelAt(g.L);
      const newLeft = drag.kind === 'deckL' ? y : left;
      const newRight = drag.kind === 'deck' ? y : right;
      let grade = (newRight - newLeft) / g.L * 100;
      grade = Math.max(-8, Math.min(8, grade));
      m.grade = round(grade, 2);
      m.deckLevel = round(drag.kind === 'deckL' ? newLeft : newRight - grade / 100 * g.L, 2);
    } else if (drag.kind === 'cdeck') {
      // przepust: przeciągamy niweletę nad przepustem (spadek zostaje)
      const xc = culvertShape(m, geometry(m)).xc;
      const y = Math.max(1, Math.min(60, snap(p.y, ev, 0.1)));
      m.deckLevel = round(y - (Number(m.grade) || 0) / 100 * xc, 2);
    } else if (drag.kind === 'obstacle') {
      m.obstacle.center = round(snap(p.x, ev), 2);
    }
    onChange(m, { live: true });
  });
  const end = ev => {
    if (!drag) return;
    drag = null;
    svg.classList.remove('dragging');
    onChange(getModel(), { live: false, commit: true });
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
}

// Przyciąganie: co 0,5 m (z Shiftem bez przyciągania).
function snap(v, ev, step = 0.5) { return ev.shiftKey ? v : Math.round(v / step) * step; }

function toModel(svg, ev) {
  const pt = svg.createSVGPoint();
  pt.x = ev.clientX; pt.y = ev.clientY;
  const p = pt.matrixTransform(svg.querySelector('#world').getScreenCTM().inverse());
  return { x: p.x, y: -p.y / (Number(svg.dataset.kv) || 1) };   // z przewyższeniem: wysokość w metrach
}

// Przewyższenie pionowe: długi, niski most byłby na rysunku płaską kreską — wtedy wysokości rysujemy ×kv.
export function verticalExaggeration(w, hModel) {
  const r = w / Math.max(1, hModel);
  return r > 10 ? Math.min(6, Math.round(r / 10 * 2) / 2) : 1;
}

export function renderElevation(svg, m, env, { showMoments = true, interactive = true, dig = false } = {}) {
  if (m.type === 'przepust') return renderCulvertElevation(svg, m, { interactive, dig });
  const g = geometry(m);
  svg.innerHTML = '';
  const pad = 8;
  const x0 = -pad, w = g.L + 2 * pad;
  // zakres terenu na rysunku (z Geoportalu bywa nierówny: dolina, koryto, nasypy)
  let gMin = 0, gMax = 0;
  for (let x = x0; x <= x0 + w; x += Math.max(0.5, w / 300)) { const z = g.groundAt(x); gMin = Math.min(gMin, z); gMax = Math.max(gMax, z); }
  const top = Math.max(g.levelAt(0), g.levelAt(g.L), gMax) + 4;
  const groundDepth = 6;
  const kv = verticalExaggeration(w, top - (gMin - groundDepth));
  kvCur = kv;
  svg.dataset.kv = kv;
  const Y = y => -y * kv;                              // y w górę (metry) -> y SVG w dół, z przewyższeniem
  const H = v => v * kv;                               // wysokość w metrach -> jednostki SVG
  const momH = showMoments && env ? H(14) : 0;
  const yBot = Y(gMin - groundDepth);                  // dół rysunku terenu (współrzędne SVG)
  const yTop = Y(top), hView = yBot - yTop + momH;
  svg.setAttribute('viewBox', `${x0} ${yTop} ${w} ${hView}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  // --u = ile jednostek rysunku przypada na 1 piksel ekranu; dzięki temu napisy i uchwyty
  // mają stałą wielkość na ekranie niezależnie od długości mostu i rozmiaru okna
  const u = metresPerPx(svg, w, hView);
  svg.style.setProperty('--u', u.toFixed(4));
  svg.style.setProperty('--steel', paintCss(m.paint));
  // na ekranie dotykowym uchwyty większe (łatwiej trafić palcem)
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  hScale = u * (coarse ? 20 : 14);
  const world = el('g', { id: 'world' }, svg);
  if (kv > 1) txt(world, x0 + u * 8, yBot - u * 6, `przewyższenie pionowe ×${String(kv).replace('.', ',')}`, 'lbl small muted');

  // Teren (płaski albo profil z Geoportalu) i przeszkoda
  const ob = m.obstacle || { type: 'brak' };
  const gr = g.groundAt;
  if (g.terrain) {
    const step = Math.max(0.5, w / 400);
    const surf = [];
    for (let x = x0; x <= x0 + w + 1e-9; x += step) surf.push(`${x},${Y(gr(x))}`);
    surf.push(`${x0 + w},${Y(gr(x0 + w))}`);
    el('path', { d: `M${x0},${yBot} L${surf.join(' L')} L${x0 + w},${yBot} Z`, class: 'ground' }, world);
    el('path', { d: `M${surf.join(' L')}`, class: 'ground-line' }, world);
  } else {
    el('rect', { x: x0, y: 0, width: w, height: H(groundDepth), class: 'ground' }, world);
  }
  if (ob.type === 'rzeka') {
    const a = ob.center - ob.width / 2, b = ob.center + ob.width / 2;
    if (g.terrain && g.water) {
      // woda = wszystko pomiędzy terenem a wybranym poziomem wody (średni z NMT albo powódź Q10/Q1/Q0,2%)
      const wl = g.waterRel, step = Math.max(0.25, w / 600);
      let seg = [], best = null;
      const flush = () => {
        if (seg.length > 1) {
          const d = `M${seg.map(([x, z]) => `${x},${Y(z)}`).join(' L')} L${seg[seg.length - 1][0]},${Y(wl)} L${seg[0][0]},${Y(wl)} Z`;
          el('path', { d, class: 'water' }, world);
          if (!best || seg.length > best.length) best = seg;
        }
        seg = [];
      };
      // tylko w zasięgu wody (między wałami / w granicach zalewu z mapy)
      for (let x = x0; x <= x0 + w + 1e-9; x += step) { const z = gr(x); if (z < wl && x >= g.water.from && x <= g.water.to) seg.push([x, z]); else flush(); }
      flush();
      // linia lustra wody tylko w zasięgu wody (nie przez cały rysunek)
      const wa = Math.max(x0, g.water.from), wb = Math.min(x0 + w, g.water.to);
      if (wb > wa) el('line', { x1: wa, y1: Y(wl), x2: wb, y2: Y(wl), class: 'water-line' }, world);
      if (best) txt(world, (best[0][0] + best[best.length - 1][0]) / 2, Y(wl) - u * 4, `woda ${g.water.label}: ${fmt(g.water.abs)} m n.p.m.`, 'lbl small center water-t');
    } else if (g.terrain) {
      // z prawdziwym terenem koryto jest już w profilu (NMT nad wodą ≈ lustro wody) — zaznaczamy wodę
      // niebieskim pasem na najniższym poziomie w obrębie przeszkody
      let zl = Infinity;
      for (let x = a; x <= b; x += 0.5) zl = Math.min(zl, gr(x));
      el('rect', { x: a, y: Y(zl + 0.3), width: ob.width, height: H(0.6), class: 'water' }, world);
    } else {
      el('path', { d: `M${a - 2},0 L${a + 1.5},${H(2.5)} L${b - 1.5},${H(2.5)} L${b + 2},0 Z`, class: 'river-bed' }, world);
      el('path', { d: `M${a - 1.2},${H(0.6)} L${b + 1.2},${H(0.6)} L${b - 1.5},${H(2.5)} L${a + 1.5},${H(2.5)} Z`, class: 'water' }, world);
    }
  } else if (ob.type === 'droga' || ob.type === 'droga_as') {
    const a = ob.center - ob.width / 2;
    const z = gr(ob.center);
    el('rect', { x: a, y: Y(z) - H(0.05), width: ob.width, height: H(0.35), class: 'road-under' }, world);
    // skrajnia (wymagany prześwit) jako przerywany prostokąt
    el('rect', { x: a, y: Y(z + ob.clearance), width: ob.width, height: H(ob.clearance), class: 'clearance' }, world);
    // napis pod jezdnią (w skrajni stoją uchwyt przeszkody i linia prześwitu — tam by się nakładały)
    txt(world, ob.center, Y(z) + H(0.3) + u * 12, `skrajnia ${fmt(ob.clearance)} m`, 'lbl small muted center');
  }
  // woda miarodajna Q0,5% z sekcji „Hydraulika mostu” (WR-M-12) — przerywana linia między stożkami
  if (ob.type === 'rzeka') {
    const bh = bridgeHydro(m, g);
    if (bh && !bh.err) {
      el('line', { x1: bh.xl, y1: Y(bh.yw), x2: bh.xr, y2: Y(bh.yw), class: 'water-q05' }, world);
      txt(world, bh.xl + u * 4, Y(bh.yw) + u * 11, `Q0,5% (WR-M-12)${Number.isFinite(bh.fbMin) ? `, spód +${fmt(bh.fbMin)} m` : ''}`, 'lbl small water-t');
    }
  }
  if (ob.type !== 'brak' && interactive) {
    handle(world, ob.center, gr(ob.center) + 1.6, 'obstacle', 0, 'Przesuń przeszkodę');
  }

  const lev = g.levelAt;                       // wysokość niwelety w punkcie x (spadek podłużny)
  const band = (x1, x2, dTop, dBot, cls) =>   // pas pod niweletą: od lev-dTop do lev-dBot, między x1 i x2
    el('path', { d: `M${x1},${Y(lev(x1) - dTop)} L${x2},${Y(lev(x2) - dTop)} L${x2},${Y(lev(x2) - dBot)} L${x1},${Y(lev(x1) - dBot)} Z`, class: cls }, world);

  // Przyczółki wg kart Z8 (wymiary z calc.abutmentShape — te same co w 3D, DXF i ilościach): korpus z przekroju karty,
  // ława, łożysko na ciosie, płyta przejściowa (przerywana, w nasypie), skrzydło podwieszone, a przed nimi
  // stożek nasypu 1:1,5 — z boku zasłania dolną część korpusu, dlatego jest półprzezroczysty
  const xr = (p, q) => ({ x: Math.min(p, q), width: Math.abs(q - p) });
  const pathOf = pts => 'M' + pts.map(([x, y]) => `${x},${Y(y)}`).join(' L') + ' Z';
  [-1, 1].forEach(s => {
    const a = abutmentShape(g, s);
    const xe = s < 0 ? -pad : g.L + pad;
    el('path', { d: `M${a.xWallB},${Y(a.deckTop)} L${xe},${Y(g.levelAt(xe) - 0.1)} L${xe},${Y(gr(xe))} L${a.xWallB},${Y(gr(a.xWallB))} Z`, class: 'embankment' }, world);
    el('rect', { ...xr(a.footA, a.footB), y: Y(a.base), height: H(a.footH), class: 'concrete dark' }, world);
    el('path', { d: pathOf(a.outline), class: 'concrete' }, world);
    // rama zintegrowana: zamiast łożyska — pełne połączenie płyty z korpusem (węzeł monolityczny)
    if (g.isFrame) el('rect', { ...xr(a.xe - s * 0.6, a.xe + s * 0.6), y: Y(a.seat), height: H(a.seat - a.shelf), class: 'concrete' }, world);
    else el('rect', { x: a.xe - 0.35, y: Y(a.seat), width: 0.7, height: H(a.seat - a.shelf), class: 'concrete bearing' }, world);
    if (a.pp) el('path', { d: pathOf(a.pp.outline), class: 'approach-slab' }, world);
    el('path', { d: pathOf(a.wing), class: 'concrete wing' }, world);
    // stożek: od wierzchołka (koniec korony przy skrzydle) tworzącą 1:1,5 w stronę przęsła, aż do terenu
    const top = [], bot = [];
    for (let d = 0; ; d += 0.25) {
      const x = a.xc - s * d, yc = a.coneAt(x), yg = gr(x);
      if (yc <= yg || d > 200) { top.push([x, yg]); break; }
      top.push([x, yc]); bot.push([x, yg]);
    }
    if (bot.length) {
      el('path', { d: pathOf([...top, ...bot.reverse()]), class: 'embankment cone' }, world);
      el('path', { d: 'M' + top.map(([x, y]) => `${x},${Y(y)}`).join(' L'), class: 'cone-line' }, world);   // tworząca 1:1,5
    }
  });

  // Podpory pośrednie wg kart Z9 (każda ma swoją wysokość): ława, ściana albo słupy (z boku widać jeden), oczep / głowica
  g.supports.slice(1, -1).forEach((x, i) => {
    const p = pierShape(m, g, i);
    const shaftTop = p.top - p.capH;
    el('rect', { x: x - p.foot.b / 2, y: Y(p.footTop), width: p.foot.b, height: H(p.foot.h), class: 'concrete dark' }, world);
    el('rect', { x: x - p.t / 2, y: Y(shaftTop), width: p.t, height: H(Math.max(0.2, shaftTop - p.footTop)), class: p.form === 'slupy' ? 'concrete column' : 'concrete' }, world);
    if (p.head) el('path', { d: pathOf([[x - p.t / 2, shaftTop], [x + p.t / 2, shaftTop], [x + p.head.l / 2, shaftTop + p.head.flare], [x + p.head.l / 2, p.top], [x - p.head.l / 2, p.top], [x - p.head.l / 2, shaftTop + p.head.flare]]), class: 'concrete' }, world);
    else if (p.capH > 0) el('rect', { x: x - p.capW / 2, y: Y(p.top), width: p.capW, height: H(p.capH), class: 'concrete dark' }, world);
    const bw = g.isFrame ? Math.max(p.t, 0.7) : 0.7;   // rama: ściana/oczep wchodzi w płytę na całej grubości
    el('rect', { x: x - bw / 2, y: Y(g.bottomAt(x)), width: bw, height: H(g.bottomAt(x) - p.top), class: g.isFrame ? 'concrete' : 'concrete bearing' }, world);
  });

  // Sieci uzbrojenia terenu (GESUT i wpisane ręcznie)
  drawNetsElevation(world, m, { Y, u, groundAt: gr, xMin: x0, xMax: x0 + w, yTop, dig });

  // Ustrój nośny: nawierzchnia + płyta, pod nią dźwigar — do końca płyty za osią łożysk (karty Z8)
  const de = abutmentShape(g, 1).deckEnd;
  const topSlab = g.depth - g.h + g.slab;
  band(-de, g.L + de, 0, topSlab, 'deck-slab');
  band(-de, g.L + de, topSlab, g.depth, g.isFoot || m.type === 'zespolony' ? 'steel' : 'girder');
  // bariera / balustrada
  el('line', { x1: -de, y1: Y(lev(-de) + 1.1), x2: g.L + de, y2: Y(lev(g.L + de) + 1.1), class: 'rail' }, world);
  for (let x = 0; x <= g.L; x += 2.5) el('line', { x1: x, y1: Y(lev(x)), x2: x, y2: Y(lev(x) + 1.1), class: 'post' }, world);

  // Łożyska: trójkąt pełny = nieprzesuwne (punkt stały), trójkąt z kreską pod spodem = przesuwne wzdłuż mostu;
  // na końcach ustroju — przesuw dylatacji wg WR-M-71 (js/joints.js)
  const jt = joints(m, g);
  if (jt) {
    const r = u * 5;
    g.supports.forEach(x => {
      const yb = Y(g.bottomAt(x)) + u * 1.5;                // tuż pod spodem ustroju
      const fixedHere = Math.abs(x - jt.fixedX) < 1e-6;
      el('path', { d: `M${x},${yb} L${x - r},${yb + r * 1.6} L${x + r},${yb + r * 1.6} Z`, class: fixedHere ? 'brg-fixed' : 'brg-free' }, world);
      if (!fixedHere) el('line', { x1: x - r * 1.2, y1: yb + r * 2.1, x2: x + r * 1.2, y2: yb + r * 2.1, class: 'brg-line' }, world);
    });
  }

  // Wymiary przęseł (nad najwyższym punktem)
  const dimY = Y(Math.max(lev(0), lev(g.L)) + 2.6);
  g.spans.forEach((s, i) => {
    const a = g.supports[i], b = g.supports[i + 1];
    el('line', { x1: a, y1: dimY, x2: b, y2: dimY, class: 'dim' }, world);
    el('line', { x1: a, y1: dimY - u * 5, x2: a, y2: dimY + u * 5, class: 'dim' }, world);
    el('line', { x1: b, y1: dimY - u * 5, x2: b, y2: dimY + u * 5, class: 'dim' }, world);
    if (s / u > 48) txt(world, (a + b) / 2, dimY - u * 4, `${fmt(s)} m`, 'lbl center dimtxt'); // napis tylko, gdy się zmieści
  });
  // W małej skali (np. arkusz 1:1000) napis wymiaru jest wyższy niż zapas 4 m nad niweletą — wtedy powiększamy
  // pole rysunku w górę, żeby napis nie był ucięty
  svg.__view = { Y, H, u, yBot, momH };     // układ rysunku dla „Próby obciążeniowej” (js/ride.js)
  const needTop = dimY - u * 20;
  if (needTop < yTop) svg.setAttribute('viewBox', `${x0} ${needTop} ${w} ${hView + (yTop - needTop)}`);
  if (g.grade) txt(world, g.supports[1] / 2, Y(lev(g.supports[1] / 2) - g.depth) + u * 14, `spadek ${fmt(g.grade)}%`, 'lbl small center muted');

  // Prześwit pod mostem — w najniższym punkcie nad przeszkodą
  const xc = ob.type !== 'brak' ? Math.min(g.L, Math.max(0, g.clrX + (g.clrX <= ob.center ? u * 30 : -u * 30))) : g.L / 2 + u * 30;
  // nad rzeką z poziomem wody prześwit mierzymy od lustra wody, inaczej od terenu
  const zc = g.water && ob.type === 'rzeka' ? Math.max(gr(xc), g.waterRel) : gr(xc), uc = g.bottomAt(xc) - zc;
  el('line', { x1: xc, y1: Y(zc), x2: xc, y2: Y(zc + uc), class: 'dim clr' }, world);
  txt(world, xc + u * 6, Y(zc + uc * 0.72), `prześwit ${fmt(g.underside)} m`, 'lbl small clr-t');
  // przesuw dylatacji przy końcach (pod łożyskiem, do środka mostu); pomijamy, gdy obok jest napis prześwitu
  if (jt) jt.ends.forEach(e => {
    const x = e.side === 'lewy' ? 0 : g.L;
    if (e.u < 0.5 || Math.abs(xc - x) < u * 150) return;
    txt(world, x + (e.side === 'lewy' ? u * 9 : -u * 9), Y(g.bottomAt(x)) + u * 14, `dylatacja ±${Math.round(e.u / 2)} mm`, `lbl small muted jt-t${e.side === 'lewy' ? '' : ' end'}`);
  });

  // Uchwyty
  if (interactive) {
    g.supports.slice(1, -1).forEach((x, i) => handle(world, x, gr(x) + g.pierHeights[i] / 2, 'pier', i, `Podpora ${i + 1}: przeciągnij`));
    handle(world, g.L, g.bottomAt(g.L) + g.depth / 2, 'end', 0, 'Koniec mostu: przeciągnij');
    handle(world, g.L + 4, lev(g.L), 'deck', 0, 'Niweleta (prawy koniec): przeciągnij w górę/dół', true);
    handle(world, -4, lev(0), 'deckL', 0, 'Niweleta (lewy koniec): przeciągnij w górę/dół', true);
    txt(world, g.L + 4, Y(lev(g.L) + 1.4), `+${fmt(lev(g.L))}`, 'lbl small center');
    txt(world, -4, Y(lev(0) + 1.4), `+${fmt(lev(0))}`, 'lbl small center');
  }

  // Wykres momentów (obwiednia), dodatnie w dół — po stronie rozciąganej
  if (momH && env) {
    const base = yBot + momH / 2;
    const maxAbs = Math.max(env.MEdPos, -env.MEdNeg, 1);
    const k = (momH * 0.4) / maxAbs;
    const pts = env.points;
    const path = key => 'M' + pts.map(p => `${p.X},${base + p[key] * k}`).join(' L') + ` L${pts[pts.length - 1].X},${base} L${pts[0].X},${base} Z`;
    el('path', { d: path('max'), class: 'm-pos' }, world);
    el('path', { d: path('min'), class: 'm-neg' }, world);
    el('line', { x1: 0, y1: base, x2: g.L, y2: base, class: 'm-axis' }, world);
    const iMax = pts.reduce((bi, p, i) => (p.max > pts[bi].max ? i : bi), 0);
    const iMin = pts.reduce((bi, p, i) => (p.min < pts[bi].min ? i : bi), 0);
    txt(world, pts[iMax].X, Math.min(base + pts[iMax].max * k + u * 14, yBot + momH - u * 3), `${fmt(Math.round(env.MEdPos))} kNm`, 'lbl small center mpos-t');
    if (env.MEdNeg < -1) txt(world, pts[iMin].X, base + pts[iMin].min * k - u * 5, `${fmt(Math.round(env.MEdNeg))} kNm`, 'lbl small center mneg-t');
    // podpis na dole, po stronie przeciwnej do opisu momentu maksymalnego (żeby na siebie nie nachodziły)
    const right = pts[iMax].X < g.L / 2;
    txt(world, right ? x0 + w - u * 8 : x0 + u * 8, yBot + momH - u * 6, 'Obwiednia momentów M_Ed (ULS)', 'lbl small muted m-cap' + (right ? ' end' : ''));
  }
}

export function metresPerPx(svg, w, h) {
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height) return w / 800;
  return Math.max(w / r.width, h / r.height); // tryb "meet": decyduje ciaśniejszy wymiar
}

let hScale = 1, kvCur = 1;
function handle(parent, x, y, kind, idx, title, vertical = false) {
  const gEl = el('g', { 'data-handle': kind, 'data-idx': idx, class: 'handle' + (vertical ? ' vertical' : ''),
    transform: `translate(${x},${-y * kvCur}) scale(${hScale})` }, parent);
  el('circle', { cx: 0, cy: 0, r: 0.9 }, gEl);
  el('path', { d: vertical ? 'M0,-0.5 l-0.33,0.33 m0.33,-0.33 l0.33,0.33 M0,0.5 l-0.33,-0.33 m0.33,0.33 l0.33,-0.33'
    : 'M-0.5,0 l0.33,-0.33 m-0.33,0.33 l0.33,0.33 M0.5,0 l-0.33,-0.33 m0.33,0.33 l-0.33,0.33', class: 'arrows' }, gEl);
  const t = el('title', {}, gEl); t.textContent = title;
}

function txt(parent, x, y, s, cls) {
  const t = el('text', { x, y, class: cls }, parent);
  t.textContent = s;
  return t;
}
