// Test odczytu dokumentów przetargu (sztuczne, ale typowe teksty OPZ): node tests/test_tender.mjs
import * as T from '../js/tender.js';
import * as FE from '../js/fee.js';
import { normalize } from '../js/model.js';
import * as C from '../js/calc.js';
import { fitSpans } from '../js/site.js';

let fails = 0;
function truthy(name, v, info = '') { console.log(`${v ? 'OK  ' : 'FAIL'} ${name} ${info}`); if (!v) fails++; }
const val = (res, k) => (res.items.find(i => i.key === k) || {}).value;

const OPZ1 = `OPIS PRZEDMIOTU ZAMÓWIENIA
Opracowanie dokumentacji projektowej dla zadania pn. „Przebudowa mostu w ciągu drogi powiatowej nr 1038C przez rzekę Brda w miejscowości Piła”.
1. Lokalizacja: obiekt zlokalizowany jest na działkach nr 720/4, 719/2 i 1331, obręb Piła, gmina Gostycyn, km 12+450.
2. Parametry projektowanego obiektu: most trzyprzęsłowy o konstrukcji zespolonej stalowo-betonowej,
układ przęseł 12,5 + 17,0 + 12,5 m, długość całkowita mostu ok. 45,0 m.
Szerokość jezdni 7,0 m (2 x 3,50 m), chodniki obustronne, szerokość chodnika 2,0 m. Klasa techniczna drogi Z.
Obciążenie wg PN-EN 1991-2, model obciążenia LM1. Kąt skosu 4°. Prześwit pionowy nad wodą Q1% min. 1,0 m.
3. Zakres opracowania: mapa do celów projektowych, badania geotechniczne, projekt budowlany, projekty wykonawcze,
STWiORB, przedmiary robót, kosztorys inwestorski, operat wodnoprawny wraz z uzyskaniem pozwolenia wodnoprawnego,
inwentaryzacja zieleni, uzyskanie decyzji ZRID, pełnienie nadzoru autorskiego.
Termin wykonania: 10 miesięcy od dnia podpisania umowy.
Zamawiający zamierza przeznaczyć na sfinansowanie zamówienia kwotę 350 000,00 zł brutto.`;

const r1 = T.parseTender(OPZ1);
truthy('tytuł zamówienia', /Przebudowa mostu/.test(val(r1, 'title') || ''), val(r1, 'title'));
truthy('rodzaj: most', val(r1, 'kind') === 'most');
truthy('konstrukcja: zespolony', val(r1, 'type') === 'zespolony');
truthy('rzeka Brda', val(r1, 'river') === 'Brda', val(r1, 'river'));
truthy('przęsła 12,5 + 17 + 12,5', JSON.stringify(val(r1, 'spans')) === '[12.5,17,12.5]', JSON.stringify(val(r1, 'spans')));
truthy('długość 45 m', val(r1, 'length') === 45);
truthy('jezdnia 7 m, 2 pasy × 3,5', val(r1, 'carriageway') === 7 && val(r1, 'lanes').n === 2 && val(r1, 'lanes').w === 3.5, JSON.stringify(val(r1, 'lanes')));
truthy('chodniki obustronne 2 m', val(r1, 'walkSides') === 2 && val(r1, 'walk') === 2);
truthy('skos 4°', val(r1, 'skew') === 4);
truthy('prześwit 1,0 m', val(r1, 'clearance') === 1);
truthy('klasa drogi Z', val(r1, 'roadClass') === 'Z');
truthy('działki 720/4, 719/2, 1331', JSON.stringify(val(r1, 'parcels')) === '["720/4","719/2","1331"]', JSON.stringify(val(r1, 'parcels')));
truthy('obręb Piła, gmina Gostycyn', val(r1, 'obreb') === 'Piła' && val(r1, 'gmina') === 'Gostycyn', `${val(r1, 'obreb')} / ${val(r1, 'gmina')}`);
truthy('kilometraż 12+450', val(r1, 'km') === '12+450');
truthy('kwota 350 000 zł', val(r1, 'value') === 350000, String(val(r1, 'value')));
truthy('zakres: bez koncepcji, z PB, PW, mapą, geologią, wodnoprawnym, nadzorem',
  !r1.scope.includes('koncepcja') && ['pb', 'pw', 'stwiorb', 'przedmiar', 'kosztorys', 'mapa', 'geologia', 'wodnoprawny', 'zielen', 'nadzor', 'zrid'].every(k => r1.scope.includes(k)),
  r1.scope.join(','));
truthy('zapytanie do ULDK: „Piła 720/4”', T.parcelQueries(r1)[0] === 'Piła 720/4');

