// osm.js — drogi i wody z OpenStreetMap (Overpass API, dane © współtwórcy OpenStreetMap, licencja ODbL).
// Służy do: (1) znalezienia osi drogi i ustawienia mostu wzdłuż niej, (2) narysowania rzeki i dróg na rzucie z góry.
// Liczymy w lokalnym układzie metrowym wokół punktu odniesienia (x na wschód, y na północ) — na kilkuset metrach
// to wystarczająco dokładne i dużo prostsze niż pełne odwzorowanie.

export const OVERPASS = 'https://overpass-api.de/api/interpreter';

// Klasy dróg, które bierzemy pod uwagę (bez schodów, ramp itp.)
const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|track|road|cycleway|footway|path|pedestrian';
const FOOT = new Set(['cycleway', 'footway', 'path', 'pedestrian', 'track']);
// Przybliżona szerokość pasa drogowego na rzucie [m] — tylko do rysunku
export const ROAD_W = { motorway: 22, trunk: 16, primary: 10, secondary: 8, tertiary: 7, unclassified: 6, residential: 6,
  service: 4, living_street: 5, road: 6, track: 3, cycleway: 2.5, footway: 2, path: 1.5, pedestrian: 3 };

// Lokalny układ metrowy wokół (lat0, lon0)
export function localFrame(lat0, lon0) {
  const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  return {
    xy: (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * ky],
    ll: (x, y) => ({ lat: lat0 + y / ky, lon: lon0 + x / kx }),
  };
}

// Pobranie dróg i wód w promieniu r [m]. Zwraca { roads, rivers, areas } — każdy element ma pts: [[lat, lon], …].
export async function fetchOsm(lat, lon, r = 200, { url = OVERPASS, timeoutMs = 40000 } = {}) {
  const c = `around:${Math.round(r)},${lat.toFixed(6)},${lon.toFixed(6)}`;
  const q = `[out:json][timeout:25];(way(${c})[highway~"^(${ROADS})(_link)?$"];way(${c})[waterway~"^(river|stream|canal|ditch|drain)$"];` +
    `way(${c})[natural=water];way(${c})[waterway=riverbank];relation(${c})[natural=water];);out tags geom;`;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
    if (!res.ok) throw new Error(`OpenStreetMap (Overpass) odpowiada błędem HTTP ${res.status}`);
    return parseOsm(await res.json());
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('OpenStreetMap (Overpass) nie odpowiedział w 40 s — spróbuj za chwilę');
    throw e;
  } finally { clearTimeout(t); }
}

const pick = (tags, keys) => { const o = {}; keys.forEach(k => { if (tags && tags[k] != null) o[k] = tags[k]; }); return o; };
const ptsOf = geom => (geom || []).filter(Boolean).map(p => [+p.lat.toFixed(6), +p.lon.toFixed(6)]);

export function parseOsm(json) {
  const roads = [], rivers = [], areas = [];
  for (const e of json.elements || []) {
    const tg = e.tags || {};
    if (e.type === 'way' && tg.highway) roads.push({ id: e.id, tags: pick(tg, ['highway', 'name', 'ref', 'unsigned_ref', 'bridge', 'lanes', 'width']), pts: ptsOf(e.geometry) });
    else if (e.type === 'way' && tg.waterway && tg.waterway !== 'riverbank') rivers.push({ id: e.id, tags: pick(tg, ['waterway', 'name', 'width']), pts: ptsOf(e.geometry) });
    else if (e.type === 'way') areas.push({ id: e.id, tags: pick(tg, ['natural', 'water', 'name']), pts: ptsOf(e.geometry) });
    else if (e.type === 'relation') {
      // wielokąt z kilku kawałków (np. długa rzeka): sklejamy zewnętrzne odcinki w zamknięte pierścienie
      stitch((e.members || []).filter(m => m.role !== 'inner' && m.geometry).map(m => ptsOf(m.geometry)))
        .forEach((ring, i) => areas.push({ id: `${e.id}.${i}`, tags: pick(tg, ['natural', 'water', 'name']), pts: ring }));
    }
  }
  return { roads: roads.filter(r => r.pts.length > 1), rivers: rivers.filter(r => r.pts.length > 1), areas: areas.filter(a => a.pts.length > 2) };
}

