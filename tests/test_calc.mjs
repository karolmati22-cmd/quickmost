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

// 16) Hydraulika mostu wg WR-M-12 (runda 21)
{
  const { normalize } = await import('../js/model.js');
  const BH = await import('../js/bridgehydro.js');
  const riv = TEMPLATES.find(t => t.id === 'rzeka').model;
  const mk = bh => normalize({ ...riv, bhydro: bh });
  truthy('bez Q0,5% -> brak obliczeń i ostrzeżenie', C.bridgeHydro(mk({})) === null && C.checks(mk({})).some(c => c.level === 'warn' && c.text.includes('Q0,5%')));
  // dno rozmywalne, koryto zwarte: P = (L/Bo)^(−2/3), Lmin = Bo·Pmax^(−3/2) (5.3.1.16, tab. 5.2.1)
  const a = C.bridgeHydro(mk({ Q: 900, hm: 3, hw: 4, Bo: 150, fund: 'masywne' }));
  near('P = (L/Bo)^(−2/3)', a.P, Math.pow(a.L / 150, -2 / 3), 1e-9);
  near('Lmin = Bo · 1,30^(−3/2) = 101,2 m', a.Lmin, 150 * Math.pow(1.3, -1.5), 1e-9);
  truthy('most 135 m przy Bo 150 m i fundamencie masywnym -> światło OK', a.L >= a.Lmin && !C.checks(mk({ Q: 900, hm: 3, hw: 4, Bo: 150, fund: 'masywne' })).some(c => c.level === 'err' && c.text.includes('WR-M-12')));
  truthy('Bo 300 m, fundament bezpośredni -> błąd światła (P > 1,00)', C.checks(mk({ Q: 900, hm: 3, hw: 4, Bo: 300, fund: 'bezposr' })).some(c => c.level === 'err' && c.text.includes('5.3.1')));
  // dno nierozmywalne: L = Q/(μ·h·v) (5.3.2.1), v = min(vkr, vd)
  const b = C.bridgeHydro(mk({ Q: 900, hm: 3, hw: 4, bed: 'nierozmywalne', soil: 'narzut20' }));
  near('5.3.2.1: Lmin = Q/(μm·hmn·v)', b.Lmin, 900 / (b.mu * 3 * Math.min(3.9, Math.sqrt(9.81 * 3))), 1e-9);
  near('filary zaostrzone, L > 100 m -> μm = 0,99', b.mu, 0.99, 1e-12);
  near('vnr piasku średniego przy h = 3 m = 0,45·3^(1/5)', C.bridgeHydro(mk({ Q: 900, hm: 3, bed: 'nierozmywalne' })).vnr, 0.45 * Math.pow(3, 0.2), 1e-9);
  // wzniesienie spodu nad wodą (4.5 (1)): 1,0 m nizinna, 2,0 m podgórska
  const gm = TEMPLATES.find(t => t.id === 'gminny').model;
  const cg = bh => C.checks(normalize({ ...gm, bhydro: bh }));
  truthy('rzeka nizinna, spód 1,45 m nad wodą -> OK', cg({ Q: 25, hm: 1, hw: 1.0 }).some(c => c.level === 'ok' && c.text.includes('4.5 (1)')));
  truthy('rzeka podgórska, ta sama woda -> błąd (wymagane 2,0 m)', cg({ Q: 25, hm: 1, hw: 1.0, river: 'podgorska' }).some(c => c.level === 'err' && c.text.includes('4.5 (1)')));
  near('ciek podgórski: światło +15% (4.11 (3) a)', C.bridgeHydro(normalize({ ...gm, bhydro: { Q: 25, hm: 1, river: 'podgorska' } })).Lmin,
    1.15 * C.bridgeHydro(normalize({ ...gm, bhydro: { Q: 25, hm: 1 } })).Lmin, 1e-9);
  truthy('stożki w korycie -> błąd 4.2 (14)', cg({ Q: 25, hm: 1, hw: 1.0, Bo: 6 }) && C.checks(normalize({ ...gm, obstacle: { ...gm.obstacle, width: 11.5 }, bhydro: { Q: 25, hm: 1 } })).some(c => c.level === 'err' && c.text.includes('4.2 (14)')));
  // lód: przepływ +15% przy L < 30 m (4.9 (1)) i μm − 0,05
  const ice = C.bridgeHydro(normalize({ ...gm, bhydro: { Q: 25, hm: 1, ice: 'true', bed: 'nierozmywalne' } }));
  truthy('spływ lodu: Q × 1,15 i μm − 0,05', Math.abs(ice.Qd - 28.75) < 1e-9 && Math.abs(ice.mu - 0.81) < 1e-9);
  truthy('normalize: zły rodzaj dna -> rozmywalne, ice z tekstu „false” -> false', BH.bridgeHydroSettings({ bhydro: { bed: 'x', ice: 'false' } }).bed === 'rozmywalne' && BH.bridgeHydroSettings({ bhydro: { ice: 'false' } }).ice === false);
  truthy('przepust nie liczy hydrauliki mostu', C.bridgeHydro(normalize({ ...TEMPLATES.find(t => t.id === 'przepust').model, bhydro: { Q: 5 } })) === null);
}

// 17) Skrypt dla nakładki AutoCAD-a „Kreator Mostów” (runda 21). Te same skrypty przeszły w accoreconsole (AutoCAD 2024).
{
  const { kreatorScript, scrText } = await import('../js/cadexport.js');
  const { normalize } = await import('../js/model.js');
  const T = id => JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === id).model));
  const body = r => r.lines.filter(l => !l.startsWith(';'));
  const one = kreatorScript(normalize({ ...T('wiadukt'), spans: [17], obstacle: { type: 'brak' } }));
  truthy('Z5 17 m: przekrój własny 800 cm i podłużny', body(one).join('|').startsWith('MOST_PRZEKROJ|17|_Wlasny|800|200|200|_D|0,0|MOST_PODLUZNY|17|_Bezposredni|1|35,0'));
  const three = kreatorScript(normalize({ ...T('wiadukt'), spans: [20, 23, 20], found: { soil: 'slaby' } }));
  truthy('Z5 trzy przęsła: karta największego przęsła, filar, bez podłużnego', body(three).join('|') === 'MOST_PRZEKROJ|23|_Wlasny|800|200|200|_D|0,0|MOST_FILAR|_D|_Oba|0,-20|_.ZOOM|_E'
    && three.notes.some(n => n.level === 'warn' && n.text.includes('wieloprzęsłowy')));
  const near = kreatorScript(normalize({ ...T('wiadukt'), spans: [16.4] }));
  truthy('Z5 16,4 m → najbliższa karta 17 m z ostrzeżeniem', body(near)[1] === '17' && near.notes.some(n => n.text.includes('16,4 m nie ma karty')));
  truthy('Z5 30 m poza katalogiem → bez przekroju', !body(kreatorScript(normalize({ ...T('wiadukt'), spans: [30] }))).includes('MOST_PRZEKROJ'));
  truthy('Z6-RL 30 m', body(kreatorScript(normalize({ ...T('rzeka'), spans: [30] }))).join('|').startsWith('MOST_Z6|30|0,0'));
  const cv = kreatorScript(normalize(T('przepust')));
  truthy('przepust 2,0 × 1,5 m → Z1-3 wariant 5, naziom', body(cv).slice(0, 4).join('|') === 'MOST_PRZEPUST|_Prostokatny|5|0,0' && Number(body(cv)[4]) > 0);
  const pl = kreatorScript(normalize(T('plytowy')));
  truthy('płytowy: tylko ostrzeżenie i ZOOM', body(pl).join('|') === '_.ZOOM|_E' && pl.notes.every(n => n.level === 'warn'));
  const txt = scrText(kreatorScript(normalize({ ...T('wiadukt'), name: 'Most ąęłóż', spans: [17] })));
  truthy('plik .scr: ASCII, CRLF, bez pustych linii', /^[\x20-\x7e\r\n]*$/.test(txt) && !txt.includes('\r\n\r\n') && txt.includes('Most aelo'));
}

