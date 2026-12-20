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
export async function fetchProfile(a, b, { step = 1, ext = 15 } = {}) {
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
