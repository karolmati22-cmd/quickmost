// pisma.js — projekty pism (Word/RTF) i lista dokumentów do pobrania. Pisma wypełniają się danymi z modelu,
// a tego, czego program nie wie (dane inwestora, numery uprawnień…), nie zmyślają: zostaje [do uzupełnienia].
import * as C from './calc.js';
import { culvertShape } from './culvert.js';
import { blocksToRtf } from './opis.js';
import { docList, docFacts, procedure, schedule, addDays, ACTS, LAW_DATE, PROCS, ROADS, WORKS, STAGES, STATUS } from './dokumenty.js';
import { buildPlan } from './budowa.js';
import { docFees, feeTotal, range } from './oplaty.js';
import { netKinds, NET_LEVELS, NET_OWNER, foundations } from './sieci.js';

const f = (v, d = 2) => C.round(v, d).toLocaleString('pl-PL');
const TODO = s => `[${s} — do uzupełnienia]`;
const plDate = d => new Date(d).toLocaleDateString('pl-PL');

// Opis obiektu w kilku zdaniach — ten sam we wszystkich pismach
export function objectText(m) {
  const g = C.geometry(m), ob = m.obstacle || {}, over = { rzeka: 'nad ciekiem', droga: 'nad drogą', droga_as: 'nad autostradą lub drogą ekspresową' }[ob.type] || '';
  if (m.type === 'przepust') {
    const s = culvertShape(m, g);
    return `Przepust „${m.name}” ${over}: ${s.kind.label.toLowerCase()} o świetle ${s.it.label}, długość ${f(s.Lp)} m, korona drogi ${f(g.B)} m.`;
  }
  return `Obiekt „${m.name}” ${over}: ${C.TYPES[m.type].label.toLowerCase()}, długość ${f(g.L, 1)} m (${g.spans.length === 1 ? 'jedno przęsło' : `przęsła ${g.spans.map(s => f(s, 1)).join(' + ')} m`}), `
    + `szerokość ${f(g.B)} m, ${g.isFoot ? `szerokość użytkowa ${f(g.walk)} m` : `${m.lanes} ${m.lanes === 1 ? 'pas' : m.lanes < 5 ? 'pasy' : 'pasów'} ruchu po ${f(m.laneWidth)} m`}.`;
}
export function placeText(m) {
  const s = m.site;
  if (!s) return `Miejsce: ${TODO('miejscowość, obręb, numery działek')}.`;
  const p = s.parcels || [];
  const gm = [...new Set(p.map(x => x.gmina).filter(Boolean))].join(', ');
  return `Miejsce: ${gm ? `gmina ${gm}, ` : ''}współrzędne środka ${((s.a.lat + s.b.lat) / 2).toFixed(6)}, ${((s.a.lon + s.b.lon) / 2).toFixed(6)} (WGS84). `
    + (p.length ? `Działki w osi obiektu: ${p.map(x => `${x.nr}${x.obreb ? ` (obręb ${x.obreb})` : ''}`).join(', ')}.` : `Działki: ${TODO('numery')}.`);
}

const head = to => [
  { t: 'right', text: TODO('miejscowość i data') },
  { t: 'p', text: `Inwestor: ${TODO('nazwa, adres, telefon, e-mail')}` },
  { t: 'p', text: `Pełnomocnik: ${TODO('imię i nazwisko, adres; dołącz pełnomocnictwo')}` },
  { t: 'right', text: `Adresat: ${to}` },
  { t: 'right', text: TODO('dokładna nazwa i adres urzędu lub firmy') },
];
const foot = (attach, basis) => [
  ...(attach.length ? [{ t: 'h', text: 'Załączniki' }, { t: 'list', items: attach }] : []),
  ...(basis ? [{ t: 'p', text: `Podstawa: ${basis}. Stan prawny sprawdzony ${LAW_DATE}.` }] : []),
  { t: 'right', text: '..............................................' }, { t: 'right', text: 'podpis' },
  { t: 'p', text: 'Projekt pisma z QuickMost. Uzupełnij nawiasy i sprawdź, czy adresat nie wymaga własnego formularza.' },
];