// 18) Opis techniczny (runda 21): bloki z modelu i zapis RTF (sprawdzony w Wordzie przez eksport do PDF)
{
  const { opisBlocks, opisRtf } = await import('../js/opis.js');
  const { normalize } = await import('../js/model.js');
  const T = id => JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === id).model));
  const txt = b => b.map(x => x.text || (x.items || []).join(' ') || (x.rows || []).flat().join(' ')).join('\n');
  const r = normalize({ ...T('rzeka'), bhydro: { Q: 400, hm: 2.5, Bo: 60, fund: 'masywne' } });
  const b = opisBlocks(r), t = txt(b);
  truthy('opis mostu: przęsła, karta przyczółka, hydraulika Q0,5%, koszt, zastrzeżenia',
    t.includes('40 + 55 + 40 m') && t.includes('Z8-PH9') && t.includes('Q0,5% = 400') && t.includes('Razem netto') && t.includes('Zastrzeżenia'));
  truthy('opis: każdy błąd kontroli trafia do „Do poprawienia”', (() => {
    const m = normalize({ ...T('gminny'), bhydro: { Q: 40, hm: 1.2, hw: 1.6, Bo: 18 } });
    const errs = C.checks(m).filter(c => c.level === 'err');
    const tt = txt(opisBlocks(m));
    return errs.length > 0 && errs.every(c => tt.includes(c.text));
  })());
  const cv = txt(opisBlocks(normalize(T('przepust'))));
  truthy('opis przepustu: karta Z1-3 i hydraulika Q1%', cv.includes('Z1-3') && cv.includes('Q1%') && !cv.includes('Obliczenia wstępne'));
  const rtf = opisRtf(normalize({ ...T('wiadukt'), name: 'Most {ąę} \\ test' }));
  truthy('RTF: nagłówek, tylko ASCII, polskie litery jako \\u, nawiasy i ukośnik zabezpieczone', rtf.startsWith('{\\rtf1') && rtf.trim().endsWith('}')
    && /^[\x00-\x7f]*$/.test(rtf) && rtf.includes('\\u261?') && rtf.includes('Most \\{\\u261?\\u281?\\} \\\\ test'));
}

// 19) Dylatacje wg WR-M-71 tab. 5.2.1 / 5.2.2 (runda 21)
{
  const { normalize } = await import('../js/model.js');
  const { jointType } = await import('../js/joints.js');
  const T = id => JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === id).model));
  const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
  // wiadukt 24+30+24, beton: punkt stały na podporze najbliżej środka (x = 24 albo 54) -> dłuższy koniec 54 m
  const w = C.joints(normalize(T('wiadukt')));
  truthy('beton: α = 10·10⁻⁶, Δt = 65 °C', w.mat.alpha === 10e-6 && w.mat.dt === 65);
  truthy('punkt stały auto = podpora pośrednia, przesuw końców 24 i 54 m', [24, 54].includes(w.fixedX) && near(w.ends[0].Ld + w.ends[1].Ld, 78));
  const e54 = w.ends.find(e => near(e.Ld, 54));
  truthy('54 m × 10·10⁻⁶ × 65 = 35,1 mm, przęsło < 50 m bez obrotu → przekrycie asfaltowe (≤ 40)', near(e54.u, 35.1, 1e-9) && e54.uRot === 0 && e54.type.key === 'asfaltowe');
  // rzeka 40+55+40, zespolona, punkt stały lewy -> prawy koniec 135 m: 135 mm + obrót (przęsło 40 < 50 -> brak)
  const r = C.joints(normalize({ ...T('rzeka'), joints: { fixed: 'lewy' } }));
  truthy('zespolona Δt = 100 °C; 135 m → 135 mm → wielomodułowe 2 × 80', near(r.ends[1].u, 135, 1e-9) && r.ends[1].type.key === 'wielomod' && r.ends[1].type.n === 2 && r.ends[0].u === 0);
  const one = C.joints(normalize({ ...T('rzeka'), spans: [60] }));
  truthy('przęsło 60 m ≥ 50: dodany obrót 0,003 × wysokość', one.ends[1].uRot > 0 && near(one.ends[1].uRot, 3 * C.geometry(normalize({ ...T('rzeka'), spans: [60] })).depth, 1e-9));
  truthy('tab. 5.2.2: 5 / 40 / 70 / 80 mm, 150 tylko kładka, > 800 błąd', jointType(5, false).key === 'uciaglenie' && jointType(40, false).key === 'asfaltowe'
    && jointType(70, false).key === 'mech_asf' && jointType(80, false).key === 'jednomod' && jointType(120, true).key === 'jednomod150'
    && jointType(120, false).key === 'wielomod' && jointType(900, false).key === 'za_duze');
  truthy('kontrole: komunikat o dylatacji z typem', C.checks(normalize(T('wiadukt'))).some(c => c.text.startsWith('Dylatacja — ') && c.text.includes('5.2.2')));
  truthy('przepust: bez dylatacji; zła wartość → auto', C.joints(normalize(T('przepust'))) === null && normalize({ ...T('wiadukt'), joints: { fixed: 'xx' } }).joints.fixed === 'auto');
}

// 20) Odwodnienie pomostu wg WR-M-71 10.2.2 (7)-(8) (runda 21)
{
  const d = (L, grade) => C.deckDrainage({ L, grade });
  truthy('spadek 0%: co 15 m → 78 m = 6 na stronę, 12 szt.', d(78, 0).s === 15 && d(78, 0).n === 12);
  truthy('spadek 2,0% (granica): nadal 15 m', d(78, 2).s === 15);
  truthy('spadek 3%: co 25 m → 4 na stronę, 8 szt.', d(78, -3).s === 25 && d(78, -3).n === 8);
  truthy('spadek 6%: + po 2 przed dylatacją → 2 × (4 + 2) = 12', d(78, 6).n === 12 && d(78, 6).extra === 2);
  const { normalize } = await import('../js/model.js');
  const m = normalize({ ...TEMPLATES.find(t => t.id === 'wiadukt').model, grade: 3 });
  truthy('kosztorys bierze liczbę wpustów z WR-M-71', C.quantities(m).q.odwodnienie_szt === C.deckDrainage(C.geometry(m)).n
    && C.checks(m).some(c => c.text.startsWith('Odwodnienie:') && c.text.includes('10.2.2 (7)')));
}

