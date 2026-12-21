// Test osi drogi z OpenStreetMap (bez internetu — sztuczne dane): node tests/test_osm.mjs
import * as O from '../js/osm.js';

let fails = 0;
function truthy(name, v, info = '') { console.log(`${v ? 'OK  ' : 'FAIL'} ${name} ${info}`); if (!v) fails++; }

// Punkt odniesienia i lokalny układ metrowy
const lat0 = 53.5, lon0 = 17.9;
const F = O.localFrame(lat0, lon0);
const ll = (x, y) => { const p = F.ll(x, y); return [p.lat, p.lon]; };

// Rzeka płynie z północy na południe wzdłuż x = 10 m; brzegi (wielokąt wody) x = 0..20.
// Droga biegnie ukośnie (30° od osi wschód-zachód) i przecina rzekę w (10, 0). Ścieżka równolegle 40 m na północ.
const ang = 30 * Math.PI / 180, ux = Math.cos(ang), uy = Math.sin(ang);
const road = [-100, -50, 0, 50, 100].map(s => ll(10 + s * ux, s * uy));
const path = [-100, 100].map(s => ll(10 + s * ux, 40 + s * uy));
const json = { elements: [
  { type: 'way', id: 1, tags: { highway: 'tertiary', name: 'Brzozowa', unsigned_ref: '1038C' }, geometry: road.map(([lat, lon]) => ({ lat, lon })) },
  { type: 'way', id: 2, tags: { highway: 'footway' }, geometry: path.map(([lat, lon]) => ({ lat, lon })) },
  { type: 'way', id: 3, tags: { waterway: 'river', name: 'Brda' }, geometry: [ll(10, 200), ll(10, -200)].map(([lat, lon]) => ({ lat, lon })) },
  // wielokąt wody z dwóch kawałków (relacja) — sprawdza sklejanie
  { type: 'relation', id: 4, tags: { natural: 'water', water: 'river' }, members: [
    { type: 'way', role: 'outer', geometry: [ll(0, -200), ll(0, 200), ll(20, 200)].map(([lat, lon]) => ({ lat, lon })) },
    { type: 'way', role: 'outer', geometry: [ll(20, 200), ll(20, -200), ll(0, -200)].map(([lat, lon]) => ({ lat, lon })) },
  ] },
] };

const osm = O.parseOsm(json);
truthy('parsowanie: 2 drogi, 1 ciek, 1 wielokąt wody (sklejony z 2 kawałków)', osm.roads.length === 2 && osm.rivers.length === 1 && osm.areas.length === 1,
  JSON.stringify([osm.roads.length, osm.rivers.length, osm.areas.length]));

const near = F.ll(15, 5);                     // użytkownik kliknął obok mostu
const cr = O.findCrossing(osm, near);
const [cx, cy] = F.xy(cr.center.lat, cr.center.lon);
truthy('przecięcie drogi z rzeką w (10, 0) ±0,5 m', Math.hypot(cx - 10, cy) < 0.5, `(${cx.toFixed(2)}, ${cy.toFixed(2)})`);
const dot = Math.abs(cr.dir[0] * ux + cr.dir[1] * uy);
truthy('kierunek mostu = kierunek drogi (30°)', dot > 0.999, `cos=${dot.toFixed(5)}`);
truthy('nazwa drogi i rzeki', cr.roadName === 'Brzozowa 1038C' && cr.riverName === 'Brda', `${cr.roadName} / ${cr.riverName}`);
// szerokość wody wzdłuż osi ukośnej drogi: 20 / cos(30°) = 23,09 m
truthy('szerokość wody wzdłuż osi drogi ≈ 23,1 m', Math.abs(cr.waterWidth - 20 / Math.cos(ang)) < 0.3, String(cr.waterWidth));
const L = O.suggestLength(cr);
truthy('sugerowana długość = woda + 12 m', Math.abs(L - 35) < 0.6, String(L));

// końce mostu: symetrycznie wokół przecięcia, na osi drogi; początek po stronie wskazanej
const prefA = F.ll(-30, -20);                 // „początek” kliknięty po zachodniej stronie
const { a, b } = O.bridgeEnds(cr, 40, prefA);
const A = F.xy(a.lat, a.lon), B = F.xy(b.lat, b.lon);
truthy('długość mostu 40 m', Math.abs(Math.hypot(B[0] - A[0], B[1] - A[1]) - 40) < 0.05);
truthy('początek mostu po zachodniej stronie (jak kliknięto)', A[0] < B[0]);
const off = p => Math.abs(-(p[0] - 10) * uy + p[1] * ux);   // odległość od osi drogi
truthy('oba końce na osi drogi (< 0,05 m)', off(A) < 0.05 && off(B) < 0.05, `${off(A).toFixed(3)} ${off(B).toFixed(3)}`);

// kładka: wolimy ścieżkę — ale ta nie przecina rzeki w danych, więc i tak wygra przecięcie drogi z rzeką
const crFoot = O.findCrossing(osm, F.ll(10, 40), { foot: true });
truthy('kładka koło ścieżki: ścieżka też przecina rzekę → wybrana ścieżka', crFoot.road.tags.highway === 'footway', crFoot.roadName);

