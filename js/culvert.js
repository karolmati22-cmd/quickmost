// culvert.js — przepust albo mały most zamiast mostu: dobór z katalogu WR-M-21-1, Zeszyt Z1
// („Przepusty prefabrykowane i małe mosty z betonu monolitycznego”). Dane przepisane z kart katalogu
// (sprawdzone w tekście i obrazach stron PDF 2026-12-21):
//   zakres (s. 27, tekst wiersz ~1253): przeszkody wodne i terenowe o szerokości 0,8–5 m i wysokości do 4 m,
//   klasa obciążenia I, beton C40/50, stal fyk = 500 MPa, prefabrykaty o długości 0,99 m;
//   Z1-2 (s. 34) okrągłe, Z1-3 (s. 35) skrzynkowe, Z1-4 (s. 36) dwudzielne, Z1-5 (s. 37) małe mosty ramowe;
//   momenty obliczeniowe na 1 m szerokości: Tab. Z1-9 … Z1-12 (s. 30).
// Wszystko, czego katalog nie podaje (głowice, podsypka, zagłębienie dna, skarpy), jest oznaczone „przyjęte”.
// Hydraulika (Q1%, prędkość, spiętrzenie) wg WR-M-12 — js/hydro.js.
import { culvertHydraulics, hydroChecks, hydroOk, INLETS, ROAD_CLASSES } from './hydro.js';

export const CULVERT_KINDS = {
  okragly:    { label: 'Okrągły prefabrykowany',             card: 'Z1-2', page: 34, tab: 'Z1-9',  precast: true },
  skrzynkowy: { label: 'Skrzynkowy prefabrykowany',          card: 'Z1-3', page: 35, tab: 'Z1-10', precast: true },
  dwudzielny: { label: 'Dwudzielny prefabrykowany (2 × U)',  card: 'Z1-4', page: 36, tab: 'Z1-11', precast: true },
  ramowy:     { label: 'Mały most ramowy, monolityczny',     card: 'Z1-5', page: 37, tab: 'Z1-12', precast: false },
};