// 21) Łożyska wg WR-M-71 rozdz. 4 (runda 21)
{
  const { normalize } = await import('../js/model.js');
  const T = id => JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === id).model));
  const m = normalize(T('wiadukt')), g = C.geometry(m), env = C.envelope(m), b = C.bearings(m, g);
  truthy('linie podpór = przęsła + 1, łożyska jak w kosztorysie', b.length === g.spans.length + 1 && b[0].nb * b.length === C.quantities(m).q.lozyska_szt);
  // ciężar własny (γ = 1,35) rozkłada się na podpory: suma Rmax ≥ 1,35·gk·L (ruch tylko dokłada)
  const sumR = b.reduce((a, r) => a + r.R, 0);
  truthy('suma reakcji max ≥ 1,35·gk·L', sumR >= 1.35 * env.loads.gk * g.L - 1);
  truthy('Rmin ≤ Rmax na każdej podporze', b.every(r => r.Rmin <= r.R + 1e-6));
  truthy('jedna linia z punktem stałym, przesuw 0 na niej', b.filter(r => r.fixed).length === 1 && b.find(r => r.fixed).u === 0);
  // most 2 przęsła: 40 + 8 m -> krótkie przęsło skrajne, ruch na 40 m podnosi prawy koniec -> odrywanie
  const up = normalize({ ...T('wiadukt'), spans: [40, 8] });
  const ub = C.bearings(up);
  truthy('przęsło 40 + 8 m: odrywanie na krótkim końcu -> błąd 4.3 (12)', ub[2].Rmin < 0 && C.checks(up).some(c => c.level === 'err' && c.text.startsWith('Odrywanie: przyczółek prawy')), `Rmin = ${ub[2].Rmin.toFixed(0)} kN`);
  truthy('wiadukt typowy: bez odrywania', b.every(r => r.Rmin > 0));
  truthy('przepust: brak zestawienia łożysk', C.bearings(normalize(T('przepust'))) === null);
  const { opisBlocks } = await import('../js/opis.js');
  const tb = opisBlocks(m).find(b => b.t === 'table' && b.rows[0][0] === 'Linia podpór');
  truthy('opis techniczny: tabela łożysk z wierszem na każdą linię podpór', tb && tb.rows.length === b.length + 1);
}

// 22) Bariery ochronne wg WR-M-71 12.2 (runda 21)
{
  const { normalize } = await import('../js/model.js');
  const T = id => JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === id).model));
  const W = (m) => C.checks(m).filter(c => c.text.startsWith('Bariera po'));
  const base = normalize(T('wiadukt'));
  truthy('bariery: wiadukt z chodnikami, opaska 0,5 m → bez ostrzeżeń (12.2 (4))', W(base).length === 0, W(base).map(c => c.text).join(' | '));
  const noWalk = normalize({ ...T('wiadukt'), sidewalkL: 0, sidewalkR: 0, hydro: { ...T('wiadukt').hydro, road: 'GPGZ' } });
  truthy('bariery: brak chodników, klasa G, opaska 0,5 → 2 ostrzeżenia (wymagane 1,00 m)', W(noWalk).length === 2 && W(noWalk)[0].text.includes('1,00 m'));
  const ld = normalize({ ...T('wiadukt'), sidewalkL: 0, shoulder: 0.75, hydro: { ...T('wiadukt').hydro, road: 'LD' } });
  truthy('bariery: klasa L/D, opaska 0,75 → OK', W(ld).length === 0);
  const okTxt = C.checks(base).find(c => c.text.startsWith('Bariery: długość czynna'));
  truthy('bariery: długość czynna podana z 12.2 (6)', okTxt && okTxt.text.includes('12.2 (6)'), okTxt && okTxt.text.slice(0, 160));
  truthy('kładka: bez kontroli barier', !C.checks(normalize(T('kladka'))).some(c => c.text.startsWith('Bariery')));
}

// 23) Schody i chodnik dla obsługi (WR-M-71 rozdz. 18, WR-M-11 8.3) — runda 21
{
  const { normalize } = await import('../js/model.js');
  const { accessStairs, steps } = await import('../js/access.js');
  const { opisBlocks } = await import('../js/opis.js');
  const T = id => JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === id).model));
  const m = normalize(T('wiadukt')), st = accessStairs(m, C.geometry(m));
  truthy('schody: po jednym biegu przy każdym przyczółku', st.length === 2 && st.every(e => e.main.n > 0));
  truthy('schody: stopień ≤ 18 cm i ≥ 27 cm (18.2 (5))', st.every(e => [e.main, e.shelf].filter(Boolean).every(x => x.rise <= 0.18 + 1e-9 && x.tread >= 0.27 - 1e-9)));
  truthy('schody: balustrada przy H > 1,0 m (18.2 (7))', st.every(e => e.main.rail === (e.main.H > 1)));
  truthy('odmiana: 1 stopień, 3 stopnie, 12 stopni, 22 stopnie, 25 stopni', [1, 3, 12, 22, 25].map(steps).join('|') === '1 stopień|3 stopnie|12 stopni|22 stopnie|25 stopni');
  truthy('przepust: bez schodów', accessStairs(normalize(T('przepust')), C.geometry(normalize(T('przepust')))) === null);
  const noWalk = normalize({ ...T('wiadukt'), sidewalkL: 0, sidewalkR: 0 });
  truthy('brak chodników → ostrzeżenie o chodniku dla obsługi (WR-M-11 8.3)', C.checks(noWalk).some(c => c.level === 'warn' && c.text.includes('chodnik dla obsługi')));
  truthy('opis techniczny: rozdział „Dostęp dla utrzymania”', opisBlocks(m).some(b => b.t === 'h' && b.text.endsWith('Dostęp dla utrzymania')));
  const { equipment } = await import('../js/equipment.js');
  const eq = equipment(m), lz = eq.find(r => r[0] === 'Łożyska');
  truthy('wyposażenie: łożyska = kosztorys, podział 1 + prowadzone + swobodne = całość', lz && Number(lz[1].split(' ')[0]) === C.quantities(m).q.lozyska_szt
    && (() => { const [a, b, c] = lz[2].match(/(\d+) nieprzesuwne, (\d+) jedno\D+(\d+) wielo/).slice(1).map(Number); return a + b + c === C.quantities(m).q.lozyska_szt; })(), lz && lz[2]);
  truthy('wyposażenie: dwie dylatacje, bariery, wpusty, schody', ['Dylatacja — początek obiektu', 'Dylatacja — koniec obiektu', 'Bariery ochronne skrajne', 'Wpusty mostowe', 'Schody skarpowe dla obsługi'].every(k => eq.some(r => r[0] === k)));
  truthy('opis techniczny: tabela wyposażenia (3 kolumny)', opisBlocks(m).some(b => b.t === 'table' && b.rows[0][0] === 'Element' && b.rows[0].length === 3));
}

// 24) „Znajdź tańszy układ” (js/optimize.js) — noc 21/22.12
{
  console.log('\n24) Optymalizator układu przęseł');
  const { normalize } = await import('../js/model.js');
  const O = await import('../js/optimize.js');
  const T = id => JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === id).model));
  const m = normalize(T('wiadukt'));
  const L = m.spans.reduce((a, b) => a + b, 0);
  const lay = O.spanLayouts(m, L);
  truthy('podziały: każdy sumuje się do długości mostu', lay.every(s => Math.abs(s.reduce((a, b) => a + b, 0) - L) < 1e-6), lay.length + ' podziałów');
  truthy('podziały: przęsła ≥ 6 m, bez powtórzeń', lay.every(s => Math.min(...s) >= 6 - 1e-9) && new Set(lay.map(s => s.join('|'))).size === lay.length);
  const ob = m.obstacle, x0 = ob.center - ob.width / 2, x1 = ob.center + ob.width / 2;
  const over = lay.filter(s => s.length > 1 && s.reduce((acc, v, i) => (acc.push((acc[i - 1] || 0) + v), acc), []).slice(0, -1).every(x => x <= x0 - 0.99 || x >= x1 + 0.99));
  truthy('podziały: jest układ z przęsłem głównym nad drogą (podpory ≥ 1 m od jezdni)', over.length > 0);
  const r = O.optimize(m);
  truthy('wyniki: tylko warianty bez błędów, posortowane od najtańszego', r.results.length > 0 && r.results.every((x, i, a) => x.errs === 0 && (i === 0 || a[i - 1].total <= x.total)));
  truthy('wyniki: wynik zgodny z kosztem liczonym w edytorze', r.results.every(x => Math.abs(C.costs(x.model).total - x.total) < 1e-6 && C.checks(x.model).every(c => c.level !== 'err')));
  truthy('wyniki: różne pary typ + liczba przęseł', new Set(r.results.map(x => x.type + x.spans.length)).size === r.results.length);
  truthy('wyniki: tylko typy dla ruchu drogowego, rozpiętości w zasięgu typu', r.results.every(x => x.type !== 'kladka' && Math.max(...x.spans) <= C.TYPES[x.type].maxSpan));
  truthy('wiadukt 24+30+24: znaleziony tańszy układ', r.results[0].total < r.current.total, `${C.fmtPLN(r.results[0].total)} < ${C.fmtPLN(r.current.total)}`);
  const same = O.optimize(m, { sameType: true });
  truthy('„tylko obecny typ” — same belki strunobetonowe', same.results.length > 0 && same.results.every(x => x.type === 'sprezony'));
  const kl = O.optimize(normalize(T('kladka')));
  truthy('kładka: proponuje tylko kładki', kl.results.every(x => x.type === 'kladka'));
  truthy('przepust: optymalizator nie dotyczy', O.optimize(normalize(T('przepust'))).culvert === true);
  truthy('bieżący model nietknięty', JSON.stringify(m) === JSON.stringify(normalize(T('wiadukt'))));
}