// Sklejanie odcinków w pierścienie po wspólnych końcach (proste, zachłanne)
function stitch(parts) {
  const same = (p, q) => p[0] === q[0] && p[1] === q[1];
  const rings = [];
  const left = parts.filter(p => p.length > 1).map(p => p.slice());
  while (left.length) {
    let ring = left.shift();
    let grew = true;
    while (grew && !same(ring[0], ring[ring.length - 1])) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const s = left[i], end = ring[ring.length - 1];
        if (same(s[0], end)) ring = ring.concat(s.slice(1));
        else if (same(s[s.length - 1], end)) ring = ring.concat(s.slice(0, -1).reverse());
        else continue;
        left.splice(i, 1); grew = true; break;
      }
    }
    if (ring.length > 2) rings.push(ring);
  }
  return rings;
}

// Przecięcie odcinków p1-p2 i q1-q2 (punkty [x, y]); zwraca {t, u, x, y} albo null
function segX(p1, p2, q1, q2) {
  const rx = p2[0] - p1[0], ry = p2[1] - p1[1], sx = q2[0] - q1[0], sy = q2[1] - q1[1];
  const d = rx * sy - ry * sx;
  if (Math.abs(d) < 1e-9) return null;
  const t = ((q1[0] - p1[0]) * sy - (q1[1] - p1[1]) * sx) / d;
  const u = ((q1[0] - p1[0]) * ry - (q1[1] - p1[1]) * rx) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, x: p1[0] + t * rx, y: p1[1] + t * ry };
}

// Punkt drogi odległy o ds [m] od miejsca (segment i, ułamek t) — idąc wzdłuż linii (ds może być ujemne)
function along(xy, i, t, ds) {
  let x = xy[i][0] + t * (xy[i + 1][0] - xy[i][0]), y = xy[i][1] + t * (xy[i + 1][1] - xy[i][1]);
  let rest = Math.abs(ds);
  const fwd = ds >= 0;
  let k = fwd ? i + 1 : i;
  while (rest > 0 && k >= 0 && k < xy.length) {
    const d = Math.hypot(xy[k][0] - x, xy[k][1] - y);
    if (d >= rest) { const f = rest / d; return [x + (xy[k][0] - x) * f, y + (xy[k][1] - y) * f]; }
    rest -= d; x = xy[k][0]; y = xy[k][1];
    k += fwd ? 1 : -1;
  }
  return [x, y];
}

const roadName = tags => [tags.name, tags.ref || tags.unsigned_ref].filter(Boolean).join(' ') || `droga (${tags.highway})`;

// Najlepsze miejsce na most: przecięcie drogi z ciekiem najbliżej punktu near ({lat, lon}).
// foot = true -> wolimy ścieżki/chodniki (kładka), inaczej drogi dla aut.
// Zwraca { center:{lat,lon}, dir:[ux,uy] (kierunek drogi), road, river, waterWidth|null, ll } albo null.
export function findCrossing(osm, near, { foot = false, maxDist = 250 } = {}) {
  const F = localFrame(near.lat, near.lon);
  const toXY = pts => pts.map(p => F.xy(p[0], p[1]));
  const roads = osm.roads.map(r => ({ r, xy: toXY(r.pts), foot: FOOT.has(r.tags.highway) }));
  const rivers = osm.rivers.map(w => ({ w, xy: toXY(w.pts) }));
  const areas = osm.areas.map(a => ({ a, xy: toXY(a.pts) }));
  const pref = rd => (rd.foot === foot ? 0 : 60);          // kara za „zły” rodzaj drogi (w metrach)
  let best = null;
  const consider = c => { if (c.d <= maxDist && (!best || c.score < best.score)) best = c; };

  // 1) droga przecina linię cieku
  for (const rd of roads) for (let i = 0; i < rd.xy.length - 1; i++) {
    for (const rv of rivers) for (let j = 0; j < rv.xy.length - 1; j++) {
      const X = segX(rd.xy[i], rd.xy[i + 1], rv.xy[j], rv.xy[j + 1]);
      if (!X) continue;
      const d = Math.hypot(X.x, X.y);
      consider({ rd, i, t: X.t, x: X.x, y: X.y, d, score: d + pref(rd) - (rv.w.tags.waterway === 'river' ? 20 : 0), river: rv.w });
    }
  }
  // 2) bez linii cieku: droga przechodzi przez wodę (wielokąt) — środek między wejściem a wyjściem
  if (!best) for (const rd of roads) for (const ar of areas) {
    const hits = [];
    for (let i = 0; i < rd.xy.length - 1; i++) for (let j = 0; j < ar.xy.length - 1; j++) {
      const X = segX(rd.xy[i], rd.xy[i + 1], ar.xy[j], ar.xy[j + 1]);
      if (X) hits.push({ i, t: X.t, x: X.x, y: X.y, s: i + X.t });
    }
    hits.sort((p, q) => p.s - q.s);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      const mx = (hits[k].x + hits[k + 1].x) / 2, my = (hits[k].y + hits[k + 1].y) / 2;
      const d = Math.hypot(mx, my);
      consider({ rd, i: hits[k].i, t: hits[k].t, x: mx, y: my, d, score: d + pref(rd), river: ar.a });
    }
  }
  // 3) brak wody na drodze: najbliższy punkt najbliższej drogi
  if (!best) for (const rd of roads) for (let i = 0; i < rd.xy.length - 1; i++) {
    const [p, q] = [rd.xy[i], rd.xy[i + 1]];
    const vx = q[0] - p[0], vy = q[1] - p[1], L2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, -(p[0] * vx + p[1] * vy) / L2));
    const x = p[0] + t * vx, y = p[1] + t * vy, d = Math.hypot(x, y);
    consider({ rd, i, t, x, y, d, score: d + pref(rd), river: null });
  }
  if (!best) return null;

  // kierunek drogi: z punktów 15 m przed i za miejscem przecięcia (wygładza zakręty i krótkie odcinki)
  const a = along(best.rd.xy, best.i, best.t, -15), b = along(best.rd.xy, best.i, best.t, 15);
  let ux = b[0] - a[0], uy = b[1] - a[1];
  const n = Math.hypot(ux, uy) || 1; ux /= n; uy /= n;

  // szerokość wody wzdłuż osi drogi (z wielokątów wody), jeśli są
  let waterWidth = null;
  const Rr = 150, P0 = [best.x - ux * Rr, best.y - uy * Rr], P1 = [best.x + ux * Rr, best.y + uy * Rr];
  const ss = [];
  for (const ar of areas) for (let j = 0; j < ar.xy.length - 1; j++) {
    const X = segX(P0, P1, ar.xy[j], ar.xy[j + 1]);
    if (X) ss.push((X.t - 0.5) * 2 * Rr);
  }
  ss.sort((p, q) => p - q);
  for (let k = 0; k + 1 < ss.length; k++) if (ss[k] <= 0 && ss[k + 1] >= 0) { waterWidth = ss[k + 1] - ss[k]; break; }

  return { center: F.ll(best.x, best.y), dir: [ux, uy], road: best.rd.r, roadName: roadName(best.rd.r.tags),
    river: best.river, riverName: best.river && best.river.tags.name || null, waterWidth, dist: best.d };
}

