// geo.js — dane z Geoportalu (GUGiK): wysokości terenu (NMT), działki (ULDK), wyszukiwanie adresu (UUG).
// Wszystkie usługi są darmowe i pozwalają na zapytania z przeglądarki (CORS: *) — sprawdzone 2026-12-20.
// Funkcje przeliczeń są czyste (bez sieci), więc testujemy je w Node.

// ---------- Przeliczenie WGS84 (GPS) -> PL-1992 (EPSG:2180) ----------
// Odwzorowanie Gaussa-Krügera, elipsoida GRS80, południk 19°, skala 0,9993, przesunięcia 500 000 / -5 300 000.
// Szeregi Krügera (dokładność milimetrowa w Polsce).
const A_GRS80 = 6378137, F_GRS80 = 1 / 298.257222101;
export function toPL1992(lat, lon) {
  const n = F_GRS80 / (2 - F_GRS80);
  const A = A_GRS80 / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
  const phi = lat * Math.PI / 180, dl = (lon - 19) * Math.PI / 180;
  const e2n = 2 * Math.sqrt(n) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - e2n * Math.atanh(e2n * Math.sin(phi)));
  const xi = Math.atan(t / Math.cos(dl));
  const eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let E = eta, N = xi;
  for (let j = 1; j <= 3; j++) {
    E += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    N += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
  }
  // w geodezji x = północ, y = wschód (tak też chce usługa NMT)
  return { x: -5300000 + 0.9993 * A * N, y: 500000 + 0.9993 * A * E };
}