// 25) Nowe typy: rama zintegrowana i skrzynka sprężona
{
  console.log('\n--- 25) Rama zintegrowana i skrzynka ---');
  const { TEMPLATES, normalize } = await import('../js/model.js');
  const T = id => TEMPLATES.find(t => t.id === id).model;
  // belka obustronnie utwierdzona, obciążenie równomierne: M przęsłowy = wL²/24, M nad podporą = −wL²/12
  const Uc = F.unitCases([12], true);
  const ec = F.envelopeFor(Uc, { g: 10, gamG: 1, gamQ: 1 });
  near('utwierdzona: M w przęśle = wL²/24', Math.max(...ec.Mmax), 10 * 144 / 24, 1e-3);
  near('utwierdzona: M nad podporą = −wL²/12', Math.min(...ec.Mmin), -10 * 144 / 12, 1e-3);
  truthy('pamięć obliczeń: rama i belka swobodna to dwa różne wyniki', F.unitCases([12], true) !== F.unitCases([12]));

  const rama = normalize(T('rama'));
  const gr = C.geometry(rama);
  truthy('rama: flaga isFrame i liczona jak płyta', gr.isFrame && gr.isSlab && !gr.isBox);
  truthy('rama: bez łożysk i dylatacji', C.bearings(rama, gr) === null && C.joints(rama, gr) === null && C.quantities(rama).q.lozyska_szt === 0 && C.quantities(rama).q.dylatacje_m === 0);
  const eR = C.envelope(rama), eP = C.envelope({ ...rama, type: 'plytowy' });
  truthy('rama: moment ujemny przy przyczółku (utwierdzenie)', eR.MEdNeg < -1 && Math.abs(eP.MEdNeg) < 1e-6);
  truthy('rama: moment w przęśle mniejszy niż w płycie swobodnie podpartej', eR.MEdPos < eP.MEdPos);
  truthy('rama 24 m: bez błędów', C.checks(rama).every(c => c.level !== 'err'));
  truthy('rama: ostrzeżenie przy długości > 60 m', C.checks({ ...rama, spans: [22, 22, 22] }).some(c => /zintegrowana o długości/.test(c.text)));
  truthy('rama: tańsza od płyty z łożyskami w wyposażeniu', C.quantities(rama).q.lozyska_szt < C.quantities({ ...rama, type: 'plytowy' }).q.lozyska_szt);

  const est = normalize(T('estakada'));
  const gb = C.geometry(est);
  const b = C.boxDims(gb);
  truthy('skrzynka: 1 skrzynka przy B ≤ 18 m, 2 przy szerszym', gb.n === 1 && C.geometry({ ...est, sidewalkL: 3, sidewalkR: 3, lanes: 3 }).n === 2);
  truthy('skrzynka: wymiary sensowne (płyta dolna węższa od górnej, wspornik ≤ 5 m)', b.bb <= b.bt && b.bt < b.s && (b.s - b.bt) / 2 <= 5);
  const sec = C.girderSection(est);
  truthy('skrzynka: przekrój „skrzynka”, środek ciężkości wewnątrz', sec.kind === 'skrzynka' && sec.yc > 0 && sec.yc < gb.h);
  const eB = C.envelope(est);
  truthy('skrzynka 45+60+60+45: kable w zasięgu, wykorzystanie < 100%', eB.girder.cap.bend < 1 && eB.girder.cap.cables.hog <= eB.girder.cap.cables.max);
  truthy('skrzynka: 2 łożyska w linii podpór', C.bearings(est, gb).every(r => r.nb === 2) && C.bearingZs(gb).length === 2);
  truthy('skrzynka: stal sprężająca w ilościach', C.quantities(est).q.stal_spr_kg > 0);
  truthy('skrzynka: niska skrzynka → błąd zginania', C.checks({ ...est, girderH: 1.8 }).some(c => c.level === 'err' && /Zginanie skrzynki/.test(c.text)));
  truthy('skrzynka: krótkie przęsło → uwaga o opłacalności', C.checks({ ...est, spans: [25, 25] }).some(c => /Skrzynka przy przęśle/.test(c.text)));
  truthy('normalize: nowe typy zachowane', normalize({ type: 'ramowy' }).type === 'ramowy' && normalize({ type: 'skrzynkowy' }).type === 'skrzynkowy');
}

