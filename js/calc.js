// calc.js — "silnik" QuickMost: geometria, obciążenia, statyka, ilości, koszty, kontrole.
// Czyste funkcje bez DOM, żeby dało się je testować w Node (tests/test_calc.mjs).
import { unitCases, envelopeFor, firstFrequency } from './fe.js';
import { interp } from './geo.js';
import { culvertQuantities, culvertBreakdown, culvertChecks } from './culvert.js';
import { bridgeHydraulics, bridgeHydroChecks } from './bridgehydro.js';
import { expansionJoints, jointChecks } from './joints.js';
import { bearingSchedule, bearingChecks } from './bearings.js';
import { barrierChecks } from './barriers.js';
import { accessChecks } from './access.js';
import { siteChecks } from './otoczenie.js';
import { netChecks } from './sieci.js';

// Hydraulika mostu wg WR-M-12 (null, gdy nie rzeka albo brak Q0,5%)
export function bridgeHydro(m, g = geometry(m)) {
  if (m.type === 'przepust' || (m.obstacle || {}).type !== 'rzeka') return null;
  const piers = g.supports.slice(1, -1).map((x, i) => pierShape(m, g, i));
  return bridgeHydraulics(m, g, abutmentShape(g, -1), abutmentShape(g, 1), piers);
}

// ---------- Typy mostów ----------
// ratio = typowa smukłość L/h (rozpiętość / wysokość dźwigara), range = rozsądny zakres,
// maxSpan = orientacyjna górna granica rozpiętości dla tego typu, spacing = rozstaw dźwigarów.
// note = krótki opis typu w panelu (zakresy rozpiętości orientacyjne — praktyka projektowa, nie przepis).
export const TYPES = {
  plytowy:   { label: 'Żelbetowy płytowy (płyta pełna)', ratio: 20, range: [15, 28], maxSpan: 18, spacing: 1.0,
    note: 'Płyta żelbetowa pełna, zwykle przęsła 6–18 m. Najprostsza w wykonaniu, mała wysokość konstrukcji.' },
  ramowy:    { label: 'Rama zintegrowana (bez łożysk)', ratio: 20, range: [15, 28], maxSpan: 25, spacing: 1.0,
    note: 'Płyta połączona sztywno z przyczółkami i podporami — bez łożysk i urządzeń dylatacyjnych, mniej utrzymania. Zwykle przęsła 8–25 m, cały obiekt orientacyjnie do ok. 60 m.' },
  zelbet:    { label: 'Żelbetowy płytowo-belkowy',      ratio: 13, range: [10, 16], maxSpan: 25, spacing: 2.0,
    note: 'Płyta z żebrami betonowanymi na miejscu, zwykle przęsła 12–25 m.' },
  sprezony:  { label: 'Belki strunobetonowe (prefabrykat)', ratio: 20, range: [16, 25], maxSpan: 40, spacing: 1.0,
    note: 'Prefabrykowane belki strunobetonowe z płytą betonowaną na miejscu, zwykle przęsła 15–40 m. Szybki montaż bez rusztowań.' },
  skrzynkowy: { label: 'Skrzynkowy sprężony', ratio: 20, range: [16, 26], maxSpan: 90, spacing: 99,
    note: 'Dźwigar skrzynkowy sprężony kablami, betonowany na miejscu (rusztowanie, nasuwanie albo metoda nawisowa). Zwykle przęsła 40–90 m przy stałej wysokości; sztywny na skręcanie.' },
  zespolony: { label: 'Stalowo-betonowy zespolony',     ratio: 22, range: [18, 28], maxSpan: 80, spacing: 3.0,
    note: 'Stalowe dźwigary zespolone z płytą betonową, zwykle przęsła 30–80 m. Lekki ustrój, montaż dźwigami albo nasuwaniem.' },
  kladka:    { label: 'Kładka pieszo-rowerowa (stal)',  ratio: 25, range: [18, 32], maxSpan: 50, spacing: 99,
    note: 'Stalowa kładka dla pieszych i rowerzystów; decydują drgania i komfort użytkowania.' },
  // przepust / mały most z katalogu WR-M-21-1 Z1 (js/culvert.js) — liczby ratio/spacing tylko po to, żeby geometria się liczyła
  przepust:  { label: 'Przepust / mały most (WR-M Z1)', ratio: 20, range: [1, 99], maxSpan: 5, spacing: 2.0,
    note: 'Prefabrykowany przepust albo mały most ramowy dobrany z kart katalogu WR-M-21-1 (Z1).' },
};
// Dźwigar skrzynkowy (do koncepcji, wartości przyjęte): środniki 0,45 m, płyta dolna 0,25 m (nad podporami
// pogrubiona do 0,60 m — typowo na ~15% długości przęsła), kable 19 splotów 0,6" (19T15)
export const BOX = { tw: 0.45, tb: 0.25, tbSup: 0.60, cableAp: 19 * 140e-6, cablesPerWeb: 8, psKgPerM3: 40 };
// Wymiary skrzynki: s = szerokość płyty górnej na skrzynkę, bb = szerokość płyty dolnej, bt = rozstaw środników u góry
// (środniki lekko pochylone), hw = wysokość środnika. Wspornik płyty = (s − bt) / 2.
export function boxDims(g) {
  const s = g.B / g.n, hw = Math.max(0.3, g.h - g.slab - BOX.tb);
  const bb = Math.max(2.5, Math.min(0.5 * s, s - 3));
  const bt = Math.max(bb, Math.min(s - 1.0, bb + 0.5 * (g.h - g.slab)));
  return { s, bb, bt, tw: BOX.tw, tb: BOX.tb, hw };
}

export const OBSTACLES = {
  // Skrajnia jezdni: § 80 ust. 1 rozporządzenia MI z 24.06.2022 (Dz.U. 2022 poz. 1518, zm. Dz.U. 2025 poz. 1352)
  // — 5,00 m dla dróg klasy A i S, 4,50 m dla GP, G, Z, L, D. Sprawdzone w tekście aktu 2026-12-18.
  brak:     { label: 'Brak (teren)', clearance: 0 },
  droga_as: { label: 'Autostrada / ekspresowa (klasa A, S)', clearance: 5.0, road: true },
  droga:    { label: 'Droga klasy GP, G, Z, L, D', clearance: 4.5, road: true },
  rzeka:    { label: 'Rzeka / potok', clearance: 1.0 },
};

// Ceny jednostkowe netto — ZAŁOŻENIA ORIENTACYJNE (nie oferty rynkowe). Użytkownik je nadpisuje.
export const DEFAULT_PRICES = {
  // ceny "z robocizną": beton z deskowaniem i układaniem, stal z montażem i antykorozją
  // ref = cena porównawcza ze źródła (sprawdzone 2026-12-18). Aktualnych (2024–26), darmowych cen
  // jednostkowych robót mostowych nie znaleziono — dane bieżące są w płatnych katalogach (Sekocenbud, Orgbud).
  // S10 = Sekocenbud, ceny 2010 (Inżynier Budownictwa, 25.03.2010); KIO25 = ceny materiałów z przetargu GDDKiA 2025 (wyrok KIO 909/26).
  beton:       { label: 'Beton konstrukcyjny',    unit: 'm³', price: 1900, ref: 'S10: 920–1130 zł/m³ w obiekcie; KIO25: sam beton C30/37 366 zł/m³' },
  stal_zbr:    { label: 'Stal zbrojeniowa',       unit: 'kg', price: 7.5, ref: 'S10: 3,76 zł/kg z montażem; KIO25: sama stal 2,8–3,5 zł/kg' },
  stal_konstr: { label: 'Stal konstrukcyjna',     unit: 'kg', price: 19, ref: 'S10: 13,3 zł/kg z montażem; KIO25: sama stal S355 5 zł/kg' },
  prefabr:     { label: 'Belki prefabrykowane',   unit: 'm³', price: 4200, ref: 'S10: 2290 zł/m³ (belki T z nadbetonem)' },
  stal_spr:    { label: 'Stal sprężająca',                  unit: 'kg', price: 22, ref: 'brak źródła' },
  skrzynka_tech: { label: 'Technologia skrzynki (rusztowania, nasuwanie albo nawisy)', unit: 'm²', price: 2200, ref: 'brak źródła — przyjęte; zależy od metody budowy i wysokości nad terenem' },
  lozyska:     { label: 'Łożyska',                          unit: 'szt', price: 7000, ref: 'S10: 1200–4550 zł/szt elastomerowe; garnkowe są znacznie droższe' },
  dylatacje:   { label: 'Urządzenia dylatacyjne',           unit: 'm',  price: 6500, ref: 'S10: 3280 zł/m (modułowe)' },
  izolacja:    { label: 'Izolacja pomostu',                 unit: 'm²', price: 130, ref: 'S10: 46–66 zł/m²' },
  nawierzchnia:{ label: 'Nawierzchnia (asfalt / żywica)',   unit: 'm²', price: 160, ref: 'S10: 76–177 zł/m²' },
  bariery:     { label: 'Bariery ochronne',                 unit: 'm',  price: 480, ref: 'bariery drogowe 2026: 180–800 zł/m (źródło handlowe, nie mostowe)' },
  balustrady:  { label: 'Balustrady',                       unit: 'm',  price: 650, ref: 'S10: 316–727 zł/m' },
  odwodnienie: { label: 'Wpusty z odprowadzeniem wody',     unit: 'szt', price: 2600, ref: 'S10: sam wpust 164–695 zł/szt (tu z rurami)' },
  ziemne:      { label: 'Roboty ziemne',          unit: 'm³', price: 60, ref: 'S10: 30–41 zł/m³' },
  pale:        { label: 'Pale wiercone Ø1,2 m (z betonem i zbrojeniem)', unit: 'm', price: 1500, ref: 'brak źródła — przyjęte; wpisz cenę z oferty' },
  // tylko przepusty (js/culvert.js)
  prefabr_przep: { label: 'Prefabrykaty przepustu (z dostawą i montażem)', unit: 'm³', price: 2600, ref: 'brak źródła — przyjęte: beton 1900 zł/m³ + prefabrykacja i montaż' },
  podsypka:    { label: 'Podsypka pod przepustem (kruszywo)', unit: 'm³', price: 250, ref: 'brak źródła — przyjęte' },
};

// Wskaźniki zbrojenia (kg stali na m³ betonu) — typowe wartości projektowe, orientacyjne.
const REBAR = { plyta: 180, belki: 200, podpory: 120, przyczolki: 100, fundamenty: 80 };

export const CAP_W = 0.5;      // szerokość gzymsu/kapy przy krawędzi (m)
export const SURFACING = 0.10; // nawierzchnia + izolacja nad płytą (m)

export function defaultModel() {
  return {
    name: 'Mój most',
    type: 'sprezony',
    spans: [24, 30, 24],
    deckLevel: 8.0,      // niweleta (góra nawierzchni) nad terenem na lewym przyczółku, m
    grade: 0,            // spadek podłużny niwelety, % (+ = rośnie w prawo)
    settlement: 10,      // osiadanie podpory do obliczeń statycznych, mm
    skew: 0,             // kąt skosu podpór względem prostopadłej do osi mostu, ° (0 = most prosty)
    water: { mode: 'nmt', manual: 0 },   // poziom wody pod mostem (używany przy terenie z Geoportalu)
    lanes: 2,
    laneWidth: 3.5,
    shoulder: 0.5,       // opaska przy krawężniku, m
    sidewalkL: 2.0,
    sidewalkR: 2.0,
    slabThk: 0.22,
    girderCount: 0,      // 0 = automatycznie
    girderH: 0,          // 0 = automatycznie
    pierForm: 'sciana',  // podpory pośrednie: 'sciana' (filar) albo 'slupy' (słupy z oczepem)
    culvert: { kind: 'auto', size: 'auto' },   // tylko typ „przepust”: rodzaj i wymiar z kart Z1 (auto = dobór)
    hydro: { Q: 0, H2: 0, H1max: 0, slope: 0.5, inlet: 'portal', road: 'LD' },   // hydraulika przepustu (WR-M-12, js/hydro.js)
    bhydro: { Q: 0, hm: 0, hw: 0, soil: 'piasek_sr', river: 'nizinna', wings: 'rownolegle', ice: false },   // hydraulika mostu (WR-M-12, js/bridgehydro.js)
    found: { soil: 'katalog', pileL: 15 },   // posadowienie: 'katalog' = ławy jak w WR-M (piasek średni), 'slaby' = pale
    joints: { fixed: 'auto' },   // punkt stały (łożyska nieprzesuwne) do doboru dylatacji, js/joints.js
    obstacle: { type: 'droga_as', center: 39, width: 14, clearance: 5.0 },
    paint: 'morski',     // kolor stali i balustrad (js/paint.js) — tylko wygląd
    prices: {},          // nadpisania cen: { beton: 2100, ... }
  };
}

export const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

