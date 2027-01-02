// model.js — szablony mostów, zapis/odczyt projektu (przeglądarka, plik, link).
import { PAINTS } from './paint.js';
import { defaultModel } from './calc.js';
import { CULVERTS, CULVERT_KINDS, hydroSettings } from './culvert.js';
import { bridgeHydroSettings } from './bridgehydro.js';
import { jointsSettings } from './joints.js';
import { cleanNets } from './sieci.js';
import { cleanDocs } from './dokumenty.js';

export const TEMPLATES = [
  {
    id: 'kladka',
    title: 'Kładka nad potokiem',
    desc: 'Jedno przęsło 32 m, stalowa, 3,5 m szerokości, dźwigary 1,7 m (sztywniej — przeciw drganiom).',
    model: { name: 'Kładka nad potokiem', type: 'kladka', spans: [32], deckLevel: 4.0, lanes: 0, laneWidth: 3.5, shoulder: 0,
      sidewalkL: 3.5, sidewalkR: 0, slabThk: 0.18, girderCount: 0, girderH: 1.7, // wyżej niż L/25: drgania
      obstacle: { type: 'rzeka', center: 16, width: 10, clearance: 1.0 }, prices: {} },
  },
  {
    id: 'plytowy',
    title: 'Most płytowy nad rowem',
    desc: 'Płyta żelbetowa 10 m, najprostsza konstrukcja na krótkie przęsła; dwa pasy po 3 m, chodnik 2 m.',
    model: { name: 'Most płytowy nad rowem', type: 'plytowy', spans: [10], deckLevel: 3.0, lanes: 2, laneWidth: 3.0, shoulder: 0.5,
      sidewalkL: 2.0, sidewalkR: 0, slabThk: 0.22, girderCount: 0, girderH: 0,
      obstacle: { type: 'rzeka', center: 5, width: 4, clearance: 1.0 }, prices: {} },
  },
  {
    id: 'przepust',
    title: 'Przepust pod drogą gminną',
    desc: 'Potok 2 m: prefabrykowany przepust dobrany z kart WR-M Z1, dwa pasy po 3 m, nasyp 1:1,5.',
    model: { name: 'Przepust pod drogą gminną', type: 'przepust', spans: [10], deckLevel: 3.5, lanes: 2, laneWidth: 3.0, shoulder: 0.5,
      sidewalkL: 0, sidewalkR: 0, slabThk: 0.22, girderCount: 0, girderH: 0, culvert: { kind: 'auto', size: 'auto' },
      // przykładowa hydraulika (WR-M-12): Q1% 2 m³/s, woda za przepustem 0,3 m, brzeg 1,8 m nad dnem
      hydro: { Q: 2.0, H2: 0.3, H1max: 1.8, slope: 0.5, inlet: 'portal', road: 'LD' },
      obstacle: { type: 'rzeka', center: 5, width: 2, clearance: 1.0 }, prices: {} },
  },
  {
    id: 'gminny',
    title: 'Mały most na drodze gminnej',
    desc: 'Żelbet, jedno przęsło 12 m, dwa pasy po 3 m, chodnik 2 m z jednej strony.',
    model: { name: 'Most na drodze gminnej', type: 'zelbet', spans: [12], deckLevel: 3.5, lanes: 2, laneWidth: 3.0, shoulder: 0.5,
      sidewalkL: 2.0, sidewalkR: 0, slabThk: 0.22, girderCount: 0, girderH: 0,
      obstacle: { type: 'rzeka', center: 6, width: 6, clearance: 1.0 }, prices: {} },
  },
  {
    id: 'wiadukt',
    title: 'Wiadukt nad drogą ekspresową',
    desc: 'Belki strunobetonowe, 3 przęsła 24–30–24 m, przeszkoda 14 m.',
    model: { ...defaultModel(), name: 'Wiadukt nad drogą ekspresową' },
  },
  {
    id: 'rama',
    title: 'Wiadukt ramowy nad drogą lokalną',
    desc: 'Rama żelbetowa zintegrowana 24 m: bez łożysk i dylatacji, najtańsza w utrzymaniu.',
    model: { name: 'Wiadukt ramowy nad drogą lokalną', type: 'ramowy', spans: [24], deckLevel: 6.0, lanes: 2, laneWidth: 3.5, shoulder: 1.0,
      sidewalkL: 2.0, sidewalkR: 0, slabThk: 0.22, girderCount: 0, girderH: 0,
      obstacle: { type: 'droga', center: 12, width: 7, clearance: 4.5 }, prices: {} },
  },
  {
    id: 'estakada',
    title: 'Estakada skrzynkowa',
    desc: 'Skrzynka sprężona, 4 przęsła 45–60–60–45 m nad doliną z rzeką; jeden dźwigar na cały przekrój.',
    model: { name: 'Estakada skrzynkowa', type: 'skrzynkowy', spans: [45, 60, 60, 45], deckLevel: 14.0, lanes: 2, laneWidth: 3.5, shoulder: 1.0,
      sidewalkL: 2.0, sidewalkR: 2.0, slabThk: 0.25, girderCount: 0, girderH: 0,
      obstacle: { type: 'rzeka', center: 75, width: 40, clearance: 1.5 }, prices: {} },
  },
  {
    id: 'rzeka',
    title: 'Most przez rzekę',
    desc: 'Stalowo-betonowy, 3 przęsła 40–55–40 m, koryto 45 m.',
    model: { name: 'Most przez rzekę', type: 'zespolony', spans: [40, 55, 40], deckLevel: 9.0, lanes: 2, laneWidth: 3.5, shoulder: 0.5,
      sidewalkL: 2.5, sidewalkR: 2.5, slabThk: 0.25, girderCount: 0, girderH: 0,
      obstacle: { type: 'rzeka', center: 67.5, width: 45, clearance: 1.5 }, prices: {} },
  },
];

