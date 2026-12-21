// fee.js — wycena SAMEGO PROJEKTU (dokumentacji), nie budowy.
// Podstawa: rozporządzenie Ministra Rozwoju i Technologii z 20 grudnia 2021 r. (Dz.U. 2021 poz. 2458), obowiązuje od 1.01.2022,
// bez zmian (sprawdzone w API Sejmu 2026-12-21):
//  § 10 ust. 1  WPP = W% × WRB  (planowane koszty prac projektowych = wskaźnik procentowy × planowane koszty robót budowlanych)
//  § 10 ust. 6  podział na fazy: koncepcja 7–15%, projekt budowlany 30–45%, projekt wykonawczy 40–60% (razem 100%)
//  § 10 ust. 7  bez koncepcji — udział pozostałych faz zwiększa się proporcjonalnie do 100%
//  § 10 ust. 5  WPP NIE obejmuje danych wyjściowych (mapy, geologia, operaty środowiskowe, inwentaryzacje)
//  załącznik, cz. III (obiekty inżynierskie) i cz. II.B (budownictwo drogowe) — zakresy W%.
// Rozporządzenie służy zamawiającemu do oszacowania wartości zamówienia; oferty projektantów bywają niższe lub wyższe.

import { geometry } from './calc.js';
import { pickCulvert } from './culvert.js';

export const FEE_ACT = 'rozp. MRiT z 20.12.2021 (Dz.U. 2021 poz. 2458)';

export const FEE_CATS = {
  I: { range: [3.0, 4.5], label: 'Kat. I', desc: 'mosty belkowe i płytowe statycznie wyznaczalne, mosty drewniane, przejścia wielopoziomowe dla pieszych' },
  II: { range: [4.5, 6.0], label: 'Kat. II', desc: 'mosty belkowe i płytowe statycznie niewyznaczalne, kratownicowe i ramowe; wiadukty, tunele' },
  III: { range: [5.5, 7.5], label: 'Kat. III', desc: 'mosty łukowe, wiszące i podwieszone; wielopoziomowe wiadukty i węzły; wiadukty o znacznej wysokości (h ≥ 8 m)' },
};
// cz. II.B — dojazdy (gdy w zamówieniu jest też droga)
export const ROAD_CATS = {
  as: { range: [3.0, 5.0], label: 'Autostrady, drogi ekspresowe' },
  gp: { range: [2.5, 4.5], label: 'Drogi klasy GP' },
  g: { range: [2.5, 4.0], label: 'Drogi klasy G i niższych klas' },
  ulica: { range: [2.5, 5.0], label: 'Ulice bez względu na klasę' },
};
export const PHASES = [
  { key: 'koncepcja', label: 'Projekt koncepcyjny', range: [7, 15], def: 10 },
  { key: 'pb', label: 'Projekt budowlany', range: [30, 45], def: 40 },
  { key: 'pw', label: 'Projekt wykonawczy', range: [40, 60], def: 50 },
];
// Opracowania poza WPP. Pierwsze pięć wymienia wprost § 10 ust. 5; dwa ostatnie to typowe pozycje przetargów,
// o których rozporządzenie nie mówi. Kwot nie podpowiadamy — wpisuje je użytkownik (np. z ofert).
export const EXTRAS = [
  { key: 'mapa', label: 'Mapa do celów projektowych (i do celów prawnych)', act: true },
  { key: 'geologia', label: 'Dokumentacja geologiczno-inżynierska / badania podłoża', act: true },
  { key: 'srodowisko', label: 'Operaty ochrony środowiska (np. karta informacyjna przedsięwzięcia)', act: true },
  { key: 'inwentaryzacja', label: 'Inwentaryzacja obiektów i zagospodarowania terenu', act: true },
  { key: 'zielen', label: 'Inwentaryzacja i waloryzacja zieleni', act: true },
  { key: 'wodnoprawny', label: 'Operat wodnoprawny (pozwolenie wodnoprawne)', act: false },
  { key: 'nadzor', label: 'Nadzór autorski', act: false },
];
export const LEVELS = { min: 'dolna granica', mid: 'środek zakresu', max: 'górna granica' };