// zastosowanie do modelu
const base = normalize(C.defaultModel());
const m1 = normalize(T.applyTender(base, r1, new Set(r1.items.map(i => i.key)), { fitSpans, TYPES: C.TYPES, files: ['OPZ.pdf'] }));
truthy('model: zespolony, przęsła z OPZ, 2 pasy 3,5, chodniki 2+2, skos 4, rzeka',
  m1.type === 'zespolony' && m1.spans.join() === '12.5,17,12.5' && m1.lanes === 2 && m1.laneWidth === 3.5 && m1.sidewalkL === 2 && m1.sidewalkR === 2 && m1.skew === 4 && m1.obstacle.type === 'rzeka',
  JSON.stringify({ t: m1.type, s: m1.spans, l: m1.lanes, w: m1.laneWidth, sw: [m1.sidewalkL, m1.sidewalkR], sk: m1.skew, ob: m1.obstacle.type }));
truthy('model: klasa drogi Z z OPZ → grupa GP/G/Z (bariery, filar)', m1.hydro.road === 'GPGZ', m1.hydro.road);
truthy('model: zakres przetargu zapisany, wycena bez koncepcji', m1.tender && m1.tender.scope.includes('pb') && m1.fee.concept === false);

// wycena projektu wg Dz.U. 2021 poz. 2458
const g1 = C.geometry(m1), k1 = C.costs(m1);
const f1 = FE.designFee(m1, k1.total, g1);
truthy('kategoria: 3 przęsła ciągłe -> II (4,5–6%)', f1.cat === 'II' && f1.W === 5.25, `${f1.cat} W=${f1.W}`);
truthy('WPP = W% × WRB', Math.abs(f1.wpp - 0.0525 * k1.total) < 0.01, `${Math.round(f1.wpp)} zł z ${Math.round(k1.total)} zł`);
const ph = f1.phases.map(p => Math.round(p.pct * 100) / 100);
truthy('bez koncepcji: PB 44,44% + PW 55,56% (§ 10 ust. 7)', ph.length === 2 && Math.abs(ph[0] - 44.44) < 0.01 && Math.abs(ph[1] - 55.56) < 0.01, JSON.stringify(ph));

// kładka jednoprzęsłowa
const OPZ2 = `Zaprojektowanie kładki pieszo-rowerowej przez potok Bystra w miejscowości Wilkowice.
Kładka stalowa jednoprzęsłowa, rozpiętość teoretyczna przęsła 24,0 m. Szerokość użytkowa kładki 3,0 m.
Zakres: koncepcja (2 warianty), projekt budowlany, projekt wykonawczy, mapa do celów projektowych.`;
const r2 = T.parseTender(OPZ2);
truthy('kładka: rodzaj, potok Bystra, 1 przęsło 24 m, szer. 3 m',
  val(r2, 'kind') === 'kladka' && val(r2, 'river') === 'Bystra' && val(r2, 'nspans') === 1 && val(r2, 'span') === 24 && val(r2, 'walk') === 3,
  JSON.stringify(r2.items.map(i => [i.key, i.value])));
const m2 = normalize(T.applyTender(base, r2, new Set(r2.items.map(i => i.key)), { fitSpans, TYPES: C.TYPES }));
truthy('kładka w modelu: typ kładka, 0 pasów, przęsło 24 m, ciąg 3 m', m2.type === 'kladka' && m2.lanes === 0 && m2.spans.join() === '24' && m2.sidewalkL === 3);
const f2 = FE.designFee(m2, 1000000, C.geometry(m2));
truthy('kładka jednoprzęsłowa -> kat. I, środek 3,75%, z koncepcją 10/40/50', f2.cat === 'I' && f2.W === 3.75 && f2.phases.length === 3 && Math.abs(f2.wpp - 37500) < 0.01);
// dodatki poza WPP (§ 10 ust. 5) i brutto
m2.fee.extras = { mapa: 5000, geologia: 8000 };
const f3 = FE.designFee(m2, 1000000, C.geometry(m2));
truthy('dodatki poza WPP sumują się, VAT 23%', f3.extrasSum === 13000 && Math.abs(f3.gross - (37500 + 13000) * 1.23) < 0.01);