export const clone = o => JSON.parse(JSON.stringify(o));

// Uzupełnia brakujące pola (np. stary plik) wartościami domyślnymi.
// Zabezpiecza też przed zepsutym plikiem/linkiem: złe liczby -> wartości domyślne, zakresy przycięte.
const RANGES = { deckLevel: [1, 60], girderH: [0, 6], girderCount: [0, 30], slabThk: [0.15, 0.5], lanes: [0, 6],
  laneWidth: [2.5, 5], shoulder: [0, 3], sidewalkL: [0, 6], sidewalkR: [0, 6], grade: [-8, 8], settlement: [0, 100], skew: [0, 45] };
const num = (v, def, [lo, hi] = [-Infinity, Infinity]) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
export function normalize(m) {
  const d = defaultModel();
  m = m && typeof m === 'object' ? m : {};
  const out = { ...d, ...m };
  for (const k in RANGES) out[k] = num(out[k], d[k], RANGES[k]);
  out.lanes = Math.round(out.lanes); out.girderCount = Math.round(out.girderCount);
  if (!['plytowy', 'ramowy', 'zelbet', 'sprezony', 'skrzynkowy', 'zespolony', 'kladka', 'przepust'].includes(out.type)) out.type = d.type;
  const cv = m.culvert || {};
  out.culvert = { kind: CULVERT_KINDS[cv.kind] ? cv.kind : 'auto', size: CULVERTS.some(c => c.id === cv.size) ? cv.size : 'auto' };
  out.hydro = hydroSettings(m);   // hydraulika przepustu (WR-M-12)
  out.bhydro = bridgeHydroSettings(m);   // hydraulika mostu (WR-M-12)
  out.joints = jointsSettings(m);         // punkt stały do dylatacji (WR-M-71)
  const fd = m.found || {};
  out.found = { soil: fd.soil === 'slaby' ? 'slaby' : 'katalog', pileL: num(fd.pileL, 15, [6, 40]) };
  if (!['sciana', 'slupy'].includes(out.pierForm)) out.pierForm = 'sciana';
  out.name = String(out.name || d.name).slice(0, 80);
  if (!PAINTS.some(p => p.id === out.paint)) out.paint = d.paint;
  const ob = { ...d.obstacle, ...(m.obstacle || {}) };
  out.obstacle = {
    type: ['brak', 'droga', 'droga_as', 'rzeka'].includes(ob.type) ? ob.type : 'brak',
    center: num(ob.center, d.obstacle.center), width: num(ob.width, d.obstacle.width, [1, 500]),
    clearance: num(ob.clearance, d.obstacle.clearance, [0, 20]),
  };
  out.prices = {};
  Object.entries(m.prices || {}).forEach(([k, v]) => { if (Number.isFinite(Number(v))) out.prices[k] = Number(v); });
  const spans = (Array.isArray(m.spans) ? m.spans : []).map(Number).filter(Number.isFinite).map(v => Math.min(300, Math.max(3, v))).slice(0, 15);
  out.spans = spans.length ? spans : d.spans.slice();
  // Teren z Geoportalu: [[x, dh], ...] rosnąco po x; inaczej teren płaski
  const ter = Array.isArray(m.terrain) ? m.terrain.filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).map(p => [Number(p[0]), Number(p[1])]) : [];
  out.terrain = ter.length > 1 && ter.length <= 1000 && ter.every((p, i) => i === 0 || p[0] > ter[i - 1][0]) ? ter : null;
  out.site = out.terrain ? cleanSite(m.site) : null;
  // Poziom wody: nmt (lustro wody z dnia nalotu), q10 / q1 / q02 (mapy zagrożenia powodziowego), manual (własna rzędna m n.p.m.)
  const w = m.water || {};
  out.water = { mode: ['nmt', 'q10', 'q1', 'q02', 'manual'].includes(w.mode) ? w.mode : 'nmt',
    manual: Number.isFinite(Number(w.manual)) ? Number(w.manual) : 0 };
  out.fee = cleanFee(m.fee);
  out.tender = cleanTender(m.tender);
  out.nets = cleanNets(m.nets);           // sieci wpisane ręcznie (js/sieci.js)
  out.docs = cleanDocs(m.docs);           // dokumenty: odpowiedzi, statusy, harmonogram (js/dokumenty.js)
  return out;
}