// Pismo do właściciela sieci: warunki techniczne przebudowy albo zabezpieczenia
export function networkLetter(m, kind) {
  const g = C.geometry(m), k = netKinds(m, g).find(x => x.kind === kind);
  if (!k) return null;
  const F = foundations(m, g), pub = ROADS[docFacts(m).d.road].pub;
  return [...head(NET_OWNER[kind]),
    { t: 'title', text: `Wniosek o warunki techniczne przebudowy lub zabezpieczenia sieci (${k.label})` },
    { t: 'p', text: objectText(m) }, { t: 'p', text: placeText(m) },
    { t: 'p', text: 'W związku z projektowaniem obiektu proszę o potwierdzenie przebiegu i rzędnych sieci oraz o wydanie warunków technicznych jej przebudowy albo zabezpieczenia na czas robót i eksploatacji.' },
    { t: 'h', text: 'Miejsca zbliżeń i kolizji' },
    { t: 'table', rows: [['Od początku obiektu', 'Źródło', 'Co się dzieje'],
      ...k.nets.map(n => [n.src === 'reczna' ? `${f(n.x, 1)} m` : `${f(n.x0, 0)}–${f(n.x1, 0)} m`,
        n.src === 'reczna' ? 'wpis ręczny' : 'GESUT, ok.', `${NET_LEVELS[n.level].label}${n.where ? ` — ${n.where}` : ''}${n.depth != null ? `; głębokość ${f(n.depth, 1)} m` : ''}${n.name ? `; ${n.name}` : ''}`])] },
    { t: 'h', text: 'Fundamenty i wykopy (koncepcja)' },
    { t: 'table', rows: [['Wzdłuż osi obiektu', 'Głębokość', 'Fundament od – do', 'Wykop 1:1 od – do'],
      ...F.map(z => [z.name, `${f(z.depth, 1)} m`, `${f(z.a, 1)} do ${f(z.b, 1)} m`, `${f(z.da, 1)} do ${f(z.db, 1)} m`])] },
    { t: 'h', text: 'Proszę o podanie' },
    { t: 'list', items: ['średnicy, materiału, rzędnych i roku budowy sieci', 'wymaganych odległości od fundamentów i dopuszczalnego obciążenia nad siecią', 'sposobu zabezpieczenia na czas robót albo warunków przełożenia',
      'możliwości podwieszenia pod obiektem w rurze osłonowej', ...(pub ? ['decyzji lub umowy na sieć w pasie drogowym (od niej zależy, kto płaci za przełożenie)'] : [])] },
    ...foot(['plan sytuacyjny z zaznaczoną siecią', 'widok z boku z fundamentami i wykopem', 'pełnomocnictwo'], pub ? 'ustawa o drogach publicznych art. 32 i 39' : '')];
}

