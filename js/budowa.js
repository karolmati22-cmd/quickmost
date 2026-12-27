// budowa.js — harmonogram robót i wydatki w latach. Czasy liczą się z ilości (beton, stal, pale, powierzchnia) i wydajności.
// WSZYSTKIE wydajności niżej to założenia do koncepcji (bez źródła): użytkownik może wpisać własne tygodnie.
import * as C from './calc.js';
import { cleanDocs, schedule, addDays } from './dokumenty.js';
import { netKinds } from './sieci.js';

export const RATES = {
  crews: 2,            // brygady pracujące jednocześnie przy podporach
  pileM: 150,          // metry pala wierconego na tydzień
  foundWk: 2,          // tygodnie na jedną ławę (wykop, zbrojenie, beton)
  pierWk: 3,           // tygodnie na jeden korpus przyczółka albo filar
  deckM2: 100,         // m² płyty na tydzień (deskowanie, zbrojenie, beton)
  cureWk: 4,           // dojrzewanie betonu, zanim zdejmie się rusztowanie
  steelT: 40,          // tony stali konstrukcyjnej na tydzień w wytwórni
  erectT: 60,          // tony stali na tydzień przy montażu
  boxWk: 5,            // tygodnie na przęsło skrzynki
  finishM2: 250,       // m² izolacji, kap i barier na tydzień
};
// Przerwa zimowa (założenie): od 15 grudnia do 1 marca bez betonu, izolacji i asfaltu
export const isWinter = d => { const m = d.getMonth(), day = d.getDate(); return (m === 11 && day >= 15) || m < 2; };
const wk = v => Math.max(1, Math.ceil(v - 1e-9));

// Lista robót: id, nazwa, tygodnie, po czym następuje, czy wymaga ciepła (wet)
export function buildTasks(m) {
  const q = C.quantities(m), g = q.g, Q = q.q, d = cleanDocs(m.docs), T = [];
  const add = (id, title, weeks, after, wet = false, how = '') => T.push({ id: 'b-' + id, title, auto: weeks, after: after.map(a => 'b-' + a), wet, how });
  const nets = netKinds(m, g).filter(k => k.nets.some(n => n.level === 'fund' || n.level === 'wykop')).length;
  add('wybor', 'Wybór wykonawcy robót', 10, [], false, 'przetarg i podpisanie umowy');
  add('plac', 'Plac budowy i organizacja ruchu', 2, ['wybor'], false, 'ogrodzenie, objazd, tyczenie');
  let prev = 'plac';
  if (nets) { add('sieci', 'Przełożenie sieci z kolizji', 3 * nets, [prev], false, `3 tygodnie na rodzaj sieci, rodzajów: ${nets}`); prev = 'sieci'; }
  if (d.ctx.rozbiorka || d.work === 'przebudowa') { add('rozb', 'Rozbiórka starego obiektu', wk(2 + g.L / 30), [prev], false, 'zależnie od długości obiektu'); prev = 'rozb'; }

  if (m.type === 'przepust') {
    const L = q.culvert.Lp;
    add('wykop', 'Wykop i przełożenie wody', wk(1 + L / 30), [prev], false, 'z odwodnieniem');
    add('lawa', 'Fundament lub ława', wk(L / 25), ['wykop'], true, '25 m na tydzień');
    add('montaz', 'Montaż prefabrykatów i izolacja', wk(L / 20), ['lawa'], true, '20 m na tydzień');
    add('wloty', 'Wlot, wylot i umocnienia', 2, ['montaz'], true);
    add('zasypka', 'Zasypka i warstwy drogi', wk(1 + L / 40), ['montaz'], false);
    add('nawierz', 'Nawierzchnia i bariery', 1, ['zasypka', 'wloty'], true);
    add('odbior', 'Badania i odbiory', 1, ['nawierz']);
  } else {
    const n = g.spans.length + 1, area = g.B * g.L, R = RATES;
    if (Q.pale_m > 0) { add('pale', 'Pale', wk(1 + Q.pale_m / R.pileM), [prev], false, `${C.round(Q.pale_m, 0)} m, ${R.pileM} m na tydzień`); prev = 'pale'; }
    add('fund', 'Wykopy i fundamenty', wk(n * R.foundWk / R.crews), [prev], true, `${n} podpór, ${R.crews} brygady, ${R.foundWk} tygodnie na podporę`);
    add('podpory', 'Przyczółki i filary', wk(n * R.pierWk / R.crews), ['fund'], true, `${n} podpór, ${R.crews} brygady, ${R.pierWk} tygodnie na podporę`);
    const deck = wk(area / R.deckM2), deckHow = `${C.round(area, 0)} m², ${R.deckM2} m² na tydzień`;
    if (m.type === 'sprezony') {
      add('prefab', 'Belki w wytwórni', 8, ['plac'], false, 'zamówienie i produkcja, równolegle z podporami');
      add('montaz', 'Montaż belek', wk(g.n * g.spans.length / 12), ['prefab', 'podpory'], false, '12 belek na tydzień');
      add('plyta', 'Płyta pomostu', deck + 2, ['montaz'], true, `${deckHow} i 2 tygodnie dojrzewania`);
    } else if (m.type === 'zespolony' || m.type === 'kladka') {
      const t = Q.stal_konstr_kg / 1000;
      add('prefab', 'Konstrukcja stalowa w wytwórni', wk(8 + t / R.steelT), ['plac'], false, `${C.round(t, 0)} t, 8 tygodni na materiał i rysunki, potem ${R.steelT} t na tydzień`);
      add('montaz', 'Montaż stali', wk(1 + t / R.erectT), ['prefab', 'podpory'], false, `${R.erectT} t na tydzień`);
      add('plyta', 'Płyta pomostu', deck + 2, ['montaz'], true, `${deckHow} i 2 tygodnie dojrzewania`);
    } else if (g.isBox) add('plyta', 'Ustrój skrzynkowy', wk(g.spans.length * R.boxWk + R.cureWk), ['podpory'], true, `${R.boxWk} tygodni na przęsło i dojrzewanie`);
    else add('plyta', 'Ustrój nośny na rusztowaniu', deck + 2 + R.cureWk, ['podpory'], true, `${deckHow}, rusztowanie 2 tygodnie, dojrzewanie ${R.cureWk}`);
    add('dojazdy', 'Zasypki za przyczółkami i dojazdy', 4, ['podpory'], false);
    add('wypos', 'Izolacja, kapy, dylatacje, bariery', wk(2 + area / R.finishM2), ['plyta'], true, `${R.finishM2} m² na tydzień`);
    add('nawierz', 'Nawierzchnia i oznakowanie', wk(area / 2000), ['wypos', 'dojazdy'], true);
    add('odbior', 'Badania i odbiory', 3, ['nawierz'], false, 'w tym próbne obciążenie, jeśli jest w projekcie');
  }
  return T.map(t => ({ ...t, weeks: d.weeks[t.id] ?? t.auto, user: d.weeks[t.id] != null }));
}

