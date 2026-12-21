// help.js — podpowiedzi „?” (proste wyjaśnienia pojęć) i krótki samouczek przy pierwszym wejściu.

export const HELP = {
  type: 'Z czego zbudowany jest most. Żelbet — beton ze stalowymi prętami, na krótkie przęsła. Płytowy — sama gruba płyta, najprostszy na 6–15 m. Belki strunobetonowe — gotowe belki z fabryki (sprężone stalowymi linami), szybki montaż. Stalowo-betonowy — stalowe belki i betonowa płyta, na duże rozpiętości. Kładka — lekki most dla pieszych i rowerów.',
  water: 'Poziom wody pod mostem. „Średni” to lustro wody ze skanowania terenu (dzień nalotu). Q10%, Q1%, Q0,2% to powodzie, które zdarzają się średnio raz na 10, 100 i 500 lat — ich zasięg pochodzi z oficjalnych map zagrożenia powodziowego Wód Polskich, a poziom wody szacujemy z wysokości terenu na granicy zalewu. Mosty zwykle sprawdza się na wodę stuletnią (Q1%) z zapasem. Prześwit liczymy nad wybranym poziomem.',
  skew: 'Skos — gdy most przecina drogę lub rzekę nie pod kątem prostym, podpory ustawia się równolegle do przeszkody, czyli ukośnie. Kąt mierzymy od prostopadłej do osi mostu. Ukośne podpory są dłuższe, a przy dużym skosie (powyżej ok. 20°) siły w moście rozkładają się inaczej.',
  pierForm: 'Kształt podpór pośrednich wg katalogu WR-M-21-1 (zeszyt Z9). Ściana (filar P1, karta Z9-FP1) — pełna ściana gr. 1,0 m z zaostrzonymi końcami, szeroka na rozstaw skrajnych łożysk + 1,7 m; w zasięgu wody wytyczne WR-M-11 4.2 (4) wymagają podpór pełnościennych. Słupy — 2 słupy Ø1,3 m (Z9-FS3) albo 3 słupy Ø1,2 m (Z9-FS1) wprost pod łożyskami; przy wielu dźwigarach słupy dostają wspólną belkę (oczep, wymiary przyjęte). Kładka: jeden słup Ø1,0 m z głowicą (Z9-FSK). Przyczółki (podpory skrajne) są zawsze masywne wg kart Z8.',
  culvert: 'Przepust zamiast mostu — dla małych cieków i przejść (szerokość 0,8–5 m, wysokość do 4 m) wg katalogu WR-M-21-1, zeszyt Z1. Okrągły i skrzynkowy to gotowe prefabrykaty o długości 0,99 m, dwudzielny to dwa elementy U jeden na drugim, mały most ramowy betonuje się na miejscu. „Auto” wybiera wymiar z najmniejszą ilością betonu, który ma dość światła (szerokość cieku, wymagany prześwit) i przenosi naziom hn — wysokość ziemi i nawierzchni nad przepustem. Gdy wpiszesz przepływ Q1% (sekcja „Hydraulika”), auto bierze tylko przepusty, w których woda nie płynie za szybko i nie spiętrza się ponad brzeg.',
  spans:'Przęsło to odcinek mostu między dwiema podporami. Więcej krótszych przęseł = niższe belki, ale więcej podpór (które np. nie mogą stać na drodze ani w nurcie).',
  deckLevel: 'Niweleta to wysokość jezdni (góry nawierzchni) nad terenem — tu na lewym końcu mostu. Od niej odejmujemy grubość konstrukcji, żeby dostać prześwit pod mostem.',
  grade: 'Spadek podłużny — o ile procent jezdnia wznosi się lub opada wzdłuż mostu. 2% = 2 m na każde 100 m. Dla pieszych przepisy dopuszczają zwykle do 6%.',
  girderH: 'Wysokość dźwigara (głównej belki) razem z płytą. Im większa rozpiętość, tym wyższa belka. „Auto” dobiera ją z typowej smukłości, czyli stosunku rozpiętości do wysokości (L/h).',
  girderCount: 'Ile belek nośnych leży obok siebie pod jezdnią. „Auto” dobiera typowy rozstaw dla wybranego typu mostu.',
  slabThk: 'Grubość betonowej płyty, po której jeżdżą samochody. Typowo 0,20–0,25 m.',
  lanes: 'Liczba pasów ruchu dla samochodów.',
  laneWidth: 'Szerokość jednego pasa ruchu. Na drogach lokalnych zwykle 2,75–3,0 m, na ważniejszych 3,5 m.',
  shoulder: 'Opaska — wąski pas przy krawężniku obok jezdni (zapas dla kierowcy).',
  sidewalk: 'Chodnik na moście. Przepisy wymagają zwykle co najmniej 1,80 m.',
  settlement: 'Osiadanie — o ile podpora może się obniżyć, gdy grunt pod nią się ugnie. W moście wieloprzęsłowym wywołuje to dodatkowe siły. Typowo przyjmuje się 10–20 mm.',
  obstacle: 'Co jest pod mostem. Droga — trzeba zachować skrajnię (wolną wysokość dla pojazdów). Rzeka — zapas nad wodą. Przeszkodę możesz przesuwać na rysunku.',
  clearance: 'Wymagany prześwit: nad drogą to skrajnia z przepisów (5,00 m nad autostradą i drogą ekspresową, 4,50 m nad innymi drogami). Nad rzeką — zapas między wodą miarodajną a spodem mostu; wytyczne WR-M-12 (4.5) podają 1,0 m dla rzek nizinnych i 2,0 m dla rzek podgórskich i potoków górskich (pływające gałęzie, lód), a dla mostów wodę miarodajną Q0,5% (4.4). Ostateczną wartość daje pozwolenie wodnoprawne.',
  hydro: 'Hydraulika przepustu wg wytycznych WR-M-12 (Ministerstwo Infrastruktury, 2021). Przepływ Q1% to woda, która zdarza się średnio raz na 100 lat — przepusty wymiaruje się właśnie na nią (4.4). Program liczy, jak wysoko spiętrzy się woda przed wlotem i jak szybko popłynie w przepuście (dopuszczalne 3,5 m/s, a przy przewodzie wyższym niż 1,5 m — 3,0 m/s), rozpoznając jeden z 6 typów pracy przepustu z rozdziału 6.2. Sprawdza też najmniejszy wymiar przewodu dla klasy drogi i spadek dna ≥ 0,5%. Q1% weź z operatu hydrologicznego albo od zarządcy wód. To szacunek do koncepcji, nie operat wodnoprawny.',
  hydroH2: 'Głębokość wody w cieku za przepustem przy przepływie Q1%, mierzona od dna wylotu. Wysoka woda dolna „dławi” wylot i podnosi wodę przed przepustem. 0 = woda swobodnie odpływa (bezpiecznie tylko, gdy za przepustem koryto szybko się obniża).',
  hydroH1: 'Ile wody może stanąć przed wlotem, zanim wyleje się z koryta (od dna wlotu do brzegu). Wytyczne WR-M-12 (4.12 (12)) wymagają, żeby spiętrzenie przed przepustem nie wylewało wody z koryta ani nie zalewało pól, zabudowań i dróg. 0 = nie sprawdzaj.',
  cost: 'Szacunek kosztu samego obiektu: ilości materiałów liczone z rysunku × ceny jednostkowe (orientacyjne — możesz wpisać własne) + 15% rezerwy. Bez dróg dojazdowych, objazdu, rozbiórki i projektu.',
  fee: 'Ile może kosztować sam projekt (dokumentacja), nie budowa. Liczone jak zamawiający szacuje wartość zamówienia: rozporządzenie MRiT z 20.12.2021 (Dz.U. 2021 poz. 2458), § 10: koszt projektu = wskaźnik W% × planowany koszt robót. W% zależy od kategorii mostu (kat. I 3–4,5%, II 4,5–6%, III 5,5–7,5%). Mapy, badania gruntu, operaty i nadzór autorski nie są w tym wskaźniku — wpisz je osobno. Oferty projektantów na rynku bywają niższe albo wyższe.',
  tender: 'Wczytaj OPZ, SWZ albo PFU z ogłoszenia (PDF, DOCX, TXT albo wklejony tekst). Aplikacja wyszukuje typowe zapisy: długość, przęsła, szerokość jezdni i chodników, rzekę, działki, zakres opracowań. Każde znalezisko ma cytat — odznacz to, co źle odczytane. Skany (PDF bez tekstu) nie zadziałają.',
  checks: 'Automatyczne sprawdzenia: zielone — w porządku, żółte — warto się przyjrzeć, czerwone — problem do poprawienia. To reguły kciuka i uproszczone obliczenia, nie projekt budowlany.',
  gk: 'Ciężar własny — ile waży sam most (beton, stal, nawierzchnia, bariery) na każdy metr długości. kN/m = kiloniuton na metr; 10 kN ≈ 1 tona.',
  qk: 'Obciążenie ruchem rozłożone po moście według normy (tłok samochodów albo tłum pieszych), w kN na metr długości mostu.',
  ts: 'Tandem TS — w normie para ciężkich osi (jak ciężarówka) ustawiana w najgorszym miejscu mostu. Na pierwszym pasie 2 × 300 kN, czyli ok. 60 ton.',
  med: 'M_Ed — moment zginający, czyli jak mocno most jest „wyginany”. Przęsłowy (dodatni) rozciąga spód belki, podporowy (ujemny) — górę nad podporą. kNm = kiloniutonometr.',
  reaction: 'Reakcja — siła, z jaką most naciska na podporę. Od niej zależy wielkość fundamentu.',
  found: 'Na czym stoją podpory. Karty katalogu WR-M-21-1 mają fundamenty bezpośrednie (ławy) policzone dla piasku średniego (ID = 0,5, φ = 33°). Gdy pod mostem są grunty słabe (torfy, namuły, luźne piaski, miękkie gliny), katalog każe zaprojektować posadowienie indywidualne — zwykle pale wiercone sięgające do nośnej warstwy. QuickMost liczy wtedy pale Ø1,2 m z reakcji każdej podpory (przyjęta nośność 2500 kN na pal, min. 6 pod przyczółkiem i 4 pod filarem) i dolicza ich koszt. Płyta przejściowa na palach ma ≥ 6,0 m (WR-M-11 6.6). Długość pali i ich nośność daje dopiero dokumentacja geotechniczna — tu to szacunek do kosztu.',
  sls: 'Belka strunobetonowa ma w sobie naciągnięte stalowe liny (sploty), które ściskają beton. ULS to sprawdzenie, czy belka się nie złamie. SLS (stan użytkowalności) — czy przy codziennym ruchu spód belki pozostaje ściśnięty (dekompresja), żeby nie pojawiały się rysy i nie rdzewiały sploty. W mostach sprężonych SLS często wymaga więcej splotów niż ULS — QuickMost bierze większą liczbę. Przyjęte do koncepcji: naprężenie w splotach po stratach ok. 1050 MPa, kombinacja częsta z ψ1 = 0,75 (tandemy) i 0,40 (obciążenie równomierne).',
  indirect: 'Oddziaływania pośrednie: osiadanie podpór i nierówne nagrzanie pomostu (słońce grzeje górę bardziej niż spód). W moście ciągłym wywołują dodatkowe momenty.',
  eta: 'Udział η — jaka część obciążenia od ruchu trafia na najbardziej obciążoną (skrajną) belkę. Liczony metodą Courbona, która zakłada sztywny pomost.',
  ved: 'V_Ed — siła tnąca, czyli jak mocno belka jest „ścinana”, największa przy podporach.',
  util: 'Wykorzystanie nośności — ile procent wytrzymałości belki zużywa obciążenie. Do 85% zielone, 85–100% żółte, powyżej 100% czerwone (belka za słaba).',
  defl: 'Ugięcie od ruchu — o ile most się ugina, gdy przejeżdżają pojazdy. L/1000 znaczy: ugięcie to jedna tysięczna rozpiętości. Orientacyjnie dobrze, gdy nie więcej niż L/500.',
  freq: 'Częstotliwość drgań własnych — ile razy na sekundę most drga sam z siebie. Kładki o częstotliwości 1,6–2,4 Hz mogą się bujać od kroków pieszych.',
  site: 'Lokalizacja: wskaż most na mapie, a QuickMost pobierze z Geoportalu prawdziwy profil terenu (z laserowego skanowania) i listę działek, przez które przechodzi most.',
};

