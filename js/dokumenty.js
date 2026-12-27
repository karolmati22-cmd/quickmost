// dokumenty.js — jakie dokumenty, wnioski i zgłoszenia są potrzebne dla tego obiektu, gdzie je złożyć,
// w jakiej kolejności i ile to trwa. Lista powstaje z modelu (typ, wymiary, rzeka, powódź, sieci, plan miejscowy)
// i z kilku odpowiedzi użytkownika (kategoria drogi, rodzaj robót, zabytek, drzewa…).
//
// PODSTAWY PRAWNE: przeczytane w tekstach z API Sejmu 27.12.2026 (lista w ACTS). Terminy oznaczone `law` są z ustawy;
// `prep` i `wait` to założenia QuickMost (ile zwykle trwa przygotowanie albo postępowanie bez terminu w tych aktach)
// — użytkownik może je zmienić. Gdzie przepis zostawia ocenę urzędowi, pozycja ma need: 'moze'.
import { geometry } from './calc.js';
import { culvertShape } from './culvert.js';
import { netKinds } from './sieci.js';

export const LAW_DATE = '27.12.2026';
export const ACTS = [
  ['pb', 'Prawo budowlane', 'Dz.U. 2026 poz. 524, zm. 605, 646, 1161, 1347, 1709'],
  ['zrid', 'Specustawa drogowa', 'Dz.U. 2024 poz. 311'],
  ['pw', 'Prawo wodne', 'Dz.U. 2026 poz. 1335, zm. 1358, 1632'],
  ['ooś', 'Ustawa o udostępnianiu informacji o środowisku i ocenach oddziaływania (ustawa ooś)', 'Dz.U. 2026 poz. 670, zm. 875, 1097, 1157'],
  ['rooś', 'Rozporządzenie o przedsięwzięciach mogących znacząco oddziaływać na środowisko', 'Dz.U. 2019 poz. 1839, zm. 2022/1071, 2023/1724, 2026/706, 2026/1185'],
  ['udp', 'Ustawa o drogach publicznych', 'Dz.U. 2025 poz. 889, zm. 2026/815, 2026/982'],
  ['pgik', 'Prawo geodezyjne i kartograficzne', 'Dz.U. 2026 poz. 1389'],
  ['upzp', 'Ustawa o planowaniu i zagospodarowaniu przestrzennym', 'Dz.U. 2026 poz. 538, zm. 781, 864, 912'],
  ['uop', 'Ustawa o ochronie przyrody', 'Dz.U. 2026 poz. 1315'],
  ['zab', 'Ustawa o ochronie zabytków', 'Dz.U. 2024 poz. 1292, zm. 2024/1907, 2025/537, 2025/1168, 2025/1673, 2026/483, 2026/875'],
  ['skarb', 'Ustawa o opłacie skarbowej', 'Dz.U. 2026 poz. 1395, zm. 1556'],
  ['stawki', 'Stawki opłat za zgody wodnoprawne na 2026 i 2027 rok', 'M.P. 2025 poz. 717, M.P. 2026 poz. 430'],
  ['geo', 'Rozporządzenie o geotechnicznych warunkach posadawiania', 'Dz.U. 2012 poz. 463'],
  ['ruch', 'Rozporządzenie o zarządzaniu ruchem na drogach', 'Dz.U. 2017 poz. 784'],
];

export const ROADS = {
  gminna: { label: 'gminna', who: 'wójt (burmistrz, prezydent miasta)', pub: true },
  powiatowa: { label: 'powiatowa', who: 'zarząd powiatu', pub: true },
  wojewodzka: { label: 'wojewódzka', who: 'zarząd województwa', pub: true },
  krajowa: { label: 'krajowa', who: 'GDDKiA', pub: true },
  wewnetrzna: { label: 'wewnętrzna / prywatna', who: 'właściciel terenu', pub: false },
};
export const WORKS = { nowy: 'budowa nowego obiektu', przebudowa: 'przebudowa lub wymiana istniejącego', remont: 'remont (odtworzenie stanu)' };
export const PROCS = {
  auto: 'dobierz automatycznie', zrid: 'ZRID (specustawa drogowa)', pnb: 'pozwolenie na budowę', zgl: 'zgłoszenie robót', brak: 'bez pozwolenia i zgłoszenia',
};
export const CTX = {
  zwarta: ['Miasto albo zwarta zabudowa', 'Projektowane sieci trzeba skoordynować na naradzie u starosty'],
  drzewa: ['Drzewa do wycięcia', 'Zezwolenie na usunięcie drzew albo ujęcie ich w decyzji ZRID'],
  przyroda: ['Natura 2000, park, rezerwat', 'Obszar chroniony — większe wymagania środowiskowe'],
  zabytek: ['Zabytek lub stanowisko archeologiczne', 'Pozwolenie konserwatora, badania archeologiczne'],
  rozbiorka: ['Stary most do rozbiórki', 'Pozwolenie na rozbiórkę albo zgłoszenie'],
  kolej: ['Nad torami kolejowymi', 'Porozumienie z zarządcą kolei'],
  row: ['Ciek to rów, nie rzeka', 'Rów melioracyjny lub przydrożny — inne przepisy wodne'],
  powodz: ['Teren zalewowy', 'Obszar szczególnego zagrożenia powodzią'],
};
export const STAGES = [
  ['dane', 'Dane wyjściowe', 'Co trzeba mieć, zanim projektant zacznie'],
  ['uzg', 'Uzgodnienia i decyzje', 'Załatwiane przed wnioskiem o budowę'],
  ['proj', 'Projekt', 'Opracowania projektanta'],
  ['zgoda', 'Zgoda na budowę', 'Najważniejszy wniosek'],
  ['bud', 'Budowa i odbiór', 'Od wejścia na plac do otwarcia'],
];
export const STATUS = ['do zrobienia', 'w toku', 'złożone', 'gotowe'];

