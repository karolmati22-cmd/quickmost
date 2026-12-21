// bridgehydro.js — hydraulika MOSTU wg WR-M-12 „Wytyczne obliczania świateł drogowych mostów i przepustów
// hydraulicznych” (wersja 01 od 2021-03-02; wzorce rekomendowane — dobrowolne, nie przepis).
// Tekst sprawdzony 2026-12-21 w ~/kreator-mostow/zrodla/WR-M-12.txt:
//   4.2 (14) i 5.2 (2)  światło brutto ≥ szerokość koryta głównego,
//   4.4 (1)  przepływ miarodajny dla mostów: p = 0,5% (Q0,5%) dla wszystkich klas dróg,
//   4.5 (1)  bezpieczne wzniesienie spodu konstrukcji nad wodą miarodajną: rzeki nizinne 1,0 m,
//            rzeki podgórskie i potoki górskie 2,0 m, żeglowne — dodatkowo przepisy żeglugowe,
//   4.9 (1)  spływ lodu przy Qm i światło < 30 m → przepływ +15%; 4.9 (2) przęsła w korycie ≥ 1/10 szer. koryta,
//   4.11 (3) potoki górskie / rzeki podgórskie: światło +15%, światło ≤ 25 m → jedno przęsło, przęsło nad korytem ≥ 25 m,
//   4.8 (1)  umocnienie brzegów na długości ≥ szerokość koryta (i ≥ szerokość mostu) w górę i w dół,
//   5.3.2    minimalne światło przy dnie nierozmywalnym: L = Qm / (μm·hmn·v)  (5.3.2.1),
//            μm z tab. 5.3.2.1 (most jednoprzęsłowy) albo 0,78 + 0,021√L (filary zaokrąglone),
//            0,85 + 0,014√L (filary zaostrzone), 0,99 przy L > 100 m, −0,05 przy spływie lodu i L < 30 m;
//            v ≤ vkr = √(g·hmn) i ≤ prędkość nierozmywająca vnr (tab. 5.2.2, 5.2.3) albo dopuszczalna vd (tab. 5.2.4),
//   5.2 (5)  vnr z tablic przemnożyć przez h^(1/5); grunty spoiste — h nie więcej niż 3,0 m.
//   Definicje (s. 9–10): światło brutto = między ścianami przyczółków na poziomie wody miarodajnej, a przy
//   przęsłach „zatopionych w nasypie” — między skarpami stożków; światło = brutto minus grubości filarów.
// Uproszczenia QuickMost: z przedziałów tablic bierzemy DOLNĄ wartość (po bezpiecznej stronie); μm dla filarów
// liczymy z bieżącego światła (bez iteracji); bez rozmyć dna i wybojów przy filarach (5.2–5.4) i bez spiętrzenia (5.5).

export const G = 9.81;

// Grunt dna (tab. 5.2.2 niespoiste, 5.2.3 spoiste) i umocnienia (tab. 5.2.4) — [od, do] m/s przy h = 1,0 m
export const BED_SOILS = {
  piasek_pyl:   { label: 'piaski pylaste', v: [0.20, 0.30] },
  piasek_drob:  { label: 'piaski drobne', v: [0.30, 0.45] },
  piasek_sr:    { label: 'piaski średnie', v: [0.45, 0.60] },
  piasek_gr:    { label: 'piaski grube', v: [0.60, 0.70] },
  zwir_drob:    { label: 'żwiry drobne', v: [0.70, 0.85] },
  zwir_sr:      { label: 'żwiry średnie', v: [0.85, 1.05] },
  zwir_gr:      { label: 'żwiry grube', v: [1.05, 1.20] },
  otoczaki_dr:  { label: 'otoczaki drobne', v: [1.20, 1.40] },
  otoczaki_sr:  { label: 'otoczaki średnie', v: [1.40, 1.80] },
  otoczaki_gr:  { label: 'otoczaki grube', v: [1.80, 2.40] },
  glina_sr:     { label: 'gliny, iły średnio zwięzłe', v: [0.8, 0.8], cohesive: true },
  glina_zw:     { label: 'gliny, iły zwięzłe', v: [1.2, 1.2], cohesive: true },
  less:         { label: 'lessy średnio zwięzłe', v: [0.7, 0.7], cohesive: true },
  narzut15:     { label: 'dno umocnione — narzut kamienny 15 cm', v: [3.3, 3.3], fixed: true },
  narzut20:     { label: 'dno umocnione — narzut kamienny 20 cm', v: [3.9, 3.9], fixed: true },
};