// ---------- Geometria ----------
export function geometry(m) {
  const t = TYPES[m.type] || TYPES.zelbet;
  const isFoot = m.type === 'kladka';
  const spans = m.spans.map(Number).filter(s => s > 0);
  const L = spans.reduce((a, b) => a + b, 0);
  const maxSpan = Math.max(...spans);
  const carriageway = isFoot ? 0 : m.lanes * m.laneWidth + (m.lanes > 0 ? 2 * m.shoulder : 0);
  const walk = m.sidewalkL + m.sidewalkR;
  const B = 2 * CAP_W + carriageway + walk;
  // Skos: kąt między osią podpór a prostopadłą do osi mostu (0° = most prosty)
  const skew = Math.min(45, Math.max(0, Number(m.skew) || 0));
  const Bs = B / Math.cos(skew * Math.PI / 180);        // długość linii podpory (ukośnej)
  const isFrame = m.type === 'ramowy';                  // rama zintegrowana: płyta sztywno połączona z podporami
  const isSlab = m.type === 'plytowy' || isFrame;
  const isBox = m.type === 'skrzynkowy';
  const autoH = Math.max(isSlab ? 0.4 : isBox ? 1.6 : 0.6, Math.ceil((maxSpan / t.ratio) * 20) / 20);
  const h = m.girderH > 0 ? m.girderH : autoH; // całkowita wysokość konstrukcji nośnej (z płytą)
  // most płytowy: zamiast dźwigarów liczymy pasma płyty o szerokości 1 m; skrzynkowy: 1 skrzynka do ~18 m szerokości
  const autoN = isFoot ? 2 : isSlab ? Math.max(2, Math.round(B - 2 * CAP_W)) : isBox ? (B <= 18 ? 1 : 2) : Math.max(2, Math.round(B / t.spacing));
  const n = m.girderCount > 0 && !isSlab ? m.girderCount : autoN;
  const slab = isSlab ? h : isFoot ? Math.min(m.slabThk, 0.18) : m.slabThk;
  const depth = h + SURFACING;                    // od niwelety do spodu dźwigara
  // położenia podpór (x od lewego przyczółka)
  const supports = [0];
  spans.forEach(s => supports.push(supports[supports.length - 1] + s));
  // Niweleta: deckLevel = wysokość na lewym przyczółku, grade = spadek podłużny w % (+ = w górę w prawo)
  const grade = Number(m.grade) || 0;
  const levelAt = x => m.deckLevel + (grade / 100) * x;
  // Teren: płaski (0) albo profil z Geoportalu [[x, dh], ...] względem terenu na lewym przyczółku
  const terrain = Array.isArray(m.terrain) && m.terrain.length > 1 ? m.terrain : null;
  const groundAt = x => (terrain ? interp(terrain, x) : 0);
  const bottomAt = x => levelAt(x) - depth;                  // spód konstrukcji (względem terenu przy lewym przyczółku)
  const undersideAt = x => bottomAt(x) - groundAt(x);        // prześwit nad terenem w punkcie x
  const pierHeights = supports.slice(1, -1).map(undersideAt);
  // prześwit liczony nad przeszkodą (najniższy punkt nad nią), a bez przeszkody — najniższy na moście
  const ob = m.obstacle || { type: 'brak' };
  let cx0 = 0, cx1 = L;
  if (ob.type && ob.type !== 'brak') {
    cx0 = Math.min(L, Math.max(0, ob.center - ob.width / 2));
    cx1 = Math.min(L, Math.max(0, ob.center + ob.width / 2));
  }
  // Poziom wody (względem poziomu 0 = teren przy lewym przyczółku) — tylko dla rzeki z terenem z Geoportalu
  const water = waterLevel(m, groundAt, cx0, cx1, L);
  const waterRel = water ? water.rel : null;
  // nad rzeką prześwit mierzymy od wyższego z: terenu albo lustra wody wybranego scenariusza
  // (woda liczy się tylko w swoim zasięgu: między wałami / w granicach zalewu z mapy)
  const wetAt = x => water && x >= water.from && x <= water.to;
  const clearAt = x => bottomAt(x) - (ob.type === 'rzeka' && wetAt(x) ? Math.max(groundAt(x), waterRel) : groundAt(x));
  // z terenem z Geoportalu najniższy prześwit może być w środku przeszkody — szukamy go co 0,5 m
  let underside = Infinity, clrX = cx0;
  const nS = Math.max(1, Math.ceil((cx1 - cx0) / 0.5));
  for (let i = 0; i <= nS; i++) {
    const x = cx0 + (cx1 - cx0) * i / nS, u = clearAt(x);
    if (u < underside) { underside = u; clrX = x; }
  }
  const minUnderside = Math.min(undersideAt(0), undersideAt(L));
  const onPiles = !!(m.found && m.found.soil === 'slaby');   // posadowienie na palach (grunt słaby)
  return { onPiles, t, isFoot, isSlab, isFrame, isBox, spans, L, maxSpan, carriageway, walk, B, Bs, skew, h, autoH, n, autoN, slab, depth, underside, minUnderside,
    supports, grade, levelAt, groundAt, bottomAt, undersideAt, terrain, pierHeights, clrX, water, waterRel };
}

// Poziom wody pod mostem. Zwraca { rel (względem poziomu 0), abs (m n.p.m.), label } albo null.
export const WATER_MODES = {
  nmt: 'średni — lustro wody z NMT (dzień nalotu)',
  q10: 'Q10% — raz na 10 lat (mapa zagrożenia powodziowego)',
  q1: 'Q1% — raz na 100 lat (mapa zagrożenia powodziowego)',
  q02: 'Q0,2% — raz na 500 lat (mapa zagrożenia powodziowego)',
  manual: 'własna rzędna [m n.p.m.]',
};
// from/to = zasięg wody wzdłuż osi mostu (x): średni — koryto (przeszkoda), Q% — granice zalewu z mapy Wód Polskich
// (tereny za wałami, choć niżej, nie są zalewane), własny — cały odcinek.
function waterLevel(m, groundAt, cx0, cx1, L) {
  const ob = m.obstacle || {};
  if (ob.type !== 'rzeka' || !m.site || !Array.isArray(m.terrain)) return null;
  const h0 = m.site.h0 || 0, w = m.water || { mode: 'nmt' };
  let minG = Infinity;
  for (let x = cx0; x <= cx1; x += 0.5) minG = Math.min(minG, groundAt(x));
  if (!Number.isFinite(minG)) return null;
  const nmt = { rel: minG + 0.05, abs: h0 + minG + 0.05, mode: 'nmt', label: 'średni (NMT)', from: cx0, to: cx1 };
  if (w.mode === 'manual' && Number.isFinite(w.manual) && w.manual > 0) return { rel: w.manual - h0, abs: w.manual, mode: 'manual', label: 'własny', from: -Infinity, to: Infinity };
  const lv = m.site.flood && m.site.flood.levels && m.site.flood.levels[w.mode];
  if (lv && Number.isFinite(lv.level)) {
    const name = { q10: 'Q10%', q1: 'Q1%', q02: 'Q0,2%' }[w.mode];
    return { rel: Math.max(lv.level - h0, nmt.rel), abs: Math.max(lv.level, nmt.abs), mode: w.mode, label: name, info: lv,
      from: lv.beyondStart ? -Infinity : Math.min(lv.from, cx0), to: lv.beyondEnd ? Infinity : Math.max(lv.to, cx1) };
  }
  return nmt;
}

// Wymiary spawanego dwuteownika (blachownicy) rosną z wysokością dźwigara h — typowe proporcje:
// pas ~h/4 szeroki i ~h/60 gruby, środnik ~h/150 (min. 12 mm). Daje ok. 250–350 kg stali na m² pomostu.
export function steelDims(h, slab) {
  const tw = Math.max(0.012, h / 150);
  const bf = Math.max(0.30, h / 4);
  const tf = Math.max(0.020, h / 60);
  const hw = Math.max(0.2, h - slab - 2 * tf);
  return { tw, bf, tf, hw };
}

// Masa stalowego dźwigara na 1 m (kg/m).
export function steelGirderKgPerM(h, slab) {
  const { tw, bf, tf, hw } = steelDims(h, slab);
  return 7850 * (tw * hw + 2 * bf * tf) * 1.10; // +10% stężenia, żebra
}

// ---------- Podpory wg katalogu WR-M-21-1 i wytycznych WR-M-11 (jeden opis dla rysunku, 3D, DXF i ilości) ----------
// Liczby z kart „Katalogu typowych drogowych obiektów mostowych i przepustów” (WR-M-21-1), odczytane z rysunków kart
// w projekcie kreator-mostow (zrodla/WR-M-21-1.pdf): Z8-PH9 s. 198 (przyczółek masywny typ 1), Z8-PK s. 203
// (przyczółek kładki), Z8-SM s. 204 (skrzydło podwieszone), Z9-FP1 s. 210, Z9-FS1 s. 213, Z9-FS3 s. 215, Z9-FSK s. 216
// (filary). Reguły otoczenia z WR-M-11 v02: stożki 1:1,5 (6.3 (8)), skrzydło ≤ 5,0 m (6.3 (5)), płyta przejściowa (6.6).
// Karty są dla wysokości ~7–9 m i gruntu „piasek średni ID = 0,5” — przekrój karty (grubości, odsadzki) przenosimy
// na wysokość wynikającą z terenu, więc fundamenty są orientacyjne.
export const WRM = {
  // odległości w metrach od osi łożysk: ujemne w stronę przęsła, dodatnie w stronę nasypu
  road: { card: 'Z8-PH9', front: 0.55, back: 0.55, cios: 0.35, wallA: 0.50, wallB: 0.80, deckEnd: 0.45,
    bracket: 1.10, bracketTop: 0.68, bracketH: 1.15, bracketSlope: 0.55, footFront: 1.50, footBack: 4.00, footH: 1.10 },
  // kładka (Z8-PK): korpus 1,00 m, ścianka 0,30 m, ława 5,00 × 1,00 m; cios 0,25 m przyjęty (karta go nie podaje)
  foot: { card: 'Z8-PK', front: 0.50, back: 0.50, cios: 0.25, wallA: 0.20, wallB: 0.50, deckEnd: 0.15,
    bracket: 0, footFront: 1.70, footBack: 3.30, footH: 1.00 },
  groundOverFoot: 1.0,     // karty Z8: teren 1,0 m nad wierzchem ławy przyczółka
  groundOverPierFoot: 0.8, // karta Z9-FP1: teren 0,8 m nad wierzchem ławy filara
  wingT: 0.5, wingEndH: 1.0, wingMax: 5.0, wingCover: 1.2,  // Z8-SM skrzydło podwieszone gr. 0,5 m; WR-M-11 6.3 (5), (7)
  slope: 1.5,              // stożek nasypu 1:1,5 (WR-M-11 6.3 (8))
  shelfGap: 0.5,           // tworząca stożka ≥ 0,5 m od ławy podłożyskowej (WR-M-11 6.3 (7))
  pp: { thk: 0.30, min: 4.0, k: 0.6, fall: 0.10, piles: 6.0 },   // płyta przejściowa (WR-M-11 6.6): Lpp ≥ 0,6·Hpp i ≥ 4,0 m; na palach ≥ 6,0 m
};

// Położenia łożysk w poprzek mostu (z): pod każdym dźwigarem; most płytowy — co ok. 3 m
export function bearingZs(g) {
  if (g.isBox) {   // skrzynka: łożysko pod każdym środnikiem (na dole, w rozstawie płyty dolnej)
    const b = boxDims(g), out = [];
    for (let i = 0; i < g.n; i++) { const zc = -g.B / 2 + b.s * (i + 0.5); out.push(zc - b.bb / 2 + b.tw / 2, zc + b.bb / 2 - b.tw / 2); }
    return out;
  }
  const usable = g.B - 2 * CAP_W;
  const n = g.isSlab ? Math.max(2, Math.ceil(g.B / 3)) : g.n;
  return Array.from({ length: n }, (_, i) => -usable / 2 + usable * (i + 0.5) / n);
}

// Pole wielokąta (wzór Gaussa) — do objętości betonu z obrysów
export function polyArea(pts) {
  let a = 0;
  pts.forEach(([x1, y1], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; });
  return Math.abs(a) / 2;
}