// Pola: B, H = światło (szerokość, wysokość) [m]; G = grubość ścianki; hnMax = największy naziom
// (od nawierzchni do wierzchu przepustu); area = pole przekroju elementu [m²]; rebar = stal [kg/m³];
// M = momenty max/min [kNm/m] z tablic (przekroje M1, M2, M3 jak na rys. Z1-5).
// Z1-4: element U ma wysokość Hel, dwa elementy jeden na drugim dają światło 2·Hel; pole podane na jeden element.
// Z1-5: G1 = płyta (= skos s), G2 = ściana, G3 × B2 = ława pod każdą ścianą; conc / foot = beton na 1 m długości.
const RAW = [
  ['okragly', { B: 1.0, H: 1.0, G: 0.14, hnMax: 8.0, area: 0.50, rebar: 143, M: ['−35/+35'] }],
  ['okragly', { B: 1.2, H: 1.2, G: 0.16, hnMax: 8.0, area: 0.68, rebar: 178, M: ['−55/+55'] }],
  ['okragly', { B: 1.5, H: 1.5, G: 0.18, hnMax: 8.0, area: 0.95, rebar: 188, M: ['−75/+90'] }],
  ['skrzynkowy', { B: 1.0, H: 1.0, G: 0.16, hnMax: 8.0, area: 0.78, rebar: 130, M: ['−70/+55'] }],
  ['skrzynkowy', { B: 1.2, H: 1.2, G: 0.18, hnMax: 8.0, area: 1.05, rebar: 127, M: ['−85/+75'] }],
  ['skrzynkowy', { B: 1.5, H: 1.5, G: 0.18, hnMax: 5.0, area: 1.26, rebar: 158, M: ['−120/+90'] }],
  ['skrzynkowy', { B: 2.0, H: 1.5, G: 0.20, hnMax: 5.0, area: 1.63, rebar: 150, M: ['−100/+75'] }],
  ['skrzynkowy', { B: 2.0, H: 2.0, G: 0.20, hnMax: 5.0, area: 1.83, rebar: 182, M: ['−195/+155'] }],
  ['skrzynkowy', { B: 2.5, H: 1.5, G: 0.22, hnMax: 5.0, area: 2.04, rebar: 128, M: ['−140/+110'] }],
  ['skrzynkowy', { B: 2.5, H: 2.5, G: 0.22, hnMax: 5.0, area: 2.48, rebar: 134, M: ['−205/+155'] }],
  ['skrzynkowy', { B: 3.0, H: 2.0, G: 0.25, hnMax: 5.0, area: 2.86, rebar: 137, M: ['−215/+150'] }],
  ['skrzynkowy', { B: 3.0, H: 3.0, G: 0.25, hnMax: 5.0, area: 3.36, rebar: 142, M: ['−250/+180'] }],
  ['dwudzielny', { B: 3.0, Hel: 1.0, G: 0.26, hnMax: 4.5, area: 1.47, rebar: 206, M: ['−40/+275', '−170/+245'] }],
  ['dwudzielny', { B: 3.0, Hel: 1.5, G: 0.26, hnMax: 4.5, area: 1.73, rebar: 244, M: ['−85/+285', '−290/+315'] }],
  ['dwudzielny', { B: 3.5, Hel: 1.0, G: 0.30, hnMax: 4.5, area: 1.86, rebar: 174, M: ['−40/+340', '−170/+260'] }],
  ['dwudzielny', { B: 3.5, Hel: 1.5, G: 0.30, hnMax: 4.5, area: 2.16, rebar: 223, M: ['−90/+350', '−290/+335'] }],
  ['dwudzielny', { B: 4.0, Hel: 1.0, G: 0.34, hnMax: 4.5, area: 2.30, rebar: 176, M: ['−40/+430', '−170/+290'] }],
  ['dwudzielny', { B: 4.0, Hel: 1.5, G: 0.34, hnMax: 4.5, area: 2.64, rebar: 183, M: ['−90/+430', '−290/+350'] }],
  ['dwudzielny', { B: 4.5, Hel: 1.0, G: 0.38, hnMax: 4.0, area: 2.79, rebar: 179, M: ['−30/+505', '−170/+315'] }],
  ['dwudzielny', { B: 4.5, Hel: 1.5, G: 0.38, hnMax: 4.0, area: 3.17, rebar: 168, M: ['−80/+510', '−290/+390'] }],
  ['dwudzielny', { B: 4.5, Hel: 2.0, G: 0.38, hnMax: 4.0, area: 3.55, rebar: 183, M: ['−150/+515', '−440/+480'] }],
  ['ramowy', { B: 1.0, H: 2.0, G: 0.40, G2: 0.40, G3: 0.5, B2: 1.3, hnMax: 4.0, conc: 2.5, rebar: 192, foot: 1.3, footRebar: 94, M: ['−55/+70', '−435/+275', '−60/+70'] }],
  ['ramowy', { B: 1.0, H: 2.5, G: 0.40, G2: 0.40, G3: 0.5, B2: 1.3, hnMax: 4.0, conc: 2.9, rebar: 211, foot: 1.3, footRebar: 94, M: ['−70/+85', '−525/+330', '−70/+85'] }],
  ['ramowy', { B: 3.0, H: 2.0, G: 0.45, G2: 0.45, G3: 0.5, B2: 2.7, hnMax: 4.0, conc: 3.8, rebar: 127, foot: 2.7, footRebar: 93, M: ['−125/+135', '−320/+185', '−125/+135'] }],
  ['ramowy', { B: 3.0, H: 2.5, G: 0.45, G2: 0.45, G3: 0.5, B2: 2.7, hnMax: 4.0, conc: 4.2, rebar: 134, foot: 2.7, footRebar: 93, M: ['−150/+165', '−375/+215', '−155/+165'] }],
  ['ramowy', { B: 3.0, H: 3.0, G: 0.45, G2: 0.45, G3: 0.5, B2: 2.7, hnMax: 4.0, conc: 4.7, rebar: 147, foot: 2.7, footRebar: 93, M: ['−185/+200', '−430/+255', '−185/+200'] }],
  ['ramowy', { B: 5.0, H: 2.0, G: 0.50, G2: 0.50, G3: 0.5, B2: 4.0, hnMax: 4.0, conc: 5.3, rebar: 119, foot: 4.0, footRebar: 105, M: ['−205/+160', '−390/+135', '−205/+180'] }],
  ['ramowy', { B: 5.0, H: 2.5, G: 0.50, G2: 0.50, G3: 0.5, B2: 4.0, hnMax: 4.0, conc: 5.8, rebar: 120, foot: 4.0, footRebar: 105, M: ['−220/+205', '−430/+180', '−220/+205'] }],
  // ostatni wiersz Tab. Z1-12 podaje M3 jako „+250/+240” — przepisane bez zmian
  ['ramowy', { B: 5.0, H: 3.0, G: 0.50, G2: 0.50, G3: 0.5, B2: 4.0, hnMax: 4.0, conc: 6.3, rebar: 125, foot: 4.0, footRebar: 105, M: ['−250/+240', '−480/+210', '+250/+240'] }],
];