// Rodzaj cieku -> bezpieczne wzniesienie spodu (4.5 (1)) i zwiększenie światła (4.11 (3))
export const RIVER_KINDS = {
  nizinna:   { label: 'rzeka nizinna', fb: 1.0, k: 1.0 },
  podgorska: { label: 'rzeka podgórska', fb: 2.0, k: 1.15 },
  gorska:    { label: 'potok górski', fb: 2.0, k: 1.15 },
};

// Skrzydła przyczółków (tab. 5.3.2.1) — dla mostu jednoprzęsłowego
export const WINGS = {
  krzywe:   { label: 'krzywoliniowe', mu: 0.93 },
  ukosne:   { label: 'ukośne', mu: 0.88 },
  rownolegle: { label: 'równoległe do osi drogi', mu: 0.86 },
  prostopadle: { label: 'prostopadłe do osi drogi', mu: 0.83 },
};

// Dopuszczalny stopień rozmycia P (tab. 5.2.1) — kolumna „nieopływowy fundament w granicach rozmycia”
// (QuickMost nie modeluje kształtu fundamentu; nieopływowy = mniejsza, bezpieczniejsza wartość)
export const FOUNDS = {
  auto:     { label: 'jak w sekcji Posadowienie', P: null },
  masywne:  { label: 'masywne głębokie / pale wielkośrednicowe / na skale', P: 1.30 },
  pale_sc:  { label: 'pale w ściance szczelnej', P: 1.10 },
  pale:     { label: 'pale bez ścianki szczelnej', P: 1.00 },
  bezposr:  { label: 'bezpośrednio na gruncie', P: 1.00 },
};