// Przyczółek na końcu x = 0 (s = −1) albo x = L (s = +1), x wzdłuż osi mostu. Przekrój jak na karcie Z8-PH9
// (kładka: Z8-PK): korpus z ławą podłożyskową, ścianka zaplecza, wspornik pod płytę przejściową, ława fundamentowa;
// z boków skrzydła podwieszone (Z8-SM), przed korpusem stożek nasypu 1:1,5.
export function abutmentShape(g, s) {
  const k = g.isFoot ? WRM.foot : WRM.road;
  const xe = s < 0 ? 0 : g.L;
  const at = d => xe + s * d;                       // punkt d metrów od osi łożysk w stronę nasypu
  const lev = g.levelAt(xe), seat = g.bottomAt(xe);
  const deckTop = lev - SURFACING;                  // wierzch płyty = góra ścianki zaplecza
  const shelf = seat - k.cios;                      // ława podłożyskowa (pod łożyskami i ciosami)
  const footA = at(-k.footFront), footB = at(k.footBack);
  // ława fundamentowa: wierzch 1,0 m pod najniższym terenem nad nią (jak na kartach Z8)
  let low = Infinity;
  for (let i = 0; i <= 10; i++) low = Math.min(low, g.groundAt(footA + (footB - footA) * i / 10));
  const base = Math.min(low - WRM.groundOverFoot, shelf - 0.5);
  // przekrój korpusu (d, y) — od lica przez ławę podłożyskową, ściankę zaplecza i wspornik do tyłu korpusu
  const yc = y => Math.max(base, y);
  const sec = [[-k.front, base], [-k.front, shelf], [k.wallA, shelf], [k.wallA, deckTop], [k.wallB, deckTop]];
  let ppTop = null;
  if (k.bracket) {
    const bT = deckTop - k.bracketTop, bB = bT - k.bracketH;
    sec.push([k.wallB, yc(bT)], [k.bracket, yc(bT)], [k.bracket, yc(bB)], [k.back, yc(bB - k.bracketSlope)]);
    ppTop = bT;
  }
  sec.push([k.back, base]);
  const outline = sec.map(([d, y]) => [at(d), y]);
  // płyta przejściowa (most drogowy): na wsporniku, Lpp ≥ 0,6·Hpp i ≥ 4,0 m (fundament bezpośredni),
  // spadek 10% względem niwelety w stronę nasypu. Hpp — od terenu przed przyczółkiem do niwelety.
  let pp = null;
  if (ppTop != null) {
    const Hpp = Math.max(0, lev - g.groundAt(at(-k.front)));
    // na palach WR-M-11 6.6 wymaga Lpp ≥ 6,0 m (bez warunku 0,6·Hpp)
    const Lpp = g.onPiles ? WRM.pp.piles : Math.ceil(Math.max(WRM.pp.min, WRM.pp.k * Hpp) * 10 - 1e-9) / 10;
    const dy = d => (s * (g.grade / 100) - WRM.pp.fall) * d;   // zmiana wysokości spodu płyty na odległości d
    const x0 = at(k.wallB), x1 = at(k.wallB + Lpp);
    pp = { Hpp, Lpp, thk: WRM.pp.thk, x0, x1,
      outline: [[x0, ppTop], [x1, ppTop + dy(Lpp)], [x1, ppTop + dy(Lpp) + WRM.pp.thk], [x0, ppTop + WRM.pp.thk]] };
  }
  // stożek nasypu: wierzchołek (koniec korony nasypu przy skrzydle) tak daleko za osią łożysk, żeby tworząca 1:1,5
  // przechodziła ≥ 0,5 m pod ławą podłożyskową; skrzydło sięga 1,2 m za wierzchołek (obsypanie ≥ 1,0 m)
  const dc = Math.max(k.wallB + 0.5, WRM.slope * (deckTop - (shelf - WRM.shelfGap)) - k.front);
  const xc = at(dc);
  const wingLen = dc - k.wallA + WRM.wingCover;
  const xWallA = at(k.wallA), xWingEnd = at(k.wallA + wingLen);
  const wTop = x => g.levelAt(x) + 0.10;            // góra skrzydła w linii kapy
  const xFlat = at(k.wallA + wingLen - WRM.wingEndH);
  const wing = [[xWallA, wTop(xWallA)], [xWingEnd, wTop(xWingEnd)], [xWingEnd, wTop(xWingEnd) - WRM.wingEndH],
    [xFlat, wTop(xFlat) - WRM.wingEndH],
    [xWallA, Math.max(base, wTop(xFlat) - WRM.wingEndH - (wingLen - WRM.wingEndH))]];   // spód 1:1 (karta Z8-SM)
  // podnóże stożka przed przyczółkiem (w stronę przęsła): tworząca 1:1,5 od wierzchołka do terenu
  const coneAt = x => deckTop - Math.abs(x - xc) / WRM.slope;
  let xToe = xc;
  for (let d = 0; d < 200; d += 0.1) {
    const x = xc - s * d;
    xToe = x;
    if (coneAt(x) <= g.groundAt(x)) break;
  }
  return { s, xe, k, card: k.card, lev, seat, shelf, deckTop, base, hAb: Math.max(0.3, lev - base),
    xFront: at(-k.front), xBack: at(k.back), xWallA, xWallB: at(k.wallB), deckEnd: k.deckEnd, xDeckEnd: at(k.deckEnd),
    outline, pp, footA, footB, footTop: base, footH: k.footH,
    wing, wingLen, xWingEnd, wingT: WRM.wingT, xc, coneAt, xToe };
}

// Podpora pośrednia wg kart Z9: 'sciana' = filar pełnościenny P1 (Z9-FP1: gr. 1,00 m, końce zaostrzone pod kątem 90°,
// szerokość = rozstaw skrajnych łożysk + 1,70 m), 'slupy' = filar słupowy: 2 słupy Ø1,3 (Z9-FS3) albo 3 słupy Ø1,2
// (Z9-FS1) wprost pod łożyskami; przy większej liczbie dźwigarów słupy dostają oczep (wymiary oczepu przyjęte —
// katalog go nie ma). Kładka: jeden słup Ø1,0 z głowicą 2,40 × 1,20 m (Z9-FSK).
export const PIER_FORMS = { sciana: 'ściana (filar)', slupy: 'słupy' };
export function pierShape(m, g, i) {
  const x = g.supports[i + 1];
  const cios = (g.isFoot ? WRM.foot : WRM.road).cios;
  const top = g.bottomAt(x) - cios;                  // wierzch podpory (pod ciosami łożysk)
  const footTop = g.groundAt(x) - WRM.groundOverPierFoot;
  const bz = bearingZs(g);
  const spread = bz.length > 1 ? bz[bz.length - 1] - bz[0] : 0;   // rozstaw skrajnych łożysk
  const Bp = Math.min(g.B, spread + 1.70);
  const base = { x, top, footTop, cios, bz };
  if (m.pierForm === 'slupy') {
    if (g.isFoot) {
      return { ...base, form: 'slupy', card: 'Z9-FSK', d: 1.0, n: 1, zs: [0], t: 1.0,
        head: { w: 2.4, l: 1.2, h: 0.95, flare: 0.70 }, capH: 0.95, capW: 1.2, capL: 2.4,
        foot: { L: 3.5, b: 3.0, h: 1.0 } };
    }
    const direct = bz.length <= 3;                 // 2–3 łożyska: słupy wprost pod łożyskami, bez oczepu
    const nc = direct ? bz.length : spread <= 7.0 ? 2 : Math.max(3, Math.ceil(spread / 5) + 1);
    const d = nc === 2 ? 1.3 : 1.2;
    const zs = direct ? bz.slice() : Array.from({ length: nc }, (_, k) => -spread / 2 + spread * k / (nc - 1));
    const capH = direct ? 0 : 1.2;
    return { ...base, form: 'slupy', card: nc === 2 ? 'Z9-FS3' : 'Z9-FS1', cap: !direct, d, n: nc, zs, t: d,
      capH, capW: d + 0.6, capL: Bp,
      foot: { L: spread + (nc === 2 ? 4.3 : 3.1), b: 4.0, h: nc === 2 ? 1.2 : 1.1 } };
  }
  const t = 1.0;
  return { ...base, form: 'sciana', card: 'Z9-FP1', t, w: Math.max(Bp, 2 * t), nose: t / 2, n: 1, zs: [0],
    capH: 0, capW: t, capL: Bp, foot: { L: Bp + 1.5, b: 4.0, h: 1.0 } };
}

// Obrys filara-ściany w planie (x wzdłuż mostu, z w poprzek): prostokąt z zaostrzonymi końcami (90°)
export function pierWallPlan(p) {
  const h = p.t / 2, zw = p.w / 2 - p.nose;
  return [[p.x - h, -zw], [p.x, -p.w / 2], [p.x + h, -zw], [p.x + h, zw], [p.x, p.w / 2], [p.x - h, zw]];
}

// ---------- Ilości ----------
// Odwodnienie pomostu wg WR-M-71 p. 10.2.2 (tekst sprawdzony 2026-12-21 w ~/kreator-mostow/zrodla/WR-M-71.txt):
//  (7) rozstaw wpustów wzdłuż jezdni maks. 15 m albo 25 m zależnie od spadku podłużnego ścieku. W wytycznych OBA
//      warunki zapisano „większym niż 2,0%” (literówka) — przyjęto 15 m przy spadku ≤ 2,0% (wolniejszy spływ)
//      i 25 m przy spadku > 2,0%;
//  (8) przy pochyleniu niwelety > 5% — po dwa wpusty przed urządzeniem dylatacyjnym od strony napływu wody
//      (pochylenie dojazdów nieznane, przyjmujemy pochylenie niwelety na moście).
// Wpusty po obu stronach jezdni (przy obu krawężnikach).
export function deckDrainage(g) {
  const slope = Math.abs(g.grade || 0);
  const s = slope > 2.0 ? 25 : 15;
  const perSide = Math.max(1, Math.ceil(g.L / s));
  const extra = slope > 5 ? 2 : 0;
  return { slope, s, perSide, extra, n: 2 * (perSide + extra) };
}

export function quantities(m) {
  const g = geometry(m);
  if (m.type === 'przepust') { const { s, q } = culvertQuantities(m, g); return { g, q, culvert: s }; }
  const q = {};
  const nPiers = g.spans.length - 1;
  const steelTypes = m.type === 'zespolony' || m.type === 'kladka';

  // Płyta pomostu
  q.plyta_m3 = g.slab * g.B * g.L;

  // Dźwigary
  q.belki_m3 = 0; q.prefabr_m3 = 0; q.stal_konstr_kg = 0; q.stal_spr_kg = 0;
  if (m.type === 'zelbet') q.belki_m3 = g.n * 0.5 * (g.h - g.slab) * g.L;
  if (m.type === 'sprezony') {
    q.prefabr_m3 = g.n * (0.35 * (g.h - g.slab) + 0.08) * g.L;
    q.stal_spr_kg = q.prefabr_m3 * 35;
  }
  if (g.isBox) {
    // środniki + płyta dolna, +8% na poprzecznice i pogrubienia nad podporami; kable ~40 kg/m³ ustroju (przyjęte)
    const b = boxDims(g);
    q.belki_m3 = g.n * (2 * b.tw * b.hw * 1.02 + b.bb * b.tb) * g.L * 1.08;
    q.stal_spr_kg = (q.plyta_m3 + q.belki_m3) * BOX.psKgPerM3;
  }
  // skrzynka betonowana na miejscu: rusztowania / deskowanie przesuwne / nasuwanie — koszt na m² pomostu
  q.skrzynka_tech_m2 = g.isBox ? g.B * g.L : 0;
  if (steelTypes) q.stal_konstr_kg = g.n * steelGirderKgPerM(g.h, g.slab) * g.L;

  // Podpory pośrednie wg kart Z9: ściana albo słupy (+ oczep, głowica) + ława fundamentowa
  // każda podpora ma swoją wysokość (przy spadku podłużnym są różne)
  // przy moście skośnym podpory i przyczółki leżą ukośnie — są dłuższe o 1/cos(skos)
  const cosS = g.B / g.Bs;
  q.podpory_m3 = 0; q.fund_podpor_m3 = 0;
  const supVol = new Array(g.spans.length + 1).fill(0);           // beton każdej podpory (do reakcji przy palach)
  g.supports.slice(1, -1).forEach((x, i) => {
    const p = pierShape(m, g, i);
    const hh = Math.max(0.5, p.top - p.capH - p.footTop);          // wysokość trzonu (ściany / słupów)
    const body = p.form === 'slupy' ? p.n * Math.PI * p.d * p.d / 4 * hh
      : ((p.w - p.t) * p.t + p.t * p.t / 2) / cosS * hh;           // ściana z zaostrzonymi końcami
    const cap = p.head ? 0.75 * p.head.h * p.head.w * p.head.l : p.capH * p.capW * p.capL / cosS;
    q.podpory_m3 += body + cap;
    q.fund_podpor_m3 += p.foot.L / cosS * p.foot.b * p.foot.h;
    supVol[i + 1] = body + cap + p.foot.L / cosS * p.foot.b * p.foot.h;
  });

  // Przyczółki wg Z8: korpus z obrysu przekroju × szerokość, 2 skrzydła podwieszone, ława, płyty przejściowe
  q.przyczolki_m3 = 0; q.fund_przycz_m3 = 0; q.plyty_przejsciowe_m3 = 0;
  [-1, 1].forEach(s => {
    const a = abutmentShape(g, s);
    const body = polyArea(a.outline) * g.Bs + 2 * a.wingT * polyArea(a.wing);
    const foot = a.footH * Math.abs(a.footB - a.footA) * (g.Bs + 1.7);   // ława dłuższa o 1,7 m (Z8-PH9)
    q.przyczolki_m3 += body;
    q.fund_przycz_m3 += foot;
    if (a.pp) q.plyty_przejsciowe_m3 += a.pp.thk * a.pp.Lpp * g.Bs;
    supVol[s < 0 ? 0 : g.spans.length] = body + foot;
  });

  // Pale (grunt słaby): liczba z reakcji każdej podpory — szacunek do koncepcji (PILE)
  const piles = g.onPiles ? pileLayout(m, g, q, supVol) : null;
  q.pale_podpory_m = piles ? piles.list.filter(p => !p.abut).reduce((a, p) => a + p.n * piles.L, 0) : 0;
  q.pale_przycz_m = piles ? piles.list.filter(p => p.abut).reduce((a, p) => a + p.n * piles.L, 0) : 0;
  q.pale_m = q.pale_podpory_m + q.pale_przycz_m;

  q.beton_m3 = q.plyta_m3 + q.belki_m3 + q.podpory_m3 + q.fund_podpor_m3 + q.przyczolki_m3 + q.fund_przycz_m3 + q.plyty_przejsciowe_m3;
  q.stal_zbr_kg = q.plyta_m3 * REBAR.plyta + q.belki_m3 * REBAR.belki + q.podpory_m3 * REBAR.podpory
    + (q.przyczolki_m3 + q.plyty_przejsciowe_m3) * REBAR.przyczolki + (q.fund_podpor_m3 + q.fund_przycz_m3) * REBAR.fundamenty
    + q.prefabr_m3 * 60; // zbrojenie miękkie w prefabrykatach

  // Wyposażenie
  // most płytowy: łożyska co ok. 3 m szerokości w każdej linii podpór
  // skrzynka stoi na 2 łożyskach w każdej linii; rama zintegrowana — bez łożysk i bez urządzeń dylatacyjnych
  q.lozyska_szt = g.isFrame ? 0 : (g.isBox ? 2 * g.n : g.isSlab ? Math.max(2, Math.ceil(g.B / 3)) : g.n) * (g.spans.length + 1);
  q.dylatacje_m = g.isFrame ? 0 : 2 * g.Bs;
  q.izolacja_m2 = g.B * g.L;
  q.nawierzchnia_m2 = (g.carriageway + g.walk) * g.L;
  q.bariery_m = g.isFoot ? 0 : 2 * g.L;
  q.balustrady_m = 2 * g.L;
  q.odwodnienie_szt = g.isFoot ? 0 : deckDrainage(g).n;
  q.ziemne_m3 = (q.fund_podpor_m3 + q.fund_przycz_m3) * 2.5;
  return { g, q, piles };
}