// Końce mostu długości L na osi drogi, środkiem w punkcie przecięcia. Gdy podano prefA ({lat, lon}),
// początek mostu wybieramy po tej samej stronie co prefA (np. punkt kliknięty wcześniej jako początek).
export function bridgeEnds(cross, L, prefA = null) {
  const F = localFrame(cross.center.lat, cross.center.lon);
  let [ux, uy] = cross.dir;
  if (prefA) { const [px, py] = F.xy(prefA.lat, prefA.lon); if (px * ux + py * uy > 0) { ux = -ux; uy = -uy; } }
  return { a: F.ll(-ux * L / 2, -uy * L / 2), b: F.ll(ux * L / 2, uy * L / 2) };
}

// Sugerowana długość mostu: szerokość wody + po ~6 m na skarpy i przyczółki; bez danych — null
export function suggestLength(cross) {
  if (!cross.waterWidth) return null;
  return Math.round((cross.waterWidth + 12) * 2) / 2;
}

// Wycinek danych do zapisania w projekcie (rzut z góry): tylko obiekty w promieniu r od środka, współrzędne zaokrąglone
export function clipOsm(osm, center, r = 160) {
  const F = localFrame(center.lat, center.lon);
  // odległość środka mostu od odcinka p-q (odcinek może przechodzić blisko, choć jego końce są daleko)
  const segDist = (p, q) => {
    const [ax, ay] = F.xy(p[0], p[1]), [bx, by] = F.xy(q[0], q[1]);
    const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / (vx * vx + vy * vy || 1)));
    return Math.hypot(ax + t * vx, ay + t * vy);
  };
  const segNear = (o, lim) => o.pts.slice(0, -1).map((p, i) => segDist(p, o.pts[i + 1]) < lim);
  const near = o => segNear(o, r).some(Boolean);
  // długie rzeki mają tysiące punktów: zostawiamy końce odcinków leżących do 2r od mostu
  const slim = o => {
    const s = segNear(o, 2 * r);
    const pts = o.pts.filter((p, i) => s[i] || s[i - 1]);
    return { tags: o.tags, pts };
  };
  return { roads: osm.roads.filter(near).map(slim), rivers: osm.rivers.filter(near).map(slim), areas: osm.areas.filter(near).map(slim) };
}