export const defaultDocs = () => ({ road: 'gminna', work: 'nowy', proc: 'auto', ctx: {}, status: {}, weeks: {}, start: '', maybe: false, winter: true });
export function cleanDocs(d) {
  d = d && typeof d === 'object' ? d : {};
  const out = defaultDocs();
  if (Object.hasOwn(ROADS, d.road)) out.road = d.road;
  if (Object.hasOwn(WORKS, d.work)) out.work = d.work;
  if (Object.hasOwn(PROCS, d.proc) && d.proc !== 'brak') out.proc = d.proc;
  Object.keys(CTX).forEach(k => { if (d.ctx && d.ctx[k] === true) out.ctx[k] = true; });
  out.maybe = d.maybe === true;              // harmonogram: licz też pozycje „sprawdź, czy potrzebne”
  out.winter = d.winter !== false;           // budowa: przerwa zimowa w robotach mokrych (js/budowa.js)
  const id = k => /^[a-z0-9-]{2,24}$/.test(k);
  Object.entries(d.status || {}).slice(0, 80).forEach(([k, v]) => { if (id(k) && [1, 2, 3].includes(v)) out.status[k] = v; });
  Object.entries(d.weeks || {}).slice(0, 80).forEach(([k, v]) => { const n = Number(v); if (id(k) && Number.isFinite(n)) out.weeks[k] = Math.min(104, Math.max(0, n)); });
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.start || '') && Number.isFinite(Date.parse(d.start))) out.start = d.start;
  return out;
}

// Fakty o obiekcie potrzebne regułom (i do opisania „dlaczego”)
export function docFacts(m) {
  const d = cleanDocs(m.docs), g = geometry(m), s = m.site;
  const road = ROADS[d.road], cul = m.type === 'przepust' ? culvertShape(m, g) : null;
  // małe mosty ramowe z karty Z1-5 są w programie pod „Przepust”, ale to obiekty mostowe
  const isCulvert = !!cul && cul.it.kind !== 'ramowy';
  const area = cul ? (cul.it.kind === 'okragly' ? Math.PI * cul.it.B ** 2 / 4 : cul.it.B * cul.it.H) : 0;
  const river = (m.obstacle || {}).type === 'rzeka';
  const lv = s && s.flood && s.flood.levels;
  const floodMap = !!(river && lv && (lv.q1 || lv.q10));
  return { d, g, road, cul, isCulvert, area, Lp: cul ? cul.Lp : 0, river, stream: river && !d.ctx.row, ditch: river && !!d.ctx.row,
    floodMap, flood: floodMap || !!d.ctx.powodz, mpzp: s ? s.mpzp : null, nets: netKinds(m, g), foot: m.type === 'kladka',
    high: d.road === 'krajowa' || d.road === 'wojewodzka' };
}

// Tryb zgody na budowę: { key, why }
export function procedure(m, F = docFacts(m)) {
  const { d } = F;
  const n = v => String(Math.round(v * 100) / 100).replace('.', ',');
  if (d.proc !== 'auto') {
    if (d.proc === 'zrid' && !F.road.pub) return { key: 'pnb', why: 'ZRID dotyczy tylko dróg publicznych, a ta droga jest wewnętrzna — przyjęto pozwolenie na budowę.', basis: 'specustawa drogowa art. 1' };
    return { key: d.proc, why: 'Tryb wybrany ręcznie.', basis: '' };
  }
  if (d.work === 'remont') return { key: 'zgl', why: 'Remont budowli, której budowa wymaga pozwolenia, robi się na zgłoszenie.', basis: 'Prawo budowlane art. 29 ust. 3 pkt 2 lit. a' };
  if (F.isCulvert && d.work === 'nowy') {
    if (F.area <= 0.85) return { key: 'brak', why: `Przepust o przekroju ${n(F.area)} m² (do 0,85 m²) nie wymaga pozwolenia ani zgłoszenia.`, basis: 'Prawo budowlane art. 29 ust. 2 pkt 12' };
    if (F.area <= 3 && F.Lp <= 20) return { key: 'zgl', why: `Przepust o przekroju ${n(F.area)} m² (0,85–3 m²) i długości ${n(F.Lp)} m (do 20 m) buduje się na zgłoszenie.`, basis: 'Prawo budowlane art. 29 ust. 1 pkt 36' };
    return { key: 'pnb', why: `Przepust jest za duży na zgłoszenie (przekrój ${n(F.area)} m², długość ${n(F.Lp)} m; granice: 3 m² i 20 m).`, basis: 'Prawo budowlane art. 28 i 29' };
  }
  if (d.work === 'przebudowa') return { key: 'pnb', why: 'Przyjęto pozwolenie na budowę. Przebudowa drogi bywa na zgłoszenie — czy obejmie to ten obiekt, potwierdź w urzędzie.', basis: 'Prawo budowlane art. 28, art. 29 ust. 3 pkt 1 lit. d' };
  if (F.road.pub) return { key: 'zrid', why: 'Nowy obiekt na drodze publicznej: jedna decyzja zatwierdza projekt, podział działek i ich przejęcie. Zarządca drogi może też wybrać zwykłe pozwolenie na budowę.', basis: 'specustawa drogowa art. 1, 11a, 11f, 12' };
  return { key: 'pnb', why: 'Droga wewnętrzna: ZRID nie obowiązuje, a most nie jest na liście obiektów zwolnionych z pozwolenia.', basis: 'Prawo budowlane art. 28 i 29' };
}