// Ustawienia wyceny projektu (fee.js)
function cleanFee(f) {
  f = f && typeof f === 'object' ? f : {};
  const extras = {};
  Object.entries(f.extras || {}).forEach(([k, v]) => { if (/^[a-z]{2,20}$/.test(k) && Number.isFinite(Number(v)) && Number(v) > 0) extras[k] = Math.min(1e8, Number(v)); });
  return {
    cat: ['auto', 'I', 'II', 'III'].includes(f.cat) ? f.cat : 'auto',
    level: ['min', 'mid', 'max'].includes(f.level) ? f.level : 'mid',
    concept: f.concept !== false,
    road: ['none', 'as', 'gp', 'g', 'ulica'].includes(f.road) ? f.road : 'none',
    roadWRB: Number.isFinite(Number(f.roadWRB)) ? Math.min(1e10, Math.max(0, Number(f.roadWRB))) : 0,
    extras,
  };
}

// Co wyczytano z dokumentów przetargu (tender.js): tylko krótkie teksty
function cleanTender(t) {
  if (!t || typeof t !== 'object') return null;
  const str = (v, n = 120) => String(v == null ? '' : v).slice(0, n);
  return {
    files: (Array.isArray(t.files) ? t.files : []).slice(0, 10).map(s => str(s, 80)),
    title: str(t.title, 200),
    scope: (Array.isArray(t.scope) ? t.scope : []).slice(0, 20).map(s => str(s, 80)),
    date: str(t.date, 10),
  };
}

// Lokalizacja: punkty początku i końca mostu, wysokość odniesienia, działki (tylko proste pola tekstowe)
function cleanSite(s) {
  if (!s || typeof s !== 'object') return null;
  const pt = p => (p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)) ? { lat: Number(p.lat), lon: Number(p.lon) } : null);
  const a = pt(s.a), b = pt(s.b);
  if (!a || !b) return null;
  const str = v => String(v == null ? '' : v).slice(0, 80);
  const parcels = (Array.isArray(s.parcels) ? s.parcels : []).slice(0, 60).map(p => ({
    id: str(p.id), nr: str(p.nr), obreb: str(p.obreb), gmina: str(p.gmina), pow: str(p.pow), woj: str(p.woj), from: Number(p.from) || 0,
  }));
  // siatka terenu: wymiary + wysokości (względem h0), do 6000 punktów
  let grid = null;
  const gd = s.grid;
  if (gd && Array.isArray(gd.h) && [gd.x0, gd.x1, gd.z0, gd.z1].every(v => Number.isFinite(Number(v)))) {
    const nx = Math.round(Number(gd.nx)), nz = Math.round(Number(gd.nz));
    if (nx >= 2 && nz >= 2 && nx * nz === gd.h.length && gd.h.length <= 10000 && gd.h.every(v => Number.isFinite(Number(v)))) {
      grid = { x0: Number(gd.x0), x1: Number(gd.x1), nx, z0: Number(gd.z0), z1: Number(gd.z1), nz, h: gd.h.map(Number) };
    }
  }
  // strefy powodziowe: poziomy wody (m n.p.m.) dla scenariuszy q10 / q1 / q02
  let flood = null;
  if (s.flood && s.flood.levels) {
    const lv = {};
    ['q10', 'q1', 'q02'].forEach(k => {
      const v = s.flood.levels[k];
      lv[k] = v && Number.isFinite(Number(v.level)) ? { level: Number(v.level), from: Number(v.from) || 0, to: Number(v.to) || 0,
        beyondStart: !!v.beyondStart, beyondEnd: !!v.beyondEnd } : null;
    });
    flood = { levels: lv, date: str(s.flood.date), failed: Number(s.flood.failed) || 0 };
  }
  return { a, b, h0: Number(s.h0) || 0, length: Number(s.length) || 0, parcels, date: str(s.date), label: str(s.label), grid, flood,
    osm: cleanOsm(s.osm), utilities: cleanUtilities(s.utilities), mpzp: cleanPlan(s.mpzp) };
}