// Pale wiercone pod ławami, gdy grunt jest słabszy niż w katalogu WR-M-21-1 (piasek średni ID = 0,5, φ = 33° —
// katalog przewiduje wtedy „posadowienie indywidualne”). Liczba pali = obliczeniowa reakcja podpory / nośność pala.
// Wszystko poniżej to założenia do koncepcji (bez źródła): pal Ø1,2 m, nośność obliczeniowa 2500 kN,
// co najmniej 6 pali pod przyczółkiem (2 rzędy — parcie gruntu) i 4 pod filarem, reakcja podpory pośredniej
// × 1,15 (ciągłość belki), γ = 1,35 dla ciężaru i ruchu.
export const PILE = { d: 1.2, Rd: 2500, minAbut: 6, minPier: 4, cont: 1.15, gam: 1.35 };
export function deckFinishes(g) {   // ciężar wyposażenia na 1 m mostu [kN/m]
  const walkFinish = g.isFoot ? 0.06 * g.walk * 22 : 0.10 * g.walk * 24;   // kładka: cienka nawierzchnia
  return 0.09 * g.carriageway * 23 + walkFinish + 2 * CAP_W * 0.3 * 25 + (g.isFoot ? 1.0 : 2.0);
}
function pileLayout(m, g, q, supVol) {
  const L = Math.min(40, Math.max(6, Number(m.found && m.found.pileL) || 15));
  const gk = (q.plyta_m3 + q.belki_m3 + q.prefabr_m3) / g.L * 25 + q.stal_konstr_kg / g.L * 9.81 / 1000 + deckFinishes(g);
  const lay = trafficLayout(m, 1);
  const qk = lay.strips.reduce((a, s) => a + s.q * (s.z1 - s.z0), 0);
  const tandem = 2 * lay.axles.reduce((a, x) => a + x.Q, 0);            // dwie osie tandemów
  const nS = g.spans.length;
  const list = supVol.map((vol, k) => {
    const abut = k === 0 || k === nS;
    const trib = ((k > 0 ? g.spans[k - 1] : 0) + (k < nS ? g.spans[k] : 0)) / 2 * (abut || nS < 2 ? 1 : PILE.cont);
    const R = PILE.gam * ((gk + qk) * trib + tandem + vol * 25);
    const n = Math.max(abut ? PILE.minAbut : PILE.minPier, Math.ceil(R / PILE.Rd - 1e-9));
    return { k, abut, R, n };
  });
  return { L, d: PILE.d, list, total: list.reduce((a, p) => a + p.n, 0) };
}

// ---------- Koszty ----------
export function costs(m) {
  const { g, q, culvert } = quantities(m);
  const P = key => (m.prices && m.prices[key] != null ? Number(m.prices[key]) : DEFAULT_PRICES[key].price);
  const rows = [
    ['prefabr_przep', q.przepust_prefabr_m3], ['podsypka', q.podsypka_m3],
    ['beton', q.beton_m3], ['stal_zbr', q.stal_zbr_kg], ['stal_konstr', q.stal_konstr_kg],
    ['prefabr', q.prefabr_m3], ['stal_spr', q.stal_spr_kg], ['skrzynka_tech', q.skrzynka_tech_m2], ['lozyska', q.lozyska_szt],
    ['dylatacje', q.dylatacje_m], ['izolacja', q.izolacja_m2], ['nawierzchnia', q.nawierzchnia_m2],
    ['bariery', q.bariery_m], ['balustrady', q.balustrady_m], ['odwodnienie', q.odwodnienie_szt],
    ['ziemne', q.ziemne_m3], ['pale', q.pale_m],
  ].filter(([, qty]) => qty > 0).map(([key, qty]) => {
    const d = DEFAULT_PRICES[key];
    const price = P(key);
    return { key, label: d.label, unit: d.unit, qty, price, ref: d.ref, custom: m.prices && m.prices[key] != null, value: qty * price };
  });
  const sub = rows.reduce((a, r) => a + r.value, 0);
  const reserve = sub * 0.15; // rezerwa na rzeczy nie liczone (projekt, zaplecze, ruch zastępczy...)
  const total = sub + reserve;
  // przepust: „powierzchnia” = rzut przepustu (szerokość zewnętrzna × długość)
  const deckArea = culvert ? culvert.Bz * culvert.Lp : g.B * g.L;
  return { rows, sub, reserve, total, deckArea, perM2: total / deckArea, g, q, culvert };
}

// ---------- Podział kosztu na części mostu (do wykresu) ----------
// Beton i stal zbrojeniowa rozdzielamy na elementy według ich objętości i wskaźników zbrojenia.
export function costBreakdown(m) {
  const k = costs(m), q = k.q;
  const P = key => (m.prices && m.prices[key] != null ? Number(m.prices[key]) : DEFAULT_PRICES[key].price);
  const conc = v => v * P('beton');
  const reb = kg => kg * P('stal_zbr');
  if (k.culvert) return { parts: culvertBreakdown(q, P, k.reserve), total: k.total };
  const parts = [
    { key: 'ustroj', label: 'Ustrój nośny (płyta, belki)', value:
      conc(q.plyta_m3 + q.belki_m3) + reb(q.plyta_m3 * REBAR.plyta + q.belki_m3 * REBAR.belki + q.prefabr_m3 * 60)
      + q.prefabr_m3 * P('prefabr') + q.stal_spr_kg * P('stal_spr') + q.stal_konstr_kg * P('stal_konstr') + (q.skrzynka_tech_m2 || 0) * P('skrzynka_tech') },
    { key: 'podpory', label: 'Podpory pośrednie', value:
      conc(q.podpory_m3 + q.fund_podpor_m3) + reb(q.podpory_m3 * REBAR.podpory + q.fund_podpor_m3 * REBAR.fundamenty)
      + (q.pale_podpory_m || 0) * P('pale') },
    { key: 'przyczolki', label: 'Przyczółki, płyty przejściowe i roboty ziemne', value:
      conc(q.przyczolki_m3 + q.fund_przycz_m3 + q.plyty_przejsciowe_m3)
      + reb((q.przyczolki_m3 + q.plyty_przejsciowe_m3) * REBAR.przyczolki + q.fund_przycz_m3 * REBAR.fundamenty)
      + q.ziemne_m3 * P('ziemne') + (q.pale_przycz_m || 0) * P('pale') },
    { key: 'wyposazenie', label: 'Wyposażenie (łożyska, dylatacje, nawierzchnia, bariery…)', value:
      ['lozyska', 'dylatacje', 'izolacja', 'nawierzchnia', 'bariery', 'balustrady', 'odwodnienie']
        .reduce((a, key) => a + (q[{ lozyska: 'lozyska_szt', dylatacje: 'dylatacje_m', izolacja: 'izolacja_m2', nawierzchnia: 'nawierzchnia_m2',
          bariery: 'bariery_m', balustrady: 'balustrady_m', odwodnienie: 'odwodnienie_szt' }[key]] || 0) * P(key), 0) },
    { key: 'rezerwa', label: 'Rezerwa 15%', value: k.reserve },
  ];
  return { parts, total: k.total };
}

// ---------- Obciążenia (PN-EN 1991-2, uproszczone) ----------
// Pasy umowne LM1: szerokość jezdni w < 5,4 m -> 1 pas; 5,4–6 m -> 2 pasy po w/2; dalej int(w/3) pasów po 3 m.
// Pas 1: 9 kN/m² + tandem 2×300 kN, pas 2: 2,5 kN/m² + 2×200 kN, pas 3: 2,5 kN/m² + 2×100 kN,
// reszta jezdni 2,5 kN/m², chodniki 3 kN/m² (wartość kombinacyjna w grupie gr1a). Współczynniki α = 1.
const TS_AXLE = [300, 200, 100];

export function notionalLanes(w) {
  if (w <= 0) return { nl: 0, lw: 0, rem: 0 };
  if (w < 3) return { nl: 1, lw: w, rem: 0 };
  if (w < 5.4) return { nl: 1, lw: 3, rem: w - 3 };
  if (w < 6) return { nl: 2, lw: w / 2, rem: 0 };
  const nl = Math.floor(w / 3);
  return { nl, lw: 3, rem: w - 3 * nl };
}

// Rozmieszczenie obciążeń w poprzek mostu. z mierzone od osi mostu (m), side = +1: pas 1 przy prawym krawężniku.
export function trafficLayout(m, side = 1) {
  const g = geometry(m);
  const strips = [], axles = [];
  const zL = -g.B / 2 + CAP_W;
  if (g.isFoot) {
    const qf = Math.min(5.0, Math.max(2.5, 2.0 + 120 / (g.maxSpan + 30)));
    strips.push({ z0: zL, z1: zL + g.walk, q: qf, what: 'tłum' });
    return { strips, axles, qf };
  }
  const cw0 = zL + m.sidewalkL, cw1 = cw0 + g.carriageway;
  const { nl, lw, rem } = notionalLanes(g.carriageway);
  for (let i = 0; i < nl; i++) {
    const a = side > 0 ? cw1 - (i + 1) * lw : cw0 + i * lw;
    strips.push({ z0: a, z1: a + lw, q: i === 0 ? 9 : 2.5, what: `pas ${i + 1}` });
    if (TS_AXLE[i]) axles.push({ z: a + lw / 2, Q: TS_AXLE[i] });
  }
  if (rem > 0) strips.push(side > 0 ? { z0: cw0, z1: cw0 + rem, q: 2.5, what: 'reszta' } : { z0: cw1 - rem, z1: cw1, q: 2.5, what: 'reszta' });
  if (m.sidewalkL > 0) strips.push({ z0: zL, z1: cw0, q: 3, what: 'chodnik' });
  if (m.sidewalkR > 0) strips.push({ z0: cw1, z1: cw1 + m.sidewalkR, q: 3, what: 'chodnik' });
  return { strips, axles, nl };
}

export function loads(m) {
  const { g, q } = quantities(m);
  // ciężar własny na 1 m mostu (kN/m)
  const conc = (q.plyta_m3 + q.belki_m3 + q.prefabr_m3) / g.L * 25;
  const steel = q.stal_konstr_kg / g.L * 9.81 / 1000;
  const finishes = deckFinishes(g);
  const gk = conc + steel + finishes;
  const lay = trafficLayout(m, 1);
  const qk = lay.strips.reduce((a, s) => a + s.q * (s.z1 - s.z0), 0);   // całe obciążenie równomierne, kN/m
  const Pk = lay.axles.reduce((a, x) => a + x.Q, 0);                     // jedna oś tandemów ze wszystkich pasów, kN
  const qNote = g.isFoot
    ? `Tłum pieszych ${round(lay.qf, 2)} kN/m² na całej szerokości (PN-EN 1991-2, 5.3.2.1)`
    : `LM1: ${lay.nl} pas(y) umowne, obciążenie równomierne 9 / 2,5 kN/m², chodniki 3 kN/m², tandemy TS ${TS_AXLE.slice(0, lay.nl).map(v => 2 * v).join(' + ')} kN (dwie osie co 1,2 m)`;
  // Belki strunobetonowe: belki + płyta niosą się jako przęsła swobodne (faza budowy),
  // ciągłość nad podporami powstaje dopiero potem — ją obciąża tylko wyposażenie i ruch.
  const phased = m.type === 'sprezony' && g.spans.length > 1;
  const g1 = conc + steel, g2 = finishes;
  return { gk, g1, g2, phased, qk, Pk, qNote, isFoot: g.isFoot };
}