// Lista pozycji. Pola: id, stage, type, title, need ('tak'|'moze'), why, where, term, law (dni z ustawy), wait (dni — założenie),
// prep (tygodnie — założenie), attach [], basis, note, after [id…], letter (da się przygotować projekt pisma)
export function docList(m) {
  const F = docFacts(m), { d, road, stream, ditch, river } = F, P = procedure(m, F);
  const c = d.ctx, zrid = P.key === 'zrid', pnb = P.key === 'pnb', permit = zrid || pnb;
  const remont = d.work === 'remont';
  const obj = F.isCulvert ? 'przepust' : F.foot ? 'kładka' : 'most';
  const L = [];
  const add = o => L.push({ need: 'tak', prep: 0, wait: 0, law: 0, after: [], attach: [], ...o });

  // ---- 1. dane wyjściowe
  if (P.key !== 'brak') add({ id: 'mapa', stage: 'dane', type: 'opracowanie', title: 'Mapa do celów projektowych', prep: 8,
    why: 'Na niej rysuje się projekt zagospodarowania terenu. Pokazuje też sieci podziemne.', where: 'uprawniony geodeta',
    basis: 'Prawo budowlane art. 34 ust. 3; Prawo geodezyjne art. 2 pkt 7a', need: permit ? 'tak' : 'moze' });
  add({ id: 'grunty', stage: 'dane', type: 'dokument', title: 'Wypisy z rejestru gruntów i mapa ewidencyjna', prep: 2,
    why: 'Pokazują, czyje są działki. Dołącza się je do wniosków środowiskowych i wodnoprawnych.', where: 'starosta (ewidencja gruntów i budynków)',
    basis: 'ustawa ooś art. 74 ust. 1 pkt 3 i 6; Prawo wodne art. 407 ust. 2 pkt 5' });
  if (!remont) add({ id: 'geotechnika', stage: 'dane', type: 'opracowanie', title: F.isCulvert ? 'Opinia geotechniczna' : 'Opinia geotechniczna, badania podłoża i projekt geotechniczny', prep: F.isCulvert ? 4 : 8,
    why: F.isCulvert ? 'Opinię robi się dla każdego obiektu; kategorię geotechniczną ustala projektant.' : 'Przyczółki i filary mostowe to co najmniej II kategoria geotechniczna, więc sama opinia nie wystarczy.',
    where: 'geotechnik / geolog', basis: 'rozporządzenie geotechniczne § 4 ust. 3 pkt 2 lit. d, § 7' });
  if (!remont && !F.isCulvert && (m.found && m.found.soil === 'slaby' || river)) add({ id: 'geologia', stage: 'dane', type: 'opracowanie', title: 'Dokumentacja geologiczno-inżynierska', need: 'moze', prep: 10,
    why: 'Potrzebna w III kategorii i w II przy złożonych warunkach gruntowych, np. słabym gruncie.', where: 'geolog z uprawnieniami',
    basis: 'rozporządzenie geotechniczne § 4 i 7', note: 'Tryb zatwierdzania określa Prawo geologiczne i górnicze — tekstu tej ustawy nie sprawdzano.' });
  if (river && !remont) add({ id: 'hydrologia', stage: 'dane', type: 'opracowanie', title: 'Obliczenia hydrologiczne i hydrauliczne', prep: 4,
    why: `Przepływ miarodajny (${F.isCulvert ? 'Q1%' : 'Q0,5%'}) i światło obiektu — wpisz wynik w „Woda”, a program sprawdzi wymiary.`, where: 'hydrolog; dane IMGW',
    basis: 'wytyczne WR-M-12; wchodzą do operatu wodnoprawnego (Prawo wodne art. 409)' });
  if (c.drzewa) add({ id: 'zielen', stage: 'dane', type: 'opracowanie', title: 'Inwentaryzacja zieleni', prep: 3,
    why: `Spis drzew i krzewów do usunięcia z gatunkiem i obwodem pnia.${zrid && !c.zabytek ? ' Przy ZRID osobne zezwolenie na wycinkę i opłaty nie są potrzebne.' : ''}`, where: 'dendrolog',
    basis: zrid && !c.zabytek ? 'praktyka projektowa; specustawa drogowa art. 21 ust. 2' : 'praktyka projektowa; próg obwodu pnia: ustawa o ochronie przyrody art. 83f ust. 1 pkt 3' });
  if (d.work !== 'nowy' || c.rozbiorka) add({ id: 'ekspertyza', stage: 'dane', type: 'opracowanie', title: 'Inwentaryzacja i ocena stanu istniejącego obiektu', prep: 5,
    why: 'Wymiary, uszkodzenia i nośność tego, co już stoi.', where: 'projektant z uprawnieniami mostowymi', basis: 'praktyka projektowa' });
  F.nets.forEach(k => add({ id: 'siec-' + k.kind, stage: 'dane', type: 'wniosek', title: `Warunki techniczne: sieć ${k.label}`, prep: 1, wait: 30, letter: 'siec', net: k.kind, after: ['mapa'],
    need: k.nets.some(n => n.level === 'fund' || n.level === 'wykop') ? 'tak' : 'moze',
    why: `${k.nets.length} ${k.nets.length === 1 ? 'miejsce' : 'miejsca'} przy obiekcie, najgorszy przypadek: ${worst(k.nets)}. Właściciel określa, jak sieć przebudować albo zabezpieczyć.`,
    where: 'właściciel sieci (gestor)', attach: ['plan sytuacyjny z zaznaczoną kolizją', 'przekrój z rzędnymi fundamentów i wykopu'],
    basis: road.pub ? 'ustawa o drogach publicznych art. 32 i 39 (kto płaci za przełożenie)' : 'praktyka projektowa', note: 'Termin odpowiedzi zależy od operatora — przyjęto 30 dni.' }));
  if (!F.nets.length) add({ id: 'sieci', stage: 'dane', type: 'dokument', title: 'Sprawdzenie sieci podziemnych', prep: 1, after: ['mapa'],
    why: m.site && m.site.utilities ? 'Geoportal nie pokazał sieci w osi, ale dane bywają niepełne.' : 'Program nie zna jeszcze sieci w tym miejscu. Pobierz je w oknie „Lokalizacja” albo wpisz ręcznie w zakładce „Sieci”.',
    where: 'mapa do celów projektowych, powiatowy zasób geodezyjny', basis: 'praktyka projektowa' });

  // ---- 2. uzgodnienia i decyzje
  if (!remont) {
    const sure = !F.isCulvert && !F.foot && d.work === 'nowy';
    add({ id: 'kip', stage: 'uzg', type: 'opracowanie', title: 'Karta informacyjna przedsięwzięcia (KIP)', need: sure ? 'tak' : 'moze', prep: 5, letter: 'kip', after: ['grunty'],
      why: 'Opis inwestycji dla urzędu: na tej podstawie decyduje, czy potrzebny jest raport o oddziaływaniu na środowisko.', where: 'autor KIP; podpisuje ją autor',
      basis: 'ustawa ooś art. 62a i art. 74 ust. 1 pkt 2' });
    add({ id: 'dsu', stage: 'uzg', type: 'wniosek', title: 'Decyzja o środowiskowych uwarunkowaniach', need: sure ? 'tak' : 'moze', prep: 1, wait: c.przyroda ? 240 : 120, letter: 'wniosek', after: ['kip'],
      why: sure ? 'Obiekt mostowy w ciągu drogi o nawierzchni twardej może potencjalnie znacząco oddziaływać na środowisko.'
        : F.isCulvert ? 'Sam przepust nie jest obiektem mostowym, ale droga z przepustem powyżej 1 km już wymaga decyzji.'
        : F.foot ? 'Zależy, czy kładka leży w ciągu drogi o nawierzchni twardej — zapytaj urząd gminy.'
        : 'Są wyjątki dla przebudowy dróg; czy obejmują przebudowę samego mostu, oceni urząd.',
      where: 'wójt / burmistrz / prezydent miasta (w niektórych sprawach RDOŚ)', attach: ['karta informacyjna przedsięwzięcia', 'poświadczona kopia mapy ewidencyjnej', 'mapa z zaznaczonym terenem i obszarem 100 m wokół', 'wypis z rejestru gruntów (gdy stron jest nie więcej niż 10)'],
      term: 'Ważna 6 lat na złożenie kolejnego wniosku', basis: 'ustawa ooś art. 71, 72, 74, 75; rozporządzenie o przedsięwzięciach § 3 ust. 1 pkt 62 (brzmienie od 22.9.2026)',
      note: 'Musi być przed pozwoleniem wodnoprawnym na urządzenia wodne i przed zgodą na budowę. Opinie organów: po 14 dni. Czas całego postępowania to założenie; z raportem o oddziaływaniu trwa dłużej.' });
  }
  if (stream || c.przyroda) add({ id: 'rdos', stage: 'uzg', type: 'zgłoszenie', title: 'Zgłoszenie robót w cieku lub na obszarze chronionym', need: remont ? 'moze' : 'tak', prep: 1, law: 30, letter: 'wniosek', after: ['dsu'],
    why: 'Roboty ziemne w cieku naturalnym albo na obszarze chronionym, które mogą zmienić warunki wodne.', where: 'regionalny dyrektor ochrony środowiska (RDOŚ)',
    term: 'Można zaczynać, jeśli w 30 dni nie ma sprzeciwu', attach: ['decyzja środowiskowa (jeśli była wymagana, a nie robiono pełnej oceny)', 'lokalizacja, rodzaj, zakres, sposób i termin robót'],
    basis: 'ustawa o ochronie przyrody art. 118 ust. 1–6', note: 'Przed pozwoleniem wodnoprawnym i pozwoleniem na budowę.' });
  if (c.przyroda) add({ id: 'natura', stage: 'uzg', type: 'opinia', title: 'Ocena wpływu na obszar chroniony', need: 'moze', prep: 8, after: ['kip'].filter(() => !remont),
    why: 'Urząd może zażądać raportu albo oceny dla Natura 2000. Wtedy pozwolenie na budowę jest potrzebne nawet przy robotach zwykle zwolnionych.', where: 'RDOŚ', basis: 'Prawo budowlane art. 29 ust. 6; ustawa ooś art. 64' });
  if (river || F.flood) {
    // rów: przepust do 10 m — zgłoszenie; pozostałe przypadki — pozwolenie
    const notif = remont || (ditch && F.isCulvert && F.Lp <= 10 && !F.flood);
    if (!notif) add({ id: 'operat', stage: 'uzg', type: 'opracowanie', title: 'Operat wodnoprawny', prep: 5, after: ['hydrologia', 'grunty'],
      why: 'Opis wpływu obiektu na wodę — główny załącznik do pozwolenia wodnoprawnego.', where: 'autor operatu (hydrotechnik)', basis: 'Prawo wodne art. 407 ust. 2 pkt 1, art. 409' });
    add(notif ? { id: 'wodne', stage: 'uzg', type: 'zgłoszenie', title: 'Zgłoszenie wodnoprawne', need: remont ? 'moze' : 'tak', prep: 1, law: 30, letter: 'wniosek', after: ['grunty', 'rdos'],
      why: remont ? 'Potrzebne, jeśli remont oznacza roboty w wodzie albo pompowanie wody z wykopów.' : `Przepust w rowie o długości ${String(Math.round(F.Lp * 10) / 10).replace('.', ',')} m (do 10 m).`,
      where: 'nadzór wodny Wód Polskich', term: '30 dni na sprzeciw', basis: `Prawo wodne art. 394 ust. 1 pkt ${remont ? '6 i 8' : '10'}, art. 397, art. 423 ust. 2` }
      : { id: 'wodne', stage: 'uzg', type: 'wniosek', title: 'Pozwolenie wodnoprawne', prep: 1, wait: 90, letter: 'wniosek', after: ['operat', 'dsu', 'rdos'].concat(zrid ? [] : ['lokalizacja']),
        why: [river && (ditch ? 'Obiekt w rowie jest urządzeniem wodnym.' : `Obiekt (${obj}) przechodzi przez wody płynące.`), F.flood && 'Nowy obiekt na obszarze szczególnego zagrożenia powodzią.'].filter(Boolean).join(' '),
        where: 'Wody Polskie — wniosek składa się w nadzorze wodnym', attach: ['operat wodnoprawny z opisem nietechnicznym', 'decyzja środowiskowa (jeśli wymagana)', zrid ? 'dokumenty planistyczne — przy ZRID ustal zakres z nadzorem wodnym' : 'wypis i wyrys z planu miejscowego albo decyzja lokalizacyjna', 'wypisy z rejestru gruntów', 'potwierdzenie zgłoszenia do RDOŚ (jeśli wymagane)'],
        term: zrid ? 'Przy ZRID: 30 dni' : '', law: 0, ...(zrid ? { wait: 0, law: 30 } : {}),
        basis: `Prawo wodne ${[stream && 'art. 389 pkt 9', ditch && 'art. 16 i 17, art. 389 pkt 6', F.flood && 'art. 390 ust. 1 pkt 1'].filter(Boolean).join(', ')}, art. 397, 407${zrid ? '; specustawa drogowa art. 11d ust. 4' : ''}`,
        note: 'Odwadnianie wykopów i roboty w wodzie zgłoś w tym samym wniosku — będzie jedno postępowanie (art. 394 ust. 4).' });
    if (stream && !remont) add({ id: 'uzytkowanie', stage: 'uzg', type: 'umowa', title: zrid ? 'Porozumienie o zajęciu terenu wód' : 'Umowa użytkowania gruntu pod wodą', prep: zrid ? 5 : 6, letter: 'wniosek', after: zrid ? ['pzt'] : ['wodne'],
      why: zrid ? 'Przejście drogi przez wody płynące uzgadnia się z zarządcą wód co najmniej 30 dni przed wejściem w teren.' : 'Dno rzeki należy zwykle do Skarbu Państwa.', where: 'Wody Polskie',
      basis: zrid ? 'specustawa drogowa art. 20a' : 'Prawo wodne art. 261' });
  }
  if (pnb && d.work === 'nowy') {
    const has = F.mpzp && F.mpzp.found;
    add(has ? { id: 'lokalizacja', stage: 'uzg', type: 'dokument', title: 'Wypis i wyrys z planu miejscowego', prep: 2, where: 'urząd gminy', letter: 'wniosek',
      why: `W miejscu obiektu jest plan${F.mpzp.name ? ` „${F.mpzp.name}”` : ''}${F.mpzp.symbol ? ` (teren ${F.mpzp.symbol})` : ''}. Projekt musi być z nim zgodny.`, basis: 'Prawo wodne art. 407 ust. 2 pkt 3; ustawa planistyczna art. 50 ust. 1' }
      : { id: 'lokalizacja', stage: 'uzg', type: 'wniosek', title: road.pub ? 'Decyzja o lokalizacji inwestycji celu publicznego' : 'Decyzja o warunkach zabudowy lub lokalizacji', need: F.mpzp ? 'tak' : 'moze', prep: 2, letter: 'wniosek',
        ...(road.pub ? { law: 65, term: '65 dni od złożenia wniosku' } : { wait: 90 }), after: ['dsu'],
        why: F.mpzp ? 'Geoportal nie pokazuje planu miejscowego w tym miejscu.' : 'Potrzebna, jeśli gmina nie ma tu planu miejscowego. Sprawdzisz to w oknie „Lokalizacja”.', where: 'wójt / burmistrz / prezydent miasta', basis: 'ustawa planistyczna art. 50, 51, 59' });
  }
  if (c.zabytek) add({ id: 'konserwator', stage: 'uzg', type: 'wniosek', title: 'Pozwolenie konserwatora zabytków', prep: 2, wait: 60, letter: 'wniosek', after: ['ekspertyza'],
    why: 'Roboty przy zabytku z rejestru albo na stanowisku archeologicznym. Zakres badań archeologicznych ustala konserwator.', where: 'wojewódzki konserwator zabytków',
    basis: 'ustawa o ochronie zabytków art. 31 ust. 1a i 2, art. 36 ust. 1 pkt 1; Prawo budowlane art. 29 ust. 7' });
  if (c.drzewa && !(zrid && !c.zabytek)) add({ id: 'drzewa', stage: 'uzg', type: 'wniosek', title: 'Zezwolenie na usunięcie drzew', prep: 1, wait: road.pub ? 60 : 30, letter: 'wniosek', after: ['zielen'],
    why: `Drzewa powyżej ustawowego obwodu pnia.${road.pub ? ' W pasie drogowym gmina uzgadnia zezwolenie z RDOŚ (30 dni, z wyjaśnieniami 60).' : ''}`, where: c.zabytek ? 'wojewódzki konserwator zabytków' : 'wójt / burmistrz / prezydent miasta',
    attach: ['inwentaryzacja zieleni', 'mapa z zaznaczonymi drzewami'], basis: 'ustawa o ochronie przyrody art. 83, 83a, 83f' });
  if (c.kolej) add({ id: 'kolej', stage: 'uzg', type: 'umowa', title: 'Uzgodnienie z zarządcą kolei', prep: 8, letter: 'wniosek',
    why: 'Obiekt nad torami: warunki techniczne, skrajnia, zamknięcia torów.', where: 'zarządca linii kolejowej (najczęściej PKP PLK)',
    basis: zrid ? 'specustawa drogowa art. 20a (porozumienie co najmniej 30 dni przed wejściem w teren)' : 'niezweryfikowane — ustawy o transporcie kolejowym nie otwarto', term: '' });
  const collide = F.nets.some(k => k.nets.some(n => n.level === 'fund' || n.level === 'wykop'));
  if (F.nets.length && (collide || c.zwarta)) add({ id: 'narada', stage: 'uzg', type: 'wniosek', title: 'Narada koordynacyjna dla przebudowy sieci', need: c.zwarta ? 'tak' : 'moze', prep: 1, law: 14, letter: 'wniosek', after: ['przebudowa-sieci'],
    why: c.zwarta ? 'Nowe trasy sieci w mieście i w pasie drogowym przy zwartej zabudowie uzgadnia się na naradzie.' : 'Poza zwartą zabudową narada jest na wniosek — warto, gdy kilka sieci wchodzi sobie w drogę.',
    where: 'starosta (geodezja powiatowa)', term: 'Narada najpóźniej 14 dni od wniosku', attach: ['plan sytuacyjny na mapie do celów projektowych (papier: 2 egzemplarze)'], basis: 'Prawo geodezyjne art. 28b–28c' });
  if (road.pub && !F.foot && d.work !== 'remont') add({ id: 'kanal', stage: 'uzg', type: 'dokument', title: 'Kanał technologiczny: zaprojektować albo uzyskać zwolnienie', need: 'moze', prep: 2, letter: 'wniosek', where: 'zwolnienie: minister właściwy do spraw informatyzacji',
    why: 'Przy budowie i przebudowie drogi publicznej zarządca układa kanał na kable. Są wyjątki, m.in. dla krótkich odcinków.', basis: 'ustawa o drogach publicznych art. 39 ust. 6 i 6c' });
  if (F.high && d.work !== 'remont') add({ id: 'brd', stage: 'uzg', type: 'opracowanie', title: 'Audyt bezpieczeństwa ruchu drogowego', need: 'moze', prep: 4, after: ['pzt'],
    why: 'Obowiązkowy w sieci TEN-T i na autostradach i ekspresówkach, a także na zamiejskich drogach krajowych i części wojewódzkich z dofinansowaniem UE.', where: 'audytor brd', basis: 'ustawa o drogach publicznych art. 24ga, 24l' });

  // ---- 3. projekt
  if (permit) add({ id: 'pzt', stage: 'proj', type: 'opracowanie', title: 'Projekt zagospodarowania terenu i architektoniczno-budowlany', prep: 12, after: ['mapa', 'geotechnika', 'hydrologia', 'ekspertyza'],
    why: 'Dwie części projektu budowlanego, które zatwierdza urząd (3 egzemplarze albo wersja elektroniczna).', where: 'projektant i sprawdzający z uprawnieniami mostowymi',
    attach: ['informacja BIOZ (bezpieczeństwo na budowie)', 'opinia geotechniczna', 'uzgodnienia i decyzje z poprzedniego etapu'], basis: 'Prawo budowlane art. 20, 33 ust. 2 pkt 1, art. 34 ust. 3' });
  else if (P.key === 'zgl') add({ id: 'pzt', stage: 'proj', type: 'opracowanie', title: 'Opis i szkice do zgłoszenia', prep: 3, after: ['grunty', 'ekspertyza'], where: 'projektant',
    why: 'Zakres, sposób i termin robót oraz rysunki.', basis: 'Prawo budowlane art. 30' });
  if (collide) add({ id: 'przebudowa-sieci', stage: 'proj', type: 'opracowanie', title: 'Projekt przebudowy lub zabezpieczenia sieci', prep: 6, after: F.nets.map(k => 'siec-' + k.kind),
    why: 'Osobny projekt branżowy dla każdej sieci w kolizji, uzgodniony z jej właścicielem.', where: 'projektant branżowy', basis: zrid ? 'specustawa drogowa art. 11f ust. 1 pkt 8 lit. e (decyzja obejmuje przebudowę sieci)' : 'warunki techniczne właściciela sieci' });
  if (permit) add({ id: 'pt', stage: 'proj', type: 'opracowanie', title: 'Projekt techniczny', prep: 10, after: ['zgoda'], late: true,
    why: 'Szczegóły konstrukcji. Nie zatwierdza go urząd, ale musi być gotowy przed rozpoczęciem robót.', where: 'projektant i sprawdzający', basis: 'Prawo budowlane art. 34 ust. 3 pkt 3, art. 42' });
  if (road.pub || (m.obstacle || {}).type === 'droga' || (m.obstacle || {}).type === 'droga_as') add({ id: 'ruch', stage: 'proj', type: 'wniosek', title: 'Projekt organizacji ruchu (na czas robót i docelowy)', prep: 4, wait: 30, letter: 'wniosek', after: ['zgoda'], late: true,
    why: 'Objazd, sygnalizacja, oznakowanie. Dotyczy też drogi pod obiektem.', where: 'organ zarządzający ruchem na tej drodze', attach: [d.road === 'gminna' ? 'opinia Policji niepotrzebna, gdy projekt obejmuje tylko drogi gminne' : d.road === 'powiatowa' ? 'opinia komendanta powiatowego Policji' : F.high ? 'opinia komendanta wojewódzkiego Policji' : 'opinia zarządu drogi', 'co najmniej 2 egzemplarze projektu'],
    term: 'Zawiadomienie co najmniej 7 dni przed wprowadzeniem', basis: 'rozporządzenie o zarządzaniu ruchem § 4–7, 12' });

  // ---- 4. zgoda na budowę
  const office = F.high ? 'wojewoda' : 'starosta (prezydent miasta na prawach powiatu)';
  const before = ['pzt', 'dsu', 'wodne', 'lokalizacja', 'konserwator', 'narada', 'kolej', 'brd', 'rdos', 'natura', 'drzewa', 'geologia', 'kanal', 'opinie', 'przebudowa-sieci'];
  if (zrid) {
    add({ id: 'opinie', stage: 'zgoda', type: 'wniosek', title: 'Opinie do wniosku ZRID', prep: 1, law: 30, letter: 'wniosek', after: ['pzt'],
      why: 'Zarząd województwa, zarząd powiatu i wójt mają 14 dni; pozostałe organy 30 dni. Brak odpowiedzi nie blokuje wniosku.', where: `zarząd województwa, zarząd powiatu, wójt${river || F.flood ? ', Wody Polskie (RZGW)' : ''}`,
      term: '14 i 30 dni', basis: 'specustawa drogowa art. 11b, art. 11d ust. 1 pkt 8 i ust. 2' });
    add({ id: 'zgoda', stage: 'zgoda', type: 'wniosek', title: 'Wniosek o decyzję ZRID', prep: 1, law: 90, letter: 'wniosek', main: true, after: before,
      why: 'Jedna decyzja: zatwierdza projekt, dzieli działki i przenosi ich własność na zarządcę drogi. Plan miejscowy nie musi się zgadzać.', where: office + `; składa zarządca drogi (${road.who})`, term: '90 dni od złożenia',
      attach: ['mapa co najmniej 1:5000 z przebiegiem drogi i uzbrojeniem terenu', 'analiza powiązania drogi z innymi drogami', 'mapy z projektami podziału nieruchomości', 'wykaz nieruchomości do przejęcia i do czasowego ograniczenia', 'określenie zmian w infrastrukturze', '3 egzemplarze projektu zagospodarowania i architektoniczno-budowlanego', 'opinie i wymagane decyzje (środowiskowa, wodnoprawna)', ...(F.high ? ['wynik audytu brd (jeśli wymagany)'] : [])],
      basis: 'specustawa drogowa art. 11a, 11d, 11f, 11i, 12', note: 'Można wnioskować o rygor natychmiastowej wykonalności (art. 17).' });
  } else if (pnb) {
    add({ id: 'zgoda', stage: 'zgoda', type: 'wniosek', title: 'Wniosek o pozwolenie na budowę', prep: 1, law: 65, letter: 'wniosek', main: true, after: before,
      why: 'Urząd zatwierdza projekt i zezwala na budowę.', where: `${office}; także przez portal e-Budownictwo`, term: '65 dni od złożenia; pozwolenie wygasa po 3 latach bez rozpoczęcia budowy',
      attach: ['3 egzemplarze projektu zagospodarowania i architektoniczno-budowlanego (albo wersja elektroniczna)', 'oświadczenie o prawie do dysponowania nieruchomością na cele budowlane', 'decyzja środowiskowa, wodnoprawna i inne wymagane uzgodnienia', 'decyzja o warunkach zabudowy lub lokalizacji (gdy nie ma planu miejscowego)'],
      basis: `Prawo budowlane art. 28, 32–35, 37, art. 82 ust. ${F.high ? '3 pkt 3' : '2'}` });
  } else if (P.key === 'zgl') {
    add({ id: 'zgoda', stage: 'zgoda', type: 'zgłoszenie', title: remont ? 'Zgłoszenie remontu' : 'Zgłoszenie budowy', prep: 1, law: 21, letter: 'wniosek', main: true, after: before,
      why: 'Jeśli urząd nie wniesie sprzeciwu, można zaczynać. Zamiast zgłoszenia można wystąpić o pozwolenie na budowę.', where: `${office}; także przez portal e-Budownictwo`, term: '21 dni na sprzeciw; roboty trzeba zacząć w 3 lata',
      attach: ['rodzaj, zakres, sposób i termin robót', 'oświadczenie o prawie do dysponowania nieruchomością', 'szkice lub rysunki, wymagane uzgodnienia'], basis: 'Prawo budowlane art. 29 ust. 5, art. 30 ust. 5 i 5b' });
  }
  if (c.rozbiorka) add({ id: 'rozbiorka', stage: 'zgoda', type: 'wniosek', title: 'Pozwolenie na rozbiórkę starego obiektu', need: 'tak', prep: 3, law: 0, wait: 30, letter: 'wniosek', after: ['ekspertyza'], late: true,
    why: 'Obiekty poniżej 8 m wysokości, oddalone od granicy działki o co najmniej połowę wysokości, rozbiera się na zgłoszenie. Rozbiórkę można też włączyć do głównego projektu.', where: office,
    basis: 'Prawo budowlane art. 31' });

  // ---- 5. budowa i odbiór
  if (permit) {
    add({ id: 'dziennik', stage: 'bud', type: 'dokument', title: 'Dziennik budowy, kierownik budowy i plan BIOZ', after: ['zgoda'], late: true, prep: 1, why: 'Kierownik budowy przejmuje plac, prowadzi dziennik i sporządza plan bezpieczeństwa.', where: 'inwestor ustanawia kierownika budowy', basis: 'Prawo budowlane art. 21a, 42, 45' });
    add({ id: 'start', stage: 'bud', type: 'zgłoszenie', title: 'Zawiadomienie o rozpoczęciu robót', after: ['zgoda', 'pt'], late: true, prep: 1, letter: 'wniosek', why: 'Trafia do nadzoru budowlanego i do projektanta sprawującego nadzór.', where: `${F.high ? 'wojewódzki' : 'powiatowy'} inspektor nadzoru budowlanego; także e-Budownictwo`,
      attach: ['dane kierownika budowy i inspektora nadzoru', 'oświadczenie projektanta o sporządzeniu projektu technicznego'], basis: 'Prawo budowlane art. 41 ust. 4–4b' });
  }
  if (P.key !== 'brak') add({ id: 'powykonawcza', stage: 'bud', type: 'opracowanie', title: 'Geodezyjna inwentaryzacja powykonawcza', late: true, need: permit ? 'tak' : 'moze', why: 'Pomiar tego, co powstało, także przełożonych sieci (przed zasypaniem).', where: 'uprawniony geodeta', basis: 'Prawo budowlane art. 57 ust. 1 pkt 5' });
  if (permit) add({ id: 'uzytkowanie-obiektu', stage: 'bud', type: 'wniosek', title: 'Pozwolenie na użytkowanie', late: true, letter: 'wniosek', why: 'Drogowe obiekty mostowe (kategoria XXVIII) wymagają pozwolenia, samo zawiadomienie nie wystarczy.', where: `${F.high ? 'wojewódzki' : 'powiatowy'} inspektor nadzoru budowlanego`,
    attach: ['dziennik budowy', 'projekt techniczny ze zmianami', 'oświadczenie kierownika budowy', 'protokoły badań i sprawdzeń (np. próbne obciążenie)', 'geodezyjna inwentaryzacja powykonawcza'], basis: `Prawo budowlane art. 55 ust. 1 pkt 1 lit. h, art. 57${zrid ? '; specustawa drogowa art. 32' : ''}` });

  const ids = new Set(L.map(x => x.id));
  const rank = Object.fromEntries(STAGES.map(([k], i) => [k, i]));
  return L.map(x => ({ ...x, after: x.after.filter(a => ids.has(a) && a !== x.id), status: d.status[x.id] || 0, prepUser: x.id in d.weeks, prep: x.id in d.weeks ? d.weeks[x.id] : x.prep }))
    .sort((a, b) => rank[a.stage] - rank[b.stage]);
}
const worst = nets => (nets.some(n => n.level === 'fund') ? 'kolizja z fundamentem' : nets.some(n => n.level === 'wykop') ? 'kolizja z wykopem' : nets.some(n => n.over) ? 'linia napowietrzna' : 'bez kolizji z fundamentami');