// 26) Otoczenie z Geoportalu: uzbrojenie terenu (KIUT) i plan miejscowy (KIMPZP) — odczyt odpowiedzi i kontrole
{
  const OT = await import('../js/otoczenie.js');
  const { normalize } = await import('../js/model.js');
  const base = C.defaultModel();
  // odpowiedzi w trzech formatach spotykanych w usłudze (XML z powiatu, tekst MapServera, ArcGIS w jednym wierszu)
  const xml = '<GetFeatureInfo_Result> <ROWSET name="siec_wodociagowa" > <ROW num="1"> <NAZWA_OBIEKTU>zasuwa lub zawór</NAZWA_OBIEKTU> <KOD_OBIEKTU>SUWW</KOD_OBIEKTU> </ROW> </ROWSET> <ROWSET name="siec_gazowa" > <ROW num="1"> <NAZWA_OBIEKTU>przewód gazowy</NAZWA_OBIEKTU> </ROW> </ROWSET>';
  truthy('KIUT XML: zasuwa z warstwy wodociągowej -> woda, przewód gazowy -> gaz', JSON.stringify(OT.parseUtilityKinds(xml).map(x => x.kind)) === '["woda","gaz"]');
  const ms = "GetFeatureInfo results: Layer 'siec_telekomunikacyjna_l' Feature 0: kod_obiektu = 'SUTP' nazwa_obiektu = 'Przewód telekomunikacyjny' Layer 'siec_elektroenergetyczna_l' Feature 0: kod_obiektu = 'SUEP' nazwa_obiektu = 'Przewód elektroenergetyczny'";
  truthy('KIUT tekst: telekomunikacja i elektroenergetyka', JSON.stringify(OT.parseUtilityKinds(ms).map(x => x.kind)) === '["tele","elektr"]');
  truthy('KIUT: „zasuwa” nie jest siecią wodną tylko przez litery „SUW” w nazwie', OT.kindOf('zasuwa') === null);
  const arc = '@Przeznaczenia MPZP skala od 1:2000 id_pg;gdb_id;Uchwalenie;Data uchwalenia;Oznaczenie;Nazwa MPZP;WWW;opis_oznac; 9733;61AB;LXXXVIII/2145/17;08.11.2017;ZPs.5;KAZIMIERZ;http://www.bip.krakow.pl/?dok_id=92971;Tereny zieleni urządzonej; ';
  const pl = OT.parsePlan(arc);
  truthy('KIMPZP ArcGIS: nazwa, symbol, przeznaczenie, uchwała, link', pl.found && pl.name === 'KAZIMIERZ' && pl.symbol === 'ZPs.5' && pl.purpose === 'Tereny zieleni urządzonej'
    && pl.act === 'LXXXVIII/2145/17 z 08.11.2017' && pl.www.startsWith('http://www.bip.krakow.pl'), JSON.stringify(pl));
  truthy('KIMPZP: „no features were found” = brak planu', OT.parsePlan('no features were found').found === false && OT.parsePlan('m. Warszawa: brak wyniku dla wskazanego obszaru').found === false);
  const site = { a: { lat: 50, lon: 20 }, b: { lat: 50.001, lon: 20 }, h0: 0, length: 100 };
  const withU = { ...base, site: { ...site, utilities: { kinds: { gaz: { n: 2, at: [10, 20], names: ['przewód gazowy'] } }, points: 10, failed: 0, empty: 0 }, mpzp: { found: true, name: 'X', symbol: 'ZPs.5', purpose: 'Tereny zieleni' } } };
  const sc = OT.siteChecks(withU);
  truthy('kontrole: sieć gazowa w osi -> ostrzeżenie; plan z zielenią (nie drogą) -> ostrzeżenie', sc.length === 2 && sc.every(c => c.level === 'warn') && /gazowa/.test(sc[0].text), JSON.stringify(sc.map(c => c.level)));
  const road = OT.siteChecks({ ...base, site: { ...site, mpzp: { found: true, symbol: '1KDZ', purpose: 'Tereny dróg publicznych' } } });
  truthy('kontrole: teren drogi (KDZ) w planie -> w porządku', road.length === 1 && road[0].level === 'ok');
  // zapis projektu (normalize) zachowuje uzbrojenie i plan, a kontrole mostu je pokazują
  const saved = normalize({ ...withU, terrain: [[-10, 0], [110, 0]] });
  truthy('zapis projektu zachowuje uzbrojenie i plan; kontrole mostu je pokazują', saved.site && saved.site.utilities.kinds.gaz.n === 2 && saved.site.mpzp.symbol === 'ZPs.5'
    && C.checks(saved).filter(c => /^Uzbrojenie terenu|^MPZP/.test(c.text)).length === 2);
}

// 27) Dokumenty i wnioski: tryb, lista, kolejność, harmonogram (js/dokumenty.js) oraz pisma (js/pisma.js)
{
  const D = await import('../js/dokumenty.js');
  const P = await import('../js/pisma.js');
  const { normalize, TEMPLATES, toHash, fromHash } = await import('../js/model.js');
  const tpl = (id, extra = {}) => normalize({ ...TEMPLATES.find(t => t.id === id).model, ...extra });
  const ids = m => D.docList(m).map(x => x.id);
  const small = (size, spanB) => tpl('przepust', { culvert: { kind: 'okragly', size }, lanes: 1, deckLevel: 2.2, ...spanB });
  truthy('tryb: nowy most na drodze gminnej -> ZRID, na wewnętrznej -> pozwolenie', D.procedure(tpl('gminny')).key === 'zrid' && D.procedure(tpl('gminny', { docs: { road: 'wewnetrzna' } })).key === 'pnb');
  truthy('tryb: ZRID wybrany dla drogi wewnętrznej jest odrzucany', D.procedure(tpl('gminny', { docs: { road: 'wewnetrzna', proc: 'zrid' } })).key === 'pnb');
  truthy('tryb: przepust Ø1,0 (0,785 m²) -> bez formalności, Ø1,2 (1,13 m²) i L ≤ 20 m -> zgłoszenie', D.procedure(small('okragly-1x1')).key === 'brak' && D.procedure(small('okragly-1.2x1.2')).key === 'zgl');
  const long = tpl('przepust', { culvert: { kind: 'okragly', size: 'okragly-1.2x1.2' }, deckLevel: 8 });
  truthy('tryb: przepust dłuższy niż 20 m -> pozwolenie', D.docFacts(long).Lp > 20 && D.procedure(long).key === 'pnb', D.docFacts(long).Lp);
  truthy('tryb: mały most ramowy (karta Z1-5) to obiekt mostowy, nie przepust', D.docFacts(tpl('przepust', { culvert: { kind: 'ramowy', size: 'auto' } })).isCulvert === false);
  truthy('tryb: remont -> zgłoszenie', D.procedure(tpl('rzeka', { docs: { work: 'remont' } })).key === 'zgl');
  const river = ids(tpl('rzeka')), road = ids(tpl('wiadukt'));
  truthy('rzeka: operat, wodnoprawne, RDOŚ, hydrologia; nad drogą ich nie ma', ['operat', 'wodne', 'rdos', 'hydrologia'].every(k => river.includes(k) && !road.includes(k)));
  truthy('drzewa: przy ZRID bez zezwolenia, przy pozwoleniu na budowę z zezwoleniem', !ids(tpl('rzeka', { docs: { ctx: { drzewa: true } } })).includes('drzewa') && ids(tpl('rzeka', { docs: { proc: 'pnb', ctx: { drzewa: true } } })).includes('drzewa'));
  const ditch = small('okragly-1.2x1.2', { deckLevel: 2.0, lanes: 1, laneWidth: 2.5, shoulder: 0, docs: { ctx: { row: true } } });
  truthy('rów i przepust do 10 m -> zgłoszenie wodnoprawne zamiast pozwolenia', D.docFacts(ditch).Lp <= 10 && D.docList(ditch).find(x => x.id === 'wodne').type === 'zgłoszenie' && !ids(ditch).includes('operat'));
  const who = r => D.docList(tpl('rzeka', { docs: { road: r } })).find(x => x.id === 'zgoda').where;
  truthy('organ: gminna -> starosta, wojewódzka -> wojewoda', /^starosta/.test(who('gminna')) && /^wojewoda/.test(who('wojewodzka')));
  // wszystkie kombinacje: bez pustych pól, bez powtórzeń, bez pętli w kolejności
  let bad = 0, n = 0;
  for (const t of TEMPLATES) for (const r of Object.keys(D.ROADS)) for (const w of Object.keys(D.WORKS)) for (const p of ['auto', 'zrid', 'pnb', 'zgl']) for (const all of [false, true]) {
    const m = normalize({ ...t.model, docs: { road: r, work: w, proc: p, maybe: true, ctx: all ? Object.fromEntries(Object.keys(D.CTX).map(k => [k, true])) : {} }, nets: all ? [{ kind: 'gaz', x: 0 }, { kind: 'tele', x: 9, over: true }] : [] });
    const l = D.docList(m), S = D.schedule(m, l); n++;
    if (new Set(l.map(x => x.id)).size !== l.length || l.some(x => !x.where || !x.basis || !x.why) || /undefined|NaN/.test(JSON.stringify([l, S]))) bad++;
    // nic nie zaczyna się przed końcem tego, od czego zależy
    const e = Object.fromEntries(S.rows.map(x => [x.id, x]));
    if (S.rows.some(x => x.after.some(a => e[a] && e[a].e > x.s))) bad++;
  }
  truthy(`lista i harmonogram: ${n} kombinacji bez błędów`, bad === 0, bad);
  const m0 = tpl('rzeka'), S0 = D.schedule(m0);
  const m1 = tpl('rzeka', { docs: { status: { dsu: 3, kip: 3 } } });
  truthy('harmonogram: gotowa decyzja środowiskowa skraca czas, ZRID = 90 dni ustawowo', D.schedule(m1).total < S0.total && (z => z.e - z.p === 90)(S0.rows.find(x => x.id === 'zgoda')));
  truthy('harmonogram: ścieżka krytyczna kończy się zgodą i zaczyna w dniu 0', S0.rows.filter(x => x.crit).some(x => x.s === 0) && S0.rows.find(x => x.id === 'zgoda').crit);
  const link = fromHash(toHash(tpl('rzeka', { docs: { road: 'powiatowa', status: { mapa: 3 }, weeks: { mapa: 4 }, start: '2027-01-04' }, nets: [{ kind: 'gaz', x: 12, depth: 1.5 }] })));
  truthy('link i plik zachowują dokumenty i sieci', link.docs.road === 'powiatowa' && link.docs.status.mapa === 3 && link.docs.weeks.mapa === 4 && link.docs.start === '2027-01-04' && link.nets[0].kind === 'gaz' && link.nets[0].depth === 1.5);
  const junk = normalize({ docs: { road: '__proto__', work: 5, status: { '<img>': 3, mapa: 9 }, weeks: { mapa: 'x' }, start: 'dziś' }, nets: [null, { kind: '<b>', x: 'a', id: '"><img>' }] });
  truthy('zepsuty plik: dokumenty i sieci wracają do bezpiecznych wartości', junk.docs.road === 'gminna' && Object.keys(junk.docs.status).length === 0 && junk.docs.start === '' && junk.nets.length === 1 && junk.nets[0].kind === 'inna' && junk.nets[0].id === 'r1'
    && normalize({ nets: [{ id: 'r1', x: 1 }, { id: 'r1', x: 2 }] }).nets.map(e => e.id).join() === 'r1,r2');
  const pk = P.packageRtf(tpl('rzeka', { nets: [{ kind: 'gaz', x: 39 }] }));
  truthy('pakiet pism: RTF zamknięty, kilka stron, bez „undefined”', pk.startsWith('{\\rtf1') && pk.trim().endsWith('}') && pk.split('\\page').length > 8 && !/undefined|NaN/.test(pk));
  truthy('KIP: 14 rozdziałów z art. 62a', P.kipBlocks(m0).filter(b => b.t === 'h').length === 14);
}
// 28) Sieci: kolizje z fundamentami i wykopami, przesunięcie podpory (js/sieci.js)
{
  const N = await import('../js/sieci.js');
  const { normalize, TEMPLATES } = await import('../js/model.js');
  const w = nets => normalize({ ...TEMPLATES.find(t => t.id === 'wiadukt').model, nets });
  const m = w([{ kind: 'gaz', x: 24.5, depth: 1.2 }, { kind: 'woda', x: 39 }, { kind: 'kan', x: 28 }, { kind: 'tele', x: -9 }, { kind: 'elektr', x: 24, over: true }]);
  const lv = Object.fromEntries(N.netCollisions(m).map(n => [n.kind, n.level]));
  truthy('kolizje: fundament / wykop / wolna / nasyp / napowietrzna', lv.gaz === 'fund' && lv.kan === 'wykop' && lv.woda === 'wolna' && lv.tele === 'nasyp' && lv.elektr === 'napow', JSON.stringify(lv));
  const z = N.foundations(m).find(f => f.idx === 0);
  near('wykop: 1 m + głębokość × 1 od ławy', z.a - z.da, 1 + z.depth);
  const s = N.shiftPier(w([{ kind: 'gaz', x: 24.5 }]), 0);
  truthy('przesunięcie podpory usuwa kolizję i nie zmienia długości mostu', s && N.netCollisions(s.m)[0].level === 'wolna' && Math.abs(s.m.spans.reduce((a, b) => a + b) - 78) < 1e-9, JSON.stringify(s && s.dx));
  // GESUT: sąsiednie trafienia łączą się w jedną sieć z pasem ± pół kroku
  const g = normalize({ ...w([]), terrain: [[-10, 0], [90, 0]], site: { a: { lat: 50, lon: 20 }, b: { lat: 50.0007, lon: 20 }, h0: 0, length: 78, utilities: { step: 5, points: 20, kinds: { woda: { n: 3, at: [20, 25, 60], names: [] } } } } });
  const l = N.netList(g);
  truthy('GESUT: [20, 25, 60] co 5 m -> dwie sieci: 17,5–27,5 i 57,5–62,5', l.length === 2 && l[0].x0 === 17.5 && l[0].x1 === 27.5 && l[1].x0 === 57.5 && l[1].x1 === 62.5, JSON.stringify(l.map(x => [x.x0, x.x1])));
  truthy('kontrole pokazują kolizję sieci; bez sieci nie ma wpisu', C.checks(m).some(c => c.level === 'warn' && /^Sieci w kolizji/.test(c.text)) && !C.checks(w([])).some(c => /^Sieci/.test(c.text)));
}