// ---------- Rozdział poprzeczny: metoda Courbona (sztywny przekrój poprzeczny) ----------
// Udział dźwigara skrajnego w obciążeniu leżącym w punkcie z: η = 1/n + z·z_e / Σz².
// Bierzemy tylko obciążenia niekorzystne (η > 0) — tak każe norma dla obciążeń ruchomych.
export function girderShare(m, side) {
  const g = geometry(m);
  const usable = g.B - 2 * CAP_W;
  if (g.isSlab) {
    // Most płytowy: liczymy pasmo płyty 1 m pod pasem nr 1. Obciążenie równomierne 9 kN/m².
    // Oś tandemu (2 koła po 150 kN) płyta rozkłada w poprzek na szerokość współpracującą
    // b_eff ≈ 3 m + 0,3·L (uproszczenie pracy płytowej), ale nie więcej niż szerokość płyty.
    const lay = trafficLayout(m, side);
    const qMax = Math.max(0, ...lay.strips.map(s => s.q));
    const bEff = Math.min(usable, 3.0 + 0.3 * g.maxSpan);
    const PG = lay.axles.length ? lay.axles[0].Q / bEff : 0;
    return { qG: qMax, PG, etaEdge: null, zE: 0, strip: true, bEff };
  }
  const zs = Array.from({ length: g.n }, (_, j) => -usable / 2 + usable * (j + 0.5) / g.n);
  const zE = side * Math.max(...zs.map(Math.abs));
  const sum2 = zs.reduce((a, z) => a + z * z, 0) || 1;
  const eta = z => 1 / g.n + (z * zE) / sum2;
  const lay = trafficLayout(m, side);
  let qG = 0;
  lay.strips.forEach(s => {
    const k = Math.max(1, Math.ceil((s.z1 - s.z0) / 0.25));
    const dz = (s.z1 - s.z0) / k;
    for (let i = 0; i < k; i++) qG += Math.max(0, s.q * dz * eta(s.z0 + dz * (i + 0.5)));
  });
  const PG = lay.axles.reduce((a, x) => a + Math.max(0, x.Q * eta(x.z)), 0);
  return { qG, PG, etaEdge: eta(zE), zE };
}

// ---------- Przekrój jednego dźwigara (z płytą współpracującą o szerokości = rozstaw) ----------
function rectProps(parts) { // parts: [b, h, y0 od spodu]
  const A = parts.reduce((a, [b, h]) => a + b * h, 0);
  const yc = parts.reduce((a, [b, h, y0]) => a + b * h * (y0 + h / 2), 0) / A;
  const I = parts.reduce((a, [b, h, y0]) => a + b * h ** 3 / 12 + b * h * (y0 + h / 2 - yc) ** 2, 0);
  return { A, yc, I };
}

export function girderSection(m) {
  const g = geometry(m);
  const s = (g.B - 2 * CAP_W) / g.n, t = g.slab, h = g.h;
  if (g.isSlab) {
    // pasmo płyty pełnej szerokości s (~1 m); beton zarysowany -> połowa sztywności
    const p = rectProps([[s, h, 0]]);
    return { kind: 'plyta', s, t: h, h, bw: s, E: 33e6, ...p, EI: 0.5 * 33e6 * p.I };
  }
  if (m.type === 'zelbet') {
    const p = rectProps([[s, t, h - t], [0.5, h - t, 0]]);
    // beton zarysowany: do ugięć bierzemy połowę sztywności przekroju niezarysowanego (uproszczenie)
    return { kind: 'zelbet', s, t, h, bw: 0.5, E: 33e6, ...p, EI: 0.5 * 33e6 * p.I };
  }
  if (g.isBox) {
    // cała skrzynka (płyta górna na szerokość s = B/n, dwa środniki, płyta dolna); beton sprężony — przekrój niezarysowany
    const b = boxDims(g);
    const p = rectProps([[b.s, t, h - t], [2 * b.tw, b.hw, b.tb], [b.bb, b.tb, 0]]);
    return { kind: 'skrzynka', s: b.s, t, h, bw: 2 * b.tw, box: b, E: 36e6, ...p, EI: 36e6 * p.I };
  }
  if (m.type === 'sprezony') {
    const bw = Math.min(0.9, s - 0.05);
    const p = rectProps([[s, t, h - t], [0.2, Math.max(0.1, h - t - 0.25), 0.25], [bw, 0.25, 0]]);
    return { kind: 'sprezony', s, t, h, bw, E: 36e6, ...p, EI: 36e6 * p.I };
  }
  const { tw, bf, tf, hw } = steelDims(h, t);
  const hs = h - t;
  const steel = [[bf, tf, 0], [tw, hw, tf], [bf, tf, tf + hw]];
  const ps = rectProps(steel);
  const pc = rectProps([...steel, [s / 6, t, hs]]); // płyta sprowadzona do stali (n = Es/Ec ≈ 6)
  return { kind: 'stal', s, t, h, hs, hw, tw, bf, tf, steel: ps, ...pc, E: 210e6, EI: 210e6 * pc.I };
}

// ---------- Strunobeton: stan użytkowalności (SLS) — dekompresja spodu belki ----------
// Ile splotów trzeba, żeby przy kombinacji częstej spód belki nie był rozciągany (dekompresja).
// Belka prefabrykowana sama niesie g1 (swój ciężar + mokrą płytę), przekrój zespolony niesie g2 i ruch.
// Wartości przyjęte (do koncepcji): splot 0,6" 140 mm², naprężenie po stratach σpm∞ ≈ 1050 MPa
// (≈ 0,75·fpk = 1395 MPa minus ~25% strat), środek splotów 0,10 m nad spodem, kombinacja częsta:
// ψ1 = 0,75 dla tandemów TS i 0,40 dla obciążenia równomiernego UDL (PN-EN 1990 zał. A2, tabl. A2.1 — z pamięci
// normy, do sprawdzenia). Kryterium dekompresji dla kombinacji częstej — PN-EN 1992-2 tabl. 7.101N (z pamięci normy).
export const PS = { Ap: 140e-6, sigmaPm: 1050e3, yp: 0.10, psiTS: 0.75, psiUDL: 0.40 };
export function prestressSLS(m, U, Ld, sh) {
  const g = geometry(m), sec = girderSection(m);
  if (sec.kind !== 'sprezony') return null;
  const t = g.slab, h = g.h;
  const pre = rectProps([[0.2, Math.max(0.1, h - t - 0.25), 0.25], [sec.bw, 0.25, 0]]);   // sama belka (bez płyty)
  const yb1 = pre.yc, yb2 = sec.yc;                                                        // od spodu do środka ciężkości
  const e = Math.max(0, yb1 - PS.yp);
  const g1 = Ld.g1 / g.n, g2 = Ld.g2 / g.n;
  // g1 zawsze na przęsłach swobodnych (belka przed zespoleniem i ciągłością); g2 i ruch na belce ciągłej
  const eG1 = envelopeFor(U, { gS: g1, gamG: 1, gamQ: 0 });
  const eFr = envelopeFor(U, { g: g2, q: PS.psiUDL * sh.qG, P: PS.psiTS * sh.PG, gamG: 1, gamQ: 1 });
  let Preq = 0, Mfr = 0, Mg1 = 0;
  for (let i = 0; i < U.Nn; i++) {
    const need = (eG1.Mmax[i] * yb1 / pre.I + eFr.Mmax[i] * yb2 / sec.I) / (1 / pre.A + e * yb1 / pre.I);
    if (need > Preq) { Preq = need; Mfr = eFr.Mmax[i]; Mg1 = eG1.Mmax[i]; }
  }
  const perStrand = PS.Ap * PS.sigmaPm;
  return { n: Math.ceil(Preq / perStrand - 1e-9), Preq, Mg1, Mfr, e, perStrand };
}

// ---------- Nośność dźwigara (ULS, bardzo uproszczona) ----------
// Zwraca wykorzystanie (1,0 = 100%) i opis tego, co jest potrzebne.
export function girderCapacity(m, Mp, Mn, V, sls = null) {
  const sec = girderSection(m);
  const Mneg = Math.abs(Math.min(0, Mn));
  const f1 = v => round(v, 1).toString().replace('.', ',');
  if (sec.kind === 'plyta') {
    // pasmo płyty b = s: zbrojenie dołem / górą (max 2 warstwy Ø25 co 10 cm ≈ 98 cm²/m),
    // ściskany beton, ścinanie bez strzemion (V_Rd,c,min wg EC2: 0,035·k^1,5·√fck)
    const fcd = 20e3, fyd = 435e3, d = sec.h - 0.06, z = 0.9 * d, b = sec.s;
    const AsP = Math.max(0, Mp) / (fyd * z) / b, AsN = Mneg / (fyd * z) / b;   // m²/m
    const AsMax = 0.0098;
    const uComp = Math.max(Mp, Mneg) / b / (0.295 * fcd * d * d);
    const k = Math.min(2, 1 + Math.sqrt(0.2 / d));
    // stopień zbrojenia: wymagany, ale nie mniej niż 0,5% (typowe zbrojenie dolne płyt mostowych)
    const rho = Math.min(0.02, Math.max(0.005, Math.max(AsP, AsN) / d));
    const vRd = Math.max(0.035 * k ** 1.5 * Math.sqrt(30), 0.12 * k * (100 * rho * 30) ** (1 / 3)) * 1e3; // kN/m²
    const VRd = vRd * b * d;
    const spacing = As => (As > 0 ? Math.max(5, Math.min(30, Math.floor(4.91e-4 / As * 100))) : 30); // Ø25 co … cm
    // Gdy płyta bez strzemion nie wystarcza, projektant dodaje zbrojenie na ścinanie (strzemiona / pręty odgięte);
    // wtedy granicą jest nośność ściskanego betonu V_Rd,max. Pokazujemy to jako ostrzeżenie (min. 86%).
    const VRdMax = 0.5 * 0.6 * (1 - 30 / 250) * fcd * b * z;
    const needLinks = V > VRd;
    return { bend: Math.max(AsP / AsMax, AsN / AsMax, uComp), shear: needLinks ? Math.max(0.86, V / VRdMax) : V / VRd,
      bendText: `dołem ${f1(AsP * 1e4)} cm²/m (np. Ø25 co ${spacing(AsP)} cm), górą ${f1(AsN * 1e4)} cm²/m`,
      shearText: needLinks
        ? `V_Ed = ${Math.round(V)} kN > V_Rd,c = ${Math.round(VRd)} kN — płyta potrzebuje zbrojenia na ścinanie przy podporach (albo grubsza płyta); z nim V_Rd,max ≈ ${Math.round(VRdMax)} kN`
        : `V_Rd,c ≈ ${Math.round(VRd)} kN na pasmo ${f1(b)} m — płyta bez strzemion wystarcza (C30/37, zbrojenie ≥ 0,5%, V_Ed w odległości d od podpory)` };
  }
  if (sec.kind === 'zelbet') {
    const fcd = 20e3, fyd = 435e3, d = sec.h - 0.08, z = 0.9 * d;
    const As = Math.max(0, Mp) / (fyd * z), bars = Math.ceil(As / 8.04e-4);
    const AsN = Mneg / (fyd * z);
    const uSag = As / (18 * 8.04e-4);                    // w żebrze 0,5 m mieści się ok. 18 prętów Ø32 (3 warstwy)
    const uHog = Math.max(Mneg / (0.295 * fcd * sec.bw * d * d), AsN / (sec.s * 0.0098)); // ściskany beton żebra; stal w płycie
    const VRd = 0.5 * 0.6 * (1 - 30 / 250) * fcd * sec.bw * z;
    return { bend: Math.max(uSag, uHog), shear: V / VRd,
      bendText: `dołem ~${bars} prętów Ø32 (mieści się ok. 18), nad podporą ${f1(AsN * 1e4)} cm² w płycie`,
      shearText: `V_Rd,max ≈ ${Math.round(VRd)} kN (beton C30/37, żebro 0,5 m)` };
  }
  if (sec.kind === 'sprezony') {
    const fcd = 33.3e3, fpd = 1426e3, d = sec.h - 0.1, z = 0.9 * d;
    const Ap = Math.max(0, Mp) / (fpd * z), nStr = Math.ceil(Ap / 140e-6);
    const nMax = (Math.floor((sec.bw - 0.1) / 0.05) + 1) * 3;
    const AsN = Mneg / (435e3 * z);
    const uHog = Math.max(Mneg / (0.295 * fcd * sec.bw * d * d), AsN / (sec.s * 0.0098));
    const VRd = 0.5 * 0.6 * (1 - 50 / 250) * fcd * 0.2 * z;
    // SLS (dekompresja przy kombinacji częstej) zwykle wymaga więcej splotów niż ULS — decyduje większa liczba
    const nS = sls ? sls.n : 0, nUse = Math.max(nStr, nS);
    return { bend: Math.max(nUse / nMax, uHog), shear: V / VRd, strands: { uls: nStr, sls: nS, max: nMax },
      bendText: sls
        ? `~${nUse} splotów 0,6" (ULS ${nStr}, SLS dekompresja ${nS} — ${nS > nStr ? 'decyduje SLS' : 'decyduje ULS'}; mieści się ok. ${nMax})`
        : `~${nStr} splotów 0,6" (mieści się ok. ${nMax}); liczone w ULS — w praktyce często decydują naprężenia w SLS`,
      shearText: `V_Rd,max ≈ ${Math.round(VRd)} kN (C50/60, środnik 0,2 m)` };
  }
  if (sec.kind === 'skrzynka') {
    // kable sprężające 19T15 w środnikach: w przęśle dołem, nad podporą górą; ściskana płyta dolna nad podporą
    const fcd = 33.3e3, fpd = 1426e3, d = sec.h - 0.15, z = 0.9 * d, b = sec.box;
    const per = BOX.cableAp * fpd * z;                                   // moment od jednego kabla [kNm]
    const nSag = Math.ceil(Math.max(0, Mp) / per - 1e-9), nHog = Math.ceil(Mneg / per - 1e-9);
    const nMax = 2 * BOX.cablesPerWeb;
    const uComp = Mneg / (0.85 * fcd * b.bb * BOX.tbSup * z);            // płyta dolna ściskana nad podporą (tam pogrubiona)
    const VRd = 0.5 * 0.6 * (1 - 50 / 250) * fcd * 2 * b.tw * z;
    return { bend: Math.max(nSag / nMax, nHog / nMax, uComp), shear: V / VRd, cables: { sag: nSag, hog: nHog, max: nMax },
      bendText: `kable 19T15: w przęśle ~${nSag}, nad podporą ~${nHog} (w dwóch środnikach mieści się ok. ${nMax}); płyta dolna nad podporą (pogrubiona do ${Math.round(BOX.tbSup * 100)} cm) ${Math.round(uComp * 100)}%`,
      shearText: `V_Rd,max ≈ ${Math.round(VRd)} kN (C50/60, 2 środniki × ${f1(b.tw * 100)} cm)` };
  }
  const fy = 355e3;
  const sSag = Math.max(0, Mp) * sec.yc / sec.I;                                        // spód stali, przekrój zespolony
  const sHog = Mneg * Math.max(sec.steel.yc, sec.hs - sec.steel.yc) / sec.steel.I;       // nad podporą sama stal
  const tau = V / (sec.hw * sec.tw);
  return { bend: Math.max(sSag, sHog) / fy, shear: tau / (fy / Math.sqrt(3)),
    bendText: `σ = ${Math.round(Math.max(sSag, sHog) / 1000)} MPa przy f_y = 355 MPa (S355, sprężyście)`,
    shearText: `τ = ${Math.round(tau / 1000)} MPa przy f_y/√3 = 205 MPa (środnik ${round(sec.tw * 1000, 0)} mm)` };
}