// Harmonogram do uzyskania zgody na budowę: każda pozycja zaczyna się, gdy skończą się te, od których zależy.
// Pozycje „sprawdź, czy potrzebne” wchodzą dopiero, gdy użytkownik tak ustawi (docs.maybe) albo zmieni ich status.
// Zwraca { rows: [{ ...pozycja, s, p, e, crit }] (dni od startu; s–p przygotowanie, p–e czekanie na urząd),
//          total (do zgody na budowę), max (koniec ostatniej pozycji), skipped (ile pominięto), start }
export function schedule(m, list = docList(m)) {
  const all = list.filter(x => !x.late && x.stage !== 'bud');
  const it = all.filter(x => x.need === 'tak' || x.status > 0 || (m.docs && m.docs.maybe));
  const by = Object.fromEntries(it.map(x => [x.id, x])), memo = {};
  const calc = (id, trail = []) => {
    if (memo[id]) return memo[id];
    if (trail.includes(id)) throw new Error('Pętla w kolejności dokumentów: ' + [...trail, id].join(' → '));
    const x = by[id];
    // gotowe pozycje nie zajmują już czasu; złożone — zostało samo czekanie, liczone od dziś
    if (x.status === 3) return (memo[id] = { s: 0, p: 0, e: 0, from: null });
    const wait = x.law || x.wait;
    if (x.status === 2) return (memo[id] = { s: 0, p: 0, e: wait, from: null });
    const prep = Math.round(x.prep * 7);
    let s = 0, from = null;
    x.after.filter(a => by[a]).forEach(a => { const r = calc(a, [...trail, id]); if (r.e > s) { s = r.e; from = a; } });
    return (memo[id] = { s, p: s + prep, e: s + prep + wait, from });
  };
  it.forEach(x => calc(x.id));
  const max = Math.max(0, ...it.map(x => memo[x.id].e)), total = by.zgoda ? memo.zgoda.e : max;
  // ścieżka krytyczna: od pozycji kończącej całość cofamy się po tych, na które trzeba było czekać
  const crit = new Set();
  const end = by.zgoda ? 'zgoda' : (it.find(x => memo[x.id].e === total) || {}).id;
  for (let id = end; id; id = memo[id].from) crit.add(id);
  const t0 = m.docs && m.docs.start ? new Date(m.docs.start + 'T12:00:00') : new Date();
  return { rows: it.map(x => ({ ...x, ...memo[x.id], crit: crit.has(x.id) && memo[x.id].e > memo[x.id].s })), total, max, skipped: all.length - it.length, start: t0 };
}
export const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + Math.round(n)); return r; };

// Podsumowanie: postęp i najbliższe kroki (pozycje, które można robić od razu)
export function docSummary(m, list = docList(m)) {
  const done = new Set(list.filter(x => x.status === 3).map(x => x.id));
  const next = list.filter(x => x.status === 0 && x.stage !== 'bud' && x.after.every(a => done.has(a)));
  const sure = list.filter(x => x.need === 'tak');
  return { n: list.length, sure: sure.length, done: done.size, wip: list.filter(x => x.status === 1 || x.status === 2).length,
    pct: list.length ? Math.round(done.size / list.length * 100) : 0, next: [...next.filter(x => x.need === 'tak'), ...next.filter(x => x.need !== 'tak')] };
}
