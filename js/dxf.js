// dxf.js — eksport rysunku do DXF (AutoCAD i inne programy CAD).
// Format R12 (AC1009) — najprostszy, czyta go każdy CAD. Jednostki: metry, skala 1:1, bez przewyższenia.
// Elewacja w punkcie (0,0) = lewy przyczółek na poziomie terenu; przekrój poprzeczny pod elewacją.
import { geometry, round, CAP_W, SURFACING, steelDims, boxDims, abutmentShape, pierShape, joints } from './calc.js';
import { bands } from './section.js';
import { culvertDXF } from './culvertdraw.js';
import { netList } from './sieci.js';

// warstwy: nazwa -> kolor AutoCAD (ACI)
const LAYERS = { QM_KONSTR: 7, QM_TEREN: 34, QM_PRZESZKODA: 5, QM_WYMIARY: 1, QM_OPIS: 3, QM_SIECI: 6 };

// Polskie litery w tekście DXF zapisujemy jako \U+XXXX (AutoCAD to rozumie niezależnie od strony kodowej)
const enc = s => String(s).replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
const n = v => (Math.round(v * 1e4) / 1e4).toString();
const fmt = v => round(v, 2).toString().replace('.', ',');

export function bridgeDXF(m) {
  const g = geometry(m);
  const out = [];
  const pair = (code, val) => out.push(String(code), String(val));
  const line = (layer, x1, y1, x2, y2) => { pair(0, 'LINE'); pair(8, layer); pair(10, n(x1)); pair(20, n(y1)); pair(30, 0); pair(11, n(x2)); pair(21, n(y2)); pair(31, 0); };
  const poly = (layer, pts, closed = false) => {
    if (pts.length < 2) return;
    pair(0, 'POLYLINE'); pair(8, layer); pair(66, 1); pair(10, 0); pair(20, 0); pair(30, 0); pair(70, closed ? 1 : 0);
    pts.forEach(([x, y]) => { pair(0, 'VERTEX'); pair(8, layer); pair(10, n(x)); pair(20, n(y)); pair(30, 0); });
    pair(0, 'SEQEND'); pair(8, layer);
  };
  const rect = (layer, x, y, w, h) => poly(layer, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
  // tekst: wyrównanie 0 = do lewej, 1 = do środka, 2 = do prawej (punkt wstawienia w 11/21)
  const text = (layer, x, y, h, s, align = 0) => {
    pair(0, 'TEXT'); pair(8, layer); pair(10, n(x)); pair(20, n(y)); pair(30, 0); pair(40, n(h)); pair(1, enc(s));
    if (align) { pair(72, align); pair(11, n(x)); pair(21, n(y)); pair(31, 0); }
  };
  const dimH = (x1, x2, y, label, h) => {     // wymiar poziomy z linii i tekstu (bez stylów wymiarowych — prościej)
    line('QM_WYMIARY', x1, y, x2, y);
    line('QM_WYMIARY', x1, y - h * 0.6, x1, y + h * 0.6);
    line('QM_WYMIARY', x2, y - h * 0.6, x2, y + h * 0.6);
    text('QM_WYMIARY', (x1 + x2) / 2, y + h * 0.4, h, label, 1);
  };
  // składanie pliku (nagłówek z warstwami + narysowane obiekty)
  const finish = () => {
    const head = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(Object.keys(LAYERS).length)];
    Object.entries(LAYERS).forEach(([name, color]) => head.push('0', 'LAYER', '2', name, '70', '0', '62', String(color), '6', 'CONTINUOUS'));
    head.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');
    return [...head, ...out, '0', 'ENDSEC', '0', 'EOF'].join('\r\n') + '\r\n';
  };
  // sieci uzbrojenia: krzyżyk w miejscu przewodu (głębokość nieznana -> 1,2 m) i opis
  netList(m).forEach(e => {
    const y = g.groundAt(e.x) + (e.over ? 6 : -(e.depth == null ? 1.2 : e.depth)), r = 0.2;
    line('QM_SIECI', e.x - r, y - r, e.x + r, y + r); line('QM_SIECI', e.x - r, y + r, e.x + r, y - r);
    text('QM_SIECI', e.x + 0.4, y, 0.3, `${e.label}${e.src === 'gesut' ? ' (GESUT, ok.)' : ''}${e.name ? ` ${e.name}` : ''}${!e.over && e.depth == null ? ', gl. nieznana' : ''}`);
  });
  // przepust: własny rysunek (widok na wlot + przekrój podłużny)
  if (m.type === 'przepust') { culvertDXF({ line, poly, rect, text, dimH }, m); return finish(); }

  // ---------- ELEWACJA ----------
  const TH = 0.5;                              // wysokość tekstu na elewacji (≈ 2,5 mm w skali 1:200)
  const pad = 10, x0 = -pad, x1 = g.L + pad;
  const lev = g.levelAt, gr = g.groundAt;
  // teren
  const terr = [];
  for (let x = x0; x <= x1 + 1e-9; x += Math.max(0.5, (x1 - x0) / 400)) terr.push([x, gr(x)]);
  poly('QM_TEREN', terr);
  // przeszkoda
  const ob = m.obstacle || { type: 'brak' };
  if (ob.type === 'rzeka') {
    const a = ob.center - ob.width / 2, b = ob.center + ob.width / 2;
    let zl = Infinity; for (let x = a; x <= b; x += 0.5) zl = Math.min(zl, gr(x));
    if (!g.terrain) zl = -1.9;                  // koryto umowne jak na rysunku edytora
    line('QM_PRZESZKODA', a, zl + 0.3, b, zl + 0.3);
    text('QM_PRZESZKODA', (a + b) / 2, zl + 0.6, TH, 'woda', 1);
  } else if (ob.type === 'droga' || ob.type === 'droga_as') {
    const a = ob.center - ob.width / 2, z = gr(ob.center);
    rect('QM_PRZESZKODA', a, z, ob.width, ob.clearance);
    text('QM_PRZESZKODA', a + 0.3, z + 0.3, TH, `skrajnia ${fmt(ob.clearance)} m`);
  }
  // ustrój nośny: niweleta, spód płyty, spód dźwigarów (ze spadkiem) — do końca płyty za osią łożysk (karty Z8)
  const de = abutmentShape(g, 1).deckEnd;
  const topSlab = g.depth - g.h + g.slab;
  poly('QM_KONSTR', [[-de, lev(-de)], [g.L + de, lev(g.L + de)], [g.L + de, lev(g.L + de) - topSlab], [-de, lev(-de) - topSlab]], true);
  if (g.depth - topSlab > 0.01) poly('QM_KONSTR', [[-de, lev(-de) - topSlab], [g.L + de, lev(g.L + de) - topSlab], [g.L + de, lev(g.L + de) - g.depth], [-de, lev(-de) - g.depth]], true);
  // balustrada
  line('QM_KONSTR', -de, lev(-de) + 1.1, g.L + de, lev(g.L + de) + 1.1);
  // przyczółki wg kart Z8 (obrys korpusu z przekroju karty), fundamenty, płyty przejściowe, skrzydła, stożki
  [-1, 1].forEach(s => {
    const a = abutmentShape(g, s);
    const r = (p, q, y, h) => rect('QM_KONSTR', Math.min(p, q), y, Math.abs(q - p), h);
    poly('QM_KONSTR', a.outline, true);                                  // korpus
    r(a.footA, a.footB, a.base - a.footH, a.footH);                      // ława fundamentowa
    if (g.isFrame) r(a.xe - 0.6, a.xe + 0.6, a.shelf, a.seat - a.shelf);   // rama: węzeł monolityczny zamiast łożyska
    else r(a.xe - 0.35, a.xe + 0.35, a.shelf, a.seat - a.shelf);         // łożysko z ciosem
    if (a.pp) poly('QM_KONSTR', a.pp.outline, true);                     // płyta przejściowa
    poly('QM_KONSTR', a.wing, true);                                     // skrzydło podwieszone
    poly('QM_TEREN', [[a.xc, a.deckTop], [a.xToe, gr(a.xToe)]]);         // tworząca stożka 1:1,5
    text('QM_OPIS', a.xe + s * 1.5, a.base - a.footH - 1.0, TH, `przyczółek ${a.card}`, 1);
  });
  // podpory pośrednie wg kart Z9 (ściana albo słupy — z boku widać jeden słup)
  g.supports.slice(1, -1).forEach((x, i) => {
    const p = pierShape(m, g, i), shaftTop = p.top - p.capH;
    rect('QM_KONSTR', x - p.t / 2, p.footTop, p.t, shaftTop - p.footTop);
    if (p.head) poly('QM_KONSTR', [[x - p.t / 2, shaftTop], [x + p.t / 2, shaftTop], [x + p.head.l / 2, shaftTop + p.head.flare],
      [x + p.head.l / 2, p.top], [x - p.head.l / 2, p.top], [x - p.head.l / 2, shaftTop + p.head.flare]], true);
    else if (p.capH > 0) rect('QM_KONSTR', x - p.capW / 2, shaftTop, p.capW, p.capH);
    const bw = g.isFrame ? Math.max(p.t, 0.7) : 0.7;                  // rama: podpora wchodzi w płytę (bez łożyska)
    rect('QM_KONSTR', x - bw / 2, p.top, bw, g.bottomAt(x) - p.top);
    rect('QM_KONSTR', x - p.foot.b / 2, p.footTop - p.foot.h, p.foot.b, p.foot.h);
    text('QM_OPIS', x, p.footTop - p.foot.h - 1.0, TH, `P${i + 1} ${p.card}`, 1);
  });
  // łożyska i dylatacje (WR-M-71): opis nad balustradą przy każdej linii podpór, typ dylatacji na końcach
  const jt = joints(m, g);
  if (jt) {
    g.supports.forEach(x => {
      const fixed = Math.abs(x - jt.fixedX) < 1e-6;
      const u = jt.mat.alpha * jt.mat.dt * Math.abs(x - jt.fixedX) * 1000 / 2;
      text('QM_OPIS', x, lev(x) + 1.5, TH * 0.7, fixed ? 'łoż. nieprzesuwne' : `łoż. przesuwne ±${Math.round(u)} mm`, 1);
    });
    jt.ends.forEach(e => {
      const xe = e.side === 'lewy' ? -de - 0.5 : g.L + de + 0.5;
      text('QM_OPIS', xe, lev(e.side === 'lewy' ? 0 : g.L) - 0.6, TH * 0.7, `dylatacja ±${Math.round(e.u / 2)} mm: ${e.type.label}`, e.side === 'lewy' ? 2 : 0);
    });
  }
  // wymiary przęseł i opisy
  const yDim = Math.max(lev(0), lev(g.L)) + 2.5;
  g.spans.forEach((s, i) => dimH(g.supports[i], g.supports[i + 1], yDim, `${fmt(s)} m`, TH));
  dimH(0, g.L, yDim + 2, `L = ${fmt(g.L)} m`, TH);
  text('QM_OPIS', -0.5, lev(0) + 0.3, TH, `niweleta +${fmt(lev(0))}`, 2);
  text('QM_OPIS', g.L + 0.5, lev(g.L) + 0.3, TH, `+${fmt(lev(g.L))}`);
  text('QM_OPIS', x0, yDim + 5, TH * 1.6, `${m.name} — elewacja`);
  if (m.site) text('QM_OPIS', x0, yDim + 4, TH, `poziom 0,00 = ${fmt(m.site.h0)} m n.p.m. (NMT, Geoportal)`);

  // ---------- PRZEKRÓJ POPRZECZNY (pod elewacją) ----------
  let gMin = 0; terr.forEach(p => { gMin = Math.min(gMin, p[1]); });
  const cx = g.L / 2, cy = gMin - 12;        // oś przekroju; y = cy -> poziom niwelety
  const TS = 0.25, B = g.B;
  const slabTop = cy - SURFACING, slabBot = slabTop - g.slab, girBot = cy - g.depth;
  rect('QM_KONSTR', cx - B / 2, slabBot, B, g.slab);
  const usable = B - 2 * CAP_W;
  if (g.isBox) {   // skrzynka: obrys zewnętrzny i komora (dwie zamknięte polilinie)
    const b = boxDims(g), it = b.bt / 2 - b.tw, ib = b.bb / 2 - b.tw;
    for (let i = 0; i < g.n; i++) {
      const zc = cx - B / 2 + b.s * (i + 0.5);
      poly('QM_KONSTR', [[zc - b.bt / 2, slabBot], [zc + b.bt / 2, slabBot], [zc + b.bb / 2, girBot], [zc - b.bb / 2, girBot]], true);
      poly('QM_KONSTR', [[zc - it, slabBot], [zc + it, slabBot], [zc + ib, girBot + b.tb], [zc - ib, girBot + b.tb]], true);
    }
  }
  for (let i = 0; i < (g.isSlab || g.isBox ? 0 : g.n); i++) {
    const z = cx - usable / 2 + usable * (i + 0.5) / g.n;
    if (m.type === 'zelbet') rect('QM_KONSTR', z - 0.25, girBot, 0.5, slabBot - girBot);
    else if (m.type === 'sprezony') {
      const bw = Math.min(0.9, usable / g.n - 0.05);
      poly('QM_KONSTR', [[z - 0.1, slabBot], [z + 0.1, slabBot], [z + 0.1, girBot + 0.25], [z + bw / 2, girBot + 0.15], [z + bw / 2, girBot],
        [z - bw / 2, girBot], [z - bw / 2, girBot + 0.15], [z - 0.1, girBot + 0.25]], true);
    } else {
      const { bf, tf, tw } = steelDims(g.h, g.slab);
      poly('QM_KONSTR', [[z - bf / 2, slabBot], [z + bf / 2, slabBot], [z + bf / 2, slabBot - tf], [z + tw / 2, slabBot - tf], [z + tw / 2, girBot + tf],
        [z + bf / 2, girBot + tf], [z + bf / 2, girBot], [z - bf / 2, girBot], [z - bf / 2, girBot + tf], [z - tw / 2, girBot + tf],
        [z - tw / 2, slabBot - tf], [z - bf / 2, slabBot - tf]], true);
    }
  }
  // pasy: nawierzchnia, chodniki, kapy + wymiary
  let z = cx - B / 2;
  const yD = girBot - 1.0;
  bands(m).forEach(([kind, bw]) => {
    if (kind === 'lane' || kind === 'shoulder') rect('QM_KONSTR', z, slabTop, bw, SURFACING);
    else rect('QM_KONSTR', z, slabTop, bw, SURFACING + 0.2);
    if (bw >= 0.3) dimH(z, z + bw, yD, fmt(bw), TS);
    z += bw;
  });
  dimH(cx - B / 2, cx + B / 2, yD - 0.8, `B = ${fmt(B)} m`, TS);
  // balustrady i bariery
  [cx - B / 2 + 0.15, cx + B / 2 - 0.15].forEach(zz => line('QM_KONSTR', zz, cy + 0.2, zz, cy + 1.3));
  if (!g.isFoot && m.lanes > 0) {
    [cx - B / 2 + CAP_W + m.sidewalkL + 0.05, cx + B / 2 - CAP_W - m.sidewalkR - 0.05].forEach(zz => rect('QM_KONSTR', zz - 0.06, cy, 0.12, 0.95));
  }
  text('QM_OPIS', cx - B / 2, cy + 2.2, TS * 1.6, `Przekrój poprzeczny — ${g.isFrame ? `rama, płyta h = ${fmt(g.h)} m` : g.isSlab ? `płyta h = ${fmt(g.h)} m` : g.isBox ? `skrzynka sprężona, h = ${fmt(g.h)} m` : `${g.n} dźwigary, h = ${fmt(g.h)} m`}`);
  text('QM_OPIS', x0, gMin - 4, TH, 'QuickMost — koncepcja, wymiary w metrach. Nie jest projektem budowlanym.');

  return finish();
}