const f1 = v => String(v.toFixed(1)).replace('.', ',');
export const CULVERTS = RAW.map(([kind, d]) => {
  const it = { kind, ...d };
  if (kind === 'dwudzielny') it.H = 2 * d.Hel;                       // dwa elementy U = podwójna wysokość światła
  it.id = `${kind}-${it.B}x${kind === 'dwudzielny' ? d.Hel : it.H}`;
  it.label = kind === 'okragly' ? `Ø ${f1(it.B)} m`
    : kind === 'dwudzielny' ? `${f1(it.B)} × ${f1(it.H)} m (2 × U ${f1(it.B)}×${f1(d.Hel)})`
    : `${f1(it.B)} × ${f1(it.H)} m`;
  // beton na 1 m długości: prefabrykat z pola przekroju (Z1-4: dwa elementy), most ramowy z karty (bez ław)
  it.perM = kind === 'ramowy' ? d.conc + d.foot : kind === 'dwudzielny' ? 2 * d.area : d.area;
  return it;
});

// Założenia (katalog ich nie podaje) — w jednym miejscu, żeby było je widać
export const CULVERT_ASSUMED = {
  embed: 0.3,       // dno przepustu poniżej dna cieku [m]
  headAbove: 0.5,   // głowica wystaje ponad wierzch przepustu [m]
  headT: 0.4,       // grubość ścianki czołowej (głowicy) [m]
  headWing: 0.75,   // głowica szersza od przepustu z każdej strony [m]
  headFoot: 0.6,    // głowica sięga poniżej spodu przepustu [m]
  slope: 1.5,       // skarpa nasypu 1:1,5
  bed: 0.3,         // podsypka pod prefabrykatami [m]
  elem: 0.99,       // długość prefabrykatu (katalog, s. 31)
};
const A = CULVERT_ASSUMED;