// brak cieku: najbliższy punkt drogi
const dry = O.parseOsm({ elements: [json.elements[0]] });
const crDry = O.findCrossing(dry, F.ll(0, 30));
truthy('bez rzeki: most w najbliższym punkcie drogi, bez wody', crDry && !crDry.river && crDry.waterWidth === null);

// wycinek do zapisu: obiekty daleko od mostu odpadają, punkty zaokrąglone
const clip = O.clipOsm(osm, cr.center, 160);
truthy('wycinek: drogi, rzeka i woda zostają', clip.roads.length === 2 && clip.rivers.length === 1 && clip.areas.length === 1);

// rzeka z dokumentów: bliżej jest bezimienny rów, dalej „Brda” — przy river: 'Brdę' (odmiana) wygrywa Brda
const two = O.parseOsm({ elements: [
  json.elements[0],
  { type: 'way', id: 5, tags: { waterway: 'ditch' }, geometry: [ll(-20, 200), ll(-20, -200)].map(([lat, lon]) => ({ lat, lon })) },
  json.elements[2],
] });
const nearDitch = F.ll(-20, -12);
truthy('bez nazwy rzeki: wygrywa bliższy rów', O.findCrossing(two, nearDitch).river.tags.waterway === 'ditch');
truthy('z nazwą z dokumentu („Brdę”): wygrywa Brda', O.findCrossing(two, nearDitch, { river: 'Brdę' }).riverName === 'Brda');

// numer drogi z dokumentu: bliżej jest bezimienna droga, dalej droga 2546G (w OSM w ref) — wygrywa 2546G
{
  const g = pts => pts.map(([lat, lon]) => ({ lat, lon }));
  const byRef = O.parseOsm({ elements: [
    { type: 'way', id: 11, tags: { highway: 'unclassified' }, geometry: g([ll(-300, 0), ll(300, 0)]) },
    { type: 'way', id: 12, tags: { highway: 'tertiary', ref: '2546G' }, geometry: g([ll(-300, 900), ll(300, 900)]) },
    { type: 'way', id: 13, tags: { waterway: 'stream', name: 'Chrząstowa' }, geometry: g([ll(0, -2000), ll(0, 2000)]) },
  ] });
  const c1 = O.findCrossing(byRef, F.ll(0, 0), { maxDist: 3000 });
  const c2 = O.findCrossing(byRef, F.ll(0, 0), { maxDist: 3000, road: '2546g', river: 'Chrząstową' });
  truthy('bez numeru drogi: wygrywa bliższa droga', c1 && !c1.road.tags.ref);
  truthy('z numerem z dokumentu (2546G): wygrywa ta droga, choć 900 m dalej', c2 && c2.road.tags.ref === '2546G' && Math.abs(F.xy(c2.center.lat, c2.center.lon)[1] - 900) < 1);
  // mała rzeka bez wielokąta wody: długość z rodzaju cieku (strumień ~4 m + 12 m)
  truthy('bez wielokąta wody: długość mostu z rodzaju cieku', O.suggestLength(c2) === 16, String(O.suggestLength(c2)));
  truthy('rdzeń nazwy rzeki: „Chrząstową” -> „chrząsto”', O.riverStem('Chrząstową') === 'chrząsto' && O.riverStem('Brda') === 'brd');
}

// serwery Overpass: główny odpowiada 502, zapasowy poprawnie -> dane z zapasowego
{
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    asked.push(url);
    if (url.includes('overpass-api.de')) return new Response('# 502 Gateway Timeout', { status: 502 });
    return new Response(JSON.stringify(json), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const got = await O.fetchOsm(lat0, lon0, 200, { staggerMs: 50 });
  truthy('główny serwer 502 -> dane z serwera zapasowego', got.roads.length === 2 && asked.length === 2 && asked[1].includes('mail.ru'), asked.join(' '));
  const body = [];
  globalThis.fetch = async (url, opt) => { body.push(decodeURIComponent(opt.body)); return new Response(JSON.stringify(json), { status: 200 }); };
  await O.fetchOsm(lat0, lon0, 200, { staggerMs: 5000 });
  truthy('zapytanie z geometrią przyciętą do prostokąta (inaczej cała rzeka = kilometry punktów)', /out tags geom\(\d/.test(body[0]) && body.length === 1, body[0].slice(-60));
  globalThis.fetch = async () => new Response('<html>busy</html>', { status: 200 });
  const err = await O.fetchOsm(lat0, lon0, 200, { staggerMs: 10 }).then(() => null, e => e.message);
  truthy('oba serwery zwracają śmieci -> czytelny błąd', err && err.includes('spróbuj za chwilę'), err);
  globalThis.fetch = realFetch;
}

console.log(fails ? `\n${fails} TESTÓW NIE PRZESZŁO` : '\nWSZYSTKIE TESTY OSM OK');
process.exit(fails ? 1 : 0);