// Uzbrojenie terenu w osi mostu (js/otoczenie.js): rodzaj sieci -> liczba punktów, położenia, nazwy
const UTIL_KEYS = ['woda', 'kan', 'elektr', 'gaz', 'cieplo', 'tele', 'inna'];
function cleanUtilities(u) {
  if (!u || typeof u !== 'object') return null;
  const kinds = {};
  UTIL_KEYS.forEach(k => {
    const e = u.kinds && u.kinds[k];
    if (!e) return;
    kinds[k] = { n: Math.max(0, Math.round(Number(e.n) || 0)), at: (Array.isArray(e.at) ? e.at : []).slice(0, 40).map(Number).filter(Number.isFinite),
      names: (Array.isArray(e.names) ? e.names : []).slice(0, 6).map(v => String(v).slice(0, 60)) };
  });
  const n = v => Math.max(0, Math.round(Number(v) || 0));
  return { kinds, points: n(u.points), failed: n(u.failed), empty: n(u.empty), step: Number(u.step) || 0, date: String(u.date || '').slice(0, 10) };
}
// Plan miejscowy w miejscu mostu (js/otoczenie.js)
function cleanPlan(p) {
  if (!p || typeof p !== 'object') return null;
  const str = (v, k = 160) => String(v == null ? '' : v).slice(0, k);
  if (!p.found) return { found: false };
  return { found: true, name: str(p.name), symbol: str(p.symbol, 40), purpose: str(p.purpose), act: str(p.act, 80),
    www: /^https?:\/\//i.test(String(p.www || '')) ? str(p.www, 300) : '', at: str(p.at, 30), raw: str(p.raw, 300) };
}

// Drogi i wody z OpenStreetMap (do rzutu z góry): tylko punkty i kilka prostych opisów, z limitami
function cleanOsm(o) {
  if (!o || typeof o !== 'object') return null;
  const str = v => String(v == null ? '' : v).slice(0, 60);
  const TAGS = ['highway', 'name', 'ref', 'unsigned_ref', 'bridge', 'lanes', 'width', 'waterway', 'natural', 'water'];
  let budget = 6000;                                     // razem najwyżej tyle punktów (rozmiar linku)
  const list = arr => (Array.isArray(arr) ? arr : []).slice(0, 80).map(f => {
    const pts = (Array.isArray(f && f.pts) ? f.pts : []).filter(p => Array.isArray(p) && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
      .slice(0, Math.max(0, budget)).map(p => [Number(p[0]), Number(p[1])]);
    budget -= pts.length;
    const tags = {};
    TAGS.forEach(k => { if (f.tags && f.tags[k] != null) tags[k] = str(f.tags[k]); });
    return { tags, pts };
  }).filter(f => f.pts.length > 1);
  const out = { roads: list(o.roads), rivers: list(o.rivers), areas: list(o.areas) };
  return out.roads.length || out.rivers.length || out.areas.length ? out : null;
}

const KEY = 'quickmost.project';
export function saveLocal(m) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { /* tryb prywatny */ } }
export function loadLocal() {
  try { const s = localStorage.getItem(KEY); return s ? normalize(JSON.parse(s)) : null; } catch (e) { return null; }
}

// Historia "cofnij" też przetrwa odświeżenie strony (ostatnie 30 kroków).
const HKEY = 'quickmost.history';
export function saveHistory(hist, idx) {
  try { const from = Math.max(0, hist.length - 30); localStorage.setItem(HKEY, JSON.stringify({ hist: hist.slice(from), idx: idx - from })); } catch (e) { /* pełna pamięć */ }
}
export function loadHistory() {
  try {
    const h = JSON.parse(localStorage.getItem(HKEY) || 'null');
    if (!h || !Array.isArray(h.hist) || !h.hist.length) return null;
    const hist = h.hist.map(normalize);
    return { hist, idx: Math.min(hist.length - 1, Math.max(0, h.idx | 0)) };
  } catch (e) { return null; }
}

// Link do udostępnienia: cały projekt zakodowany w części #p=... adresu (nic nie idzie na serwer).
export function toHash(m) {
  const json = JSON.stringify(m);
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json)));
  return '#p=' + b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromHash(hash) {
  const mt = /#p=([A-Za-z0-9_-]+)/.exec(hash || '');
  if (!mt) return null;
  try {
    let b64 = mt[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return normalize(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (e) { return null; }
}

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