// Ustawienia hydrauliki (WR-M-12): Q = Q1% [m³/s] (0 = nie liczymy), H2 = woda za przepustem [m],
// H1max = dopuszczalna głębokość przed przepustem (do brzegu koryta) [m], slope = spadek dna [%],
// inlet = kształt wlotu (ζ), road = klasa drogi do najmniejszych wymiarów przewodu
export function hydroSettings(m) {
  const h = m.hydro || {};
  const n = (v, d, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  return {
    Q: n(h.Q, 0, 0, 500), H2: n(h.H2, 0, 0, 20), H1max: n(h.H1max, 0, 0, 20), slope: n(h.slope, 0.5, 0, 20),
    inlet: INLETS[h.inlet] ? h.inlet : 'portal', road: ROAD_CLASSES[h.road] ? h.road : 'LD',
  };
}
const isWater = m => (m.obstacle || {}).type === 'rzeka';

// Wymagane światło: szerokość cieku / przeszkody i wymagany prześwit (hydraulika osobno — hydro.js)
function need(m) {
  const ob = m.obstacle || { type: 'brak' };
  return { W: ob.type === 'brak' ? 0.8 : ob.width, H: ob.type === 'brak' ? 0 : ob.clearance };
}

// Położenie i wysokości dla danego elementu katalogu (g = geometry(m): niweleta, teren, szerokość korony drogi)
function place(m, g, it) {
  const ob = m.obstacle || { type: 'brak' };
  const xc = ob.type !== 'brak' ? ob.center : g.L / 2;               // przepust w osi cieku
  const ground = g.groundAt(xc);
  const invert = ground - (ob.type === 'rzeka' ? A.embed : 0);       // dno w świetle
  const frame = it.kind === 'ramowy';
  const Bz = it.B + 2 * (frame ? it.G2 : it.G);                      // szerokość zewnętrzna
  const top = invert + it.H + it.G;                                  // wierzch (płyta / ścianka górna)
  const bottom = frame ? invert - it.G3 : invert - it.G;             // spód: ława (rama) albo dolna ścianka
  const deck = g.levelAt(xc);
  const hn = deck - top;
  // długość przepustu: korona drogi + dwie skarpy 1:1,5 od korony do głowic; prefabrykaty w pełnych elementach
  const headTop = Math.min(deck, top + A.headAbove);
  let Lp = g.B + 2 * A.slope * Math.max(0, deck - headTop);
  let nElem = 0;
  if (!frame) { nElem = Math.ceil(Lp / A.elem - 1e-9); Lp = nElem * A.elem; }
  return { xc, ground, invert, Bz, Hz: top - bottom, top, bottom, deck, hn, headTop, Lp, nElem };
}

// Wybrany przepust: ręcznie (m.culvert.size) albo automatycznie — najmniej betonu na metr spośród tych,
// które mają dość światła i przenoszą naziom; m.culvert.kind zawęża wybór do jednego rodzaju.
export function pickCulvert(m, g) {
  const sel = m.culvert || {};
  const byId = CULVERTS.find(c => c.id === sel.size);
  if (byId) return byId;
  const pool = CULVERTS.filter(c => !CULVERT_KINDS[sel.kind] || c.kind === sel.kind);
  const n = need(m);
  const big = pool.filter(c => c.B >= n.W - 1e-9 && c.H >= n.H - 1e-9);
  const ok = big.filter(c => { const p = place(m, g, c); return p.hn >= 0 && p.hn <= c.hnMax; });
  // nad ciekiem: także hydraulika (prędkość, spiętrzenie, najmniejsze wymiary wg WR-M-12)
  const h = hydroSettings(m);
  const wet = isWater(m) ? ok.filter(c => hydroOk(c, place(m, g, c).Lp, h)) : ok;
  const cheapest = list => list.slice().sort((a, b) => a.perM - b.perM || a.B - b.B)[0];
  const largest = list => list.slice().sort((a, b) => b.B * b.H - a.B * a.H)[0];
  // hydraulika nie przechodzi w żadnym: największy otwór (najbliżej spełnienia; kontrole pokażą błąd)
  if (!wet.length && isWater(m) && h.Q > 0 && ok.length) return largest(ok);
  // nic nie pasuje: najmniejszy z dość dużych (kontrole pokażą naziom), a jak żaden nie jest dość duży — największy
  return cheapest(wet) || cheapest(ok) || cheapest(big) || largest(pool);
}

export function culvertShape(m, g) {
  const it = pickCulvert(m, g);
  const p = place(m, g, it);
  const k = CULVERT_KINDS[it.kind];
  const h = hydroSettings(m);
  const hy = isWater(m) && h.Q > 0 ? culvertHydraulics(it, p.Lp, h) : null;
  return { it, kind: k, ...p, hydro: h, hy, auto: !(m.culvert && CULVERTS.some(c => c.id === m.culvert.size)) };
}

// Przekrój poprzeczny przepustu (widok na wlot): obrys zewnętrzny i otwór, x względem osi, y = rzędne.
// Zwraca { outer: [[x,y]...], open: [[x,y]...] (otwór), foots: [[x0,x1,y0,y1]...] } albo dla rury { circle: {r, R, yc}, foots: [] }
export function culvertSection(s) {
  const it = s.it, b = it.B / 2, y0 = s.invert, y1 = s.invert + it.H;
  if (it.kind === 'okragly') return { circle: { r: b, R: b + it.G, yc: y0 + b }, foots: [] };
  const sh = it.kind === 'ramowy' ? it.G : it.kind === 'dwudzielny' ? 0.20 : it.G;   // skosy narożników
  const hole = [[-b + sh, y0], [b - sh, y0], [b, y0 + sh], [b, y1 - sh], [b - sh, y1], [-b + sh, y1], [-b, y1 - sh], [-b, y0 + sh]];
  if (it.kind === 'ramowy') {
    // rama bez dolnej płyty: dno otwarte (bez skosów na dole), ławy pod ścianami
    const t = it.G2, bb = b + t;
    const outer = [[-bb, y0], [-b, y0], [-b, y1 - sh], [-b + sh, y1], [b - sh, y1], [b, y1 - sh], [b, y0], [bb, y0], [bb, y1 + it.G], [-bb, y1 + it.G]];
    const fc = b + t / 2;
    const open = [[-b, y0], [b, y0], [b, y1 - sh], [b - sh, y1], [-b + sh, y1], [-b, y1 - sh]];
    return { outer, open, foots: [[-fc - it.B2 / 2, -fc + it.B2 / 2, s.bottom, y0], [fc - it.B2 / 2, fc + it.B2 / 2, s.bottom, y0]] };
  }
  const bb = b + it.G;
  return { outer: [[-bb, y0 - it.G], [bb, y0 - it.G], [bb, y1 + it.G], [-bb, y1 + it.G]], open: hole, foots: [] };
}

// Ilości przepustu (klucze jak w calc.quantities, żeby tabela kosztów działała bez zmian)
export function culvertQuantities(m, g) {
  const s = culvertShape(m, g), it = s.it;
  const q = {};
  ['plyta_m3', 'belki_m3', 'prefabr_m3', 'stal_konstr_kg', 'stal_spr_kg', 'podpory_m3', 'fund_podpor_m3', 'przyczolki_m3',
    'fund_przycz_m3', 'plyty_przejsciowe_m3', 'lozyska_szt', 'dylatacje_m', 'nawierzchnia_m2', 'bariery_m', 'balustrady_m', 'odwodnienie_szt']
    .forEach(k => { q[k] = 0; });
  const frame = it.kind === 'ramowy';
  q.przepust_prefabr_m3 = frame ? 0 : it.perM * s.Lp;
  q.przepust_korpus_m3 = frame ? it.conc * s.Lp : 0;
  q.przepust_lawy_m3 = frame ? it.foot * s.Lp : 0;
  // głowice (przyjęte): ścianka czołowa z otworem, od spodu przepustu −0,6 m do wierzchu głowicy
  const hw = s.Bz + 2 * A.headWing, hh = s.headTop - (s.bottom - A.headFoot);
  const opening = it.kind === 'okragly' ? Math.PI * it.B * it.B / 4 : it.B * it.H;
  q.glowice_m3 = 2 * Math.max(0, hw * hh - opening) * A.headT;
  q.podsypka_m3 = frame ? 0 : A.bed * (s.Bz + 1.0) * s.Lp;
  q.beton_m3 = q.przepust_korpus_m3 + q.przepust_lawy_m3 + q.glowice_m3;          // beton monolityczny
  q.stal_zbr_kg = (frame ? q.przepust_korpus_m3 * it.rebar + q.przepust_lawy_m3 * it.footRebar : q.przepust_prefabr_m3 * it.rebar)
    + q.glowice_m3 * 100;                                                            // głowice: 100 kg/m³ jak przyczółki (przyjęte)
  // izolacja: obwód zewnętrzny (rama bez spodu) × długość
  const per = it.kind === 'okragly' ? Math.PI * (it.B + 2 * it.G) : frame ? s.Bz + 2 * (it.H + it.G) : 2 * (s.Bz + s.Hz);
  q.izolacja_m2 = per * s.Lp;
  // wykop i zasypka strefy przepustu (przyjęte): 1 m z każdej strony, od spodu (z podsypką) do 0,5 m nad wierzch
  q.ziemne_m3 = (s.Bz + 2) * (s.Hz + (frame ? 0 : A.bed) + 0.5) * s.Lp;
  return { s, q };
}

// Części kosztu przepustu (5 części, jak dla mostu)
export function culvertBreakdown(q, P, reserve) {
  return [
    { key: 'ustroj', label: 'Przepust (prefabrykaty / rama z ławami)', value:
      q.przepust_prefabr_m3 * P('prefabr_przep') + (q.przepust_korpus_m3 + q.przepust_lawy_m3) * P('beton')
      + (q.stal_zbr_kg - q.glowice_m3 * 100) * P('stal_zbr') },
    { key: 'podpory', label: 'Głowice (ścianki czołowe)', value: q.glowice_m3 * P('beton') + q.glowice_m3 * 100 * P('stal_zbr') },
    { key: 'przyczolki', label: 'Podsypka i roboty ziemne', value: q.podsypka_m3 * P('podsypka') + q.ziemne_m3 * P('ziemne') },
    { key: 'wyposazenie', label: 'Izolacja', value: q.izolacja_m2 * P('izolacja') },
    { key: 'rezerwa', label: 'Rezerwa 15%', value: reserve },
  ];
}

// Kontrole przepustu
export function culvertChecks(m, g) {
  const s = culvertShape(m, g), it = s.it, k = s.kind;
  const out = [];
  const add = (level, text) => out.push({ level, text });
  const fmt = v => (Math.round(v * 100) / 100).toString().replace('.', ',');
  const ob = m.obstacle || { type: 'brak' };
  const n = need(m);
  const src = `karta ${k.card}, WR-M-21-1 s. ${k.page}`;
  add('ok', `${k.label} ${it.label} wg karty ${k.card} (WR-M-21-1, s. ${k.page}): klasa obciążenia I, beton C40/50${k.precast ? `, ${s.nElem} prefabrykatów po 0,99 m` : ''}.`);
  if (ob.type !== 'brak' && ob.width > 5) add('err', `Przeszkoda ${fmt(ob.width)} m jest szersza niż 5 m — katalog Z1 obejmuje przeszkody 0,8–5 m (WR-M-21-1, s. 27). Wybierz most.`);
  else if (ob.type !== 'brak' && ob.width < 0.8) add('warn', `Przeszkoda ${fmt(ob.width)} m — węższa niż 0,8 m, dolna granica katalogu Z1 (WR-M-21-1, s. 27).`);
  if (it.B < n.W - 1e-9) add('err', `Światło ${fmt(it.B)} m < szerokość przeszkody ${fmt(n.W)} m — wybierz większy przepust${s.auto ? ' albo inny rodzaj' : ''}.`);
  if (it.H < n.H - 1e-9) add('err', `Wysokość światła ${fmt(it.H)} m < wymagany prześwit ${fmt(n.H)} m${OBST_ROAD[ob.type] ? ' (skrajnia drogi)' : ''}. ${it.H < 4 ? 'Katalog Z1 kończy się na wysokości 4 m — wybierz most.' : ''}`);
  if (s.hn < 0) add('err', `Niweleta jest ${fmt(-s.hn)} m poniżej wierzchu przepustu — podnieś niweletę.`);
  else if (s.hn > it.hnMax + 1e-9) add('err', `Naziom hn = ${fmt(s.hn)} m > dopuszczalne ${fmt(it.hnMax)} m dla tego elementu (${src}). Obniż niweletę albo wybierz inny przepust.`);
  else add('ok', `Naziom hn = ${fmt(s.hn)} m ≤ ${fmt(it.hnMax)} m (${src}).`);
  add('ok', `Długość przepustu ${fmt(s.Lp)} m: korona drogi ${fmt(g.B)} m + skarpy 1:1,5 do głowic (przyjęte).`);
  if (g.skew > 0) add('warn', `Skos ${fmt(g.skew)}° — QuickMost rysuje i liczy przepust prostopadły do drogi; skośny będzie dłuższy.`);
  if (ob.type === 'rzeka') out.push(...hydroChecks(it, s.Lp, s.hydro, s.hy));
  return out;
}
const OBST_ROAD = { droga: true, droga_as: true };

// Statyka przepustu: wartości z tablic katalogu (QuickMost nie liczy przepustu MES)
export function culvertStatics(m, g) {
  const s = culvertShape(m, g), it = s.it;
  const names = it.M.length === 1 ? ['M (max/min)'] : it.M.length === 2 ? ['M1', 'M2'] : ['M1', 'M2', 'M3'];
  return { s, util: s.hn / it.hnMax, moments: it.M.map((v, i) => ({ name: names[i], value: v })), tab: s.kind.tab };
}
