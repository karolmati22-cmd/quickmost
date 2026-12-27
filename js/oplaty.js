// oplaty.js — opłaty urzędowe za wnioski i zgłoszenia z listy dokumentów (js/dokumenty.js).
// Kwoty przeczytane 27.12.2026 u źródła: wykaz do ustawy o opłacie skarbowej, Prawo wodne art. 398 z obwieszczeniami
// w Monitorze Polskim, tabele 11 i 16 do Prawa geodezyjnego, ustawa o ochronie przyrody art. 84–86.
// Nie ma tu cen projektanta, geodety i ekspertyz — to wycena w zakładce „Projekt”.
import { docList, docFacts, procedure, schedule, addDays } from './dokumenty.js';

// Stawki wodnoprawne zmieniają się co roku; obwieszczenie na kolejny rok wychodzi do 31 października.
export const WATER = { 2026: { zgloszenie: 132.33, pozwolenie: 330.07, src: 'M.P. 2025 poz. 717' }, 2027: { zgloszenie: 137.09, pozwolenie: 341.95, src: 'M.P. 2026 poz. 430' } };
const STAMP = 'ustawa o opłacie skarbowej, załącznik';
export const zl = v => `${v.toLocaleString('pl-PL', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })} zł`;
export const range = (lo, hi) => (lo === hi ? zl(lo) : `${zl(lo).replace(' zł', '')}–${zl(hi)}`);