// 29) Harmonogram budowy, wydatki w latach i kalendarz (js/budowa.js, js/kalendarz.js)
{
  const B = await import('../js/budowa.js'), K = await import('../js/kalendarz.js');
  const { normalize, TEMPLATES } = await import('../js/model.js');
  const mk = (id, docs = {}) => normalize({ ...TEMPLATES.find(t => t.id === id).model, docs: { start: '2027-01-04', ...docs } });
  TEMPLATES.forEach(t => { const m = mk(t.id), p = B.buildPlan(m); near(`budowa ${t.id}: suma lat = koszt netto`, p.years.reduce((a, y) => a + y.value, 0), C.costs(m).total, 1); });
  const m = mk('estakada'), p = B.buildPlan(m), by = Object.fromEntries(p.rows.map(r => [r.id, r]));
  truthy('budowa: robota nie zaczyna się przed końcem poprzednich', p.rows.every(r => r.after.every(a => !by[a] || r.s >= by[a].e)));
  truthy('budowa: zimą nie ma robót mokrych', p.rows.filter(r => r.wet).every(r => r.active.every(x => !B.isWinter(new Date(p.start.getTime() + x * 864e5)))));
  truthy('budowa: bez przerwy zimowej jest krócej', B.buildPlan(mk('estakada', { winter: false })).total < p.total);
  const own = B.buildPlan(mk('estakada', { weeks: { 'b-plac': 12 } }));
  truthy('budowa: własne tygodnie działają', own.rows.find(r => r.id === 'b-plac').weeks === 12 && own.total > p.total);
  truthy('budowa: kolizja sieci dodaje przełożenie', B.buildPlan(normalize({ ...m, nets: [{ kind: 'gaz', x: m.spans[0] }] })).rows.some(r => r.id === 'b-sieci'));
  const ics = K.calendarIcs(m), ln = ics.split('\r\n');
  truthy('kalendarz: bloki zamknięte, wiersze do 75 bajtów, daty', (ics.match(/BEGIN:VEVENT/g) || []).length === (ics.match(/END:VEVENT/g) || []).length && ln.every(l => new TextEncoder().encode(l).length <= 75) && /DTSTART;VALUE=DATE:2027\d{4}/.test(ics) && !/undefined|NaN/.test(ics));
  const uid = ln.filter(l => l.startsWith('UID:'));
  truthy('kalendarz: identyfikatory się nie powtarzają', new Set(uid).size === uid.length, String(uid.length));
}