// Harmonogram: każda robota zaczyna się, gdy skończą się poprzednie. Roboty „mokre” stoją w przerwie zimowej.
export function buildPlan(m) {
  const d = cleanDocs(m.docs), P = schedule(m), t0 = addDays(P.start, P.total), tasks = buildTasks(m), memo = {};
  t0.setHours(12, 0, 0, 0);
  const winter = d.winter, stop = (t, day) => winter && t.wet && isWinter(day);
  for (const t of tasks) {                                 // kolejność na liście = kolejność zależności
    let s = 0, from = null;
    t.after.forEach(a => { if (memo[a] && memo[a].e > s) { s = memo[a].e; from = a; } });
    let left = Math.round(t.weeks * 7), e = s, first = null, active = [];
    while (left > 0) { if (!stop(t, addDays(t0, e))) { first ??= e; active.push(e); left--; } e++; }
    memo[t.id] = { ...t, s: first ?? s, e, from, active, paused: first == null ? 0 : e - first - active.length };
  }
  const rows = tasks.map(t => memo[t.id]), total = Math.max(0, ...rows.map(r => r.e)), crit = new Set();
  for (let id = (rows.find(r => r.e === total) || {}).id; id; id = memo[id].from) crit.add(id);
  rows.forEach(r => { r.crit = crit.has(r.id) && r.e > r.s; });
  return { rows, total, start: t0, end: addDays(t0, total), permits: P.total, begin: P.start, winter, years: spending(m, rows, t0) };
}

// Wydatki netto w latach: koszt każdej części obiektu rozłożony równo na dni jej robót
const PAY = { ustroj: ['b-prefab', 'b-montaz', 'b-plyta'], podpory: ['b-pale', 'b-fund', 'b-podpory'], przyczolki: ['b-pale', 'b-fund', 'b-podpory', 'b-dojazdy'], wyposazenie: ['b-wypos', 'b-nawierz'] };
function spending(m, rows, t0) {
  const Y = {}, works = rows.filter(r => r.id !== 'b-wybor');
  C.costBreakdown(m).parts.forEach(p => {
    let use = works.filter(r => (PAY[p.key] || []).includes(r.id) && r.active.length);
    if (m.type === 'przepust' || !use.length) use = works.filter(r => r.active.length);
    const days = use.flatMap(r => r.active);
    if (!days.length) { const y = t0.getFullYear(); Y[y] = (Y[y] || 0) + p.value; return; }
    days.forEach(x => { const y = addDays(t0, x).getFullYear(); Y[y] = (Y[y] || 0) + p.value / days.length; });
  });
  return Object.entries(Y).map(([y, v]) => ({ year: Number(y), value: v })).sort((a, b) => a.year - b.year);
}
