// Test przeliczeń Geoportalu (bez sieci, chyba że podasz --online): node tests/test_geo.mjs [--online]
import * as G from '../js/geo.js';

let fails = 0;
const near = (name, got, exp, tol) => {
  const ok = Math.abs(got - exp) <= tol;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${got.toFixed(3)} (oczekiwane ${exp}, tolerancja ${tol})`);
  if (!ok) fails++;
};

// Narożniki prostokąta otaczającego działkę z ULDK (ta sama działka w EPSG:4326 i EPSG:2180, pobrane 2026-12-20):
// 4326: 21.0418892465808, 52.2250251308198 ... 21.0493837917509, 52.2323381371935
// 2180 (wschód, północ): 639403.06551711, 486305.018951128 ... 639934.148689098, 487110.045989277
// Narożniki prostokąta w dwóch układach nie są tym samym punktem (prostokąt jest liczony osobno w każdym),
// więc sprawdzamy środek prostokąta — z tolerancją kilku metrów — oraz rozmiar.
const c4326 = { lat: (52.2250251308198 + 52.2323381371935) / 2, lon: (21.0418892465808 + 21.0493837917509) / 2 };
const p = G.toPL1992(c4326.lat, c4326.lon);
near('PL-1992 x (północ) środka działki', p.x, (486305.018951128 + 487110.045989277) / 2, 15);
near('PL-1992 y (wschód) środka działki', p.y, (639403.06551711 + 639934.148689098) / 2, 15);

// Punkt kontrolny: początek układu PL-1992 (φ=52°, λ=19°) -> x = 5 300 000? Nie: dla φ0 brak; sprawdzamy południk osiowy:
// na południku 19° wschód musi wynosić dokładnie 500 000 m
near('południk 19° -> y = 500 000', G.toPL1992(52, 19).y, 500000, 1e-6);
// Długość 1° szerokości na 52° ≈ 111 270 m × 0,9993
near('1° szerokości wzdłuż południka 19°', G.toPL1992(52.5, 19).x - G.toPL1992(51.5, 19).x, 111267 * 0.9993, 30);

// Odległość: 0,001° długości na 52° ≈ 68,6 m
near('odległość 0,001° długości na 52°N', G.distance({ lat: 52, lon: 21 }, { lat: 52, lon: 21.001 }), 68.6, 0.5);

// Próbkowanie odcinka i profil względny
const s = G.sampleLine({ lat: 52, lon: 21 }, { lat: 52, lon: 21.001 }, 1, 10);
near('próbkowanie: pierwszy punkt 10 m przed mostem', s.pts[0].s, -10, 1e-9);
near('próbkowanie: ostatni punkt 10 m za mostem', s.pts[s.pts.length - 1].s, s.L + 10, 1e-9);
const t = G.toTerrain([{ s: -5, h: 101 }, { s: 0, h: 100 }, { s: 10, h: 95 }, { s: 20, h: 100 }], 20);
near('profil: wysokość odniesienia h0', t.h0, 100, 1e-9);
near('profil: dh w środku', G.interp(t.terrain, 10), -5, 1e-9);
near('profil: interpolacja', G.interp(t.terrain, 5), -2.5, 1e-9);

// wykrywanie wody: dolina z płaskim dnem 20–40 m na moście 60 m
{
  const prof = [];
  for (let s = -10; s <= 70; s += 1) prof.push({ s, h: s < 15 ? 100 : s < 20 ? 100 - (s - 15) : s <= 40 ? 95 : s < 45 ? 95 + (s - 40) : 100 });
  const w = G.detectWater(prof, 60);
  near('woda: środek koryta', w ? w.center : -1, 30, 0.6);
  near('woda: szerokość koryta', w ? w.width : -1, 20, 1.1);
  const flat = prof.map(p => ({ s: p.s, h: 100 + p.s * 0.01 }));
  console.log(`${G.detectWater(flat, 60) === null ? 'OK  ' : 'FAIL'} woda: płaski teren -> brak rzeki`);
  if (G.detectWater(flat, 60) !== null) fails++;
}

// poziom powodzi z zasięgu: teren 100 m n.p.m. na brzegach, dolina 95; Q1% zalewa od 10 do 50 m
{
  const profile = []; for (let s = -10; s <= 70; s += 1) profile.push({ s, h: s < 15 ? 100 - Math.max(0, s - 5) * 0.5 : s <= 40 ? 95 : Math.min(100, 95 + (s - 40) * 0.5) });
  const samples = []; for (let s = -10; s <= 70; s += 5) samples.push({ s, probs: s >= 10 && s <= 50 ? [0.1, 0.01] : s >= 5 && s <= 55 ? [0.01] : [] });
  const lv = G.floodLevels(samples, profile);
  near('powódź Q1%: poziom = najwyższy teren w zasięgu (s = 5 lub 55 m)', lv.q1.level, Math.max(G.interp(profile.map(p => [p.s, p.h]), 5), G.interp(profile.map(p => [p.s, p.h]), 55)), 1e-9);
  console.log(`${lv.q02 === null ? 'OK  ' : 'FAIL'} powódź: brak scenariusza Q0,2% -> null`);
  if (lv.q02 !== null) fails++;
  const gp = G.gridPoints({ lat: 52, lon: 21 }, { lat: 52, lon: 21.001 }, { x0: 0, x1: 68.6, nx: 2, z0: 0, z1: 10, nz: 2 });
  const A = G.toPL1992(52, 21);
  near('siatka: punkt (x=0, z=10) leży 10 m na prawo, czyli na południe przy moście na wschód', A.x - gp[2].N, 10, 0.01);
}

if (process.argv.includes('--online')) {
  // Dokładny test przeliczenia: ten sam wierzchołek działki pobrany z ULDK w EPSG:4326 i w EPSG:2180
  const u = 'https://uldk.gugik.gov.pl/?request=GetParcelById&id=146510_8.0607.3/3&result=geom_wkt&srid=';
  const firstPt = txt => txt.split('\n')[1].replace(/^SRID=\d+;/, '').match(/\(\(?\(?([-\d.]+) ([-\d.]+)/).slice(1).map(Number);
  const [lon, lat] = firstPt(await (await fetch(u + '4326')).text());
  const [E, N] = firstPt(await (await fetch(u + '2180')).text());
  const q = G.toPL1992(lat, lon);
  near('wierzchołek działki: x (północ) vs ULDK', q.x, N, 0.02);
  near('wierzchołek działki: y (wschód) vs ULDK', q.y, E, 0.02);

  // Most Poniatowskiego w Warszawie (z grubsza): Wisła pod spodem — profil powinien mieć wyraźne obniżenie
  const a = { lat: 52.2318, lon: 21.0400 }, b = { lat: 52.2335, lon: 21.0520 };
  const { L, profile } = await G.fetchProfile(a, b, { step: 2, ext: 10 });
  const hs = profile.map(q => q.h);
  console.log(`   profil online: ${profile.length} punktów, L = ${L.toFixed(1)} m, h od ${Math.min(...hs)} do ${Math.max(...hs)} m n.p.m.`);
  if (!(profile.length > 100 && Math.max(...hs) - Math.min(...hs) > 3)) { console.log('FAIL profil online'); fails++; } else console.log('OK   profil online ma sens');
  const parcels = await G.fetchParcels(a, b, { step: 50 });
  console.log(`   działki online (co 50 m): ${parcels.map(q => q.id).join(', ')}`);
  if (!parcels.length) { console.log('FAIL działki online'); fails++; } else console.log('OK   działki online');
  const g = await G.geocode('Kraków, Wawel 1');
  console.log('   adres online:', g);
  if (!g || Math.abs(g.lat - 50.054) > 0.01) { console.log('FAIL geokodowanie'); fails++; } else console.log('OK   geokodowanie');
}

// Miejscowość o tej samej nazwie w kilku powiatach: wybór po powiecie/gminie z tekstu dokumentu (odpowiedź usługi udawana)
{
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ results: {
    1: { city: 'Lipowo', x: '16.8', y: '51.5', jednostka: '{Polska,dolnośląskie,trzebnicki,Żmigród}' },
    2: { city: 'Lipowo', x: '17.2', y: '53.6', jednostka: '{Polska,pomorskie,człuchowski,Człuchów}' },
  } }), { status: 200 });
  // „zdolności” i „potrzebny” nie mogą udawać „dolnośląskie” i „trzebnicki”
  const doc = 'Wykonawca wykaże zdolności techniczne, potrzebny sprzęt. Zamawiający: Powiat Człuchowski, Człuchów.';
  const p = await G.geocodePlace('Lipowo', doc);
  const ok = p && p.lat === 53.6 && p.candidates === 2;
  console.log(`${ok ? 'OK  ' : 'FAIL'} miejscowość z powiatu z dokumentu (nie z „zdolności”/„potrzebny”): ${p && p.label}`);
  if (!ok) fails++;
  globalThis.fetch = realFetch;
}

console.log(fails ? `\n${fails} BŁĘDÓW` : '\nWSZYSTKIE TESTY GEO OK');
process.exit(fails ? 1 : 0);