// ---------- Statyka: belka ciągła, równanie trzech momentów ----------
// spans: długości, w: obciążenie równomierne w każdym przęśle. Zwraca momenty podporowe (ujemne = podpora).
export function supportMoments(spans, w) {
  if (spans.length === 1) return [0, 0];
  const rhs = [];
  for (let i = 1; i < spans.length; i++) rhs.push(-(w[i - 1] * spans[i - 1] ** 3 + w[i] * spans[i] ** 3) / 4);
  return threeMoment(spans, rhs);
}

// Równanie trzech momentów z dowolną prawą stroną (obciążenie, osiadanie, temperatura).
// rhs[i-1] dotyczy podpory pośredniej i. Momenty: dodatnie = przęsłowe (rozciągany spód).
export function threeMoment(spans, rhs) {
  const n = spans.length;
  if (n === 1) return [0, 0];
  const m = n - 1;
  const a = new Array(m).fill(0), b = new Array(m).fill(0), c = new Array(m).fill(0), d = rhs.slice();
  for (let i = 1; i <= m; i++) {
    const L1 = spans[i - 1], L2 = spans[i];
    a[i - 1] = L1; b[i - 1] = 2 * (L1 + L2); c[i - 1] = L2;
  }
  // algorytm Thomasa (układ trójprzekątniowy)
  for (let i = 1; i < m; i++) {
    const k = a[i] / b[i - 1];
    b[i] -= k * c[i - 1]; d[i] -= k * d[i - 1];
  }
  const x = new Array(m).fill(0);
  x[m - 1] = d[m - 1] / b[m - 1];
  for (let i = m - 2; i >= 0; i--) x[i] = (d[i] - c[i] * x[i + 1]) / b[i];
  return [0, ...x, 0];
}

// Reakcje podpór dla danego obciążenia
export function reactions(spans, w) {
  const M = supportMoments(spans, w);
  const R = new Array(spans.length + 1).fill(0);
  spans.forEach((L, i) => {
    const Vl = w[i] * L / 2 + (M[i + 1] - M[i]) / L; // tnąca przy lewej podporze przęsła (w górę)
    const Vr = w[i] * L - Vl;
    R[i] += Vl; R[i + 1] += Vr;
  });
  return R;
}

// ---------- Oddziaływania pośrednie: osiadanie podpór i nierównomierne ogrzanie pomostu ----------
// Działają tylko w belce ciągłej (w swobodnie podpartej nie dają momentów).
// Osiadanie δ jednej podpory: prawa strona = 6EI[(δi−δi−1)/Li + (δi−δi+1)/Li+1].
// Różnica temperatur ΔT (góra cieplejsza): krzywizna κ = α·ΔT/h, prawa strona = 3EIκ(Li + Li+1).
// ΔT wg PN-EN 1991-1-5 tabl. 6.1 (bez k_sur): beton +15/−8 K, zespolone +15/−18 K — sprawdź z załącznikiem krajowym.
export function thermalData(m) {
  const steel = m.type === 'zespolony' || m.type === 'kladka';
  return steel ? { alpha: 1.2e-5, heat: 15, cool: 18 } : { alpha: 1.0e-5, heat: 15, cool: 8 };
}

export const SHRINK = { eps: 300e-6, nL: 18 };
export function indirectActions(m, U, EI) {
  const g = geometry(m);
  const spans = g.spans, n = spans.length;
  const Nn = U.Nn, Ne = U.Ne;
  const out = { Mpos: new Float64Array(Nn), Mneg: new Float64Array(Nn), Vabs: new Float64Array(2 * Ne), Rpos: new Float64Array(n + 1),
    MsetMax: 0, MTMax: 0, MShMax: 0, ...thermalData(m), delta: (Number(m.settlement) || 0) / 1000 };
  if (n < 2) return out;
  // osiadanie każdej podpory osobno (γ = 1,2)
  const setCases = [];
  for (let k = 0; k <= n && out.delta > 0; k++) {
    const dl = Array.from({ length: n + 1 }, (_, i) => (i === k ? out.delta : 0));
    const rhs = [];
    for (let i = 1; i < n; i++) rhs.push(6 * EI * ((dl[i] - dl[i - 1]) / spans[i - 1] + (dl[i] - dl[i + 1]) / spans[i]));
    const Ms = threeMoment(spans, rhs);
    out.MsetMax = Math.max(out.MsetMax, ...Ms.map(Math.abs));
    setCases.push([1.2, Ms]);
  }
  // ogrzanie i ochłodzenie góry pomostu (γ·ψ0 = 1,5·0,6 = 0,9 — w kombinacji z ruchem)
  const tCases = [out.heat, -out.cool].map(dT => {
    const kappa = out.alpha * dT / g.h;
    const rhs = [];
    for (let i = 1; i < n; i++) rhs.push(3 * EI * kappa * (spans[i - 1] + spans[i]));
    const Ms = threeMoment(spans, rhs);
    out.MTMax = Math.max(out.MTMax, ...Ms.map(Math.abs));
    return [0.9, Ms];
  });
  // skurcz płyty w moście zespolonym (stal + beton): płyta się skraca, belka wygina się jak przy ochłodzeniu góry.
  // Krzywizna pierwotna κ = εcs·(Ac/nL)·zc / I_L (przekrój sprowadzony do stali, nL = Es/Ec,eff dla skurczu),
  // w belce ciągłej daje momenty wtórne; to oddziaływanie stałe, γ = 1,0. Przyjęte do koncepcji: εcs = 300·10⁻⁶,
  // nL = 18 (n0 ≈ 6 × (1 + 0,55·φ), φ ≈ 2) — wartości z pamięci norm (PN-EN 1992-1-1 3.1.4, PN-EN 1994-2 5.4.2.2), do sprawdzenia.
  const shCases = [];
  if (m.type === 'zespolony') {
    const sec = girderSection(m);
    const sl = [sec.s / SHRINK.nL, sec.t, sec.hs];
    const pL = rectProps([[sec.bf, sec.tf, 0], [sec.tw, sec.hw, sec.tf], [sec.bf, sec.tf, sec.tf + sec.hw], sl]);
    const zc = sec.hs + sec.t / 2 - pL.yc;
    const kappa = -SHRINK.eps * (sl[0] * sl[1]) * zc / pL.I;     // ujemna = jak ochłodzenie góry
    const rhs = [];
    const EIL = EI * pL.I / sec.I;                               // sztywność długotrwała (płyta z nL)
    for (let i = 1; i < n; i++) rhs.push(3 * EIL * kappa * (spans[i - 1] + spans[i]));
    const Ms = threeMoment(spans, rhs);
    out.MShMax = Math.max(...Ms.map(Math.abs));
    out.kappaSh = kappa;
    shCases.push([1.0, Ms]);
  }
  // W każdej grupie bierzemy najgorszy przypadek, a grupy (osiadanie + temperatura + skurcz) dodajemy.
  // Momenty są liniowe między podporami; dodajemy tylko część niekorzystną.
  const spanOfNode = i => U.spanOfEl[Math.min(i, Ne - 1)];
  [setCases, tCases, shCases].forEach(group => {
    const gp = new Float64Array(Nn), gn = new Float64Array(Nn), gv = new Float64Array(2 * Ne), gr = new Float64Array(n + 1);
    group.forEach(([f, Ms]) => {
      const V = spans.map((L, j) => (Ms[j + 1] - Ms[j]) / L);
      for (let i = 0; i < Nn; i++) {
        const j = spanOfNode(i), x0 = g.supports[j];
        const M = f * (Ms[j] + (Ms[j + 1] - Ms[j]) * (U.xs[i] - x0) / spans[j]);
        if (M > 0) gp[i] = Math.max(gp[i], M); else gn[i] = Math.min(gn[i], M);
      }
      for (let e = 0; e < Ne; e++) {
        const v = Math.abs(f * V[U.spanOfEl[e]]);
        gv[2 * e] = Math.max(gv[2 * e], v); gv[2 * e + 1] = Math.max(gv[2 * e + 1], v);
      }
      for (let s = 0; s <= n; s++) {
        const R = f * ((s < n ? V[s] : 0) - (s > 0 ? V[s - 1] : 0));
        if (R > 0) gr[s] = Math.max(gr[s], R);
      }
    });
    for (let i = 0; i < Nn; i++) { out.Mpos[i] += gp[i]; out.Mneg[i] += gn[i]; }
    for (let i = 0; i < 2 * Ne; i++) out.Vabs[i] += gv[i];
    for (let s = 0; s <= n; s++) out.Rpos[s] += gr[s];
  });
  return out;
}