// Zwraca { id: { lo, hi, tag, text, basis } }. lo i hi = null: opłata jest, ale kwoty nie da się policzyć z danych projektu.
export function docFees(m, list = docList(m)) {
  const F = docFacts(m), P = procedure(m, F), S = schedule(m, list), ids = new Set(list.map(x => x.id)), out = {};
  const pub = F.road.pub, half = F.d.work !== 'nowy';
  const put = (id, lo, hi, text, basis, tag) => { if (ids.has(id)) out[id] = { lo, hi, text, basis, tag: tag || (lo == null ? '' : hi === 0 ? 'bez opłaty' : range(lo, hi)) }; };
  // opłata skarbowa: samorząd i jednostki budżetowe są zwolnione, a drogę publiczną buduje zwykle właśnie jej zarządca
  const stamp = (id, v, text, where) => (pub
    ? put(id, 0, 0, `Gmina, powiat, województwo i jednostki budżetowe są zwolnione z opłaty skarbowej. Inny inwestor płaci ${zl(v)}${text ? `: ${text}` : ''}.`, `ustawa o opłacie skarbowej art. 7 pkt 2 i 3; ${STAMP} ${where}`)
    : put(id, v, v, `Opłata skarbowa${text ? `: ${text}` : ''}.`, `${STAMP} ${where}`));
  const none = id => put(id, 0, 0, 'W wykazie opłaty skarbowej nie ma pozycji dla tego zgłoszenia.', STAMP);

  const plots = Math.max(1, ((m.site && m.site.parcels) || []).length);
  put('grunty', 140, 150 * plots, `Wypis z wyrysem kosztuje 140 zł (plik) albo 150 zł (papier) za jednostkę rejestrową, czyli działki jednego właściciela.${plots > 1 ? ` W osi obiektu jest ${plots} działek, więc górna kwota zakłada ${plots} właścicieli.` : ''}`, 'Prawo geodezyjne art. 40b, załącznik tabela 11');
  stamp('dsu', 205, '', 'cz. I ust. 45');
  none('rdos');

  // pozwolenie i zgłoszenie wodnoprawne: osobna opłata dla Wód Polskich, zwolnienia ze skarbowej tu nie działają
  const wod = list.find(x => x.id === 'wodne');
  if (wod) {
    const row = S.rows.find(r => r.id === 'wodne'), asked = (row ? addDays(S.start, row.p) : S.start).getFullYear();
    const years = Object.keys(WATER).map(Number), y = Math.min(Math.max(asked, years[0]), years[years.length - 1]);
    const notif = wod.type === 'zgłoszenie', rate = WATER[y][notif ? 'zgloszenie' : 'pozwolenie'], kinds = notif ? 1 : (F.river && F.flood ? 2 : 1);
    put('wodne', rate, rate * kinds, `Opłata dla Wód Polskich według stawki na ${y} rok${asked > y ? ' (na późniejsze lata jeszcze jej nie ogłoszono)' : ''}. Płaci ją też zarządca drogi.${notif ? '' : ' Gdy jedna decyzja obejmuje kilka rodzajów pozwoleń, stawkę mnoży się przez ich liczbę.'}`,
      `Prawo wodne art. 398; ${WATER[y].src}`);
  }
  if (P.key === 'zrid') ['uzytkowanie', 'kolej'].forEach(id => put(id, 0, 0, 'Przy ZRID zarządca drogi zajmuje ten teren na czas inwestycji nieodpłatnie. Odpowiada za szkody.', 'specustawa drogowa art. 20a ust. 1, 4 i 5'));
  else put('uzytkowanie', null, null, 'Opłata roczna z umowy. Powyżej 5000 zł rocznie umowę sporządza się u notariusza.', 'Prawo wodne art. 261 ust. 1 i 3', 'opłata roczna');

  const lok = list.find(x => x.id === 'lokalizacja');
  if (lok && lok.type === 'dokument') (pub ? stamp('lokalizacja', 250, 'najwyżej 50 zł za wypis i 200 zł za wyrys', 'cz. I ust. 51') : put('lokalizacja', 50, 250, 'Wypis 30 zł do 5 stron albo 50 zł powyżej, wyrys 20 zł za każdą stronę A4, najwyżej 200 zł.', `${STAMP} cz. I ust. 51`));
  else if (lok) (pub ? stamp('lokalizacja', 598, '', 'cz. I ust. 8') : put('lokalizacja', 0, 598, 'Właściciel i użytkownik wieczysty terenu nie płacą, inny wnioskodawca płaci 598 zł.', `${STAMP} cz. I ust. 8`));
  stamp('konserwator', 82, 'pozwolenie niewymienione osobno w wykazie', 'cz. III ust. 44 pkt 2');
  if (ids.has('drzewa')) {
    const free = pub && F.d.work === 'przebudowa';
    put('drzewa', free ? 0 : null, free ? 0 : null, free ? 'Za drzewa usuwane w związku z przebudową drogi publicznej opłat się nie nalicza. Samo zezwolenie jest zwolnione z opłaty skarbowej.'
      : 'Samo zezwolenie jest zwolnione z opłaty skarbowej. Opłatę za drzewa urząd liczy w zezwoleniu: obwód pnia w cm razy stawka (najwyżej 500 zł za cm). Przy nasadzeniach zastępczych odracza ją na 3 lata, a jeśli nowe drzewa przeżyją, umarza.',
      'ustawa o ochronie przyrody art. 84, 85, 86 ust. 1 pkt 6', free ? '' : 'zależy od drzew');
  }
  const hit = Math.max(1, F.nets.filter(k => k.nets.some(n => n.level === 'fund' || n.level === 'wykop')).length);
  put('narada', 150 + 105 * (hit - 1), 150 + 105 * (hit - 1), `150 zł za pierwszy rodzaj sieci i 105 zł za każdy następny (tu: ${hit}). Płaci ją też zarządca drogi.`, 'Prawo geodezyjne art. 40b ust. 1 pkt 6, załącznik tabela 16 lp. 6');

  if (P.key === 'zrid') put('zgoda', 0, 0, 'Wniosek składa zarządca drogi. Gmina, powiat, województwo i jednostki budżetowe są zwolnione z opłaty skarbowej.', 'ustawa o opłacie skarbowej art. 7 pkt 2 i 3');
  else if (P.key === 'pnb') stamp('zgoda', half ? 124.5 : 202, `${half ? '77,50 zł za pozwolenie (połowa stawki przy przebudowie i remoncie)' : '155 zł za pozwolenie na budowlę'} i 47 zł za zatwierdzenie projektu. Droga w tym samym wniosku liczy się osobno: ${half ? '52,50 zł do 1 km, dłuższa 1071,50 zł' : '105 zł do 1 km, dłuższa 2143 zł'}`, 'cz. III ust. 9 i cz. I ust. 10');
  else if (F.d.work === 'remont') none('zgoda');
  else if (P.key === 'zgl' && F.isCulvert && F.area > 0.85 && F.area <= 3 && F.Lp <= 20) stamp('zgoda', 155, 'zgłoszenie przepustu', `cz. I ust. ${half ? '9ca' : '9ba'} pkt 7`);
  stamp('rozbiorka', 36, '', 'cz. III ust. 11');
  none('start');
  stamp('uzytkowanie-obiektu', 38.75, '25% stawki za pozwolenie na budowę', 'cz. III ust. 10');
  return out;
}

// Ile jeszcze do zapłacenia: pozycje potrzebne na pewno (albo już zaczęte), które nie są złożone ani gotowe.
export function feeTotal(m, list = docList(m), fees = docFees(m, list)) {
  const todo = list.filter(x => x.status < 2 && (x.need === 'tak' || x.status > 0)), known = todo.map(x => fees[x.id]).filter(f => f && f.lo != null);
  const cents = v => Math.round(v * 100) / 100;
  return { lo: cents(known.reduce((a, f) => a + f.lo, 0)), hi: cents(known.reduce((a, f) => a + f.hi, 0)), open: todo.filter(x => fees[x.id] && fees[x.id].lo == null).map(x => x.title),
    proxy: docFacts(m).road.pub ? 'Założenie: wnioski składa zarządca drogi, zwolniony z opłaty skarbowej.' : 'Za każde złożone pełnomocnictwo dochodzi 17 zł (nie dotyczy małżonka, rodziców, dzieci i rodzeństwa).' };
}