// Szkielet karty informacyjnej przedsięwzięcia — rozdziały wprost z art. 62a ust. 1 ustawy ooś
export function kipBlocks(m) {
  const F = docFacts(m), g = F.g, k = C.costs(m), q = k.q, s = m.site;
  const mats = [q.beton_m3 > 0 && `beton ok. ${f(q.beton_m3, 0)} m³`, q.stal_zbr_kg > 0 && `stal zbrojeniowa ok. ${f(q.stal_zbr_kg / 1000, 1)} t`, q.stal_konstr_kg > 0 && `stal konstrukcyjna ok. ${f(q.stal_konstr_kg / 1000, 1)} t`,
    (q.prefabr_m3 || q.przepust_prefabr_m3) > 0 && `prefabrykaty ok. ${f(q.prefabr_m3 || q.przepust_prefabr_m3, 0)} m³`].filter(Boolean).join(', ');
  const area = m.type === 'przepust' ? g.B * F.Lp : g.B * g.L;
  const h = t => ({ t: 'h', text: t }), p = t => ({ t: 'p', text: t });
  return [{ t: 'title', text: 'Karta informacyjna przedsięwzięcia (szkic)' }, p(`Przedsięwzięcie: ${m.name}`),
    h('1. Rodzaj, cechy, skala i usytuowanie'), p(objectText(m)), p(placeText(m)), p(`Rodzaj robót: ${WORKS[F.d.work]}. Droga: ${F.road.label}.`),
    h('2. Powierzchnia nieruchomości i obiektu, dotychczasowe użytkowanie, roślinność i zwierzęta'), p(`Powierzchnia obiektu w rzucie ok. ${f(area, 0)} m². Powierzchnia zajętych nieruchomości: ${TODO('m²')}. Pokrycie szatą roślinną i występujące zwierzęta: ${TODO('z wizji lokalnej lub inwentaryzacji')}.`),
    h('3. Rodzaj technologii'), p(`${C.TYPES[m.type].label}. Posadowienie: ${m.found && m.found.soil === 'slaby' ? `pale długości ok. ${f(m.found.pileL, 0)} m` : 'bezpośrednie'}. Technologia robót i sprzęt: ${TODO('opis')}.`),
    h('4. Warianty przedsięwzięcia'), p(`Wariant wybrany jak wyżej. Wariant alternatywny: ${TODO('np. z okna „Warianty” w QuickMost')}. Wariant bez realizacji: ${TODO('skutki')}.`),
    h('5. Przewidywane ilości wody, surowców, materiałów, paliw i energii'), p(`Materiały (szacunek z koncepcji): ${mats || TODO('ilości')}. Woda, paliwa i energia na budowie: ${TODO('ilości')}.`),
    h('6. Rozwiązania chroniące środowisko'), p(`${F.river ? 'Ochrona cieku w czasie robót (osadniki, zakaz tankowania przy wodzie, terminy poza tarłem): ' : 'Ochrona gruntu, wód i zieleni w czasie robót: '}${TODO('opis')}.`),
    h('7. Substancje i energia wprowadzane do środowiska'), p(`Hałas i spaliny w czasie budowy; wody opadowe z obiektu: ${TODO('ilości i sposób odprowadzenia')}.`),
    h('8. Transgraniczne oddziaływanie'), p(TODO('zwykle brak; potwierdź położenie względem granicy państwa')),
    h('9. Obszary chronione i korytarze ekologiczne'), p(`${F.d.ctx.przyroda ? 'Obiekt leży na obszarze chronionym lub przy nim: ' : ''}${TODO('nazwa i odległość, np. z Geoserwisu GDOŚ')}.`),
    h('10. Wpływ drogi na bezpieczeństwo ruchu drogowego'), p(`Dotyczy tylko dróg z art. 24ga ust. 1 ustawy o drogach publicznych. ${F.high ? TODO('ocena') : 'Ta droga zwykle tu nie należy.'}`),
    h('11. Inne przedsięwzięcia i kumulacja oddziaływań'), p(TODO('inwestycje w sąsiedztwie')),
    h('12. Ryzyko awarii i katastrofy naturalnej lub budowlanej'), p(`${F.flood ? `Teren zagrożony powodzią${s && s.flood && s.flood.levels.q1 ? `; woda Q1% ok. ${f(s.flood.levels.q1.level)} m n.p.m. (szacunek z map zagrożenia)` : ''}. ` : ''}${TODO('ocena')}.`),
    h('13. Odpady'), p(`Rodzaje i ilości (gruz, ziemia z wykopów, drewno z deskowań): ${TODO('ilości')}.`),
    h('14. Prace rozbiórkowe'), p(F.d.ctx.rozbiorka || F.d.work !== 'nowy' ? `Rozbiórka istniejącego obiektu lub jego części: ${TODO('zakres')}.` : 'Nie przewiduje się.'),
    p(`Autor karty: ${TODO('imię i nazwisko, data, podpis')}. Układ rozdziałów: ustawa ooś art. 62a ust. 1 i 2 (stan prawny sprawdzony ${LAW_DATE}).`)];
}

// Projekt pisma dla pozycji z listy (docList)
export function letterBlocks(m, item) {
  if (item.letter === 'siec') return networkLetter(m, item.net);
  if (item.letter === 'kip') return kipBlocks(m);
  if (!item.letter) return null;
  const what = { wniosek: 'Wniosek', zgłoszenie: 'Zgłoszenie', umowa: 'Wniosek o uzgodnienie', opinia: 'Wniosek o opinię', dokument: 'Wniosek', opracowanie: 'Wniosek' }[item.type];
  const title = /^(wniosek|zgłoszenie|zawiadomienie)/i.test(item.title) ? item.title : `${what}: ${item.title}`;
  const fee = docFees(m)[item.id], paid = fee && fee.hi > 0 && `dowód wpłaty: ${range(fee.lo, fee.hi)}`;
  return [...head(item.where), { t: 'title', text: title },
    { t: 'p', text: objectText(m) }, { t: 'p', text: placeText(m) }, { t: 'p', text: `Rodzaj robót: ${WORKS[docFacts(m).d.work]}. Planowany termin robót: ${TODO('od – do')}.` },
    { t: 'h', text: 'Uzasadnienie' }, { t: 'p', text: item.why }, { t: 'p', text: TODO('dodatkowe wyjaśnienia') },
    ...foot([...item.attach, ...(paid ? [paid, 'pełnomocnictwo, jeśli działa pełnomocnik'] : fee && fee.hi === 0 ? ['pełnomocnictwo, jeśli działa pełnomocnik'] : ['pełnomocnictwo i dowód wniesienia opłat, jeśli są wymagane'])], item.basis)];
}

// Wszystkie pisma w jednym pliku, każde od nowej strony
export function packageRtf(m) {
  const letters = docList(m).filter(x => x.letter).map(x => [x, letterBlocks(m, x)]).filter(([, b]) => b);
  return blocksToRtf([{ t: 'title', text: `Pakiet pism: ${m.name}` }, { t: 'p', text: 'Projekty pism w kolejności załatwiania. Każde zaczyna się od nowej strony.' },
    { t: 'list', items: letters.map(([x]) => `${x.title} — ${x.where}`) }, ...letters.flatMap(([, b]) => [{ t: 'page' }, ...b])]);
}

