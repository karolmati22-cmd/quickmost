// Test silnika obliczeń: node tests/test_calc.mjs
import * as C from '../js/calc.js';
import * as F from '../js/fe.js';

let fails = 0;
function near(name, got, exp, tol = 1e-6) {
  const ok = Math.abs(got - exp) <= tol * Math.max(1, Math.abs(exp));
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}: ${got} (oczekiwane ${exp})`);
  if (!ok) fails++;
}
function truthy(name, v) { console.log(`${v ? 'OK  ' : 'FAIL'} ${name}`); if (!v) fails++; }

// 1) Belka dwuprzęsłowa, równe przęsła: M podporowy = -wL²/8
let M = C.supportMoments([10, 10], [12, 12]);
near('2 przęsła: M1 = -wL²/8', M[1], -12 * 100 / 8);

// 2) Trzy równe przęsła: M1 = M2 = -wL²/10
M = C.supportMoments([10, 10, 10], [5, 5, 5]);
near('3 przęsła: M1 = -wL²/10', M[1], -50);
near('3 przęsła: M2 = -wL²/10', M[2], -50);

// 3) Cztery równe przęsła: M1 = -3wL²/28, M2 = -2wL²/28 (tablice Winklera)
M = C.supportMoments([8, 8, 8, 8], [1, 1, 1, 1]);
near('4 przęsła: M1 = -0,1071 wL²', M[1], -3 * 64 / 28);
near('4 przęsła: M2 = -0,0714 wL²', M[2], -2 * 64 / 28);

// 4) Reakcje sumują się do całego obciążenia; dwuprzęsłowa: R środkowa = 1,25 wL
let R = C.reactions([10, 10], [12, 12]);
near('2 przęsła: suma reakcji', R.reduce((a, b) => a + b, 0), 240);
near('2 przęsła: R1 = 1,25wL', R[1], 1.25 * 120);
R = C.reactions([24, 30, 24], [3, 7, 2]);
near('nierówne przęsła: suma reakcji', R.reduce((a, b) => a + b, 0), 24 * 3 + 30 * 7 + 24 * 2);

// 5) MES kontra wzory
const nodeAt = (U, x) => U.xs.reduce((bi, v, i) => (Math.abs(v - x) < Math.abs(U.xs[bi] - x) ? i : bi), 0);
// a) belka ciągła, nierówne przęsła i obciążenia: momenty podporowe jak z równania trzech momentów
{
  const spans = [24, 30, 18], w = [3, 7, 2];
  const U = F.unitCases(spans);
  const Mref = C.supportMoments(spans, w);
  U.supportNodes.forEach((n, s) => {
    const M = U.udl.reduce((a, c, j) => a + c.M[n] * w[j], 0);
    near(`MES: moment nad podporą ${s}`, M, Mref[s], 1e-6);
  });
}
// b) przęsło swobodne L=10, q=1, EI=1: ugięcie 5qL⁴/384
{
  const U = F.unitCases([10]);
  near('MES: ugięcie 5qL⁴/384', U.udl[0].y[nodeAt(U, 5)], 5 * 1e4 / 384, 1e-6);
  near('MES: siła P w środku -> PL/4', U.point[nodeAt(U, 5)].M[nodeAt(U, 5)], 2.5, 1e-6);
}
// c) tandem (2 × P co ~1,2 m) na przęśle 20 m: max M = (2P/L)(L/2 − a/4)², a = odstęp osi w siatce
{
  const U = F.unitCases([20]);
  const e = F.envelopeFor(U, { P: 1 });
  const a = 20 / (U.xs.length - 1) * Math.round(1.2 / (20 / (U.xs.length - 1)));
  near(`MES: tandem na 20 m (osie co ${C.round(a, 3)} m)`, Math.max(...e.Mmax), (2 / 20) * (10 - a / 4) ** 2, 5e-3);
}
// d) częstotliwość przęsła swobodnego: f = π/(2L²)·√(EI/μ)
{
  const U = F.unitCases([30]);
  const EI = 5e7, gk = 100;
  near('MES: częstotliwość (Rayleigh)', F.firstFrequency(U, gk, EI), Math.PI / (2 * 900) * Math.sqrt(EI / (gk / 9.81)), 1e-2);
}
// e) jedno przęsło kładki (bez tandemu): M_Ed = 1,35(g+q)L²/8
{
  const m1 = { ...C.defaultModel(), type: 'kladka', lanes: 0, sidewalkL: 3.5, sidewalkR: 0, spans: [20], obstacle: { type: 'brak', center: 0, width: 0, clearance: 0 } };
  const L1 = C.loads(m1);
  near('kładka 1 przęsło: M_Ed = 1,35(g+q)L²/8', C.envelope(m1).MEdPos, 1.35 * (L1.gk + L1.qk) * 400 / 8, 1e-6);
}
// e2) faza budowy: przęsła swobodne pod g1 -> nad podporą moment tylko od g2, w przęśle co najmniej g1·L²/8
{
  const U = F.unitCases([20, 20]);
  const e = F.envelopeFor(U, { gS: 10 });
  near('faza budowy: moment nad podporą = 0', e.Mmin[U.supportNodes[1]], 0, 1e-9);
  near('faza budowy: moment w środku = gL²/8', e.Mmax[nodeAt(U, 10)], 500, 1e-9);
  near('faza budowy: reakcja środkowa = gL', e.Rmax[1], 200, 1e-9);
  const md = C.defaultModel();
  const Ld = C.loads(md);
  truthy('wiadukt z prefabrykatów liczony fazowo (g1 + g2 = gk)', Ld.phased && Math.abs(Ld.g1 + Ld.g2 - Ld.gk) < 1e-9);
}
// e3) osiadanie i temperatura — wzory dla belki dwuprzęsłowej o równych przęsłach (EI = 1000, L = 10)
{
  near('osiadanie podpory środkowej: M_B = 3EIδ/L²', C.threeMoment([10, 10], [6 * 1000 * (0.01 / 10 + 0.01 / 10)])[1], 3 * 1000 * 0.01 / 100);
  near('osiadanie podpory skrajnej: M_B = −1,5EIδ/L²', C.threeMoment([10, 10], [6 * 1000 * ((0 - 0.01) / 10)])[1], -1.5 * 1000 * 0.01 / 100);
  near('ogrzanie góry: M_B = 1,5EIκ', C.threeMoment([10, 10], [3 * 1000 * 0.002 * 20])[1], 1.5 * 1000 * 0.002);
  const md = C.defaultModel();
  const env = C.envelope(md);
  truthy('osiadanie i temperatura dają niezerowe momenty', env.indirect.MsetMax > 0 && env.indirect.MTMax > 0);
  const env0 = C.envelope({ ...md, settlement: 0 });
  truthy('osiadanie zwiększa moment podporowy dźwigara', env.girder.MEdNeg <= env0.girder.MEdNeg + 1e-9 && env.indirect.delta === 0.01);
  console.log(`   osiadanie 10 mm: ±${Math.round(env.indirect.MsetMax)} kNm, temperatura: ±${Math.round(env.indirect.MTMax)} kNm (cały most)`);
}
// e4) spadek podłużny: 2% na 78 m -> prawy koniec wyżej o 1,56 m; prześwit w najniższym punkcie nad drogą
{
  const md = { ...C.defaultModel(), grade: 2 };
  const g = C.geometry(md);
  near('spadek: niweleta na prawym końcu', g.levelAt(g.L), 8 + 1.56, 1e-9);
  near('spadek: prześwit liczony na lewej krawędzi drogi (x = 32)', g.underside, 8 + 0.02 * 32 - g.depth, 1e-9);
  truthy('spadek: podpory różnej wysokości', g.pierHeights[1] > g.pierHeights[0]);
  const qa = C.quantities(md).q.podpory_m3, q0 = C.quantities(C.defaultModel()).q.podpory_m3;
  truthy('spadek pod górę: więcej betonu w podporach', qa > q0);
  truthy('spadek 7% z chodnikiem -> ostrzeżenie § 31', C.checks({ ...C.defaultModel(), grade: 7 }).some(c => c.text.includes('§ 31')));
}
// e5) teren z Geoportalu: dolina 4 m w środku -> podpora w dolinie wyższa, prześwit liczony od terenu
{
  const flat = C.defaultModel();
  const md = { ...flat, terrain: [[-20, 0], [0, 0], [30, -4], [48, -4], [78, 0], [100, 0]] };
  const g = C.geometry(md), g0 = C.geometry(flat);
  near('teren: wysokość terenu w x = 39 (dolina)', g.groundAt(39), -4, 1e-9);
  near('teren: prześwit nad drogą w dolinie +4 m', g.underside, g0.underside + 4, 1e-9);
  truthy('teren: podpory w dolinie wyższe niż na płaskim', g.pierHeights.every((h, i) => h > g0.pierHeights[i]));
  truthy('teren: więcej betonu w podporach', C.quantities(md).q.podpory_m3 > C.quantities(flat).q.podpory_m3);
}
// e6) most płytowy i podział kosztu
{
  const mp = { ...C.defaultModel(), type: 'plytowy', spans: [10], obstacle: { type: 'brak', center: 0, width: 0, clearance: 0 } };
  const g = C.geometry(mp), k = C.costs(mp), env = C.envelope(mp);
  near('płytowy: grubość auto = max(0,4; L/20 zaokr.) = 0,5', g.h, 0.5, 1e-9);
  near('płytowy: brak belek', k.q.belki_m3 + k.q.prefabr_m3 + k.q.stal_konstr_kg, 0, 1e-9);
  near('płytowy: beton płyty = h·B·L', k.q.plyta_m3, 0.5 * g.B * 10, 1e-9);
  truthy('płytowy: pasmo 1 m — q = 9 kN/m, P = 300 kN / b_eff (3 + 0,3·L = 6 m) = 50 kN', Math.abs(env.girder.qG - 9) < 1e-9 && Math.abs(env.girder.PG - 50) < 1e-9);
  truthy(`płytowy: nośność ${Math.round(env.girder.cap.bend * 100)}% / ${Math.round(env.girder.cap.shear * 100)}% skończona`, Number.isFinite(env.girder.cap.bend) && Number.isFinite(env.girder.cap.shear));
  for (const mm of [C.defaultModel(), mp, { ...C.defaultModel(), type: 'zespolony' }]) {
    const bd = C.costBreakdown(mm), tot = bd.parts.reduce((a, p) => a + p.value, 0);
    near(`podział kosztu sumuje się do całości (${mm.type})`, tot, C.costs(mm).total, 1e-6);
  }
}
// e7) skos: podpory i dylatacje dłuższe o 1/cos, pomost bez zmian, kontrola ostrzega powyżej 20°
{
  const md = { ...C.defaultModel(), skew: 30 };
  const g = C.geometry(md), q = C.quantities(md).q, q0 = C.quantities(C.defaultModel()).q;
  near('skos 30°: linia podpory B/cos30°', g.Bs, g.B / Math.cos(Math.PI / 6), 1e-9);
  near('skos 30°: dylatacje 2·B/cos30°', q.dylatacje_m, 2 * g.B / Math.cos(Math.PI / 6), 1e-9);
  near('skos 30°: płyta pomostu bez zmian', q.plyta_m3, q0.plyta_m3, 1e-9);
  truthy('skos 30°: więcej betonu w podporach', q.podpory_m3 > q0.podpory_m3);
  truthy('skos 30°: ostrzeżenie', C.checks(md).some(c => c.level === 'warn' && c.text.startsWith('Skos 30')));
}
// e8) poziom wody: Q1% z mapy powodziowej podnosi wodę -> mniejszy prześwit; sięga przyczółków -> ostrzeżenie
{
  const base = { ...C.defaultModel(), obstacle: { type: 'rzeka', center: 39, width: 30, clearance: 1.0 },
    terrain: [[-20, 0], [0, 0], [20, -5], [58, -5], [78, 0], [100, 0]],
    site: { a: { lat: 52, lon: 21 }, b: { lat: 52, lon: 21.001 }, h0: 100, parcels: [], flood: { levels: { q1: { level: 101, from: -20, to: 98 },
      q10: { level: 101, from: 25, to: 55 } } } } };
  truthy('podpory w zasięgu wody -> ostrzeżenie z § 106 (150 lat)', C.checks({ ...base, water: { mode: 'q1' } }).some(c => c.text.includes('§ 106')));
  truthy('zapas nad wodą: komunikat mówi, że rozporządzenie go nie określa', C.checks({ ...base, water: { mode: 'q1' } }).some(c => c.text.includes('go nie określa')));
  truthy('woda Q10% między wałami (25–55 m) -> przyczółki nie zalane', !C.checks({ ...base, water: { mode: 'q10' } }).some(c => c.text.includes('przyczółk')));
  const gN = C.geometry({ ...base, water: { mode: 'nmt' } });
  const gQ = C.geometry({ ...base, water: { mode: 'q1' } });
  near('woda NMT: lustro tuż nad dnem doliny (-5 + 0,05)', gN.waterRel, -4.95, 1e-9);
  near('woda Q1%: 101 m n.p.m. = +1 m względem poziomu 0', gQ.waterRel, 1, 1e-9);
  near('prześwit nad Q1% = spód konstrukcji - 1 m', gQ.underside, gQ.bottomAt(gQ.clrX) - 1, 1e-9);
  truthy('Q1% wyżej niż przyczółki -> ostrzeżenie o zalewie', C.checks({ ...base, water: { mode: 'q1' } }).some(c => c.text.includes('obu przyczółków')));
  const gM = C.geometry({ ...base, water: { mode: 'manual', manual: 98 } });
  near('woda własna 98 m n.p.m. = -2 m', gM.waterRel, -2, 1e-9);
}
// f) pasy umowne wg PN-EN 1991-2 tabl. 4.1
near('pasy umowne: jezdnia 8 m -> 2 pasy', C.notionalLanes(8).nl, 2);
near('pasy umowne: jezdnia 5,5 m -> 2 pasy po 2,75', C.notionalLanes(5.5).lw, 2.75);
near('pasy umowne: jezdnia 11 m -> 3 pasy', C.notionalLanes(11).nl, 3);
// g) Courbon: suma udziałów wszystkich dźwigarów dla siły na osi = 1 (tu: η skrajny przy 2 dźwigarach i sile na krawędzi)
{
  const mm = { ...C.defaultModel(), girderCount: 2 };
  const sh = C.girderShare(mm, 1);
  truthy('Courbon: udział skrajnego dźwigara między 0,5 a 1,5', sh.etaEdge > 0.5 && sh.etaEdge < 1.5);
}

// 6) Domyślny model liczy się bez NaN i daje sensowne liczby
const m = C.defaultModel();
const k = C.costs(m);
truthy('koszt > 0 i skończony', Number.isFinite(k.total) && k.total > 0);
truthy('wszystkie ilości skończone', Object.values(k.q).every(Number.isFinite));
console.log('   szerokość B =', C.round(k.g.B), 'm, dł. =', k.g.L, 'm, h =', k.g.h, 'm, dźwigarów', k.g.n);
console.log('   beton', C.round(k.q.beton_m3, 1), 'm³, stal zbr.', C.round(k.q.stal_zbr_kg / 1000, 1), 't');
console.log('   koszt', C.fmtPLN(k.total), '=', C.fmtPLN(k.perM2), '/m²');
const env = C.envelope(m);
console.log('   M_Ed+ =', C.round(env.MEdPos), 'kNm, M_Ed- =', C.round(env.MEdNeg), 'kNm, na dźwigar', C.round(env.perGirder));
console.log('   dźwigar: η =', C.round(env.girder.etaEdge, 3), 'qG =', C.round(env.girder.qG, 1), 'PG =', C.round(env.girder.PG, 1),
  'VEd =', C.round(env.girder.VEd), 'f1 =', C.round(env.freq, 2), 'Hz');
truthy('obwiednia: moment podporowy ujemny', env.MEdNeg < 0);
truthy('kontrole zwracają listę', C.checks(m).length > 0);
C.checks(m).forEach(c => console.log('   [' + c.level + ']', c.text));

// 7) Kontrola prześwitu łapie za niski most nad drogą
const low = { ...C.defaultModel(), deckLevel: 5 };
truthy('za niski wiadukt -> błąd prześwitu', C.checks(low).some(c => c.level === 'err' && c.text.includes('Prześwit')));

// 7b) Przepisy (rozp. MI, Dz.U. 2022 poz. 1518): skrajnia A/S 5,00 m, inne 4,50 m; chodnik 1,80 m; kładka 2,50 m
near('skrajnia klasa A/S = 5,00 m', C.OBSTACLES.droga_as.clearance, 5.0);
near('skrajnia GP/G/Z/L/D = 4,50 m', C.OBSTACLES.droga.clearance, 4.5);
{
  const mk = o => C.checks({ ...C.defaultModel(), ...o });
  truthy('chodnik 1,5 m -> ostrzeżenie § 29', mk({ sidewalkL: 1.5 }).some(c => c.level === 'warn' && c.text.includes('§ 29')));
  truthy('chodnik 0,8 m -> błąd', mk({ sidewalkL: 0.8 }).some(c => c.level === 'err' && c.text.includes('Chodnik lewy')));
  truthy('chodnik 2,0 m -> bez uwag', !mk({ sidewalkL: 2.0 }).some(c => c.text.includes('Chodnik lewy')));
  truthy('kładka 2,2 m -> błąd § 42', mk({ type: 'kladka', lanes: 0, sidewalkL: 2.2, sidewalkR: 0 }).some(c => c.level === 'err' && c.text.includes('§ 42')));
  truthy('skrajnia obniżona do 4,2 m -> ostrzeżenie § 80 ust. 2', mk({ obstacle: { type: 'droga', center: 39, width: 14, clearance: 4.2 } }).some(c => c.text.includes('§ 80 ust. 2')));
}

// 8) Kładka: każdy typ liczy się bez NaN
for (const t of Object.keys(C.TYPES)) {
  const mm = { ...C.defaultModel(), type: t };
  if (t === 'kladka') { mm.lanes = 0; mm.sidewalkL = 3.5; mm.sidewalkR = 0; }
  const kk = C.costs(mm);
  truthy(`typ ${t}: koszt skończony (${C.fmtPLN(kk.total)})`, Number.isFinite(kk.total) && kk.total > 0 && Number.isFinite(C.envelope(mm).MEdPos));
}

// 9) Szablony: pokaż wyniki statyki (do oceny "na oko" przez inżyniera)
const { TEMPLATES } = await import('../js/model.js');
for (const t of TEMPLATES) {
  if (t.model.type === 'przepust') continue;   // przepust ma statykę z katalogu — test 12
  const mm = t.model, e = C.envelope(mm), G = e.girder;
  const w = G.defl.reduce((a, d) => (d.ratio < a.ratio ? d : a), G.defl[0]);
  console.log(`   [${t.id}] h=${C.geometry(mm).h} n=${C.geometry(mm).n} η=${C.round(G.etaEdge, 2)} M+=${Math.round(G.MEdPos)} M-=${Math.round(G.MEdNeg)} V=${Math.round(G.VEd)} ` +
    `zginanie ${Math.round(G.cap.bend * 100)}% ścinanie ${Math.round(G.cap.shear * 100)}% L/${Math.round(w.ratio)} f1=${C.round(e.freq, 2)}Hz`);
  truthy(`szablon ${t.id}: wyniki skończone`, [G.MEdPos, G.MEdNeg, G.VEd, G.cap.bend, G.cap.shear, e.freq].every(Number.isFinite));
  truthy(`szablon ${t.id}: nośność wystarcza (zginanie i ścinanie ≤ 100%)`, G.cap.bend <= 1 && G.cap.shear <= 1);
  const kk = C.costs(mm);
  if (kk.q.stal_konstr_kg > 0) console.log(`      stal konstrukcyjna ${Math.round(kk.q.stal_konstr_kg / kk.deckArea)} kg/m² pomostu`);
}
// 10) Wydajność: przeliczenie przy przeciąganiu musi być szybkie
{
  const t0 = performance.now();
  for (let i = 0; i < 5; i++) C.envelope({ ...C.defaultModel(), spans: [40 + i, 55, 40] });
  const ms = (performance.now() - t0) / 5;
  console.log(`   czas przeliczenia mostu 135 m: ${C.round(ms, 1)} ms`);
  truthy('przeliczenie < 150 ms', ms < 150);
}

// Podpory pośrednie: słupy zamiast ściany
{
  const m = { ...C.defaultModel(), spans: [24, 30, 24] };
  const g = C.geometry(m);
  const wall = C.pierShape(m, g, 0), cols = C.pierShape({ ...m, pierForm: 'slupy' }, g, 0);
  truthy(`domyślnie ściana; słupy: ${cols.n} × Ø${cols.d} m pod oczepem, w obrysie płyty`,
    wall.form === 'sciana' && cols.form === 'slupy' && cols.n >= 2 && cols.zs.every(z => Math.abs(z) + cols.d / 2 <= g.B / 2));
  const qa = C.quantities(m).q.podpory_m3, qb = C.quantities({ ...m, pierForm: 'slupy' }).q.podpory_m3;
  truthy(`słupy mają mniej betonu niż ściana (${qb.toFixed(1)} < ${qa.toFixed(1)} m³)`, qb < qa && qb > 0);
  // przyczółek: fundament zawsze poniżej terenu, ścianka zaplecza za końcem płyty (płyta wystaje 0,3 m za oś łożysk)
  const aL = C.abutmentShape(g, -1), aR = C.abutmentShape(g, 1);
  truthy('przyczółki: spód poniżej terenu, ścianka za końcem płyty, skrzydła na zewnątrz',
    aL.base < g.groundAt(0) && aR.base < g.groundAt(g.L) && aL.xWallA < -aL.deckEnd && aR.xWallA > g.L + aR.deckEnd && aL.xWingEnd < aL.xBack && aR.xWingEnd > aR.xBack);
}

// Podpory wg kart WR-M-21-1 (Z8, Z9) i reguł WR-M-11
{
  const m = { ...C.defaultModel(), spans: [24, 30, 24] };
  const g = C.geometry(m);
  const a = C.abutmentShape(g, -1);
  // Z8-PH9: korpus 1,10 m, ścianka zaplecza 0,30 m, ława 5,50 × 1,10 m, teren 1,0 m nad ławą
  truthy(`Z8-PH9: korpus ${C.round(a.xFront - a.xBack, 2)} m, ścianka ${C.round(a.xWallA - a.xWallB, 2)} m, ława ${C.round(a.footA - a.footB, 2)} × ${a.footH} m`,
    Math.abs(a.xFront - a.xBack - 1.10) < 1e-9 && Math.abs(a.xWallA - a.xWallB - 0.30) < 1e-9 && Math.abs(a.footA - a.footB - 5.50) < 1e-9 && a.footH === 1.10
    && a.base <= g.groundAt(0) - 1.0 + 1e-9);
  // WR-M-11 6.6: Lpp ≥ 0,6·Hpp i ≥ 4,0 m, gr. 0,30
  truthy(`płyta przejściowa Lpp = ${a.pp.Lpp} m (Hpp = ${C.round(a.pp.Hpp, 2)} m)`, a.pp.Lpp >= 4.0 && a.pp.Lpp >= 0.6 * a.pp.Hpp - 1e-9 && a.pp.thk === 0.30);
  // stożek 1:1,5 przechodzi ≥ 0,5 m pod ławą podłożyskową (WR-M-11 6.3 (7)), skrzydło obsypane ≥ 1,0 m
  truthy(`stożek pod ławą podłożyskową: ${C.round(a.shelf - a.coneAt(a.xFront), 2)} m ≥ 0,5 m`, a.shelf - a.coneAt(a.xFront) >= 0.5 - 1e-9);
  const wingBottomAtApex = a.wing[3][1] - (Math.abs(a.wing[3][0] - a.xc));
  truthy('skrzydło: spód 1:1, obsypane gruntem ≥ 1,0 m przy wierzchołku stożka', a.coneAt(a.xc) - wingBottomAtApex >= 1.0 - 1e-9);
  // filary Z9
  const wall = C.pierShape(m, g, 0), bz = C.bearingZs(g), spread = bz[bz.length - 1] - bz[0];
  truthy(`Z9-FP1: ściana gr. 1,0 m, szer. = rozstaw łożysk + 1,70 (${C.round(wall.w, 2)} m)`, wall.card === 'Z9-FP1' && wall.t === 1.0 && Math.abs(wall.w - Math.min(g.B, spread + 1.7)) < 1e-9);
  const cols = C.pierShape({ ...m, pierForm: 'slupy' }, g, 0);
  truthy(`słupy przy ${g.n} dźwigarach: ${cols.card} ${cols.n} × Ø${cols.d} z oczepem`, cols.cap && (cols.d === 1.2 || cols.d === 1.3));
  const foot = { ...m, type: 'kladka', lanes: 0, sidewalkL: 1.5, sidewalkR: 1.5, spans: [20, 20], pierForm: 'slupy' };
  const gf = C.geometry(foot), pf = C.pierShape(foot, gf, 0), af = C.abutmentShape(gf, -1);
  truthy(`kładka: słup ${pf.card} Ø${pf.d} z głowicą 2,4 m, przyczółek ${af.card} bez płyty przejściowej`, pf.card === 'Z9-FSK' && pf.n === 1 && pf.head.w === 2.4 && af.card === 'Z8-PK' && !af.pp);
  // 2 dźwigary -> 2 słupy Ø1,3 wprost pod łożyskami (Z9-FS3)
  const two = { ...m, type: 'zespolony', girderCount: 2, pierForm: 'slupy' };
  const p2 = C.pierShape(two, C.geometry(two), 0);
  truthy(`2 dźwigary: ${p2.card} ${p2.n} × Ø${p2.d} bez oczepu`, p2.card === 'Z9-FS3' && p2.n === 2 && p2.d === 1.3 && !p2.cap);
  // kontrola WR-M-11 4.2 (4): słupy w korycie rzeki
  const riv = { ...m, pierForm: 'slupy', obstacle: { type: 'rzeka', center: 24, width: 10, clearance: 1 } };
  truthy('słupy w korycie -> ostrzeżenie WR-M-11 4.2 (4)', C.checks(riv).some(c => c.text.includes('4.2 (4)')));
  // krótkie przęsło przy wysokim nasypie -> stożki się spotykają
  const short = { ...C.defaultModel(), spans: [12], deckLevel: 8, obstacle: { type: 'brak' } };
  truthy('przęsło 12 m przy nasypie 8 m -> stożki się spotykają', C.checks(short).some(c => c.text.includes('spotykają się')));
}

// 12) Przepust z katalogu WR-M-21-1, zeszyt Z1 (runda 19)
{
  const CV = await import('../js/culvert.js');
  const { normalize } = await import('../js/model.js');
  const base = normalize(TEMPLATES.find(t => t.id === 'przepust').model);
  const pick = over => { const m = normalize({ ...base, ...over }); return CV.culvertShape(m, C.geometry(m)); };
  // dane z kart przepisane poprawnie (próbki: s. 34–37)
  const byId = id => CV.CULVERTS.find(c => c.id === id);
  truthy('Z1-2 Ø1,0: G 0,14, hn max 8,0, pole 0,50', byId('okragly-1x1').G === 0.14 && byId('okragly-1x1').hnMax === 8 && byId('okragly-1x1').area === 0.5);
  truthy('Z1-3 2,0×1,5: G 0,20, hn max 5,0, M −100/+75 (Tab. Z1-10)', byId('skrzynkowy-2x1.5').G === 0.2 && byId('skrzynkowy-2x1.5').M[0] === '−100/+75');
  truthy('Z1-4 3,0×1,0: światło 2 × 1,0 = 2,0 m, hn max 4,5', byId('dwudzielny-3x1').H === 2 && byId('dwudzielny-3x1').hnMax === 4.5);
  truthy('Z1-5 5,0×3,0: beton 6,3 m³/m, ławy 4,0 m³/m', byId('ramowy-5x3').conc === 6.3 && byId('ramowy-5x3').foot === 4.0);
  truthy('katalog: 29 pozycji (3 + 9 + 9 + 8)', CV.CULVERTS.length === 29);
  // pole przekroju z karty zgadza się z wymiarami (kontrola przepisania): skrzynkowy 1,0×1,0, G 0,16
  near('Z1-3 1,0×1,0: pole z wymiarów ≈ pole z karty', 1.32 * 1.32 - 1 + 4 * 0.16 * 0.16 / 2, 0.78, 0.02);
  // dobór automatyczny
  const s2 = pick({ obstacle: { type: 'rzeka', center: 5, width: 2, clearance: 1 } });
  truthy(`ciek 2 m -> ${s2.it.id} (B ≥ 2, H ≥ 1, hn ≤ hn max)`, s2.it.B >= 2 && s2.it.H >= 1 && s2.hn <= s2.it.hnMax && s2.hn >= 0);
  const s1 = pick({ obstacle: { type: 'rzeka', center: 5, width: 1, clearance: 1 } });
  truthy(`ciek 1 m -> rura Ø1,0 (najmniej betonu): ${s1.it.id}`, s1.it.id === 'okragly-1x1');
  // długość: korona + 2 × 1,5 × (niweleta − wierzch głowicy), w pełnych prefabrykatach 0,99 m
  const g0 = C.geometry(base), s0 = CV.culvertShape(base, g0);
  truthy(`długość ${C.round(s0.Lp, 2)} m = ${s0.nElem} × 0,99 ≥ korona + skarpy`, Math.abs(s0.Lp - s0.nElem * 0.99) < 1e-9 && s0.Lp >= g0.B + 3 * (s0.deck - s0.headTop) - 1e-9);
  // kontrole
  const ch = over => C.checks(normalize({ ...base, ...over }));
  truthy('naziom za duży -> błąd hn max', ch({ deckLevel: 9, culvert: { kind: 'skrzynkowy', size: 'skrzynkowy-2x1.5' } }).some(c => c.level === 'err' && c.text.includes('Naziom')));
  truthy('ciek 7 m -> błąd: poza zakresem Z1 (0,8–5 m)', ch({ obstacle: { type: 'rzeka', center: 5, width: 7, clearance: 1 } }).some(c => c.level === 'err' && c.text.includes('0,8–5 m')));
  truthy('ręcznie za mały przepust -> błąd światła', ch({ culvert: { kind: 'okragly', size: 'okragly-1x1' } }).some(c => c.level === 'err' && c.text.includes('Światło')));
  truthy('szablon przepustu: bez błędów', !ch({}).some(c => c.level === 'err'));
  // most nad wąskim ciekiem podpowiada przepust
  truthy('most nad ciekiem 4 m -> podpowiedź „Przepust”', C.checks(TEMPLATES.find(t => t.id === 'plytowy').model).some(c => c.text.includes('Przepust / mały most')));
  // koszt, 5 części wykresu, rama = osobne ławy
  const k = C.costs(base);
  truthy(`koszt przepustu skończony (${C.fmtPLN(k.total)}), 5 części`, Number.isFinite(k.total) && k.total > 0 && C.costBreakdown(base).parts.length === 5);
  near('części kosztu sumują się do całości', C.costBreakdown(base).parts.reduce((a, p) => a + p.value, 0), k.total, 1e-6);
  const kr = C.costs(normalize({ ...base, culvert: { kind: 'ramowy', size: 'ramowy-3x2' } }));
  near('rama Z1-5 3,0×2,0: beton = (3,8 + 2,7) × L + głowice', kr.q.przepust_korpus_m3 + kr.q.przepust_lawy_m3, 6.5 * kr.culvert.Lp, 1e-9);
  // stary plik bez pola culvert -> auto
  truthy('normalize: brak pola culvert -> auto', normalize({ ...base, culvert: undefined }).culvert.size === 'auto');
}

// 13) Hydraulika przepustu wg WR-M-12 (runda 20)
{
  const H = await import('../js/hydro.js');
  const CV = await import('../js/culvert.js');
  const { normalize } = await import('../js/model.js');
  const byId = id => CV.CULVERTS.find(c => c.id === id);
  // głębokość krytyczna prostokąta: hkr = (q²/g)^(1/3), q = Q/B
  near('hkr: prostokąt B = 2 m, Q = 3 m³/s -> 0,612 m', H.criticalDepth({ shape: 'rect', B: 2, H: 1.5 }, 3), Math.cbrt(1.5 ** 2 / 9.81), 1e-6);
  // głębokość normalna: wstawiona do wzoru Manninga daje z powrotem Q
  const hn = H.normalDepth({ shape: 'rect', B: 2, H: 1.5 }, 3, 0.005), A = 2 * hn, R = A / (2 + 2 * hn);
  near('hn: Manning z powrotem daje Q = 3', A * R ** (2 / 3) * Math.sqrt(0.005) / 0.014, 3, 1e-4);
  // rura: połowa wypełnienia = połowa pola koła
  near('rura Ø1: pole przy h = 0,5 m = π/8', H.sectionAt({ shape: 'circle', B: 1 }, 0.5).A, Math.PI / 8, 1e-9);
  // typ 1 (6.2.2.1, v1 = 0): H1 − z = hkr + (Q/(μ·Fkr))²/2g, μ = √(1/1,33)
  const box = byId('skrzynkowy-2x1.5');
  const r1 = H.culvertHydraulics(box, 12, { Q: 3, H2: 0, slope: 0.5, inlet: 'portal' });
  const hkr = Math.cbrt(1.5 ** 2 / 9.81), mu = Math.sqrt(1 / 1.33);
  truthy(`Q = 3, swobodny odpływ, spadek 0,5% -> typ 1 (jest ${r1.type})`, r1.type === 1);
  near('typ 1: woda przed wlotem z wzoru 6.2.2.1', r1.head, hkr + (3 / (mu * 2 * hkr)) ** 2 / (2 * 9.81), 1e-6);
  const r3 = H.culvertHydraulics(box, 12, { Q: 3, H2: 0.8, slope: 0.5, inlet: 'portal' });
  truthy(`wysoka woda dolna 0,8 m > hkr -> typ 3 (jest ${r3.type})`, r3.type === 3);
  const r4 = H.culvertHydraulics(box, 12, { Q: 8, H2: 1.6, slope: 0.5, inlet: 'portal' });
  truthy(`woda dolna 1,6 m > wysokość 1,5 m, duży Q -> typ 4 (jest ${r4.type})`, r4.type === 4 && r4.submerged);
  // typ 4 (6.2.5.1): Q = μFp √(2g(H1−H2) / (1 + 2gμ²n²L/R^(4/3))) — po podstawieniu H1 daje Q
  const Fp = 3, Rp = 3 / 7;
  near('typ 4: wzór 6.2.5.1 odtwarza Q = 8', mu * Fp * Math.sqrt(2 * 9.81 * (r4.H1 - 1.6) / (1 + 2 * 9.81 * mu * mu * 0.014 ** 2 * 12 / Rp ** (4 / 3))), 8, 1e-6);
  // dopuszczalna prędkość 4.12 (7): 3,5 m/s do wysokości 1,5 m, wyżej 3,0
  truthy('vmax: 3,5 m/s (H 1,5 m), 3,0 m/s (H 2,0 m)', r1.vMax === 3.5 && H.culvertHydraulics(byId('skrzynkowy-2x2'), 12, { Q: 3, slope: 0.5 }).vMax === 3.0);
  // najmniejsze wymiary 4.12 (8)–(9)
  truthy('min. wymiar: A/S 1,0 × 1,0; L/D krótki 0,6 × 0,8; długi > 20 m wys. 1,2', H.minSize('AS', 15).W === 1 && H.minSize('AS', 15).H === 1
    && H.minSize('LD', 8).W === 0.6 && H.minSize('LD', 8).H === 0.8 && H.minSize('LD', 25).H === 1.2);
  // dobór z hydrauliką
  const base = normalize(TEMPLATES.find(t => t.id === 'przepust').model);
  const pick = hy => { const m = normalize({ ...base, hydro: { ...base.hydro, ...hy } }); return CV.culvertShape(m, C.geometry(m)); };
  const sBig = pick({ Q: 10, H1max: 2 });
  truthy(`Q1% = 10 m³/s -> większy przepust niż bez hydrauliki (${sBig.it.id}), v ≤ vmax, spiętrzenie ≤ 2 m`,
    sBig.it.B * sBig.it.H > 3 && sBig.hy.v <= sBig.hy.vMax && sBig.hy.head <= 2);
  const sHuge = pick({ Q: 60, H1max: 2 });
  truthy(`Q1% = 60 m³/s -> żaden nie wystarcza: największy otwór i błąd w kontrolach (${sHuge.it.id})`,
    sHuge.it.id === 'ramowy-5x3' && C.checks(normalize({ ...base, hydro: { Q: 60, H1max: 2 } })).some(c => c.level === 'err' && c.text.includes('WR-M-12')));
  const chk = hy => C.checks(normalize({ ...base, hydro: { ...base.hydro, ...hy } }));
  truthy('bez Q1% -> ostrzeżenie o braku obliczeń hydraulicznych', chk({ Q: 0 }).some(c => c.level === 'warn' && c.text.includes('Q1%')));
  truthy('spadek 0,2% -> ostrzeżenie o zamulaniu (4.12 (4))', chk({ slope: 0.2 }).some(c => c.level === 'warn' && c.text.includes('4.12 (4)')));
  truthy('ręcznie rura Ø1,0 pod drogą klasy S, 12 m -> błąd najmniejszego wymiaru? nie: Ø1,0 = 1,0 OK',
    !C.checks(normalize({ ...base, obstacle: { type: 'rzeka', center: 5, width: 1, clearance: 1 }, culvert: { kind: 'okragly', size: 'okragly-1x1' }, hydro: { road: 'AS' } })).some(c => c.text.includes('Za mały przewód')));
  truthy('normalize: złe wartości hydro -> domyślne', (() => { const h = normalize({ ...base, hydro: { Q: 'x', slope: -3, inlet: 'zly', road: '??' } }).hydro; return h.Q === 0 && h.slope === 0 && h.inlet === 'portal' && h.road === 'LD'; })());
  truthy('szablon przepustu z Q1% bez błędów', !C.checks(base).some(c => c.level === 'err'));
}

// 14) Strunobeton SLS (dekompresja) i skurcz płyty mostu zespolonego (runda 20)
{
  const { normalize } = await import('../js/model.js');
  const m = normalize({ ...C.defaultModel(), spans: [30] });
  const env = C.envelope(m), s = env.girder.sls;
  truthy(`SLS policzone dla belek strunobetonowych: ${s.n} splotów, ULS ${env.girder.cap.strands.uls}`, s && s.n > 0);
  // ręcznie: przęsło swobodne 30 m — M_g1 = g1·L²/8 na dźwigar
  const Ld = C.loads(m), g = C.geometry(m);
  near('SLS: M_g1 w środku przęsła = g1·L²/8', s.Mg1, Ld.g1 / g.n * 30 * 30 / 8, Ld.g1 / g.n * 30 * 30 / 8 * 0.01);
  truthy('SLS: liczba splotów = ceil(P_req / (140 mm² × 1050 MPa))', s.n === Math.ceil(s.Preq / (140e-6 * 1050e3) - 1e-9));
  truthy('wykorzystanie zginania liczone z większej liczby splotów (ULS albo SLS)', env.girder.cap.bend >= Math.max(s.n, env.girder.cap.strands.uls) / env.girder.cap.strands.max - 1e-9);
  // inne typy bez SLS strunobetonu
  truthy('żelbet: bez SLS splotów', C.envelope(normalize(TEMPLATES.find(t => t.id === 'gminny').model)).girder.sls === null);
  // skurcz: tylko most zespolony wieloprzęsłowy, krzywizna ujemna (jak ochłodzenie góry)
  const rz = C.envelope(normalize(TEMPLATES.find(t => t.id === 'rzeka').model));
  truthy(`skurcz płyty (most zespolony 40–55–40): moment wtórny ${Math.round(rz.indirect.MShMax)} kNm, κ < 0`, rz.indirect.MShMax > 0 && rz.indirect.kappaSh < 0);
  truthy('skurcz: brak w moście z belek strunobetonowych', C.envelope(normalize(C.defaultModel())).indirect.MShMax === 0);
  const one = C.envelope(normalize({ ...TEMPLATES.find(t => t.id === 'rzeka').model, spans: [50] }));
  truthy('skurcz: przęsło swobodne nie ma momentów wtórnych', one.indirect.MShMax === 0);
}

// 15) Posadowienie na palach przy gruncie słabym (runda 20)
{
  const { normalize } = await import('../js/model.js');
  const base = normalize(C.defaultModel());
  const soft = normalize({ ...base, found: { soil: 'slaby', pileL: 18 } });
  const q0 = C.quantities(base), q1 = C.quantities(soft);
  truthy('grunt nośny: bez pali', q0.piles === null && q0.q.pale_m === 0);
  truthy(`grunt słaby: ${q1.piles.total} pali (przyczółki ≥ 6, filary ≥ 4)`, q1.piles.list.every(p => p.n >= (p.abut ? 6 : 4)) && q1.piles.list.length === base.spans.length + 1);
  near('metry pali = liczba × długość 18 m', q1.q.pale_m, q1.piles.total * 18, 1e-9);
  // reakcja ręcznie dla przyczółka: 1,35 · ((gk + qk) · L1/2 + tandem + beton podpory · 25)
  const p0 = q1.piles.list[0];
  truthy(`liczba pali przyczółka = max(6, ceil(R/2500)), R = ${Math.round(p0.R)} kN`, p0.n === Math.max(6, Math.ceil(p0.R / 2500 - 1e-9)));
  const k0 = C.costs(base), k1 = C.costs(soft);
  truthy(`pale podnoszą koszt (${C.fmtPLN(k1.total - k0.total)})`, k1.total > k0.total && k1.rows.some(r => r.key === 'pale'));
  near('wykres kosztów sumuje się także z palami', C.costBreakdown(soft).parts.reduce((a, p) => a + p.value, 0), k1.total, 1e-6);
  // WR-M-11 6.6: płyta przejściowa na palach ≥ 6,0 m
  truthy('płyta przejściowa na palach = 6,0 m (WR-M-11 6.6)', C.abutmentShape(C.geometry(soft), -1).pp.Lpp === 6);
  truthy('kontrole: ostrzeżenie o palach z liczbą', C.checks(soft).some(c => c.level === 'warn' && c.text.includes('pale wiercone')));
  truthy('normalize: zły grunt -> katalog, pale 3 m -> 6 m', (() => { const f = normalize({ ...base, found: { soil: 'x', pileL: 3 } }).found; return f.soil === 'katalog' && f.pileL === 6; })());
}

console.log(fails ? `\n${fails} BŁĘDÓW` : '\nWSZYSTKIE TESTY OK');
process.exit(fails ? 1 : 0);