// 30) Przegląd folderu z dokumentacją (js/folder.js)
{
  const F = await import('../js/folder.js'), D = await import('../js/dokumenty.js');
  const { normalize, TEMPLATES } = await import('../js/model.js');
  const want = { 'Mapa_do_celów_projektowych.dwg': 'mapa', 'MDCP Brda.pdf': 'mapa', 'Decyzja środowiskowa 2024.pdf': 'dsu', 'KIP_v2.docx': 'kip', 'Operat wodnoprawny.pdf': 'operat', 'Wniosek o pozwolenie wodnoprawne.pdf': 'wodne',
    'opinia geotechniczna.pdf': 'geotechnika', 'Dokumentacja geologiczno-inżynierska.pdf': 'geologia', 'wypis_z_rejestru_gruntow.pdf': 'grunty', 'Wypis i wyrys z MPZP.pdf': 'lokalizacja', 'warunki techniczne PSG gazociąg.pdf': 'siec-gaz',
    'Uzgodnienie Tauron.pdf': 'siec-elektr', 'OPZ.pdf': 'przetarg', 'SWZ_część_1.pdf': 'przetarg', 'Projekt organizacji ruchu.pdf': 'ruch', 'Opinia zarządu powiatu do ZRID.pdf': 'opinie', 'Decyzja ZRID.pdf': 'zgoda',
    'pozwolenie na użytkowanie.pdf': 'uzytkowanie-obiektu', 'Inwentaryzacja zieleni.xlsx': 'zielen', 'Inwentaryzacja powykonawcza.dwg': 'powykonawcza', 'PZT.dwg': 'pzt', 'Kosztorys inwestorski.xlsx': 'inne:kosztorys', 'IMG_2041.jpg': undefined, 'faktura 12.pdf': undefined };
  const wrong = Object.entries(want).filter(([n, id]) => ((F.classify('P/' + n) || {}).id) !== id).map(([n, id]) => `${n}: ${(F.classify('P/' + n) || {}).id} zamiast ${id}`);
  truthy('folder: rozpoznanie po nazwie', !wrong.length, wrong.join(' | '));
  const c1 = F.classify('P/04 Geotechnika/otwory.xlsx'), c2 = F.classify('P/skan1.pdf', 'Wojewoda\nOPERAT WODNOPRAWNY na budowę mostu. Podstawa: decyzja o środowiskowych uwarunkowaniach');
  truthy('folder: po podfolderze i po tytule w treści', c1.id === 'geotechnika' && c1.by === 'folder' && c2.id === 'operat' && c2.by === 'treść', JSON.stringify([c1, c2]));
  truthy('folder: nazwa folderu głównego nie przesądza', F.classify('Operat wodnoprawny/zdjecie.jpg') === null);
  truthy('etap: wniosek w toku, decyzja gotowa, UPO złożone, szkic w toku', F.guessStatus('wniosek', 'Wniosek o pozwolenie wodnoprawne.pdf') === 1 && F.guessStatus('wniosek', 'Pozwolenie wodnoprawne.pdf') === 3 && F.guessStatus('wniosek', 'wodnoprawne UPO.pdf') === 2 && F.guessStatus('opracowanie', 'KIP szkic.docx') === 1 && F.guessStatus('opracowanie', 'KIP.docx') === 3);
  const T = (n, s, t = 1e12) => ({ path: 'Most/' + n, file: new File([s], n.split('/').pop(), { lastModified: t }) });
  const m = normalize({ ...TEMPLATES.find(t => t.id === 'rzeka').model, docs: { road: 'powiatowa' } }), list = D.docList(m);
  const r = await F.scan([T('operat wodnoprawny.txt', 'abc'), T('kopia/inny.txt', 'abc'), T('mapa do celow projektowych.dwg', 'AC1032xx'), T('plan.dwg', 'zly plik'), T('pusty.pdf', ''), T('zly.pdf', 'html'), T('OPZ.txt', 'Opis przedmiotu zamówienia'),
    T('przekroj.txt', 'jeden', 1), T('przekroj_v2.txt', 'dwa!', 2), T('moj.quickmost.json', '{}')], list);
  const by = Object.fromEntries(r.files.map(f => [f.name, f]));
  truthy('folder: znalezione, przetarg, projekt, braki', r.found.operat && r.found.mapa && r.tender.length === 1 && r.projects.length === 1 && r.missing.some(x => x.id === 'dsu') && !r.missing.some(x => x.id === 'operat'));
  truthy('folder: pusty, zły PDF i zły DWG to błędy, dobry DWG ma wersję', by['pusty.pdf'].level === 'err' && by['zly.pdf'].level === 'err' && by['plan.dwg'].level === 'err' && by['mapa do celow projektowych.dwg'].info === 'format DWG 2018');
  truthy('folder: powtórzony plik i starsza wersja', by['inny.txt'].dup === 'Most/operat wodnoprawny.txt' && by['przekroj.txt'].versions === 'przekroj_v2.txt' && !by['przekroj_v2.txt'].versions);
  truthy('folder: pliki tymczasowe pominięte', !F.wanted('A/~$opis.docx') && !F.wanted('A/.git/config') && !F.wanted('A/rys.bak') && F.wanted('A/b/opis.docx'));
  r.files[0].path = '=HYPERLINK("x")';
  truthy('folder: CSV bez formuł z nazw plików', F.filesCsv(r, list).includes(`"'=HYPERLINK(""x"")"`));
}