// SWZ na drogę rowerową z kładką (sformułowania jak w prawdziwych SWZ): bez działek i wymiarów kładki,
// ale z miejscowością, rzeką w odmianie i numerem drogi — z tego aplikacja szuka miejsca po nazwach
const SWZ = `SPECYFIKACJA WARUNKÓW ZAMÓWIENIA
Zaprasza do złożenia oferty w trybie art. 275 pkt 1 ustawy z dnia 11 września 2019 r. - Prawo zamówień publicznych (t.j. Dz.U. 2026 poz. 793)
Opracowanie dokumentacji projektowej dla budowy drogi dla rowerów w ciągu drogi powiatowej nr 1234G Lipowo – Dębina wraz z obiektem
mostowym nad rzeką Modrzewiową
TRYB UDZIELENIA ZAMÓWIENIA: TRYB PODSTAWOWY
IV. Opis przedmiotu zamówienia
1) opracowanie dokumentacji projektowej dotyczącej budowy drogi dla rowerów w ciągu drogi powiatowej nr 1234G:
• na odcinku od miejscowości Lipowo do miejscowości Dębina ok. 4600 m wraz z budową
kładki pieszo – rowerowej nad rzeką Modrzewiową w km 1+560.
2) uzyskanie decyzji ZRID, pozwolenie wodnoprawne, nadzór autorski.`;
const r3 = T.parseTender(SWZ);
truthy('SWZ: rzeka w mianowniku, bez „TRYB” z nagłówka', val(r3, 'river') === 'Modrzewiowa', val(r3, 'river'));
truthy('SWZ: „Dz.U. 2026” to nie działka', !r3.items.some(i => i.key === 'parcels'), JSON.stringify(val(r3, 'parcels')));
truthy('SWZ: miejscowość i numer drogi', val(r3, 'place') === 'Lipowo' && val(r3, 'road') === '1234G', `${val(r3, 'place')} ${val(r3, 'road')}`);
truthy('SWZ: kładka pieszo-rowerowa, szerokość 3 m jako założenie', val(r3, 'kind') === 'kladka' && val(r3, 'walk') === 3);
truthy('działki nadal czytane: „działki nr 12/3, 14”', JSON.stringify(val(T.parseTender('na działkach nr 12/3, 14 obręb Lipowo'), 'parcels')) === '["12/3","14"]');

// Ogłoszenie o zamówieniu z platformy e-Zamówienia (BZP): numerowane pola z etykietami, mało wymiarów
const BZP = `Ogłoszenie o zamówieniu
Roboty budowlane
SEKCJA I - ZAMAWIAJĄCY
1.3.) Oddział zamawiającego: Wydział Dróg
1.4) Nazwa zamawiającego: Powiatowy Zarząd Dróg w Tucholi
SEKCJA II – INFORMACJE PODSTAWOWE
2.2.) Ogłoszenie dotyczy: Zamówienia publicznego
2.3.) Nazwa zamówienia albo umowy ramowej: Przebudowa mostu na rzece Brdzie w ciągu drogi powiatowej nr 1038C w miejscowości Piła
2.5.) Numer ogłoszenia: 2026/BZP 00412345/01
2.6.) Wersja ogłoszenia: 01
2.8.) Identyfikator postępowania: ocds-148610-3f1c2a7e-1b2c-11ef-9a4b-2a1d7c3e5f60
4.2.2.) Kod CPV: 45221111-3 - Roboty budowlane w zakresie mostów drogowych
4.2.10.) Okres realizacji zamówienia albo umowy ramowej: 8 miesiące
Zamawiający wymaga wniesienia wadium w wysokości 15 000,00 PLN
8.1.) Termin składania ofert: 2026-02-10 10:00`;
const r4 = T.parseTender(BZP);
truthy('BZP: nazwa zamówienia z pola, nie z nagłówka', /^Przebudowa mostu na rzece Brdzie/.test(val(r4, 'title')), val(r4, 'title'));
truthy('BZP: „na rzece Brdzie” -> Brda, droga 1038C, Piła', val(r4, 'river') === 'Brda' && val(r4, 'road') === '1038C' && val(r4, 'place') === 'Piła',
  `${val(r4, 'river')} ${val(r4, 'road')} ${val(r4, 'place')}`);
truthy('BZP: zamawiający, numer, ocds, termin ofert, wadium', val(r4, 'buyer') === 'Powiatowy Zarząd Dróg w Tucholi' && val(r4, 'notice') === '2026/BZP 00412345/01'
  && /^ocds-148610-/.test(val(r4, 'ocds')) && val(r4, 'offers') === '2026-02-10 10:00' && val(r4, 'wadium') === 15000,
  JSON.stringify(['buyer', 'notice', 'ocds', 'offers', 'wadium'].map(k => val(r4, k))));
truthy('BZP: CPV 45221111-3, roboty budowlane, okres realizacji 8 miesięcy',
  (val(r4, 'cpv') || [])[0]?.code === '45221111-3' && val(r4, 'contract') === 'roboty budowlane' && /^8 miesi/.test(val(r4, 'deadline')),
  JSON.stringify([val(r4, 'cpv'), val(r4, 'contract'), val(r4, 'deadline')]));
truthy('miejscownik -> mianownik: Wiśle, Odrze, Pilicy, Bugu, Wielkiej Strudze',
  ['Wiśle', 'Odrze', 'Pilicy', 'Bugu', 'Wielkiej', 'Strudze'].map(T.locativeToNom).join() === 'Wisła,Odra,Pilica,Bug,Wielka,Struga');
truthy('zaprojektuj i wybuduj rozpoznane', val(T.parseTender('Zaprojektowanie i budowa mostu przez rzekę Wda w m. Osie.'), 'contract') === 'zaprojektuj i wybuduj');

console.log(fails ? `\n${fails} TESTÓW NIE PRZESZŁO` : '\nWSZYSTKIE TESTY PRZETARGU OK');
process.exit(fails ? 1 : 0);