// ---------- Statyka całości: MES + obwiednie ----------
// Cały most: obwiednia momentów do wykresu i reakcje. Dźwigar skrajny: udział z Courbona,
// nośność, ugięcie od ruchu, częstotliwość drgań. Wynik pamiętamy dla ostatniego modelu.
let lastKey = '', lastRes = null;
// Rama zintegrowana: sztywność połączenia płyty z przyczółkami (ściana + grunt za nią) nie jest znana na etapie
// koncepcji. Liczymy dwa skrajne przypadki — końce przegubowe i całkowicie utwierdzone. Moment podporowy (ujemny)
// i siły tnące: gorszy z dwóch. Moment przęsłowy i ugięcie: średnia obu, czyli utwierdzenie częściowe ~50%
// (typowe założenie dla ram z przyczółkami na ławach; pełny przegub dałby płytę jak w moście swobodnym).
function envBoth(U, Uc, opts) {
  const a = envelopeFor(U, opts);
  if (!Uc) return a;
  const b = envelopeFor(Uc, opts);
  for (let i = 0; i < a.Mmax.length; i++) { a.Mmax[i] = (a.Mmax[i] + b.Mmax[i]) / 2; a.Mmin[i] = Math.min(a.Mmin[i], b.Mmin[i]); a.ylive[i] = (a.ylive[i] + b.ylive[i]) / 2; }
  for (let i = 0; i < a.Vabs.length; i++) a.Vabs[i] = Math.max(a.Vabs[i], b.Vabs[i]);
  for (let i = 0; i < a.Rmax.length; i++) { a.Rmax[i] = Math.max(a.Rmax[i], b.Rmax[i]); a.Rmin[i] = Math.min(a.Rmin[i], b.Rmin[i]); }
  return a;
}
export function envelope(m) {
  // przepust nie jest belką — momenty bierzemy z tablic katalogu (culvert.culvertStatics), tu tylko znacznik
  if (m.type === 'przepust') return { culvert: true, points: [], MEdPos: 0, MEdNeg: 0, Rmax: [0], freq: NaN };
  const key = JSON.stringify({ ...m, prices: 0, name: 0 });
  if (key === lastKey) return lastRes;
  const g = geometry(m);
  const Ld = loads(m);
  const U = unitCases(g.spans);
  const Uc = g.isFrame ? unitCases(g.spans, true) : null;   // rama: drugi przypadek z utwierdzonymi końcami
  // stałe: albo wszystko na belce ciągłej, albo (prefabrykaty) g1 na przęsłach swobodnych + g2 na ciągłej
  const gC = Ld.phased ? Ld.g2 : Ld.gk, gS = Ld.phased ? Ld.g1 : 0;
  const whole = envBoth(U, Uc, { g: gC, gS, q: Ld.qk, P: Ld.Pk, gamG: 1.35, gamQ: 1.35 });
  const sec = girderSection(m);
  // osiadanie i temperatura (belka ciągła, sztywność całego mostu) — dodajemy do obwiedni
  const ind = indirectActions(m, U, sec.EI * g.n);
  const addInd = (e, k) => {
    for (let i = 0; i < e.Mmax.length; i++) { e.Mmax[i] += ind.Mpos[i] * k; e.Mmin[i] += ind.Mneg[i] * k; }
    for (let i = 0; i < e.Vabs.length; i++) e.Vabs[i] += ind.Vabs[i] * k;
    for (let i = 0; i < e.Rmax.length; i++) e.Rmax[i] += ind.Rpos[i] * k;
  };
  addInd(whole, 1);

  // dźwigar skrajny — sprawdzamy oba brzegi (pas 1 przy lewym albo prawym krawężniku)
  let G = null;
  [1, -1].forEach(side => {
    const sh = girderShare(m, side);
    const e = envBoth(U, Uc, { g: gC / g.n, gS: gS / g.n, q: sh.qG, P: sh.PG, gamG: 1.35, gamQ: 1.35 });
    addInd(e, 1 / g.n);
    // siłę tnącą bierzemy w odległości d ≈ 0,9·h od osi podpory (EC2 pozwala sprawdzać ścinanie w tym przekroju)
    const dV = 0.9 * g.h;
    let VEd = 0;
    for (let el = 0; el < U.Ne; el++) {
      [[U.xs[el], e.Vabs[2 * el]], [U.xs[el + 1], e.Vabs[2 * el + 1]]].forEach(([x, v]) => {
        if (g.supports.every(s => Math.abs(x - s) >= dV - 1e-9) && v > VEd) VEd = v;
      });
    }
    if (!VEd) VEd = Math.max(...e.Vabs); // bardzo krótkie przęsło — zostaw maksimum
    const r = { ...sh, MEdPos: Math.max(...e.Mmax), MEdNeg: Math.min(...e.Mmin), VEd, ylive: e.ylive, sls: prestressSLS(m, U, Ld, sh) };
    if (!G || r.MEdPos - r.MEdNeg > G.MEdPos - G.MEdNeg) G = r;
  });
  // ugięcie od ruchu (wartości charakterystyczne) w każdym przęśle
  G.defl = g.spans.map((Ls, j) => {
    let y = 0;
    for (let i = 0; i < U.Nn; i++) {
      const x = U.xs[i];
      if (x > g.supports[j] && x < g.supports[j + 1]) y = Math.max(y, G.ylive[i] / sec.EI);
    }
    return { span: j, L: Ls, y, ratio: y > 0 ? Ls / y : Infinity };
  });
  G.cap = girderCapacity(m, G.MEdPos, G.MEdNeg, G.VEd, G.sls);
  const freq = firstFrequency(U, Ld.gk, sec.EI * g.n);

  const MEdPos = Math.max(...whole.Mmax), MEdNeg = Math.min(...whole.Mmin);
  lastRes = {
    points: U.xs.map((X, i) => ({ X, max: whole.Mmax[i], min: whole.Mmin[i] })),
    MEdPos, MEdNeg, Rmax: Array.from(whole.Rmax), Rmin: Array.from(whole.Rmin), loads: Ld, girder: G, section: sec, freq, indirect: ind,
    perGirder: Math.max(G.MEdPos, -G.MEdNeg),
  };
  lastKey = key;
  return lastRes;
}