const TOUR = [
  ['Przeciągaj pomarańczowe kółka', 'Na rysunku mostu przesuwasz podpory, koniec mostu, wysokość jezdni i przeszkodę pod mostem. Koszt i obliczenia zmieniają się od razu.'],
  ['Zacznij od szablonu albo lokalizacji', '„Szablony” wczytują gotowy most. „Lokalizacja” pozwala wskazać miejsce na mapie — teren i działki przyjdą z Geoportalu.'],
  ['Parametry po lewej, wyniki po prawej', 'Z lewej typ mostu, przęsła, szerokości — sekcje zwijasz kliknięciem w nagłówek. Z prawej koszt, a pod nim zakładki: kontrole (zielone/żółte/czerwone, liczba przy nazwie = ostrzeżenia), koszt, wycena projektu i statyka. Znaczek „?” wyjaśnia każde pojęcie.'],
  ['Porównuj warianty', '„Warianty” zapisuje kilka wersji mostu i pokazuje je w tabeli obok siebie — od razu widać, która jest tańsza i bezpieczniejsza.'],
  ['Zapisz i udostępnij', '„Raport PDF” do druku, „Link” z całym projektem w adresie. W menu „Pliki i eksport”: plik projektu, kosztorys CSV do Excela, rysunki DXF do AutoCAD-a i obraz 3D. Ctrl+Z cofa zmianę.'],
];