// Lista dokumentów (Word)
export function checklistRtf(m) {
  const list = docList(m), P = procedure(m), S = schedule(m, list), fees = docFees(m, list), sum = feeTotal(m, list, fees), B = [];
  B.push({ t: 'title', text: `Dokumenty i wnioski: ${m.name}` }, { t: 'p', text: objectText(m) }, { t: 'p', text: placeText(m) },
    { t: 'p', text: `Tryb: ${PROCS[P.key]}. ${P.why}${P.basis ? ` (${P.basis})` : ''}` });
  if (S.total > 0) B.push({ t: 'p', text: `Szacowany czas do zgody na budowę: ok. ${f(S.total / 30.4, 0)} mies. (start ${plDate(S.start)}, koniec ok. ${plDate(addDays(S.start, S.total))}). Terminy ustawowe według przepisów, pozostałe czasy to założenia.` });
  B.push({ t: 'p', text: `Opłaty urzędowe do zapłacenia: ${range(sum.lo, sum.hi)} (pozycje potrzebne na pewno).${sum.open.length ? ` Bez kwoty: ${sum.open.join(', ').toLowerCase()}.` : ''} ${sum.proxy}`.trim() });
  STAGES.forEach(([key, name]) => {
    const xs = list.filter(x => x.stage === key);
    if (!xs.length) return;
    B.push({ t: 'h', text: name });
    xs.forEach(x => {
      B.push({ t: 'b', text: `${x.status === 3 ? '[X]' : '[  ]'} ${x.title}${x.need === 'tak' ? '' : ' (sprawdź, czy potrzebne)'} — ${STATUS[x.status]}` });
      B.push({ t: 'list', items: [x.why, `Gdzie: ${x.where}`, x.term && `Termin i ważność: ${x.term}`, x.attach.length && `Załączniki: ${x.attach.join('; ')}`, x.note, fees[x.id] && `Opłata: ${fees[x.id].text} (${fees[x.id].basis})`, `Podstawa: ${x.basis}`].filter(Boolean) });
    });
  });
  const W = buildPlan(m), dd = n => plDate(addDays(W.start, n));
  B.push({ t: 'h', text: 'Harmonogram robót (szacunek)' }, { t: 'p', text: `Roboty z wyborem wykonawcy: ok. ${f(W.total / 30.4, 0)} mies., koniec ok. ${plDate(W.end)}${W.winter ? ', z przerwą zimową' : ''}. Czasy to założenia liczone z ilości robót.` },
    { t: 'table', rows: [['Roboty', 'Tygodnie', 'Początek', 'Koniec'], ...W.rows.filter(r => r.e > r.s).map(r => [r.title, String(r.weeks), dd(r.s), dd(r.e)])] },
    { t: 'h', text: 'Wydatki na roboty w latach (netto)' }, { t: 'table', rows: [['Rok', 'Kwota'], ...W.years.map(y => [String(y.year), `${f(y.value, 0)} zł`])] });
  B.push({ t: 'h', text: `Akty prawne (sprawdzone ${LAW_DATE})` }, { t: 'list', items: ACTS.map(([, n, p]) => `${n} — ${p}`) },
    { t: 'p', text: 'Lista pomocnicza do koncepcji. Zakres dla konkretnej sprawy potwierdza urząd.' });
  return blocksToRtf(B);
}

export function checklistCsv(m) {
  const list = docList(m), S = schedule(m, list), fees = docFees(m, list), t = Object.fromEntries(S.rows.map(r => [r.id, r]));
  const rows = [['Etap', 'Dokument', 'Rodzaj', 'Potrzebne', 'Status', 'Gdzie', 'Termin', 'Początek (szac.)', 'Koniec (szac.)', 'Załączniki', 'Podstawa', 'Opłata od [zł]', 'Opłata do [zł]', 'Opłata: wyjaśnienie']];
  const kw = v => (v == null ? '' : String(v).replace('.', ','));
  list.forEach(x => rows.push([STAGES.find(([k]) => k === x.stage)[1], x.title, x.type, x.need === 'tak' ? 'tak' : 'sprawdź', STATUS[x.status], x.where, x.term || '',
    t[x.id] ? plDate(addDays(S.start, t[x.id].s)) : '', t[x.id] ? plDate(addDays(S.start, t[x.id].e)) : '', x.attach.join('; '), x.basis, ...(f => (f ? [kw(f.lo), kw(f.hi), f.text] : ['', '', '']))(fees[x.id])]));
  return '\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
}
export const letterRtf = (m, item) => { const b = letterBlocks(m, item); return b ? blocksToRtf(b) : null; };