// Odległość dwóch punktów GPS w metrach (w płaskim układzie PL-1992 — dla mostu w zupełności dokładne)
export function distance(a, b) {
  const p = toPL1992(a.lat, a.lon), q = toPL1992(b.lat, b.lon);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

// Punkty co `step` metrów na odcinku a–b, z zapasem `ext` metrów przed i za mostem (na nasypy)
export function sampleLine(a, b, step = 1, ext = 0) {
  const L = distance(a, b);
  const n = Math.max(2, Math.ceil((L + 2 * ext) / step) + 1);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const s = -ext + (L + 2 * ext) * i / (n - 1);     // odległość od początku mostu
    const f = s / L;
    pts.push({ s, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
  }
  return { L, pts };
}

// ---------- Usługi sieciowe ----------
const NMT = 'https://services.gugik.gov.pl/nmt/';
const ULDK = 'https://uldk.gugik.gov.pl/';
const UUG = 'https://services.gugik.gov.pl/uug/';

async function getText(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Geoportal odpowiedział błędem ${r.status}`);
  return r.text();
}

// Profil terenu wzdłuż mostu: [{s, h}] — h w m n.p.m. (NMT, siatka 1 m z lotniczego skanowania laserowego)
export async function fetchProfile(a, b, { step = 1, ext = 15, retry = 2 } = {}) {
  const { L, pts } = sampleLine(a, b, step, ext);
  const out = [];
  for (let i = 0; i < pts.length; i += 250) {                 // usługa przyjmuje listę punktów — po 250
    const chunk = pts.slice(i, i + 250);
    const list = chunk.map(p => { const q = toPL1992(p.lat, p.lon); return `${q.x.toFixed(2)} ${q.y.toFixed(2)}`; }).join(',');
    const txt = await getText(`${NMT}?request=GetHByPointList&list=${encodeURIComponent(list)}`);
    const hs = txt.trim().split(',').map(t => Number(t.trim().split(/\s+/)[2]));
    if (hs.length !== chunk.length || hs.some(h => !Number.isFinite(h))) throw new Error('NMT zwrócił niepełne dane — spróbuj ponownie.');
    chunk.forEach((p, k) => out.push({ s: p.s, h: hs[k] }));
  }
  // usługa czasem oddaje chwilowo same zera także w Polsce — próbujemy jeszcze dwa razy
  if (out.every(p => p.h === 0) && retry > 0) { await new Promise(r => setTimeout(r, 2500)); return fetchProfile(a, b, { step, ext, retry: retry - 1 }); }
  if (out.every(p => p.h === 0)) throw new Error('Brak danych wysokościowych — czy punkty leżą w Polsce?');
  return { L, profile: out };
}

// Działka w punkcie (ULDK). Zwraca null, gdy w tym miejscu nie ma działki ewidencyjnej.
// ULDK bywa nierówny (0,2 s albo 10 s na to samo zapytanie) — limit czasu i jedna ponowna próba.
async function getTextTimeout(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.text(); }
  finally { clearTimeout(t); }
}
export async function parcelAt(lat, lon) {
  const url = `${ULDK}?request=GetParcelByXY&xy=${lon},${lat},4326&result=id,voivodeship,county,commune,region,parcel`;
  const txt = await getTextTimeout(url, 6000).catch(() => getTextTimeout(url, 8000));
  const lines = txt.trim().split('\n');
  if (lines[0].trim() !== '0' || !lines[1]) return null;
  const [id, woj, pow, gmina, obreb, nr] = lines[1].split('|');
  return { id, woj, pow, gmina, obreb, nr };
}

// Działka po nazwie obrębu i numerze, np. „Piła 720/4” (tak przyjmuje ULDK). Może być kilka wyników
// (ten sam obręb w różnych gminach). Zwraca [{ id, woj, pow, gmina, obreb, nr, bbox:[lonMin, latMin, lonMax, latMax] }].
export async function parcelByName(q) {
  const url = `${ULDK}?request=GetParcelByIdOrNr&id=${encodeURIComponent(q)}&result=id,voivodeship,county,commune,region,parcel,geom_extent&srid=4326`;
  const txt = await getTextTimeout(url, 10000).catch(() => getTextTimeout(url, 15000));
  const lines = txt.trim().split('\n');
  if (!/^\d+$/.test(lines[0].trim()) || lines[0].trim() === '0') return [];
  return lines.slice(1).filter(l => l.includes('|')).map(l => {
    const [id, woj, pow, gmina, obreb, nr, ext] = l.split('|');
    const bbox = (ext || '').split(',').map(Number);
    return { id, woj, pow, gmina, obreb, nr, bbox: bbox.length === 4 && bbox.every(Number.isFinite) ? bbox : null };
  });
}

// Działki przecinane przez most: sprawdzamy punkty co ~5 m (najwyżej 40 punktów) i zbieramy różne działki.
// Zapytania idą po 6 naraz — jedno wolne nie blokuje reszty. Zwraca też liczbę punktów, których nie udało się sprawdzić.
export async function fetchParcels(a, b, { step = 5, onProgress } = {}) {
  const L = distance(a, b);
  const { pts } = sampleLine(a, b, Math.max(step, L / 40), 0);
  const res = new Array(pts.length);
  let next = 0, done = 0, failed = 0;
  async function worker() {
    while (next < pts.length) {
      const i = next++;
      res[i] = await parcelAt(pts[i].lat, pts[i].lon).catch(() => { failed++; return null; });
      done++;
      if (onProgress) onProgress(done, pts.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, pts.length) }, worker));
  const found = new Map();
  res.forEach((p, i) => { if (p && !found.has(p.id)) found.set(p.id, { ...p, from: pts[i].s }); });
  const list = [...found.values()];
  list.failed = failed;
  return list;
}

// ---------- Siatka terenu (NMT) wokół mostu ----------
// Oś x wzdłuż mostu (od początku a), oś z w prawo (patrząc od a do b). Punkty liczymy wprost w PL-1992,
// więc nie trzeba przeliczać z powrotem na GPS. h w siatce = wysokość względem h0 (teren przy lewym przyczółku).
export function gridPoints(a, b, { x0, x1, nx, z0, z1, nz }) {
  const A = toPL1992(a.lat, a.lon), Bp = toPL1992(b.lat, b.lon);
  const dE = Bp.y - A.y, dN = Bp.x - A.x, len = Math.hypot(dE, dN) || 1;
  const uE = dE / len, uN = dN / len;           // kierunek mostu (wschód, północ)
  const rE = uN, rN = -uE;                      // w prawo od kierunku mostu
  const pts = [];
  for (let j = 0; j < nz; j++) {
    const z = z0 + (z1 - z0) * j / (nz - 1);
    for (let i = 0; i < nx; i++) {
      const x = x0 + (x1 - x0) * i / (nx - 1);
      pts.push({ N: A.x + x * uN + z * rN, E: A.y + x * uE + z * rE });
    }
  }
  return pts;
}

export async function fetchGrid(a, b, spec, h0, onProgress) {
  const pts = gridPoints(a, b, spec);
  const h = new Array(pts.length);
  // paczki po 250 punktów, 4 zapytania naraz (siatka ma do 10 000 punktów)
  const starts = [];
  for (let i = 0; i < pts.length; i += 250) starts.push(i);
  let done = 0, next = 0;
  async function worker() {
    while (next < starts.length) {
      const i = starts[next++];
      const chunk = pts.slice(i, i + 250);
      const list = chunk.map(p => `${p.N.toFixed(2)} ${p.E.toFixed(2)}`).join(',');
      const url = `${NMT}?request=GetHByPointList&list=${encodeURIComponent(list)}`;
      const txt = await getText(url).catch(() => getText(url));   // jedna ponowna próba
      const hs = txt.trim().split(',').map(t => Number(t.trim().split(/\s+/)[2]));
      if (hs.length !== chunk.length || hs.some(v => !Number.isFinite(v))) throw new Error('NMT zwrócił niepełną siatkę terenu.');
      hs.forEach((v, k) => { h[i + k] = Math.round((v - h0) * 10) / 10; });
      done += chunk.length;
      if (onProgress) onProgress(done, pts.length);
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { ...spec, h };
}

// ---------- Strefy zagrożenia powodziowego (mapy Wód Polskich, ISOK, usługa INSPIRE) ----------
// Dla punktu zwraca listę prawdopodobieństw scenariuszy, które go zalewają, np. [0.1, 0.01, 0.002].
const MZP = 'https://wody.isok.gov.pl/wss/INSPIRE/INSPIRE_NZ_HY_MZPMRP_WMS';
export async function floodAt(lat, lon) {
  const R = 6378137, x = R * lon * Math.PI / 180, y = R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)), d = 5;
  const url = `${MZP}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=NZ.Fluvial&QUERY_LAYERS=NZ.Fluvial&STYLES=` +
    `&CRS=EPSG:3857&BBOX=${x - d},${y - d},${x + d},${y + d}&WIDTH=11&HEIGHT=11&I=5&J=5&INFO_FORMAT=text/plain&FEATURE_COUNT=10`;
  const txt = await getTextTimeout(url, 30000).catch(() => getTextTimeout(url, 40000));
  return [...txt.matchAll(/loo_ql_probabilityofoccurrence\s*=\s*([0-9.]+)/g)].map(m => Number(m[1]));
}

export const FLOOD_SCEN = [
  { key: 'q10', p: 0.1, label: 'Q10% (raz na 10 lat)' },
  { key: 'q1', p: 0.01, label: 'Q1% (raz na 100 lat)' },
  { key: 'q02', p: 0.002, label: 'Q0,2% (raz na 500 lat)' },
];

// Szacunek poziomu wody dla scenariusza: zalew kończy się tam, gdzie teren wychodzi ponad wodę,
// więc poziom wody ≈ najwyższy teren wewnątrz zasięgu zalewu (z profilu NMT). To dolne oszacowanie,
// dokładność rośnie z gęstością punktów — granice zalewu dosiadamy metodą połowienia.
export function floodLevels(samples, profile) {
  const prof = profile.map(p => [p.s, p.h]);
  const out = {};
  FLOOD_SCEN.forEach(sc => {
    const wet = samples.filter(s => s.probs.some(p => Math.abs(p - sc.p) < 1e-9));
    if (!wet.length) { out[sc.key] = null; return; }
    const level = Math.max(...wet.map(s => interp(prof, s.s)));
    const sMin = Math.min(...samples.map(s => s.s)), sMax = Math.max(...samples.map(s => s.s));
    const wetS = wet.map(s => s.s);
    out[sc.key] = { level: Math.round(level * 100) / 100, from: Math.min(...wetS), to: Math.max(...wetS),
      beyondStart: Math.min(...wetS) <= sMin + 1e-6, beyondEnd: Math.max(...wetS) >= sMax - 1e-6 };
  });
  return out;
}

export async function fetchFlood(a, b, profile, { n = 24, ext = 20, onProgress } = {}) {
  const L = distance(a, b);
  const pos = s => ({ lat: a.lat + (b.lat - a.lat) * s / L, lon: a.lon + (b.lon - a.lon) * s / L });
  const samples = [];
  let failed = 0, done = 0, total = n + 1;
  const query = async s => {
    const p = pos(s);
    const probs = await floodAt(p.lat, p.lon).catch(() => { failed++; return null; });
    done++; if (onProgress) onProgress(done, total);
    if (probs) samples.push({ s, probs });
  };
  // 1) punkty co (L + 2·ext)/n, po 6 naraz
  const ss = Array.from({ length: n + 1 }, (_, i) => -ext + (L + 2 * ext) * i / n);
  for (let i = 0; i < ss.length; i += 6) await Promise.all(ss.slice(i, i + 6).map(query));
  // 2) dwa kroki połowienia na granicach zasięgu (tam, gdzie zestaw scenariuszy się zmienia)
  for (let pass = 0; pass < 2; pass++) {
    samples.sort((p, q) => p.s - q.s);
    const mids = [];
    for (let i = 0; i < samples.length - 1; i++) {
      if (samples[i].probs.join() !== samples[i + 1].probs.join()) mids.push((samples[i].s + samples[i + 1].s) / 2);
    }
    total += mids.length;
    for (let i = 0; i < mids.length; i += 6) await Promise.all(mids.slice(i, i + 6).map(query));
  }
  samples.sort((p, q) => p.s - q.s);
  return { samples, levels: floodLevels(samples, profile), failed };
}

// Wyszukiwanie adresu (UUG) -> {lat, lon, label} albo null
export async function geocode(text) {
  const r = await fetch(`${UUG}?request=GetAddress&address=${encodeURIComponent(text)}&srid=4326`);
  if (!r.ok) throw new Error(`Wyszukiwarka adresów odpowiedziała błędem ${r.status}`);
  const j = await r.json();
  const res = j && j.results && Object.values(j.results)[0];
  if (!res) return null;
  const label = [res.city, res.street, res.number].filter(Boolean).join(' ');
  return { lat: Number(res.y), lon: Number(res.x), label };
}

// Miejscowość z dokumentów: wszystkie trafienia (w Polsce jest np. kilka wsi „Barkowo”) i wybór tego, którego
// powiat / gmina / województwo występuje w tekście dokumentu. Zwraca { lat, lon, label } albo null.
export async function geocodePlace(name, docText = '') {
  const r = await fetch(`${UUG}?request=GetAddress&address=${encodeURIComponent(name)}&srid=4326`);
  if (!r.ok) throw new Error(`Wyszukiwarka adresów odpowiedziała błędem ${r.status}`);
  const j = await r.json();
  const all = Object.values((j && j.results) || {}).filter(x => Number.isFinite(Number(x.x)) && Number.isFinite(Number(x.y)));
  if (!all.length) return null;
  const low = docText.toLowerCase();
  const units = x => String(x.jednostka || '').replace(/[{}]/g, '').split(',').map(s => s.trim()).filter(s => s && s !== 'Polska');
  // nazwa jednostki w tekście w dowolnej odmianie: początek SŁOWA bez 3 ostatnich liter („człuchowski” ~ „Człuchowskiego”).
  // Tylko od początku słowa — inaczej „zdolności” pasuje do „dolnośląskie”, a „potrzebny” do „trzebnicki”.
  // Waga: gmina 3, powiat 2, województwo 1 (gmina mówi najwięcej).
  const has = u => { const s = u.toLowerCase(); const stem = s.slice(0, Math.max(5, s.length - 3)).replace(/[^\p{L}\d]/gu, '.');
    return new RegExp(`(?<![\\p{L}])${stem}`, 'u').test(low); };
  const score = x => units(x).reduce((s, u, i) => s + (has(u) ? i + 1 : 0), 0);
  const best = all.map(x => ({ x, s: score(x) })).sort((p, q) => q.s - p.s)[0].x;
  return { lat: Number(best.y), lon: Number(best.x), label: [best.city, ...units(best).slice(1)].filter(Boolean).join(', '), candidates: all.length };
}

// Profil względny do modelu mostu: x od lewego przyczółka, dh względem terenu na lewym przyczółku.
// Zostawiamy co drugi punkt, jeśli jest ich bardzo dużo (wystarczy rozdzielczość ~1–2 m).
export function toTerrain(profile, L) {
  const h0 = interp(profile.map(p => [p.s, p.h]), 0);
  let pts = profile.map(p => [Math.round(p.s * 100) / 100, Math.round((p.h - h0) * 100) / 100]);
  while (pts.length > 400) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
  return { h0: Math.round(h0 * 100) / 100, terrain: pts, length: Math.round(L * 100) / 100 };
}

// Wykrycie wody pod mostem z profilu NMT: nad wodą NMT pokazuje (prawie) płaskie lustro wody,
// więc szukamy najdłuższego ciągłego odcinka w obrębie mostu, gdzie teren jest najwyżej 0,3 m nad minimum
// i jest wyraźnie (≥ 1,5 m) niżej niż teren przy przyczółkach. Zwraca {center, width} albo null.
export function detectWater(profile, L) {
  const inBridge = profile.filter(p => p.s >= 0 && p.s <= L);
  if (inBridge.length < 5) return null;
  const hmin = Math.min(...inBridge.map(p => p.h));
  const ends = Math.min(interp(profile.map(p => [p.s, p.h]), 0), interp(profile.map(p => [p.s, p.h]), L));
  if (ends - hmin < 1.5) return null;                       // brak wyraźnego obniżenia — raczej nie rzeka
  let best = null, start = null;
  inBridge.forEach((p, i) => {
    const low = p.h <= hmin + 0.3;
    if (low && start === null) start = p.s;
    const last = i === inBridge.length - 1;
    if (start !== null && (!low || last)) {
      const end = low ? p.s : inBridge[i - 1].s;
      if (!best || end - start > best.end - best.start) best = { start, end };
      start = null;
    }
  });
  if (!best || best.end - best.start < 3) return null;      // za wąskie na rzekę
  return { center: Math.round((best.start + best.end) / 2 * 2) / 2, width: Math.round((best.end - best.start) * 2) / 2 };
}

export function interp(pts, x) {
  if (!pts || !pts.length) return 0;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pts[mid][0] <= x) lo = mid; else hi = mid; }
  const [x0, y0] = pts[lo], [x1, y1] = pts[hi];
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0 || 1);
}