export function setupHelp() {
  const pop = document.createElement('div');
  pop.className = 'help-pop';
  pop.setAttribute('role', 'tooltip');
  document.body.appendChild(pop);
  let openFor = null;
  const close = () => { pop.classList.remove('show'); openFor = null; };
  document.addEventListener('click', e => {
    const h = e.target.closest('.help');
    if (!h) { if (!e.target.closest('.help-pop')) close(); return; }
    e.preventDefault(); e.stopPropagation();
    if (openFor === h) return close();
    pop.textContent = HELP[h.dataset.help] || '';
    pop.classList.add('show');
    const r = h.getBoundingClientRect();
    const w = Math.min(320, window.innerWidth - 20);
    pop.style.width = w + 'px';
    pop.style.left = Math.max(10, Math.min(window.innerWidth - w - 10, r.left - w / 2)) + 'px';
    const below = r.bottom + 8, ph = pop.offsetHeight;
    pop.style.top = (below + ph > window.innerHeight - 10 ? r.top - ph - 8 : below) + 'px';
    openFor = h;
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  // Samouczek
  const dlg = document.querySelector('#tourDialog');
  if (!dlg) return;
  dlg.querySelector('.tour-steps').innerHTML = TOUR.map(([t, d], i) => `<li><b>${i + 1}. ${t}</b><span>${d}</span></li>`).join('');
  const done = () => { try { localStorage.setItem('quickmost.tour', '1'); } catch (e) { /* */ } };
  dlg.addEventListener('close', done);
  document.querySelector('#btnHelp').addEventListener('click', () => dlg.showModal());
  let seen = false;
  try { seen = !!localStorage.getItem('quickmost.tour'); } catch (e) { /* */ }
  if (!seen && !location.hash.startsWith('#p=') && !navigator.webdriver) dlg.showModal();
}

// mały znaczek „?” do wstawienia w HTML
export const q = key => `<span class="help" data-help="${key}" tabindex="0" role="button" aria-label="Wyjaśnienie">?</span>`;