export function defaultFee() {
  return { cat: 'auto', level: 'mid', concept: true, road: 'none', roadWRB: 0, extras: {} };
}

// Kategoria obiektu z modelu (propozycja — użytkownik może zmienić):
//  jedno przęsło = belka swobodnie podparta (statycznie wyznaczalna) -> I; kilka przęseł ciągłych -> II;
//  wiadukt nad drogą o wysokości ≥ 8 m -> III.
export function autoCategory(m, g) {
  if (m.type === 'przepust') {
    // rama Z1-5 jest statycznie niewyznaczalna (kat. II wymienia mosty ramowe); prefabrykowany przepust — założenie
    const it = pickCulvert(m, g || geometry(m));
    return it.kind === 'ramowy' ? { cat: 'II', why: 'mały most ramowy (rama monolityczna, statycznie niewyznaczalna)' }
      : { cat: 'I', why: 'przepust prefabrykowany z katalogu — przyjęto kat. I; sprawdź klasyfikację w załączniku rozporządzenia' };
  }
  const n = m.spans.length;
  // wysokość obiektu: niweleta nad najniższym terenem pod mostem (próbki co ~1/40 długości)
  let h = m.deckLevel;
  if (g && g.levelAt && g.groundAt) {
    h = 0;
    for (let i = 0; i <= 40; i++) { const x = g.L * i / 40; h = Math.max(h, g.levelAt(x) - g.groundAt(x)); }
  }
  const overRoad = m.obstacle && (m.obstacle.type === 'droga' || m.obstacle.type === 'droga_as');
  if (overRoad && h >= 8) return { cat: 'III', why: `wiadukt o wysokości ok. ${Math.round(h * 10) / 10} m (≥ 8 m)` };
  if (n === 1) return { cat: 'I', why: m.type === 'kladka' ? 'kładka jednoprzęsłowa — belka swobodnie podparta (statycznie wyznaczalna)' : 'jedno przęsło — belka swobodnie podparta (statycznie wyznaczalna)' };
  if (overRoad) return { cat: 'II', why: `wiadukt, ${n} przęsła` };
  return { cat: 'II', why: `${n} przęsła jako belka ciągła (statycznie niewyznaczalna). Przy przęsłach swobodnie podpartych wybierz kat. I` };
}

const pick = ([lo, hi], level) => level === 'min' ? lo : level === 'max' ? hi : (lo + hi) / 2;

// Główne liczenie. wrb = planowane koszty robót budowlanych netto [zł] (z kosztorysu mostu).
export function designFee(m, wrb, g) {
  const f = { ...defaultFee(), ...(m.fee || {}) };
  const auto = autoCategory(m, g);
  const cat = FEE_CATS[f.cat] ? f.cat : auto.cat;
  const W = pick(FEE_CATS[cat].range, f.level);
  const bridge = W / 100 * wrb;
  let road = null;
  if (ROAD_CATS[f.road] && f.roadWRB > 0) {
    const Wr = pick(ROAD_CATS[f.road].range, f.level);
    road = { label: ROAD_CATS[f.road].label, W: Wr, wrb: f.roadWRB, value: Wr / 100 * f.roadWRB };
  }
  const wpp = bridge + (road ? road.value : 0);           // § 10 ust. 4: suma dla obiektów
  const ph = PHASES.filter(p => f.concept || p.key !== 'koncepcja');
  const sum = ph.reduce((a, p) => a + p.def, 0);
  const phases = ph.map(p => ({ ...p, pct: p.def / sum * 100, value: wpp * p.def / sum }));
  const extras = EXTRAS.map(e => ({ ...e, value: Math.max(0, Number(f.extras[e.key]) || 0) }));
  const extrasSum = extras.reduce((a, e) => a + e.value, 0);
  const net = wpp + extrasSum;
  return { cat, auto, catInfo: FEE_CATS[cat], level: f.level, W, wrb, bridge, road, wpp, phases, extras, extrasSum,
    net, vat: net * 0.23, gross: net * 1.23, concept: f.concept };
}