export function bridgeHydroSettings(m) {
  const h = m.bhydro || {};
  const n = (v, d, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  return {
    Q: n(h.Q, 0, 0, 20000),          // Q0,5% [m³/s], 0 = bez obliczeń
    hm: n(h.hm, 0, 0, 30),           // średnia głębokość w przekroju mostowym przy Qm [m]
    hw: n(h.hw, 0, 0, 30),           // zwierciadło wody Qm nad najniższym dnem koryta [m] (0 = z poziomu wody / = hm)
    Bo: n(h.Bo, 0, 0, 5000),         // szerokość zwierciadła w przekroju niezabudowanym przy Qm [m] (0 = szer. koryta / z terenu)
    bed: h.bed === 'nierozmywalne' ? 'nierozmywalne' : 'rozmywalne',
    fund: FOUNDS[h.fund] ? h.fund : 'auto',
    soil: BED_SOILS[h.soil] ? h.soil : 'piasek_sr',
    river: RIVER_KINDS[h.river] ? h.river : 'nizinna',
    wings: WINGS[h.wings] ? h.wings : 'rownolegle',
    ice: h.ice === true || h.ice === 'true',   // z formularza przychodzi tekst 'true' / 'false'
  };
}

// Opis wody i światła pod mostem dla zadanego modelu. aL, aR = abutmentShape(g, -1 / 1), piers = pierShape[] (z calc.js —
// przekazywane z zewnątrz, żeby uniknąć importu cyklicznego).
export function bridgeHydraulics(m, g, aL, aR, piers) {
  const h = bridgeHydroSettings(m);
  const ob = m.obstacle || {};
  if (ob.type !== 'rzeka' || !(h.Q > 0)) return null;
  const x0 = Math.max(0, ob.center - ob.width / 2), x1 = Math.min(g.L, ob.center + ob.width / 2);
  let bed = Infinity;
  for (let i = 0; i <= 40; i++) bed = Math.min(bed, g.groundAt(x0 + (x1 - x0) * i / 40));
  // zwierciadło wody Qm (względem poziomu 0 modelu): własne hw > poziom wody z mapy (Q%) > dno + hm
  let yw, ywSrc;
  if (h.hw > 0) { yw = bed + h.hw; ywSrc = 'podane (nad dnem koryta)'; }
  else if (g.water && g.water.mode !== 'nmt') { yw = g.waterRel; ywSrc = `poziom wody ${g.water.label}`; }
  else { yw = bed + h.hm; ywSrc = 'przyjęte = dno + głębokość średnia (podaj zwierciadło, jeśli znasz)'; }
  // światło brutto: między skarpami stożków 1:1,5 (albo licami przyczółków) na poziomie zwierciadła
  const toeAt = (a, s) => {                       // x powierzchni stożka na wysokości yw (s = −1 lewy, +1 prawy)
    const x = a.xc - s * 1.5 * (a.deckTop - yw);
    return s < 0 ? Math.max(x, a.xFront) : Math.min(x, a.xFront);
  };
  const xl = toeAt(aL, -1), xr = toeAt(aR, 1);
  const Lbr = Math.max(0, xr - xl);
  // filary w wodzie: stoją między stożkami, a teren przy nich jest niżej niż zwierciadło
  const wet = piers.filter(p => p.x > xl && p.x < xr && g.groundAt(p.x) < yw);
  const tSum = wet.reduce((a, p) => a + p.t, 0);
  const L = Math.max(0.01, Lbr - tSum);
  // współczynnik wydatku μm
  let mu, muSrc;
  if (!wet.length) { mu = WINGS[h.wings].mu; muSrc = `tab. 5.3.2.1, skrzydła ${WINGS[h.wings].label}`; }
  else if (L > 100) { mu = 0.99; muSrc = 'L > 100 m'; }
  else if (wet.every(p => p.form === 'slupy')) { mu = 0.78 + 0.021 * Math.sqrt(L); muSrc = 'filary zaokrąglone: 0,78 + 0,021√L'; }
  else { mu = 0.85 + 0.014 * Math.sqrt(L); muSrc = 'filary zaostrzone: 0,85 + 0,014√L'; }
  if (h.ice && L < 30) { mu -= 0.05; muSrc += ', −0,05 (spływ lodu)'; }
  // średnia głębokość: podana, a gdy brak — z przekroju (pole pod zwierciadłem / szerokość) między stożkami
  let hm = h.hm, hmSrc = 'podana';
  if (!(hm > 0)) {
    let A = 0, Bw = 0; const n = 200;
    for (let i = 0; i < n; i++) {
      const x = xl + (xr - xl) * (i + 0.5) / n, d = yw - g.groundAt(x);
      if (d > 0) { A += d * (xr - xl) / n; Bw += (xr - xl) / n; }
    }
    hm = Bw > 0 ? A / Bw : 0; hmSrc = 'z przekroju pod mostem';
  }
  if (!(hm > 0.05)) return { h, err: 'Brak głębokości wody: podaj głębokość średnią przy Qm albo zwierciadło wody.', yw, bed };
  const soil = BED_SOILS[h.soil];
  const hv = soil.cohesive ? Math.min(hm, 3) : hm;
  const vnr = soil.fixed ? soil.v[0] : soil.v[0] * Math.pow(hv, 0.2);       // 5.2 (5); umocnione — bez korekty
  const vkr = Math.sqrt(G * hm);
  const vAllow = Math.min(vnr, vkr);
  const rk = RIVER_KINDS[h.river];
  const Qd = h.ice && L < 30 ? 1.15 * h.Q : h.Q;                             // 4.9 (1)
  // szerokość zwierciadła w przekroju niezabudowanym Bo: podana > z terenu (gdzie teren niżej niż woda) > szer. koryta
  let Bo = h.Bo, BoSrc = 'podana';
  if (!(Bo > 0) && g.terrain) {
    const xa = g.terrain[0][0], xb = g.terrain[g.terrain.length - 1][0], n = 400;
    let wetW = 0;
    for (let i = 0; i < n; i++) { const x = xa + (xb - xa) * (i + 0.5) / n; if (g.groundAt(x) < yw) wetW += (xb - xa) / n; }
    if (wetW > 0) { Bo = wetW; BoSrc = 'z terenu (NMT) na poziomie wody'; }
  }
  if (!(Bo > 0)) { Bo = ob.width; BoSrc = 'przyjęta = szerokość koryta (podaj szerokość zalewu, jeśli większa)'; }
  let Lmin, v, P = null, Pmax = null, fund = null;
  if (h.bed === 'rozmywalne') {
    // 5.3.1 dno rozmywalne, koryto zwarte (5.1 (8)): Qg = Qog = Qm, więc stopień rozmycia (5.3.1.16):
    // P = hgr / hog = (L / Bo)^(−2/3); warunek P ≤ Pmax (tab. 5.2.1) → L ≥ Bo · Pmax^(−3/2)
    const fk = h.fund !== 'auto' ? h.fund : (m.found && m.found.soil === 'slaby' ? 'pale' : 'bezposr');
    fund = FOUNDS[fk]; Pmax = fund.P;
    P = Math.max(1, Math.pow(L / Bo, -2 / 3));
    Lmin = rk.k * Bo * Math.pow(Pmax, -1.5);
    v = Qd / (L * hm * P);                       // średnia prędkość pod mostem po rozmyciu (informacyjnie)
  } else {
    Lmin = rk.k * Qd / (mu * hm * vAllow);                                   // 5.3.2.1 (+15% wg 4.11 (3))
    v = Qd / (mu * L * hm);                                                  // 5.3.2.2
  }
  // wzniesienie spodu konstrukcji nad zwierciadłem — najniższy spód nad wodą (co 0,5 m)
  let fbMin = Infinity, fbX = xl;
  for (let x = Math.max(0, xl); x <= Math.min(g.L, xr) + 1e-9; x += 0.5) {
    if (g.groundAt(x) >= yw) continue;
    const f = g.bottomAt(x) - yw;
    if (f < fbMin) { fbMin = f; fbX = x; }
  }
  // przęsła w korycie (do 4.9 (2) i 4.11 (3))
  const chSpans = g.spans.map((s, i) => ({ s, a: g.supports[i], b: g.supports[i + 1] })).filter(p => p.b > x0 && p.a < x1);
  return { h, Q: h.Q, Qd, yw, ywSrc, bed, xl, xr, Lbr, tSum, wet: wet.length, L, mu, muSrc, hm, hmSrc, vnr, vkr, vAllow,
    Lmin, v, fbMin, fbX, fbReq: rk.fb, rk, soil, chWidth: ob.width, chSpans, B: g.B, Bo, BoSrc, P, Pmax, fund, bedMode: h.bed };
}

// Kontrole hydrauliczne mostu
export function bridgeHydroChecks(m, hy) {
  const out = [];
  const add = (level, text) => out.push({ level, text });
  const f = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
  const src = 'WR-M-12';
  const ob = m.obstacle || {};
  if (ob.type !== 'rzeka') return out;
  const h = bridgeHydroSettings(m);
  if (!(h.Q > 0)) {
    add('warn', `Nie podano przepływu Q0,5% — światło mostu nie jest sprawdzone hydraulicznie. Wpisz Q0,5% z operatu hydrologicznego w sekcji „Hydraulika mostu” (${src}, 4.4 (1), 5.3.2).`);
    return out;
  }
  if (!hy || hy.err) { add('warn', (hy && hy.err) || 'Brak danych do hydrauliki mostu.'); return out; }
  const kTxt = hy.rk.k > 1 ? `, z +15% dla cieku górskiego/podgórskiego (${src} 4.11 (3) a)` : '';
  const brutto = `Światło brutto ${f(hy.Lbr, 1)} m między skarpami stożków na poziomie wody${hy.tSum ? `, minus filary ${f(hy.tSum, 1)} m` : ''}`;
  const fix = 'Wydłuż most (przycisk „Dopasuj most” w sekcji Hydraulika mostu)';
  if (hy.bedMode === 'rozmywalne') {
    add('ok', `Hydraulika Q0,5% = ${f(hy.Q, 1)} m³/s, dno rozmywalne, koryto zwarte (${src} 5.1 (8), 5.3.1): szerokość zwierciadła przed zabudową Bo = ${f(hy.Bo, 1)} m (${hy.BoSrc}), głębokość średnia ${f(hy.hm)} m (${hy.hmSrc}). Stopień rozmycia P = (L/Bo)^(−2/3) = ${f(hy.P)} (wzór 5.3.1.16 przy Qg = Qm), dopuszczalny ${f(hy.Pmax)} — ${hy.fund.label} (tab. 5.2.1, fundament nieopływowy).`);
    if (hy.L + 1e-6 < hy.Lmin) add('err', `Światło mostu ${f(hy.L, 1)} m < wymagane ${f(hy.Lmin, 1)} m = Bo·Pmax^(−3/2)${kTxt}: średnia głębokość pod mostem po rozmyciu wzrośnie P = ${f(hy.P)} raza przy dopuszczalnym ${f(hy.Pmax)} (${src}, 5.3.1, tab. 5.2.1). ${fix}, przyjmij głębsze posadowienie albo licz pełną metodą z terenami zalewowymi (5.3.1 (5)–(6)).`);
    else add('ok', `Światło mostu ${f(hy.L, 1)} m ≥ wymagane ${f(hy.Lmin, 1)} m${kTxt} (${src}, 5.3.1). ${brutto}. Średnia prędkość pod mostem ok. ${f(hy.v)} m/s.`);
  } else {
    add('ok', `Hydraulika Q0,5% = ${f(hy.Q, 1)} m³/s${hy.Qd > hy.Q ? ` (+15% na spływ lodu → ${f(hy.Qd, 1)})` : ''}, dno nierozmywalne: głębokość średnia ${f(hy.hm)} m (${hy.hmSrc}), μm = ${f(hy.mu, 3)} (${hy.muSrc}), prędkość dopuszczalna ${f(hy.vAllow)} m/s = min(vkr ${f(hy.vkr)}, ${hy.soil.fixed ? 'vd' : 'vnr'} ${f(hy.vnr)} — ${hy.soil.label}) (${src}, 5.3.2, tab. 5.2.2–5.2.4).`);
    if (hy.L + 1e-6 < hy.Lmin) add('err', `Światło mostu ${f(hy.L, 1)} m < wymagane ${f(hy.Lmin, 1)} m${kTxt} (${src}, wzór 5.3.2.1) — prędkość pod mostem ${f(hy.v)} m/s > ${f(hy.vAllow)} m/s. ${fix} albo umocnij dno.`);
    else add('ok', `Światło mostu ${f(hy.L, 1)} m ≥ wymagane ${f(hy.Lmin, 1)} m${kTxt} (${src}, 5.3.2.1); prędkość pod mostem ${f(hy.v)} m/s. ${brutto}.`);
  }
  if (hy.Lbr + 1e-6 < hy.chWidth) add('err', `Światło brutto ${f(hy.Lbr, 1)} m < szerokość koryta głównego ${f(hy.chWidth, 1)} m (${src}, 4.2 (14)) — stożki nasypów wchodzą w koryto.`);
  if (Number.isFinite(hy.fbMin)) {
    if (hy.fbMin + 1e-6 < hy.fbReq) add('err', `Spód konstrukcji tylko ${f(hy.fbMin)} m nad wodą Q0,5% (x = ${f(hy.fbX, 1)} m) — wymagane ${f(hy.fbReq, 1)} m dla: ${hy.rk.label} (${src}, 4.5 (1)). Zwierciadło: ${hy.ywSrc}. Podnieś niweletę (przycisk „Dopasuj most”).`);
    else add('ok', `Spód konstrukcji ${f(hy.fbMin)} m nad wodą Q0,5% ≥ ${f(hy.fbReq, 1)} m (${hy.rk.label}, ${src} 4.5 (1)). Zwierciadło: ${hy.ywSrc}.`);
  }
  if (hy.rk.k > 1) {
    if (hy.Lbr <= 25 && m.spans.length > 1) add('warn', `Ciek górski/podgórski: most o świetle ≤ 25 m powinien być jednoprzęsłowy (${src}, 4.11 (3) b).`);
    if (m.spans.length > 1 && hy.chSpans.length && Math.max(...hy.chSpans.map(p => p.s)) < 25) add('warn', `Ciek górski/podgórski: nad korytem głównym powinno być przęsło ≥ 25 m (${src}, 4.11 (3) c).`);
  }
  if (h.ice && m.spans.length > 1) {
    const minCh = hy.chSpans.length ? Math.min(...hy.chSpans.map(p => p.s)) : Infinity;
    if (minCh < hy.chWidth / 10) add('warn', `Spływ lodu: przęsło w korycie ${f(minCh, 1)} m < 1/10 szerokości koryta (${f(hy.chWidth / 10, 1)} m) (${src}, 4.9 (2)).`);
  }
  const prot = Math.max(hy.chWidth, hy.B || 0);
  add('ok', `Umocnienie brzegów koryta: opaski na długości ≥ ${f(prot, 1)} m w górę i w dół od krawędzi mostu, nie mniej niż szerokość mostu (${src}, 4.8 (1)). Rozmycia przy filarach (5.4) i spiętrzenie (5.5) — w projekcie budowlanym.`);
  return out;
}
