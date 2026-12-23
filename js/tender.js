// tender.js — odczyt parametrów mostu z tekstu dokumentów przetargu (OPZ, SWZ, PFU, ogłoszenie).
// Bez sztucznej inteligencji: szukamy typowych sformułowań (wyrażenia regularne). Każde znalezisko ma cytat z dokumentu,
// żeby można było sprawdzić, skąd się wzięło — i odznaczyć, jeśli jest złe.

const NUM = '(\\d+(?:[.,]\\d+)?)';
const num = s => Number(String(s).replace(/\s/g, '').replace(',', '.'));
const W = '[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż-]+';          // wyraz z wielkiej litery (nazwa własna)

// Ujednolicenie tekstu: twarde spacje, przenoszenie wyrazów, wielokrotne spacje
export function cleanText(t) {
  return String(t || '')
    .replace(/\u00a0|\u2009|\u202f/g, ' ')
    .replace(/(\p{L})-\s*\n\s*(\p{Ll})/gu, '$1$2')     // przę-\nsło -> przęsło
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

// Cytat wokół znaleziska (do pokazania użytkownikowi)
function quote(text, idx, len) {
  const a = Math.max(0, idx - 50), b = Math.min(text.length, idx + len + 50);
  return (a > 0 ? '…' : '') + text.slice(a, b).replace(/\n/g, ' ') + (b < text.length ? '…' : '');
}
// W JavaScripcie \w to tylko litery łacińskie bez polskich znaków („długość” by nie pasowała).
// Zamieniamy \w na \p{L} (dowolna litera Unicode) i włączamy tryb Unicode (flaga u).
export function uni(re) {
  if (re.flags.includes('u') && !re.source.includes('\\w')) return re;
  const flags = re.flags.includes('u') ? re.flags : re.flags + 'u';
  return new RegExp(re.source.replace(/\\w/g, '\\p{L}'), flags);
}
function find(text, re) {
  const m = uni(re).exec(text);
  return m ? { m, q: quote(text, m.index, m[0].length) } : null;
}
function findAll(text, re) {
  const out = [];
  re = uni(re);
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m;
  while ((m = g.exec(text)) && out.length < 50) { out.push({ m, q: quote(text, m.index, m[0].length) }); if (!m[0].length) g.lastIndex++; }
  return out;
}

// „na rzece Wiśle / Odrze / Brdzie / Pilicy / Bugu” -> „Wisła / Odra / Brda / Pilica / Bug” (najczęstsze końcówki;
// wyszukiwanie rzeki w OpenStreetMap i tak porównuje tylko początek nazwy)
const LOC_RULES = [[/dzie$/u, 'da'], [/rze$/u, 'ra'], [/cie$/u, 'ta'], [/śle$/u, 'sła'], [/dze$/u, 'ga'], [/le$/u, 'ła'], [/([iy])cy$/u, '$1ca'],
  [/([bmnpswz])ie$/u, '$1a'], [/iej$/u, 'a'], [/ej$/u, 'a'], [/ce$/u, 'ka'], [/([^aeiouyąęó])u$/u, '$1']];
export function locativeToNom(w) {
  for (const [re, to] of LOC_RULES) if (re.test(w)) return w.replace(re, to);
  return w;
}

const COUNT_WORDS ={ jedno: 1, dwu: 2, trzy: 3, cztero: 4, pięcio: 5, sześcio: 6, siedmio: 7, ośmio: 8 };
const LANE_WORDS = { jeden: 1, jednym: 1, dwa: 2, dwoma: 2, trzy: 3, cztery: 4 };

// Zakres opracowań (do wyceny projektu): klucz, etykieta, wzorzec
export const SCOPE = [
  { key: 'koncepcja', label: 'koncepcja', re: /koncepcj[aię]|projekt\w* koncepcyjn/i },
  { key: 'pb', label: 'projekt budowlany', re: /projekt\w* budowlan|PZT|projekt zagospodarowania|projekt architektoniczno-budowlan/i },
  { key: 'pw', label: 'projekt wykonawczy', re: /projekt\w* wykonawcz/i },
  { key: 'stwiorb', label: 'STWiORB', re: /STWi?OR|specyfikacj\w+ techniczn\w+ wykonania/i },
  { key: 'przedmiar', label: 'przedmiar robót', re: /przedmiar/i },
  { key: 'kosztorys', label: 'kosztorys inwestorski', re: /kosztorys\w* inwestorsk/i },
  { key: 'mapa', label: 'mapa do celów projektowych', re: /map\w* do cel[óo]w projektowych|map\w* do cel[óo]w prawnych/i },
  { key: 'geologia', label: 'badania geotechniczne / dokumentacja geologiczna', re: /geotechni|geologiczno|badani\w+ podłoża|odwiert/i },
  { key: 'srodowisko', label: 'decyzja środowiskowa / KIP', re: /uwarunkowani\w+ środowiskow|karta informacyjn\w+ przedsięwzięci|\bKIP\b|raport\w* o oddziaływaniu/i },
  { key: 'wodnoprawny', label: 'operat / pozwolenie wodnoprawne', re: /wodnoprawn/i },
  { key: 'zielen', label: 'inwentaryzacja zieleni', re: /inwentaryzacj\w+ (?:i waloryzacj\w+ )?(?:zieleni|drzew|drzewostanu)|wycink/i },
  { key: 'inwentaryzacja', label: 'inwentaryzacja obiektu', re: /inwentaryzacj\w+ (?:istniejąc\w+ )?(?:obiekt|most|kładk)|ekspertyz/i },
  { key: 'nadzor', label: 'nadzór autorski', re: /nadz[oó]r\w* autorsk/i },
  { key: 'rozbiorka', label: 'projekt rozbiórki', re: /rozbi[oó]rk/i },
  { key: 'ruch', label: 'projekt organizacji ruchu', re: /organizacj\w+ ruchu/i },
  { key: 'zrid', label: 'ZRID / pozwolenie na budowę', re: /\bZRID\b|zezwoleni\w+ na realizacj|pozwoleni\w+ na budow/i },
];

// Główna funkcja: tekst -> lista znalezisk { key, label, value, show, q } + zakres + lokalizacja
export function parseTender(raw) {
  const text = cleanText(raw);
  const low = text.toLowerCase();
  const out = [];
  const add = (key, label, value, show, q) => out.push({ key, label, value, show: show ?? String(value), q });

  // --- tytuł zamówienia: w ogłoszeniu (BZP, e-Zamówienia) jest pole „Nazwa zamówienia: …”
  const nz = find(text, /Nazwa zamówienia(?: albo umowy ramowej)?\s*:\s*([^\n]{8,300})/i);
  // inaczej pierwsze sensowne zdanie o moście / kładce; nazwa bywa złamana na dwie linie (PDF) — szukamy w tekście bez podziału na linie
  const flat = text.replace(/\n/g, ' ');
  const ti = nz ? { m: [nz.m[1]], q: nz.q } : find(flat,/(?:Opracowanie|Wykonanie|Zaprojektowanie|Przebudowa|Budowa|Rozbudowa|Remont)[^.;]{0,220}?(?:most|kładk|wiadukt|obiekt\w* mostow)(?:[^”"]{0,160}[”"]|[^.;]{0,160})/i);
  if (ti) {
    // z „Opracowanie dokumentacji … pn. „Przebudowa mostu …”” bierzemy samą nazwę zadania w cudzysłowie, jeśli jest
    const inner = /[„"]([^”"]{10,200})(?:[”"]|$)/.exec(ti.m[0]);
    add('title', 'Nazwa zamówienia', (inner ? inner[1] : ti.m[0]).trim().replace(/[.;,]+$/, '').slice(0, 200), null, ti.q);
  }

  // --- rodzaj obiektu
  const cnt = re => (low.match(re) || []).length;
  const nKl = cnt(/kładk/g), nWi = cnt(/wiadukt/g), nMo = cnt(/\bmost(?!ow)/g);
  const kind = nKl > Math.max(nWi, nMo) / 2 && nKl > 0 ? 'kladka' : nWi > nMo ? 'wiadukt' : nMo ? 'most' : null;
  if (kind) add('kind', 'Rodzaj obiektu', kind, { kladka: 'kładka pieszo-rowerowa', wiadukt: 'wiadukt', most: 'most drogowy' }[kind],
    `w tekście: „most” ×${nMo}, „wiadukt” ×${nWi}, „kładka” ×${nKl}`);

  // --- konstrukcja (typ w QuickMost)
  const types = [
    ['kladka', /kładk\w* (?:stalow|pieszo|dla pieszych)/i],
    ['zespolony', /zespolon|stalowo-betonow/i],
    ['skrzynkowy', /(?:dźwigar\w*|ustr[óo]j\w*|przekr[óo]j\w*) skrzynkow|skrzynk\w* sprężon|metod\w+ (?:nawisow|nasuwani)/i],
    ['ramowy', /zintegrowan|ram\w* żelbetow|konstrukcj\w+ ramow|ustr[óo]j\w* ramow/i],
    ['sprezony', /strunobeton|sprężon|belk\w+ prefabrykowan|prefabrykowan\w+ belk|\bT-?27\b|\bKujan/i],
    ['plytowy', /płyt\w* żelbetow\w* (?:pełn|monolityczn)|płytow\w+ żelbet|żelbetow\w+ płytow/i],
    ['zelbet', /żelbetow/i],
  ];
  for (const [t, re] of types) {
    if (t === 'kladka' && kind !== 'kladka') continue;
    const f = find(text, re);
    if (f) { add('type', 'Konstrukcja', t, null, f.q); break; }
  }

  // --- przeszkoda: rzeka / droga
  // nazwa: jedno słowo albo dwa w tej samej linii, drugie z wielkiej litery („Wielka Struga”), nie „TRYB”/„Zamawiający” z nagłówka
  const riv = find(text, new RegExp(`(?:przez|nad)\\s+(?:rzek[ąęa]|potok(?:iem)?|ciek(?:iem)?|kana[łl](?:em)?|rz\\.)\\s+(${W}(?: \\p{Lu}\\p{Ll}+(?=[\\s.,;]))?)`, 'u'));
  // w nazwach zadań częściej „most na rzece Wiśle”, „na potoku Bystrym” (miejscownik)
  const rivNa = !riv && find(text, new RegExp(`na\\s+(?:rzece|potoku|cieku|kanale|rz\\.)\\s+(${W}(?: \\p{Lu}\\p{Ll}+(?=[\\s.,;]))?)`, 'u'));
  if (riv) {
    // odmiana -> mianownik dla nazw żeńskich: „Chrząstową”, „Brdę” -> „Chrząstowa”, „Brda”
    const name = riv.m[1].trim().split(' ').map(w => w.replace(/[ąę]$/u, 'a')).join(' ');
    add('river', 'Przeszkoda: rzeka', name, `rzeka ${name}`, riv.q);
  } else if (rivNa) {
    const name = rivNa.m[1].trim().split(' ').map(locativeToNom).join(' ');
    add('river', 'Przeszkoda: rzeka', name, `rzeka ${name}`, rivNa.q);
  }
  else {
    const rd = find(text, /(?:nad|przez)\s+drog\w+\s+(?:ekspresow\w+|krajow\w+|wojewódzk\w+|powiatow\w+|gminn\w+|nr\s*\d+|[A-Z]{1,2}\d+)/i);
    if (rd) add('overroad', 'Przeszkoda: droga', /ekspres|autostrad|\bS\d/i.test(rd.m[0]) ? 'droga_as' : 'droga', rd.m[0], rd.q);
  }

  // --- przęsła: jawna lista rozpiętości „15,0 + 20,0 + 15,0 m” albo „3 x 12 m”
  let spans = null;
  const list = find(text, /(\d+(?:[.,]\d+)?(?:\s*\+\s*\d+(?:[.,]\d+)?){1,9})\s*m\b/);
  if (list && /przęs|rozpięto|schemat|układ/i.test(list.q)) spans = list.m[1].split('+').map(num);
  if (!spans) {
    const mult = find(text, new RegExp(`(\\d{1,2})\\s*[x×]\\s*${NUM}\\s*m\\b`));
    if (mult && /przęs|rozpięto/i.test(mult.q)) spans = Array(Number(mult.m[1])).fill(num(mult.m[2]));
    if (spans) add('spans', 'Przęsła [m]', spans, spans.join(' + ') + ' m', mult.q);
  } else add('spans', 'Przęsła [m]', spans, spans.join(' + ') + ' m', list.q);
  // liczba przęseł słownie / cyfrą
  if (!spans) {
    const nw = find(text, /(jedno|dwu|trzy|cztero|pięcio|sześcio|siedmio|ośmio)przęsłow/i);
    const nd = find(text, /(\d{1,2})\s*-?\s*przęsłow/i);
    const n = nw ? COUNT_WORDS[nw.m[1].toLowerCase()] : nd ? Number(nd.m[1]) : null;
    if (n) add('nspans', 'Liczba przęseł', n, String(n), (nw || nd).q);
    const rs = find(text, new RegExp(`rozpiętoś\\w*\\s+(?:teoretyczn\\w+\\s+)?(?:przęs\\w+\\s+)?(?:wynosi\\s+|ok\\.\\s+|około\\s+|:\\s*|=\\s*|do\\s+)?${NUM}\\s*m\\b`, 'i'));
    if (rs) add('span', 'Rozpiętość przęsła [m]', num(rs.m[1]), `${rs.m[1]} m`, rs.q);
  }

  // --- długość całkowita
  const len = find(text, new RegExp(`długoś\\w*\\s+(?:całkowit\\w+\\s+)?(?:mostu|obiektu|kładki|wiaduktu|ustroju nośnego|pomostu)?\\s*(?:wynosi\\s+|ok\\.\\s+|około\\s+|do\\s+|:\\s*|=\\s*|ca\\s+)?${NUM}\\s*m\\b`, 'i'))
    || find(text, new RegExp(`\\bL\\s*=\\s*${NUM}\\s*m\\b`));
  if (len) add('length', 'Długość obiektu [m]', num(len.m[1]), `${len.m[1]} m`, len.q);

  // --- szerokości
  const cw = find(text, new RegExp(`szerokoś\\w*\\s+jezdni\\w*\\s*(?:wynosi\\s+|min\\.\\s+|minimum\\s+|:\\s*|=\\s*|ok\\.\\s+)?${NUM}\\s*m\\b`, 'i'));
  if (cw) add('carriageway', 'Szerokość jezdni [m]', num(cw.m[1]), `${cw.m[1]} m`, cw.q);
  const lanesX = find(text, new RegExp(`(\\d)\\s*[x×]\\s*${NUM}\\s*m\\b`));
  if (lanesX && /pas|jezdni/i.test(lanesX.q) && !(spans && /przęs/i.test(lanesX.q)))
    add('lanes', 'Pasy ruchu', { n: Number(lanesX.m[1]), w: num(lanesX.m[2]) }, `${lanesX.m[1]} × ${lanesX.m[2]} m`, lanesX.q);
  else {
    const lw = find(text, /(\d|jeden|jednym|dwa|dwoma|trzy|cztery)\s+(?:pas(?:y|ami|em|ów)?)\s+ruchu/i);
    if (lw) { const n = LANE_WORDS[lw.m[1].toLowerCase()] || Number(lw.m[1]); add('lanes', 'Pasy ruchu', { n, w: null }, `${n}`, lw.q); }
  }
  const sw = find(text, new RegExp(`szerokoś\\w*\\s+(?:użytkow\\w+\\s+)?(?:chodnik\\w*|ciągu pieszo-rowerow\\w*|ścieżki|kładki)\\s*(?:wynosi\\s+|min\\.\\s+|minimum\\s+|:\\s*|=\\s*|ok\\.\\s+)?${NUM}\\s*m\\b`, 'i'));
  if (sw) add('walk', 'Szerokość chodnika / ciągu pieszego [m]', num(sw.m[1]), `${sw.m[1]} m`, sw.q);
  const both = find(text, /chodnik\w*\s+(?:obustronn|po obu stronach)|obustronn\w+\s+chodnik/i);
  const one = find(text, /chodnik\w*\s+jednostronn|jednostronn\w+\s+chodnik/i);
  if (both) add('walkSides', 'Chodniki', 2, 'po obu stronach', both.q);
  else if (one) add('walkSides', 'Chodniki', 1, 'z jednej strony', one.q);
  const tw = find(text, new RegExp(`szerokoś\\w*\\s+(?:całkowit\\w+|obiektu|mostu|pomostu)\\s*(?:wynosi\\s+|:\\s*|=\\s*|ok\\.\\s+)?${NUM}\\s*m\\b`, 'i'));
  if (tw) add('totalWidth', 'Szerokość całkowita [m] (informacyjnie)', num(tw.m[1]), `${tw.m[1]} m`, tw.q);

  // --- skos, skrajnia / prześwit
  const sk = find(text, /(?:kąt\w*\s+skosu|skos\w*)\s*(?:wynosi\s+|:\s*|=\s*|ok\.\s+)?(\d{1,2}(?:[.,]\d+)?)\s*(?:°|stopni|deg)/i);
  if (sk) add('skew', 'Kąt skosu [°]', num(sk.m[1]), `${sk.m[1]}°`, sk.q);
  const cl = find(text, new RegExp(`(?:skrajni\\w*\\s+(?:pionow\\w+\\s+)?|prześwit\\w*\\s+(?:pionow\\w+\\s+)?|światł\\w*\\s+pionow\\w*\\s+)(?:[^\\n]{0,40}?)${NUM}\\s*m\\b`, 'i'));
  if (cl && num(cl.m[1]) < 10) add('clearance', 'Wymagany prześwit / skrajnia [m]', num(cl.m[1]), `${cl.m[1]} m`, cl.q);

  // --- klasa drogi, obciążenie (informacyjnie)
  const rc = find(text, /[Kk]las\w*\s+(?:techniczn\w*\s+)?(?:drogi\s+)?(GP|G|Z|L|D|S|A)\b/);
  if (rc) add('roadClass', 'Klasa drogi', rc.m[1], rc.m[1], rc.q);
  const ld = find(text, /klas\w*\s+obciążeni\w*\s+(?:mostu\s+)?(?:[„"]?)([A-E]|I{1,3}|LM\s?1)/i) || find(text, /\bLM\s?1\b|model\w* obciążeni\w* 1/i);
  if (ld) add('load', 'Obciążenie', ld.m[1] || ld.m[0], ld.m[1] ? `klasa ${ld.m[1]}` : ld.m[0], ld.q);

  // --- lokalizacja: działki, obręb, gmina, miejscowość, kilometraż
  const obr = find(text, new RegExp(`obręb\\w*\\s+(?:ewidencyjn\\w+\\s+)?(?:nr\\s+\\d+\\s+)?(${W}(?:[ -]${W})?)`, 'u'));
  const gm = find(text, new RegExp(`(?:gmin[ayie]|gm\\.)\\s+(${W}(?:[ -]${W})?)`, 'u'));
  const msc = find(text, new RegExp(`(?:w\\s+miejscowości|miejscowoś\\w+:?)\\s+(${W}(?:[ -]${W})?)`, 'u'));
  const parcels = [];
  // „działka/działkach nr 12/3, 14” albo „dz. nr 12/3”; nie „Dz.U. 2019” (Dziennik Ustaw) i nie numery z zerem na początku
  findAll(text, /(?:działk\w*|dz\.(?!\s*U\b))\s*(?:ewid\w*\.?\s*)?(?:nr\.?\s*|o\s+nr\.?\s*|numer\w*\s*)((?:\d+(?:\/\d+)?)(?:\s*(?:,|i|oraz)\s*\d+(?:\/\d+)?)*)|działk\w*\s+((?:\d+\/\d+)(?:\s*(?:,|i|oraz)\s*\d+(?:\/\d+)?)*)/gi)
    .forEach(f => (f.m[1] || f.m[2]).split(/\s*(?:,|i|oraz)\s*/)
      .forEach(nr => { if (nr && !/^0/.test(nr) && !parcels.includes(nr) && parcels.length < 30) parcels.push(nr); }));
  if (parcels.length) add('parcels', 'Działki', parcels, parcels.join(', '), find(text, /dz(?:iałk\w*|\.)\s*(?:ewid\w*\.?\s*)?(?:nr|o nr)?/i).q);
  if (obr) add('obreb', 'Obręb', obr.m[1], obr.m[1], obr.q);
  if (gm) add('gmina', 'Gmina', gm.m[1], gm.m[1], gm.q);
  if (msc) add('place', 'Miejscowość', msc.m[1], msc.m[1], msc.q);
  const km = find(text, /\bkm\s*(\d+\s*\+\s*\d{3})/);
  if (km) add('km', 'Kilometraż', km.m[1].replace(/\s/g, ''), km.m[1], km.q);
  // numer drogi, w ciągu której jest obiekt: „drogi powiatowej nr 2546G”, „DW 240”, „DK10”
  const rdn = find(text, /drog\w*\s+(krajow|wojewódzk|powiatow|gminn)\w*\s+nr\.?\s*(\d{1,6}\s?[A-Z]?)\b/i)
    || find(text, /\b(D[KW])\s?(\d{1,3})\b/);
  if (rdn) {
    const ref = rdn.m[2].replace(/\s/g, '').toUpperCase();
    const cls = { krajow: 'krajowa', 'wojewódzk': 'wojewódzka', powiatow: 'powiatowa', gminn: 'gminna', DK: 'krajowa', DW: 'wojewódzka' }[rdn.m[1].toLowerCase()] || rdn.m[1];
    add('road', 'Droga', ref, `droga ${cls} nr ${ref}`, rdn.q);
  }

  // kładka pieszo-rowerowa bez podanej szerokości: przyjmujemy typowe 3,0 m (pole oznaczone jako założenie)
  if (kind === 'kladka' && !sw && /pieszo[\s–-]*rowerow|dla pieszych i rowerów|rowerów/i.test(text))
    add('walk', 'Szerokość chodnika / ciągu pieszego [m]', 3.0, '3,0 m — założenie (nie podano w dokumentach)',
      'dokument mówi o kładce pieszo-rowerowej, ale nie podaje szerokości — przyjęto typowe 3,0 m (odznacz albo popraw w formularzu)');

  // --- wartość i termin (informacyjnie)
  const val = find(text, /(?:wartoś\w+\s+(?:szacunkow\w+|zamówienia)|przeznaczy\w*[^\n]{0,80}?kwot\w*|kwot\w*[^\n]{0,40}?przeznaczy\w*)[^0-9\n]{0,60}(\d[\d .]*(?:,\d{2})?)\s*zł/i);
  if (val) add('value', 'Kwota / wartość zamówienia [zł]', num(val.m[1].replace(/[ .](?=\d{3})/g, '')), `${val.m[1]} zł`, val.q);
  const dl = find(text, /(?:termin\w*|okres\w*)\s+(?:wykonania|realizacji)[^.\n]{3,120}/i);
  if (dl) add('deadline', 'Termin realizacji', dl.m[0].replace(/^(?:termin\w*|okres\w*)\s+(?:wykonania|realizacji)(?:\s+zamówienia)?(?:\s+albo umowy ramowej)?\s*[:-]?\s*/i, '').slice(0, 140) || dl.m[0], null, dl.q);

  // --- dane z ogłoszenia o zamówieniu (informacyjnie — pokazujemy obok parametrów mostu)
  const buyer = find(text, /(?:Nazwa zamawiającego|Zamawiający)\s*:\s*([^\n]{3,160})/i);
  if (buyer) add('buyer', 'Zamawiający', buyer.m[1].trim().replace(/[.;,]+$/, ''), null, buyer.q);
  const notice = find(text, /\b(20\d\d\/BZP\s*\d{6,9}(?:\/\d{2})?)/) || find(text, /Numer ogłoszenia\s*:\s*([^\n]{5,60})/i);
  if (notice) add('notice', 'Numer ogłoszenia', notice.m[1].trim(), null, notice.q);
  const ocds = find(text, /\b(ocds-[a-z0-9]+-[a-f0-9-]{10,})/i);
  if (ocds) add('ocds', 'Identyfikator postępowania', ocds.m[1], null, ocds.q);
  const offers = find(text, /termin\w*\s+składania\s+ofert\w*\s*(?:upływa\s*)?(?:dnia\s*)?(?:do\s*(?:dnia\s*)?)?:?\s*(\d{1,4}[-.]\d{2}[-.]\d{2,4}(?:\s*r\.?)?(?:[,\s]*(?:o\s+)?(?:godz(?:\.|ina|inie)?\s*)?\d{1,2}[:.]\d{2})?)/i);
  if (offers) add('offers', 'Termin składania ofert', offers.m[1].trim(), null, offers.q);
  const wad = find(text, /wadium[^\n]{0,100}?(\d[\d .]*(?:,\d{2})?)\s*(?:zł|PLN)/i);
  if (wad) add('wadium', 'Wadium [zł]', num(wad.m[1].replace(/[ .](?=\d{3})/g, '')), `${wad.m[1].trim()} zł`, wad.q);
  const cpv = [];
  findAll(text, /\b(\d{8}-\d)\b\s*[-–:]?\s*([^\n;]{0,90})/g).forEach(f => {
    if (cpv.length < 6 && !cpv.some(c => c.code === f.m[1])) cpv.push({ code: f.m[1], name: f.m[2].trim().replace(/[.,]+$/, '') });
  });
  if (cpv.length) add('cpv', 'Kody CPV', cpv, cpv.map(c => c.code + (c.name ? ' ' + c.name : '')).join('; '), `CPV ${cpv.map(c => c.code).join(', ')}`);
  // rodzaj zamówienia: sama dokumentacja, same roboty czy „zaprojektuj i wybuduj”
  const db = find(text, /zaprojektuj i wybuduj|zaprojektowani\w* i (?:wykonani|budow|przebudow|rozbudow)|wykonani\w* dokumentacji projektowej (?:oraz|i) (?:robót|wykonani)/i);
  const kindOf = db ? 'zaprojektuj i wybuduj'
    : cpv.length && cpv.every(c => /^45/.test(c.code)) ? 'roboty budowlane'
      : cpv.some(c => /^71/.test(c.code)) || /dokumentacj\w+ projektow|opracowani\w+ dokumentacj/i.test(text) ? 'dokumentacja projektowa' : null;
  if (kindOf) add('contract', 'Rodzaj zamówienia', kindOf, null, db ? db.q : cpv.length ? `CPV ${cpv.map(c => c.code).join(', ')}` : 'w tekście: dokumentacja projektowa');

  // --- zakres opracowań
  const scope = SCOPE.filter(s => uni(s.re).test(text)).map(s => s.key);
  const przebudowa = /przebudow|rozbudow|remont/i.test(text);
  return { items: out, scope, przebudowa, chars: text.length };
}

// Zastosowanie wybranych znalezisk do modelu (zwraca nowy model; nie zmienia oryginału).
// fitSpans(spans, L, maxSpan) i TYPES przekazujemy z zewnątrz (żeby ten plik nie zależał od reszty aplikacji).
export function applyTender(model, res, chosen, { fitSpans, TYPES, files = [] } = {}) {
  const m = JSON.parse(JSON.stringify(model));
  const get = k => { const it = res.items.find(i => i.key === k && chosen.has(k)); return it ? it.value : undefined; };
  const kind = get('kind');
  let type = get('type') || (kind === 'kladka' ? 'kladka' : undefined);
  if (type) m.type = type;
  if (kind === 'kladka') { m.type = 'kladka'; m.lanes = 0; m.shoulder = 0; }
  const maxSpan = (TYPES && TYPES[m.type] || { maxSpan: 40 }).maxSpan;

  // przęsła: lista > (długość i liczba) > długość > (rozpiętość i liczba)
  const spans = get('spans'), L = get('length'), n = get('nspans'), span = get('span');
  if (spans && spans.length) m.spans = spans.slice(0, 15);
  else if (L && n) m.spans = Array(n).fill(Math.round(L / n * 100) / 100);
  else if (L && fitSpans) m.spans = fitSpans(m.spans, L, maxSpan);
  else if (span && n) m.spans = Array(n).fill(span);
  else if (span) m.spans = [span];
  // brak wymiarów w dokumentach: nie dziedziczymy podziału na przęsła z poprzedniego projektu —
  // dzielimy od nowa wg długości i typu (krótka kładka = 1 przęsło); długość ustawi potem oś drogi
  else if (fitSpans) { const L0 = m.spans.reduce((a, b) => a + b, 0); m.spans = fitSpans([L0], L0, maxSpan); }
  m.spans = m.spans.map(s => Math.min(300, Math.max(3, s)));
  const Ltot = m.spans.reduce((a, b) => a + b, 0);

  // przekrój
  const lanes = get('lanes'), cw = get('carriageway'), walk = get('walk'), sides = get('walkSides');
  if (kind !== 'kladka') {
    if (lanes && lanes.n) m.lanes = lanes.n;
    if (lanes && lanes.w) m.laneWidth = lanes.w;
    else if (cw && m.lanes > 0) m.laneWidth = Math.min(5, Math.max(2.5, Math.round((cw - 2 * (m.shoulder || 0)) / m.lanes * 100) / 100));
    if (walk || sides) {
      const w = walk || m.sidewalkL || 2;
      m.sidewalkL = w; m.sidewalkR = sides === 1 ? 0 : sides === 2 ? w : m.sidewalkR;
    }
  } else if (walk) { m.sidewalkL = walk; m.sidewalkR = 0; }

  const skew = get('skew');
  if (skew != null) m.skew = skew;
  // klasa drogi (A, S, GP, G, Z, L, D) -> grupa używana w modelu (bariery WR-M-71 12.2, przepust WR-M-12, filar Kreatora)
  const rcl = get('roadClass');
  if (rcl) m.hydro = { ...(m.hydro || {}), road: /^[AS]$/.test(rcl) ? 'AS' : /^(GP|G|Z)$/.test(rcl) ? 'GPGZ' : 'LD' };

  // przeszkoda
  const river = get('river'), overroad = get('overroad'), clr = get('clearance');
  if (river) m.obstacle = { type: 'rzeka', center: Math.round(Ltot / 2 * 2) / 2, width: Math.round(Ltot * 0.5), clearance: clr != null ? clr : 1.0 };
  else if (overroad) m.obstacle = { type: overroad, center: Math.round(Ltot / 2 * 2) / 2, width: Math.min(Ltot - 4, overroad === 'droga_as' ? 25 : 12), clearance: clr != null ? clr : overroad === 'droga_as' ? 5.0 : 4.5 };
  else if (clr != null && m.obstacle) m.obstacle.clearance = clr;
  if (m.obstacle && m.obstacle.center > Ltot) m.obstacle.center = Ltot / 2;

  const title = get('title');
  if (title) m.name = title.slice(0, 80);
  // wycena projektu: koncepcja tylko jeśli jest w zakresie
  m.fee = { ...(m.fee || {}), concept: res.scope.includes('koncepcja') };
  // nowy obiekt z nowego przetargu: teren i działki poprzedniego miejsca już nie pasują
  m.site = null; m.terrain = null;
  m.tender = { files: files.slice(0, 10), title: title || '', scope: res.scope, date: new Date().toISOString().slice(0, 10) };
  return m;
}

// Zapytanie do ULDK o działkę: „obręb numer” (tak przyjmuje usługa GUGiK), np. „Piła 720/4”
export function parcelQueries(res) {
  const obr = res.items.find(i => i.key === 'obreb'), pa = res.items.find(i => i.key === 'parcels');
  if (!obr || !pa) return [];
  return pa.value.slice(0, 6).map(nr => `${obr.value} ${nr}`);
}