// 31) Archiwa ZIP (js/zip.js, expand w js/folder.js)
{
  const Z = await import('../js/zip.js'), F = await import('../js/folder.js'), D = await import('../js/dokumenty.js'), fs = await import('fs'), { deflateRawSync } = await import('zlib');
  const { normalize, TEMPLATES } = await import('../js/model.js');
  // mały ZIP w pamięci: [{ n: nazwa (tekst lub bajty), s: treść, locked, lie: fałszywy rozmiar }]
  const zip = files => {
    const parts = [], dir = []; let at = 0;
    for (const f of files) {
      const n = Buffer.from(f.n), raw = Buffer.from(f.s), d = f.store ? raw : deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46), size = f.lie ?? raw.length;
      h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(f.store ? 0 : 8, 8); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(size, 22); h.writeUInt16LE(n.length, 26);
      c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(f.locked ? 1 : 0, 8); c.writeUInt16LE(f.store ? 0 : 8, 10); c.writeUInt16LE(((2026 - 1980) << 9) | (5 << 5) | 7, 14); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(size, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
      parts.push(h, n, d); dir.push(c, n); at += 30 + n.length + d.length;
    }
    const cd = Buffer.concat(dir), e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, cd, e]);
  };
  const E = (path, b, t = 1e12) => ({ path, file: new File([b], path.split('/').pop(), { lastModified: t }) });
  const m = normalize({ ...TEMPLATES.find(t => t.id === 'rzeka').model, docs: { road: 'powiatowa' } }), list = D.docList(m);
  const l = await Z.zipList(new Blob([zip([{ n: Buffer.from([0x6d, 0x61, 0x70, 0x61, 0x20, 0x98, 0x88, 0xa5]), s: 'x' }, { n: '../../zly\\plik.txt', s: 'abc', store: true }])]));
  truthy('ZIP: polskie litery z Windows (CP852), ścieżka bez „..”, data', l[0].name === 'mapa śłą' && l[1].name === 'zly/plik.txt' && new Date(l[0].time).getFullYear() === 2026, JSON.stringify(l.map(x => x.name)));
  const inner = zip([{ n: 'Operat wodnoprawny.txt', s: 'operat' }]);
  const r = await F.scan([E('Most/przetarg.zip', zip([{ n: 'SWZ/OPZ.txt', s: 'Opis przedmiotu zamówienia' }, { n: 'mapa do celow projektowych.dwg', s: 'AC1032xx' }, { n: 'woda.zip', s: inner }, { n: '__MACOSX/x', s: '1' }])),
    E('Most/tajne.zip', zip([{ n: 'Decyzja środowiskowa.pdf', s: 'x', locked: true }])), E('Most/zepsuty.zip', Buffer.from('PK nie archiwum')), E('Most/bomba.zip', zip([{ n: 'a.txt', s: 'a'.repeat(100000), lie: 10 }])),
    E('Most/kopia.zip', zip([{ n: 'KIP.txt', s: 'karta przedsiewziecia' }])), E('Most/KIP.txt', 'karta przedsiewziecia'), E('Most/stare.rar', 'Rar!')], list);
  const by = Object.fromEntries(r.files.map(f => [f.path, f]));
  truthy('ZIP: dokumenty ze środka rozpoznane, też z archiwum w archiwum', r.found.mapa && r.found.operat[0].path === 'Most/przetarg.zip/woda.zip/Operat wodnoprawny.txt' && r.tender.length === 1 && r.tender[0].file.name === 'OPZ.txt' && !by['Most/przetarg.zip/__MACOSX/x']);
  truthy('ZIP: archiwum z hasłem rozpoznane po nazwach', by['Most/tajne.zip'].level === 'warn' && /hasło/.test(by['Most/tajne.zip'].msg) && !!r.found.dsu);
  truthy('ZIP: uszkodzone archiwum i „bomba” zgłoszone', by['Most/zepsuty.zip'].level === 'warn' && by['Most/bomba.zip/a.txt'].level === 'err' && /ZIP/.test(by['Most/stare.rar'].msg), JSON.stringify([by['Most/zepsuty.zip'].msg, by['Most/bomba.zip/a.txt'].msg]));
  truthy('ZIP: rozpakowana kopia to jedna uwaga, nie kilka', by['Most/kopia.zip'].copy && !by['Most/kopia.zip/KIP.txt'].dup && !by['Most/KIP.txt'].dup && r.problems.filter(f => /kopia|KIP/.test(f.path)).length === 1);
  const real = await F.expand([{ path: 'P/przetarg.zip', file: new File([fs.readFileSync(new URL('./fixtures/przetarg.zip', import.meta.url))], 'przetarg.zip') }]);
  truthy('ZIP: archiwum zapisane przez Windows', real.entries.length === 3 && real.entries.some(e => e.path === 'P/przetarg.zip/Załączniki/Opinia geotechniczna – wiadukt.txt' && e.file.size > 10), JSON.stringify(real.entries.map(e => [e.path, e.file && e.file.size, e.bad])));
}

// 32) Opłaty urzędowe (js/oplaty.js)
{
  const O = await import('../js/oplaty.js'), D = await import('../js/dokumenty.js'), P = await import('../js/pisma.js');
  const { normalize, TEMPLATES } = await import('../js/model.js');
  const mk = (id, docs = {}, x = {}) => normalize({ ...TEMPLATES.find(t => t.id === id).model, docs: { start: '2026-01-05', ...docs }, ...x });
  const priv = O.docFees(mk('rzeka', { road: 'wewnetrzna', ctx: { rozbiorka: true, zabytek: true } })), pub = O.docFees(mk('rzeka', { road: 'powiatowa' }));
  truthy('opłaty: droga wewnętrzna płaci skarbową', priv.zgoda.lo === 202 && priv.dsu.lo === 205 && priv.rozbiorka.lo === 36 && priv.konserwator.lo === 82 && priv['uzytkowanie-obiektu'].lo === 38.75, JSON.stringify(Object.fromEntries(Object.entries(priv).map(([k, f]) => [k, f.lo]))));
  truthy('opłaty: zarządca drogi zwolniony ze skarbowej, ale nie z wodnoprawnej', pub.zgoda.hi === 0 && pub.dsu.hi === 0 && pub.wodne.lo > 300);
  const w = y => O.docFees(mk('rzeka', { road: 'powiatowa', start: `${y}-01-05`, weeks: { mapa: 0, grunty: 0, hydrologia: 0, operat: 0, kip: 0, dsu: 0, rdos: 0, wodne: 0 } })).wodne;
  truthy('opłaty: stawka wodnoprawna z roku złożenia wniosku', w(2026).lo === 330.07 && w(2027).lo === 341.95 && w(2029).lo === 341.95 && /nie ogłoszono/.test(w(2029).text), JSON.stringify([w(2026).lo, w(2027).lo, w(2029).text]));
  TEMPLATES.forEach(t => Object.keys(D.ROADS).forEach(road => Object.keys(D.WORKS).forEach(work => {
    const m = mk(t.id, { road, work, ctx: Object.fromEntries(Object.keys(D.CTX).map(k => [k, true])) }), l = D.docList(m), f = O.docFees(m, l), s = O.feeTotal(m, l, f);
    const bad = Object.values(f).some(x => /undefined|NaN/.test(x.text + x.basis + x.tag) || (x.lo != null && !(x.lo <= x.hi))) || !(s.lo <= s.hi);
    if (bad) truthy(`opłaty ${t.id}/${road}/${work}`, false, JSON.stringify(f));
  })));
  const m = mk('rzeka', { road: 'wewnetrzna' }), all = O.feeTotal(m), done = O.feeTotal(normalize({ ...m, docs: { ...m.docs, status: { dsu: 2 } } }));
  near('opłaty: złożony wniosek znika z sumy', all.lo - done.lo, 205);
  truthy('opłaty: w Excelu i piśmie', /"330,07"|"341,95"/.test(P.checklistCsv(m)) && P.letterBlocks(m, D.docList(m).find(x => x.id === 'dsu')).some(b => (b.items || []).includes('dowód wpłaty: 205 zł')));
}

// Próba obciążeniowa (js/ride.js): siła w środku belki swobodnej -> PL³/48EI i PL/4; suma reakcji = ciężar pojazdu
{
  const { rideSetup, rideState, rideRun, rideVehicles } = await import('../js/ride.js');
  const { normalize: nz } = await import('../js/model.js');
  const m1 = nz({ ...C.defaultModel(), type: 'zespolony', spans: [30] }), S1 = rideSetup(m1, C.envelope(m1));
  const one = { id: 'p', one: { axles: [0], P: [100] }, dxs: [0], rows: 1 }, s1 = rideState(S1, one, 15), mid = S1.xs.findIndex(x => Math.abs(x - 15) < 1e-9);
  near('próba: ugięcie PL³/48EI', s1.y[mid], 100 * 30 ** 3 / 48 / S1.EI, 1e-5);
  near('próba: moment PL/4', s1.M[mid], 750, 1e-5);
  for (const type of ['zespolony', 'sprezony', 'ramowy', 'kladka']) {
    const m = nz({ ...C.defaultModel(), type, spans: [20, 24, 20] }), S = rideSetup(m, C.envelope(m));
    rideVehicles(m).forEach(v => { const W = v.one.P.reduce((a, b) => a + b, 0) * v.rows * v.dxs.length, s = rideState(S, v, 40), r = rideRun(S, v);
      near(`próba ${type}/${v.id}: suma reakcji = ciężar`, s.R.reduce((a, b) => a + b, 0), W, 1e-5);
      truthy(`próba ${type}/${v.id}: ugięcie i moment dodatnie`, r.y > 0 && r.M > 0 && r.xWorst > 0); });
  }
  truthy('kolor stali: nieznany wraca do domyślnego', nz({ paint: '<b>' }).paint === 'morski' && nz({ paint: 'zolty' }).paint === 'zolty');
}

console.log(fails ? `\n${fails} BŁĘDÓW` : '\nWSZYSTKIE TESTY OK');
process.exit(fails ? 1 : 0);