// ---------- Kontrole ----------
// level: 'ok' | 'warn' | 'err'. To są REGUŁY KCIUKA do wczesnej koncepcji, nie sprawdzenie normowe.
export function checks(m) {
  const g = geometry(m);
  if (m.type === 'przepust') return [...culvertChecks(m, g), ...siteChecks(m), ...netChecks(m, g)];
  const out = [];
  const add = (level, text) => out.push({ level, text });
  const fmt = v => round(v, 2).toString().replace('.', ',');

  const slender = g.maxSpan / g.h;
  if (slender > g.t.range[1]) add('warn', `Smukłość L/h = ${fmt(slender)} — konstrukcja bardzo smukła (typowo ${g.t.range[0]}–${g.t.range[1]} dla tego typu). Zwiększ wysokość dźwigarów.`);
  else if (slender < g.t.range[0]) add('warn', `Smukłość L/h = ${fmt(slender)} — dźwigary wyjątkowo wysokie (typowo ${g.t.range[0]}–${g.t.range[1]}).`);
  else add('ok', `Smukłość L/h = ${fmt(slender)} w typowym zakresie ${g.t.range[0]}–${g.t.range[1]}.`);

  if (g.maxSpan > g.t.maxSpan) add('err', `Przęsło ${fmt(g.maxSpan)} m przekracza typowy zasięg tego typu (~${g.t.maxSpan} m). Rozważ inny typ albo dodatkową podporę.`);

  const ob = m.obstacle || { type: 'brak' };
  if (ob.type !== 'brak') {
    const isRoad = !!(OBSTACLES[ob.type] || {}).road;
    const src = isRoad ? ` (§ 80 ust. 1 rozp. MI, Dz.U. 2022 poz. 1518: ${ob.type === 'droga_as' ? '5,00 m dla klasy A i S' : '4,50 m dla klas GP, G, Z, L, D'})`
      // rozp. Dz.U. 2022 poz. 1518 nie podaje liczbowego zapasu nad wodą (sprawdzone w tekście 2026-12-20)
      : g.water ? ` nad wodą ${g.water.label} = ${fmt(g.water.abs)} m n.p.m. (zapas przyjęty — rozporządzenie Dz.U. 2022 poz. 1518 go nie określa; ustal w operacie wodnoprawnym / z Wodami Polskimi)`
      : ' (wartość przyjęta — rozporządzenie Dz.U. 2022 poz. 1518 jej nie określa; ustal w operacie wodnoprawnym)';
    // woda wyżej niż teren przy przyczółku = zalew sięga przyczółków / nasypów
    if (g.water && g.water.mode !== 'nmt') {
      // zalew sięga przyczółka, gdy przyczółek jest w zasięgu wody i teren przy nim jest niżej niż woda
      const wetL = g.water.from <= 0.5 && g.waterRel > g.groundAt(0), wetR = g.water.to >= g.L - 0.5 && g.waterRel > g.groundAt(g.L);
      if (wetL || wetR) add('warn', `Woda ${g.water.label} (${fmt(g.water.abs)} m n.p.m.) sięga ${wetL && wetR ? 'obu przyczółków' : wetL ? 'lewego przyczółka' : 'prawego przyczółka'} — zalew jest szerszy niż most. Rozważ dłuższy most, przepusty w nasypie albo umocnienia. Na obszarach szczególnie zagrożonych powodzią WR-M-11 6.3 (6) nie zaleca skrzydeł wspornikowych — przyjmij ściany boczne stojące.`);
    }
    if (g.underside < ob.clearance) add('err', `Prześwit pod mostem ${fmt(g.underside)} m < wymagane ${fmt(ob.clearance)} m${src}. Podnieś niweletę albo obniż konstrukcję.`);
    else add('ok', `Prześwit ${fmt(g.underside)} m ≥ wymagane ${fmt(ob.clearance)} m${src}.`);
    if (isRoad && ob.clearance < OBSTACLES[ob.type].clearance) add('warn', `Skrajnia zmniejszona do ${fmt(ob.clearance)} m — dopuszczalne tylko w przypadkach z § 80 ust. 2 (np. do 4,20 m za zgodą zarządcy drogi i organu zarządzającego ruchem).`);
    const x0 = ob.center - ob.width / 2, x1 = ob.center + ob.width / 2;
    g.supports.slice(1, -1).forEach((x, i) => {
      if (x > x0 && x < x1) add(isRoad ? 'err' : 'warn',
        isRoad ? `Podpora ${i + 1} (x = ${fmt(x)} m) stoi na drodze pod mostem.` : `Podpora ${i + 1} (x = ${fmt(x)} m) stoi w korycie — utrudnia przepływ wody.`);
    });
    // podpory w zasięgu wody (koryto + teren zalewowy wybranego scenariusza)
    if (g.water) {
      const wet = g.supports.slice(1, -1).filter(x => x >= g.water.from && x <= g.water.to).length;
      if (wet > 0) add('warn', `W zasięgu wody ${g.water.label} stoi ${wet} ${wet === 1 ? 'podpora' : wet < 5 ? 'podpory' : 'podpór'} — fundament i podpora w wodzie lub na terenie zalewowym: okres użytkowania ≥ 150 lat (§ 106 ust. 1 pkt 1 lit. a rozp. MI, Dz.U. 2022 poz. 1518); uwzględnij rozmycie dna i krę.`);
    }
    if (x0 < 0 || x1 > g.L) add('err', 'Przeszkoda wychodzi poza przyczółki — wydłuż most albo przesuń przeszkodę.');
  }
  // Skos — reguły kciuka (bez konkretnego przepisu): do ~20° wpływ niewielki, powyżej rośnie znacząco
  if (g.skew > 35) add('warn', `Skos ${fmt(g.skew)}° — bardzo duży: duże reakcje w narożach rozwartych, skręcanie i odrywanie w narożach ostrych. QuickMost liczy jak most prosty — potrzebna analiza płytowa/rusztowa; rozważ mniejszy skos (dłuższy most).`);
  else if (g.skew > 20) add('warn', `Skos ${fmt(g.skew)}° — rozkład sił wyraźnie inny niż w moście prostym (większe reakcje w narożach rozwartych). Statyka QuickMost to przybliżenie mostu prostego.`);
  else if (g.skew > 0) add('ok', `Skos ${fmt(g.skew)}° — mały; zwykle liczy się jak most prosty. Podpory i przyczółki są dłuższe: ${fmt(g.Bs)} m zamiast ${fmt(g.B)} m.`);
  // --- Podpory i otoczenie wg WR-M-11 v02 i kart WR-M-21-1 ---
  const aL = abutmentShape(g, -1), aR = abutmentShape(g, 1);
  if (aL.pp) add('ok', `Płyty przejściowe: ${fmt(aL.pp.Lpp)} / ${fmt(aR.pp.Lpp)} m, gr. 0,30 m, spadek 10% względem niwelety (WR-M-11 6.6: ${g.onPiles ? 'na palach Lpp ≥ 6,0 m' : 'Lpp ≥ 0,6·Hpp i ≥ 4,0 m przy fundamencie bezpośrednim; na palach ≥ 6,0 m'}).`);
  // posadowienie
  if (g.onPiles) {
    const pl = quantities(m).piles;
    const ab = pl.list.filter(p => p.abut), pi = pl.list.filter(p => !p.abut);
    add('warn', `Grunt słaby — pale wiercone Ø${fmt(pl.d)} m, dł. ${fmt(pl.L)} m: przyczółki ${ab.map(p => p.n).join(' + ')}${pi.length ? `, podpory pośrednie ${pi.map(p => p.n).join(' + ')}` : ''} = ${pl.total} pali (${Math.round(pl.total * pl.L)} m). Liczba z reakcji podpory (max ${Math.round(Math.max(...pl.list.map(p => p.R)))} kN) przy przyjętej nośności pala ${PILE.Rd} kN — tylko szacunek do kosztu; długość i nośność pali daje dokumentacja geotechniczna.`);
  } else {
    add('ok', 'Posadowienie bezpośrednie na ławach z kart WR-M-21-1 — katalog zakłada piasek średni ID = 0,5, φ = 33° (np. Tab. Z1-8). Przy słabszym gruncie katalog każe zaprojektować posadowienie indywidualne: wybierz „Grunt słaby — pale”.');
  }
  const longWing = Math.max(aL.wingLen, aR.wingLen);
  if (longWing > WRM.wingMax + 1e-6) add('warn', `Skrzydło podwieszone ${fmt(longWing)} m — dłuższe niż zalecane 5,0 m (WR-M-11 6.3 (5)). Wysoki ustrój nośny podnosi stożek; rozważ ścianę boczną stojącą na fundamencie (karta Z8-SM).`);
  const x1st = g.supports.length > 2 ? g.supports[1] : null, xLast = g.supports.length > 2 ? g.supports[g.supports.length - 2] : null;
  if (g.spans.length === 1 && aL.xToe > aR.xToe) add('warn', `Stożki nasypów 1:1,5 spotykają się pod przęsłem (WR-M-11 6.3 (8)) — przęsło za krótkie do tej wysokości nasypu. Wydłuż przęsło albo obniż niweletę.`);
  else if (x1st != null && (aL.xToe > x1st || aR.xToe < xLast)) add('warn', `Stożek nasypu 1:1,5 sięga do podpory pośredniej (WR-M-11 6.3 (8)) — podpora zostanie częściowo zasypana; wydłuż przęsło skrajne.`);
  // stożek na drodze pod mostem (nad rzeką umocniony stożek przy brzegu to typowe rozwiązanie — bez ostrzeżenia)
  if (OBSTACLES[ob.type] && OBSTACLES[ob.type].road) {
    const x0 = ob.center - ob.width / 2, x1 = ob.center + ob.width / 2;
    if (aL.xToe > x0 || aR.xToe < x1) add('err',
      `Podnóże stożka nasypu (1:1,5) wchodzi na drogę pod mostem (lewe x = ${fmt(aL.xToe)} m, prawe x = ${fmt(aR.xToe)} m) — wydłuż most.`);
  }
  if (ob.type === 'rzeka') {
    if (ob.width <= 5) add('ok', `Ciek ${fmt(ob.width)} m — dla rozpiętości 1–5 m katalog WR-M-21-1 (diagram doboru, obiekt jednoprzęsłowy) wskazuje przepusty (Z1) — porównaj z typem „Przepust / mały most”.`);
    if (g.spans.length > 1 && ob.width <= 30) add('warn', `Koryto ${fmt(ob.width)} m ≤ 30 m — WR-M-11 4.2 (3) zaleca przekroczyć je jednym przęsłem i unikać podpór w nurcie.`);
    if (m.pierForm === 'slupy' && g.spans.length > 1) {
      const wetCols = g.supports.slice(1, -1).some(x => (g.water ? x >= g.water.from && x <= g.water.to : x > ob.center - ob.width / 2 && x < ob.center + ob.width / 2));
      if (wetCols) add('warn', 'Podpora słupowa w zasięgu wody — WR-M-11 4.2 (4): podpory w zasięgu oddziaływania wody miarodajnej powinny być pełnościenne (wybierz „ściana (filar)”).');
    }
  }
  const lowPier = Math.min(...g.pierHeights, Infinity);
  if (lowPier < 1.0) add('warn', `Podpora niższa niż 1 m (${fmt(lowPier)} m) — sprawdź, czy most nie powinien być przepustem lub nasypem.`);
  if (g.minUnderside < 0.3) add('err', `Spód konstrukcji schodzi do ${fmt(g.minUnderside)} m nad terenem przy przyczółku — podnieś niweletę albo zmniejsz spadek.`);
  if (Math.abs(g.grade) > 6 && (g.isFoot || g.walk > 0)) add('warn', `Spadek podłużny ${fmt(Math.abs(g.grade))}% — dla drogi dla pieszych max 6%; większy tylko bez pochylni, jeśli nie przekracza spadku jezdni, z poręczą i miejscem odpoczynku (§ 31 rozp. MI, Dz.U. 2022 poz. 1518).`);

  if (g.spans.length >= 3) {
    const r = g.spans[0] / g.spans[1], r2 = g.spans[g.spans.length - 1] / g.spans[g.spans.length - 2];
    [r, r2].forEach((v, i) => {
      if (v < 0.6 || v > 1.0) add('warn', `Przęsło skrajne ${i === 0 ? 'lewe' : 'prawe'} / sąsiednie = ${fmt(v)}. W belkach ciągłych typowo 0,7–0,85 — wtedy momenty są wyrównane.`);
    });
  }

  if (!g.isFoot) {
    // § 29 rozp. MI (Dz.U. 2022 poz. 1518): chodnik ≥ 1,80 m; w trudnych warunkach ≥ 1,00 m z mijankami
    [['lewy', m.sidewalkL], ['prawy', m.sidewalkR]].forEach(([side, w]) => {
      if (w > 0 && w < 1.0) add('err', `Chodnik ${side} ${fmt(w)} m — węższy niż 1,00 m, poniżej minimum nawet w trudnych warunkach (§ 29 ust. 2 rozp. MI, Dz.U. 2022 poz. 1518).`);
      else if (w > 0 && w < 1.8) add('warn', `Chodnik ${side} ${fmt(w)} m — przepisy wymagają co najmniej 1,80 m; 1,00 m tylko w trudnych warunkach i z miejscami do wymijania (§ 29 rozp. MI, Dz.U. 2022 poz. 1518).`);
    });
  } else if (g.walk < 2.5) {
    // § 42 ust. 4: droga dla pieszych i rowerów ≥ 3,00 m; na moście lub wiadukcie dopuszcza się ≥ 2,50 m
    add('err', `Szerokość kładki ${fmt(g.walk)} m < 2,50 m — minimum dla drogi dla pieszych i rowerów na moście (§ 42 ust. 4 rozp. MI, Dz.U. 2022 poz. 1518). Dla samego ruchu pieszego obowiązuje min. 1,80 m (§ 29).`);
  } else if (g.walk < 3.0) {
    add('ok', `Szerokość kładki ${fmt(g.walk)} m — dla ruchu pieszo-rowerowego standardowo 3,00 m, na moście dopuszcza się 2,50 m (§ 42 ust. 4 rozp. MI, Dz.U. 2022 poz. 1518).`);
  }

  const spacing = (g.B - 2 * CAP_W) / g.n;
  if (!g.isFoot && !g.isBox && spacing > 4.0) add('warn', `Rozstaw dźwigarów ~${fmt(spacing)} m — duży, płyta pomostu będzie gruba. Dodaj dźwigar.`);
  if (g.isBox && g.n === 1 && g.B > 18) add('warn', `Pomost ${fmt(g.B)} m na jednej skrzynce — wsporniki płyty wychodzą bardzo długie. Przy szerokości > 18 m zwykle dwie skrzynki (pole „liczba dźwigarów” = 2).`);
  if (g.isBox && g.maxSpan < 35) add('warn', `Skrzynka przy przęśle ${fmt(g.maxSpan)} m — zwykle opłaca się od ~40 m; przy krótszych przęsłach tańsze są belki prefabrykowane lub płyta.`);
  if (g.isFrame) {
    // Most zintegrowany: zmiany długości od temperatury przejmuje grunt za przyczółkami — długość i skos są ograniczone
    // (wartości orientacyjne z praktyki projektowej; brak jednej granicy w normie)
    if (g.L > 60) add('warn', `Rama zintegrowana o długości ${fmt(g.L)} m — powyżej ~60 m przemieszczenia od temperatury za przyczółkami są duże (pękanie nawierzchni). Rozważ łożyska i dylatacje.`);
    if (g.skew > 30) add('warn', `Rama zintegrowana ze skosem ${fmt(g.skew)}° — powyżej ~30° pojawia się obrót ustroju w planie od parcia gruntu; sprawdź w modelu przestrzennym.`);
    add('ok', 'Rama zintegrowana: bez łożysk i urządzeń dylatacyjnych. Momenty z dwóch skrajnych przypadków (końce przegubowe i utwierdzone): nad podporą gorszy, w przęśle średni (utwierdzenie częściowe ~50%).');
  }

  // --- Statyka dźwigara skrajnego ---
  const env = envelope(m);
  const G = env.girder;
  const pct = u => Math.round(u * 100) + '%';
  const lvl = u => (u > 1 ? 'err' : u > 0.85 ? 'warn' : 'ok');
  const who = g.isSlab ? 'pasma płyty' : g.isBox ? (g.n === 1 ? 'skrzynki' : 'skrzynki skrajnej') : 'dźwigara skrajnego';
  const fixTip = g.isSlab ? ' Zwiększ grubość płyty.' : g.isBox ? ' Zwiększ wysokość skrzynki h.' : ' Zwiększ h albo liczbę dźwigarów.';
  add(lvl(G.cap.bend), `Zginanie ${who}: wykorzystanie ${pct(G.cap.bend)} — ${G.cap.bendText}.${G.cap.bend > 1 ? fixTip : ''}`);
  add(lvl(G.cap.shear), `Ścinanie ${who}: wykorzystanie ${pct(G.cap.shear)} — ${G.cap.shearText}.`);
  const worst = G.defl.reduce((a, d) => (d.ratio < a.ratio ? d : a), G.defl[0]);
  if (worst && Number.isFinite(worst.ratio)) {
    const txt = `Ugięcie od ruchu w przęśle ${worst.span + 1}: ${fmt(worst.y * 1000)} mm = L/${Math.round(worst.ratio)}`;
    if (worst.ratio < 500) add('warn', `${txt} — więcej niż orientacyjne L/500 (reguła kciuka; norma nie podaje jednej granicy dla mostów drogowych). Zwiększ h.`);
    else add('ok', `${txt} (orientacyjnie ≤ L/500).`);
  }
  if (Number.isFinite(env.freq)) {
    const f = fmt(env.freq);
    if (g.isFoot && env.freq >= 1.6 && env.freq <= 2.4) add('err', `Częstotliwość drgań f₁ = ${f} Hz — w zakresie kroku pieszych (1,6–2,4 Hz). Kładka może się wyraźnie bujać — usztywnij ją.`);
    else if (g.isFoot && env.freq < 5) add('warn', `Częstotliwość drgań f₁ = ${f} Hz < 5 Hz — wg PN-EN 1990 zał. A2 trzeba sprawdzić komfort pieszych.`);
    else add('ok', `Częstotliwość drgań pionowych f₁ ≈ ${f} Hz.`);
  }
  // hydraulika mostu nad rzeką (WR-M-12) — js/bridgehydro.js
  bridgeHydroChecks(m, bridgeHydro(m, g)).forEach(c => out.push(c));
  jointChecks(joints(m, g)).forEach(c => out.push(c));   // dylatacje wg WR-M-71 (js/joints.js)
  bearingChecks(m, g, bearings(m, g)).forEach(c => out.push(c));   // łożyska wg WR-M-71 rozdz. 4 (js/bearings.js)
  barrierChecks(m, g, g.L + 2 * abutmentShape(g, 1).deckEnd).forEach(c => out.push(c));   // bariery wg WR-M-71 12.2 (js/barriers.js)
  accessChecks(m, g).forEach(c => out.push(c));   // schody i chodnik dla obsługi (js/access.js)
  netChecks(m, g).forEach(c => out.push(c));      // kolizje sieci z fundamentami i wykopami (js/sieci.js)
  siteChecks(m).forEach(c => out.push(c));        // uzbrojenie terenu i plan miejscowy z Geoportalu (js/otoczenie.js)
  if (!g.isFoot) {
    const d = deckDrainage(g);
    out.push({ level: 'ok', text: `Odwodnienie: spadek podłużny ${String(round(d.slope, 2)).replace('.', ',')}% → wpusty co ≤ ${d.s} m przy obu krawężnikach, ${d.perSide} szt. na stronę${d.extra ? ' + po 2 przed dylatacją od strony napływu (pochylenie > 5%, 10.2.2 (8))' : ''} = ${d.n} szt. (WR-M-71 10.2.2 (7); w wytycznych oba warunki zapisano „> 2,0%” — przyjęto 15 m przy spadku ≤ 2,0%).` });
  }
  return out;
}

// Punkt odniesienia: całe inwestycje mostowe w Polsce 2024–26 (z dojazdami, objazdem, rozbiórką),
// wyliczone z kosztów i wymiarów opublikowanych obiektów — wartości przybliżone (sprawdzone 2026-12-18).
export const BENCHMARK = {
  road: { lo: 10000, hi: 20000, text: 'mosty drogowe w PL 2024–26: ok. 10–20 tys. zł/m² (cała inwestycja, m.in. Narew-Wizna ~18 tys., Piła DK10 ~13 tys.)' },
  foot: { lo: 15000, hi: 25000, text: 'kładki w PL 2023–26: ok. 15–25 tys. zł/m² (np. Modlnica nad S52 ~21 tys.)' },
};

export function fmtPLN(v) {
  return Math.round(v).toLocaleString('pl-PL') + ' zł';
}

// Dylatacje płyty pomostu wg WR-M-71 (js/joints.js): przemieszczenia końców od punktu stałego i typ zabezpieczenia
export function joints(m, g = geometry(m)) {
  if (g.isFrame) return null;   // rama zintegrowana: bez urządzeń dylatacyjnych (zmiany długości przejmuje grunt za przyczółkami)
  return expansionJoints(m, g);
}

// Zestawienie łożysk w liniach podpór (js/bearings.js): reakcje z obwiedni MES, przesuwy od punktu stałego
export function bearings(m, g = geometry(m)) {
  if (m.type === 'przepust' || g.isFrame) return null;   // rama zintegrowana nie ma łożysk
  return bearingSchedule(m, g, envelope(m), joints(m, g));
}
