# QuickMost

Darmowy edytor koncepcji mostu w przeglądarce — odpowiednik [Baukit](https://baukit.app/pl) (edytor domów),
ale dla mostów. Zasada przejęta z Baukit: **rysunek jest modelem** — przesuwasz podporę, a elewacja,
przekrój, 3D, statyka i koszt zmieniają się razem.

## Uruchomienie lokalne

Pliki to zwykłe HTML + JavaScript (bez instalacji i bez budowania), ale moduły JS wymagają serwera —
nie działają z `file://`. W folderze projektu:

```
bash start.sh
```

Potem w przeglądarce: http://localhost:8765 (strona startowa) albo http://localhost:8765/app.html (edytor).
Strona działa też jako statyczny hosting (np. GitHub Pages) — wszystkie ścieżki są względne.

## Co umie

- 4 typy: żelbetowy płytowo-belkowy, belki strunobetonowe, stalowo-betonowy zespolony, kładka stalowa.
- Elewacja z uchwytami: przesuwanie podpór, końca mostu, niwelety i przeszkody (droga / rzeka).
- Przekrój poprzeczny (pasy, opaski, chodniki, kapy, bariery, balustrady, dźwigary) i model 3D (Three.js).
- Statyka (`js/fe.js`): belka ciągła metodą elementów skończonych, linie wpływu. Obciążenia wg PN-EN 1991-2:
  LM1 = pasy umowne (9 / 2,5 kN/m²) + tandemy TS (2×300, 2×200, 2×100 kN, osie co 1,2 m) ustawiane
  w najgorszych miejscach, chodniki 3 kN/m²; na kładce tłum 2,5–5 kN/m². Kombinacja 1,35·g + 1,35·q.
- Dźwigar skrajny: udział z metody Courbona (sztywny pomost), M_Ed, V_Ed, uproszczona nośność
  (żelbet: zbrojenie i ściskany beton, strunobeton: liczba splotów, stal: naprężenia sprężyste, ścinanie),
  ugięcie od ruchu (orientacyjnie L/500) i pierwsza częstotliwość drgań (metoda Rayleigha; kładki: 1,6–2,4 Hz
  i < 5 Hz wg PN-EN 1990 zał. A2).
- Kontrole „reguły kciuka”: smukłość L/h, zasięg typu, prześwit, podpora w jezdni/korycie,
  proporcje przęseł, szerokość chodników, rozstaw dźwigarów.
- Czego nie ma: pełzanie (przegrupowanie momentów w belkach prefabrykowanych po zespoleniu), skurcz w mostach
  betonowych, zmęczenie, płyta pomostu w kierunku poprzecznym (katalog WR-M-21-1 liczy ją lokalnym modelem płytowym
  MES — prosty wzór dawałby fałszywą pewność), podpory i fundamenty (tylko wskaźniki).
- **Strunobeton w SLS** (runda 20, `calc.prestressSLS`): liczba splotów z warunku dekompresji spodu belki przy
  kombinacji częstej (ψ1 = 0,75 TS, 0,40 UDL); belka sama niesie g1 (przęsło swobodne), przekrój zespolony — g2
  i ruch. Przyjęte: splot 0,6" 140 mm², σpm∞ ≈ 1050 MPa po stratach, środek splotów 0,10 m nad spodem. Wykorzystanie
  zginania liczone z większej liczby (ULS albo SLS). Kryterium i ψ1 podane z pamięci norm — do sprawdzenia.
- **Posadowienie** (runda 20, sekcja „Posadowienie”, `calc.pileLayout`): „grunt nośny” = ławy z kart WR-M-21-1
  (katalog liczył je dla piasku średniego ID = 0,5, φ = 33°; przy innym gruncie każe projektować indywidualnie).
  „Grunt słaby” = pale wiercone Ø1,2 m pod każdą ławą: liczba = 1,35·((g + q)·L_wpływ + tandem + ciężar podpory)
  / 2500 kN, min. 6 pod przyczółkiem i 4 pod filarem, reakcja filara × 1,15 (ciągłość); cena 1500 zł/m. Nośność
  pala, minima i cena to **założenia bez źródła** — do koncepcji kosztu, nie do projektu. Płyta przejściowa na palach
  6,0 m (WR-M-11 6.6). Pale nie są rysowane.
- **Skurcz płyty w moście zespolonym** (runda 20, `calc.indirectActions`): krzywizna pierwotna
  κ = εcs·(Ac/nL)·zc / I_L, momenty wtórne w belce ciągłej, γ = 1,0; εcs = 300·10⁻⁶, nL = 18 (przyjęte).
- Ilości i koszt na żywo, różnica kosztu po każdej zmianie, własne ceny, eksport CSV do Excela.
- Szablony, cofnij/ponów (Ctrl+Z / Ctrl+Y), zapis w przeglądarce, plik JSON, link z projektem w adresie,
  eksport PNG widoku 3D.

- Prefabrykaty (belki strunobetonowe): ciężar belek i płyty liczony na przęsłach swobodnych (faza budowy),
  wyposażenie i ruch na belce ciągłej.
- Raport PDF (przycisk „Raport PDF” albo Ctrl+P → „Zapisz jako PDF”): parametry, elewacja, przekrój, 3D,
  kontrole, statyka, kosztorys.
- Walidacja pól (zakresy, liczba przęseł ≤ 15), zabezpieczenie przed zepsutym plikiem/linkiem,
  historia „cofnij” zapamiętana po odświeżeniu (30 kroków).

- **Lokalizacja z Geoportalu** (przycisk „Lokalizacja”): mapa z ortofotomapą i działkami (WMS GUGiK), wyszukiwanie
  adresu (UUG), wskazanie początku i końca mostu → profil terenu z NMT (GetHByPointList) i lista działek pod mostem
  (ULDK). Teren trafia do elewacji, 3D, prześwitu, wysokości podpór i raportu (z mapą). Przeliczenie WGS84 → PL-1992
  własne (Gauss-Krüger), sprawdzone z ULDK co do milimetra. Usługi GUGiK: darmowe, CORS `*` (sprawdzone 2026-12-20).
- **Warianty** (przycisk „Warianty”): zapis do 8 wersji mostu i tabela porównawcza (koszt, zł/m², beton, stal,
  wykorzystanie nośności, ugięcie, f₁, prześwit, kontrole); najlepsza wartość w wierszu na zielono. Warianty zapisują
  się też w pliku projektu.
- **Znajdź tańszy układ przęseł** (przycisk w karcie kosztu, `js/optimize.js`): przy tej samej długości, szerokości,
  niwelecie i przeszkodzie sprawdza typy konstrukcji (płytowy, płytowo-belkowy, strunobetonowe, zespolony; dla kładki —
  tylko kładki) × podziały na przęsła (równe; skrajne 0,8 × środkowe; przęsło główne nad drogą/rzeką z podporami 1 m poza
  nią; przęsła ≥ 6 m, wymiary co 0,5 m), z automatyczną wysokością i liczbą dźwigarów. Dla każdego liczy koszt i kontrole,
  odrzuca warianty z błędem i pokazuje najtańsze (po jednym na parę typ + liczba przęseł). „Wczytaj” (cofanie Ctrl+Z)
  albo „+ wariant” do tabeli porównawczej. Gdy obecny most ma błąd, przycisk zmienia się w „Znajdź układ bez błędów”.
  Liczy porcjami, żeby nie zamrozić strony (ok. 70 wariantów, kilka sekund).
- **Podpowiedzi „?”** przy parametrach i wynikach (proste wyjaśnienia pojęć) i samouczek przy pierwszym wejściu
  (przycisk „?” u góry).
- **Most płytowy żelbetowy** (płyta pełna, 6–18 m): pasmo 1 m, tandem rozłożony na b_eff ≈ 3 m + 0,3·L, ścinanie
  płyty bez strzemion (V_Rd,c); gdy nie wystarcza — ostrzeżenie o potrzebie zbrojenia na ścinanie.
- **Wykres „z czego składa się koszt”**: ustrój nośny, podpory, przyczółki, wyposażenie, rezerwa.
- Siła tnąca sprawdzana w odległości d ≈ 0,9·h od osi podpory (jak pozwala EC2).
- Wykrywanie wody z profilu NMT (najdłuższy płaski, najniższy odcinek ≥ 1,5 m poniżej przyczółków) → przeszkoda
  „rzeka” ustawiana automatycznie (można odznaczyć).
- Przewyższenie pionowe elewacji (×1,5–6) dla długich, niskich mostów — opisane na rysunku.
- **Most skośny** (kąt skosu 0–45°): podpory, przyczółki i dylatacje dłuższe o 1/cos, w 3D scena ścięta w planie,
  ostrzeżenia powyżej 20° i 35° (reguły kciuka; statyka liczona jak dla mostu prostego).
- **Przyczółki i podpory** (`calc.abutmentShape`, `calc.pierShape` — jeden opis dla elewacji, 3D, DXF i ilości):
  przyczółek = korpus z ławą podłożyskową (czoło 0,5 m przed osią łożysk), ścianka zaplecza za końcem płyty,
  skrzydła równoległe (trapez, długość ze skarpy 1:1,5), fundament poniżej najniższego terenu pod przyczółkiem;
  nasyp obsiany trawą, korona między skrzydłami. Podpory pośrednie: „ściana (filar)” albo „słupy z oczepem”
  (ok. 1 słup na 4 m szerokości, min. 2; Ø0,6 m kładka, Ø1,0 m most, Ø1,2 m przy wysokości > 10 m).
- **Eksport DXF** (AutoCAD): elewacja i przekrój, metry, skala 1:1, bez przewyższenia; warstwy QM_KONSTR, QM_TEREN,
  QM_PRZESZKODA, QM_WYMIARY, QM_OPIS; format R12 (czyta każdy CAD), polskie litery jako \U+XXXX.
  Sprawdzone biblioteką ezdxf (0 błędów audytu).
- **„Moje ceny”**: zapamiętanie własnych cen jednostkowych w przeglądarce i wstawianie ich do innych projektów.
- **Ortofotomapa na terenie 3D**: przy lokalizacji z Geoportalu teren w modelu 3D dostaje teksturę zdjęcia lotniczego
  (WMS ORTO, EPSG:3857, odwzorowanie (x,z) → mapa liniowe, więc bez zniekształceń). Teren nie jest ścinany przy skosie.
- **Siatka terenu 3D z NMT** wokół mostu (pas ±100 m, do 140 × 31 punktów) zamiast profilu „wyciągniętego” w poprzek;
  oś mostu z dokładniejszego profilu 1 m.
- **Woda i powódź**: woda jako osobna, półprzezroczysta powierzchnia (3D) i wypełnienie (elewacja) na wybranym poziomie:
  średni (lustro z NMT), Q10% / Q1% / Q0,2% albo własna rzędna. Zasięg zalewu z map zagrożenia powodziowego
  Wód Polskich (ISOK, usługa INSPIRE `INSPIRE_NZ_HY_MZPMRP_WMS`, warstwa NZ.Fluvial, GetFeatureInfo — CORS `*`,
  sprawdzone 2026-12-20); poziom wody = najwyższy teren (NMT) w zasięgu zalewu, granice dosiadane połowieniem.
  Woda tylko w zasięgu zalewu (tereny za wałami nie są zalewane). Prześwit liczony nad wodą; ostrzeżenie, gdy zalew
  sięga przyczółka. Orientacyjnie — rzędne do projektu z operatu hydrologicznego.
- **Uzbrojenie terenu i plan miejscowy** (`js/otoczenie.js`, grudzień 2026 — pomysł z MojGeoportal.pl): przy „Pobierz teren
  i działki” (opcja „sprawdź uzbrojenie terenu i plan miejscowy”) aplikacja pyta dwie krajowe usługi GUGiK (WMS GetFeatureInfo,
  CORS `*`, sprawdzone 2026-12-23): **KIUT** `integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaUzbrojeniaTerenu` (dane GESUT
  powiatów; punkty co L/12, 5–15 m, wzdłuż osi, od 10 m przed do 10 m za mostem) i **KIMPZP**
  `mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaMiejscowychPlanowZagospodarowaniaPrzestrzennego` (plan w środku mostu,
  potem na końcach). Odpowiedzi przychodzą z serwerów powiatów i gmin w różnych formatach (XML, tekst MapServera,
  ArcGIS „nagłówki;…; wartości;…” w jednym wierszu) — odczyt na słowa kluczowe i kody GESUT (SUW…, SUG…).
  Wynik: lista sieci z położeniem w oknie lokalizacji, kontrola (ostrzeżenie przy sieciach w osi albo planie
  z przeznaczeniem innym niż komunikacyjne), wiersze w raporcie PDF (z warstwą sieci na mapie) i akapity w opisie technicznym.
  Na mapie lokalizacji w rogu: warstwy „Uzbrojenie terenu (sieci)” i „Plany miejscowe (MPZP)”. Nie wszystkie powiaty
  udostępniają GESUT (np. tucholski — wtedy komunikat „brak danych”); dane orientacyjne, rozstrzyga mapa do celów projektowych.
- **Wygląd** (styczeń 2027): kolory znaków drogowych (zieleń i żółć) jako zmienne CSS na początku `css/style.css`, ciemny motyw
  (`:root[data-theme="dark"]`, przycisk z księżycem), krój Overpass z `vendor/overpass/` (licencja SIL OFL). Raport i arkusz są zawsze jasne.
- **Scena 3D** (`js/scene.js`): pora dnia od 0 do 24, niebo, woda, drzewa, ruch i latarnie (dekoracja, nie ma ich w koszcie), przejazd oczami
  kierowcy, oblot i film WebM z oblotu (menu „Pliki i eksport”). Drzewa tylko przy umownym, płaskim terenie. Do raportu obraz zawsze w świetle dnia.
- **Próba obciążeniowa** (`js/ride.js`, przycisk nad elewacją): pojazd jedzie po moście, na żywo ugięcie, moment i reakcje z linii wpływu MES.
  Obciążenie charakterystyczne, bez ciężaru własnego; podział masy ciężarówek na osie przyjęty typowo; ugięcie średnie dla szerokości mostu.
- **Kolor stali i balustrad** (`js/paint.js`): zapisany w projekcie, zmienia tylko wygląd.
- **Dokumenty i wnioski** (`js/dokumenty.js`, `js/docsui.js`, `js/pisma.js`, grudzień 2026): przycisk „Dokumenty” u góry.
  Z rodzaju drogi, rodzaju robót i okoliczności (rzeka, zabytek, drzewa, kolej…) powstaje lista zgód, wniosków
  i opracowań: gdzie, z czym, termin, podstawa prawna, status. Tryb (ZRID / pozwolenie na budowę / zgłoszenie)
  program proponuje sam, można go zmienić. Zakładka „Harmonogram” liczy czas do zgody na budowę; terminy ustawowe są
  z przepisów, czasy przygotowania to założenia do edycji. Pisma i szkic karty informacyjnej (KIP) pobierają się
  jako RTF do Worda, lista jako RTF albo CSV. Czego program nie wie, zostaje w nawiasie „do uzupełnienia”.
  Stan prawny sprawdzony 27.12.2026 w tekstach z api.sejm.gov.pl — wykaz aktów: `ACTS` w `js/dokumenty.js`.
  Nie otwierano: Prawa geologicznego i górniczego, ustawy o transporcie kolejowym, Prawa energetycznego i KPA.
  Czy przebudowa mostu wymaga pozwolenia i czy potrzebna jest decyzja środowiskowa, rozstrzyga urząd.
- **Opłaty urzędowe** (`js/oplaty.js`): kwota przy każdym wniosku i suma na liście, w Wordzie, Excelu i raporcie. Źródła: wykaz do ustawy
  o opłacie skarbowej, Prawo wodne art. 398 ze stawkami z Monitora Polskiego, Prawo geodezyjne tabele 11 i 16, ustawa o ochronie przyrody.
  Przy drodze publicznej program zakłada, że wnioskuje jej zarządca (zwolniony z opłaty skarbowej). **Raz w roku** dopisz nową stawkę
  wodnoprawną do `WATER`: obwieszczenie na kolejny rok wychodzi w Monitorze Polskim do 31 października. Most liczony jest jako „inna budowla” (155 zł).
- **Sieci i kolizje** (`js/sieci.js`, `js/netdraw.js`): sieci z GESUT (położenie przybliżone, bez głębokości) i wpisane
  ręcznie (z głębokością) porównywane z fundamentami i wykopem. Wykop: 1,0 m zapasu na pracę i skarpa 1:1 — założenie.
  Wynik na elewacji, rzucie, w DXF (warstwa QM_SIECI), w kontrolach i raporcie; „Przesuń podporę poza sieci”
  szuka najbliższego wolnego miejsca. Wymaganych odległości od sieci program nie podaje — określa je właściciel sieci.
- **Budowa i kalendarz** (`js/budowa.js`, `js/kalendarz.js`): zakładka „Budowa” w oknie „Dokumenty” liczy czas robót z ilości
  i założonych wydajności (`RATES`, bez źródła, każdą robotę można zmienić), z przerwą zimową 15.12–1.03, i rozkłada koszt netto
  na lata. „Terminy do kalendarza” zapisuje zgody i roboty do pliku .ics z przypomnieniem tydzień wcześniej.
- **Pliki z dysku** (`js/folder.js` reguły, `js/folderui.js` widok): zakładka „Pliki” w oknie „Dokumenty” przegląda wskazany folder
  z podfolderami. Dokument rozpoznaje po nazwie, początku treści (PDF, DOCX, TXT, RTF) albo nazwie podfolderu i proponuje etap;
  sam wniosek to „w toku”, decyzja „gotowe”. Zapis na liście dopiero po kliknięciu. Wykrywa pliki puste, uszkodzone, z hasłem,
  powtórzone (SHA-256) i starsze wersje. Pliki nie opuszczają komputera, a ich nazwy nie trafiają do projektu ani do linku.
  Chrome i Edge używają `showDirectoryPicker`, pozostałe przeglądarki pola `webkitdirectory`. Limit: 3000 plików.
  Archiwa ZIP (`js/zip.js`) otwiera w pamięci, także zagnieżdżone (do 3 poziomów); limity: 60 MB na plik, 400 MB na przegląd.
  RAR, 7z i ZIP64 trzeba rozpakować ręcznie. ZIP przyjmuje też okno „Przetarg” (bierze z niego OPZ, SWZ, PFU i ogłoszenie).
- **Moje projekty** (`js/projekty.js`): każdy most ma własny zapis w przeglądarce (`quickmost.p.<id>`), z wariantami. Szablon,
  plik, link i przetarg zaczynają nowy projekt zamiast nadpisywać otwarty (wyjątek: nietknięty szablon). Kopia wszystkich
  projektów to jeden plik JSON, wczytuje się w menu „Pliki i eksport”.
- **Profil terenu w osi mostu** (menu „Pliki i eksport” → CSV): co 1 m teren, niweleta, spód konstrukcji i prześwit,
  w m n.p.m. gdy teren jest z NMT (inaczej względnie) — do Excela albo Civil 3D.
- **Rzut z góry** (`js/plan.js`): przełącznik „Elewacja / Rzut z góry” nad rysunkiem. Pomost z jezdnią, chodnikami
  i liniami pasów, podpory (ukośne przy skosie), przyczółki, oś, przeszkoda, zasięg wody, podziałka.
  Z lokalizacją z Geoportalu rzut leży na ortofotomapie z działkami (WMS ORTO + KIEG, EPSG:3857), północ u góry.
  Rzut jest też w raporcie PDF.
- **Most z dokumentów przetargu** (przycisk „Przetarg”, `js/tender.js`, `js/tenderui.js`, `js/docread.js`):
  wczytanie OPZ / SWZ / PFU w PDF (pdf.js, `vendor/pdfjs/`), DOCX albo TXT, albo wklejony tekst — wszystko
  w przeglądarce, nic nie jest wysyłane. Model buduje się od razu po wybraniu pliku: most z parametrów dokumentu,
  a gdy są działki — ULDK, most na osi drogi nad rzeką z dokumentu (OSM), teren i działki z Geoportalu
  (na prawdziwym przykładzie z Brdą: ok. 30 s). Środek szukania = najmniejsza z działek (działka rzeki bywa długa na km). Wyszukuje m.in. rodzaj obiektu, konstrukcję, przeszkodę, układ przęseł,
  szerokości jezdni i chodników, skos, prześwit, działki i obręb, zakres opracowań. Tabela znalezisk z fragmentem
  dokumentu i ptaszkami; „Pokaż działki na mapie” szuka działek w ULDK (`GetParcelByIdOrNr`, „obręb nr”).
  Gdy dokument nie ma działek (typowa SWZ), miejsce szukane jest po nazwach: miejscowość (UUG `GetAddress`; przy kilku
  wsiach o tej samej nazwie wygrywa ta, której gmina / powiat występuje w tekście — tylko od początku słowa) →
  w promieniu 6 km przecięcie rzeki z dokumentu z drogą o numerze z dokumentu (`ref`/`unsigned_ref` w OSM) → dalej jak wyżej.
  Sprawdzone na prawdziwej SWZ (kładka nad Chrząstową, DP 2546G, Barkowo): pełny model w ok. 35–45 s.
  Nowy przetarg czyści teren i działki poprzedniego miejsca; bez wymiarów w dokumentach przęsła dzielone od nowa wg długości.
  Okno (grudzień 2026): pole do przeciągania plików, pasek kroków (Dokumenty → Most → Miejsce), każdą wartość można
  poprawić w polu (lista przęseł „12 + 18 + 12”, liczby z jednostką, listy wyboru), a najważniejsze brakujące pola
  (konstrukcja, długość, szerokość jezdni) są puste do wpisania. Obok: dane ogłoszenia o zamówieniu (BZP / e-Zamówienia —
  zamawiający, numer ogłoszenia, identyfikator ocds, termin ofert, okres realizacji, wadium, kody CPV, rodzaj zamówienia:
  dokumentacja / roboty / zaprojektuj i wybuduj), lokalizacja i zakres opracowań. „Nazwa zamówienia: …” z ogłoszenia
  ma pierwszeństwo jako tytuł; rzeka także w miejscowniku („na rzece Brdzie” → Brda, `locativeToNom`).
  Skany (PDF bez tekstu) i .doc nie są czytane.
- **Wycena projektu (dokumentacji)** w panelu wyników (`js/fee.js`, `js/feeui.js`): metoda z rozporządzenia MRiT
  z 20.12.2021 (Dz.U. 2021 poz. 2458): WPP = W% × WRB (§ 10 ust. 1), wskaźniki z części III załącznika (obiekty
  mostowe, kat. I 3,0–4,5%, II 4,5–6,0%, III 5,5–7,5%), podział na koncepcję / PB / PW (§ 10 ust. 6–7), drogi
  dojazdowe z części II.B, pozycje poza wskaźnikiem (§ 10 ust. 5) jako kwoty wpisywane ręcznie. WRB = koszt mostu
  bez 15% rezerwy. To metoda zamawiającego do oszacowania wartości zamówienia, nie cennik projektantów.
- **Most na osi drogi** (okno „Lokalizacja”, `js/osm.js`): drogi, rzeki i wody z OpenStreetMap (Overpass API),
  wybór miejsca, gdzie droga przecina rzekę (albo najbliższej drogi), most ustawiony wzdłuż osi drogi o długości
  ≈ szerokość wody + 12 m. Drogi i woda z OSM są zapisywane w projekcie i rysowane na rzucie z góry.
  Zapytanie z geometrią przyciętą do prostokąta ±250 m (cały wielokąt rzeki to kilometry punktów i przekroczenie czasu);
  główny serwer overpass-api.de bywa przeciążony (2026-12-21: 32–40 s albo 502), więc po 6 s pytamy też
  serwer zapasowy maps.mail.ru i bierzemy pierwszą poprawną odpowiedź (limit 60 s).
- **Podpory wg WR-M** (`calc.js`: `WRM`, `abutmentShape`, `pierShape` — jeden opis dla 3D, elewacji, DXF, ilości i raportu).
  Wymiary z kart „Katalogu typowych drogowych obiektów mostowych i przepustów” WR-M-21-1, odczytane z rysunków kart
  w projekcie `~/kreator-mostow/zrodla/WR-M-21-1.pdf`: przyczółek masywny typ 1 **Z8-PH9** (s. 198: korpus 1,10 m,
  cios 0,35 m, ścianka zaplecza 0,30 m, wspornik pod płytę przejściową, ława 5,50 × 1,10 m, teren 1,0 m nad ławą),
  przyczółek kładki **Z8-PK** (s. 203), skrzydło podwieszone **Z8-SM** (s. 204: gr. 0,5 m, spód 1:1, koniec 1,0 m),
  filary **Z9-FP1** (s. 210: ściana gr. 1,00 m, zaostrzone końce, szerokość = rozstaw skrajnych łożysk + 1,70 m),
  **Z9-FS1** (s. 213: 3 słupy Ø1,2), **Z9-FS3** (s. 215: 2 słupy Ø1,3), **Z9-FSK** (s. 216: słup kładki Ø1,0
  z głowicą 2,40 × 1,20 m). Przy więcej niż 3 łożyskach słupy dostają oczep — jego wymiary są przyjęte (katalog go nie ma).
  Reguły z WR-M-11 v02 (sprawdzone w tekście 2026-12-21): stożek nasypu 1:1,5 (6.3 (8)) przechodzący ≥ 0,5 m pod ławą
  podłożyskową (6.3 (7)), skrzydło ≤ 5,0 m (6.3 (5)), bez skrzydeł wspornikowych na terenach zalewowych (6.3 (6)),
  płyta przejściowa Lpp ≥ 0,6·Hpp i ≥ 4,0 m, gr. 0,30 m, spadek 10% (6.6; fundament bezpośredni), jedno przęsło
  przy świetle ≤ 30 m (4.2 (3)), podpory w wodzie pełnościenne (4.2 (4)). Karty są dla wysokości 7–9 m i piasku
  średniego ID = 0,5 — przekrój karty przenosimy na wysokość z terenu, fundamenty są orientacyjne.
  W 3D nasyp jest powierzchnią nad terenem: korona drogi między skrzydłami + stożek (naroża jako ćwiartki stożka),
  pod pomostem umocniony kostką, dalej trawa.
- **Podgląd linku** (Open Graph): `img/og.png` 1200×630 i opisy w `index.html` / `app.html`.
- Działki z ULDK pobierane po 6 zapytań naraz, z limitem czasu i ponowną próbą (usługa bywa nierówna: 0,2–10 s).
- **Układ edytora** (runda 18): pasek z grupami (Szablony / Przetarg / Lokalizacja / Warianty, cofnij–ponów, widok),
  pliki i eksport (JSON, CSV, DXF, PNG) w jednym menu `popover` (warstwa nad stroną — panele go nie ucinają), wyróżniony
  tylko „Raport PDF”. Ikony to własne SVG (jedna grubość linii), nie znaki Unicode.
  Od grudnia 2026 (runda „nowy układ”): rysunki zajmują większość ekranu, nad nimi pasek stanu (koszt, wskaźniki —
  te, które się nie mieszczą, chowają się w całości; licznik kontroli otwiera listę kontroli; „Tańszy układ”),
  po prawej jeden panel-inspektor z przełącznikiem Parametry / Wyniki (`showInspector`, `data-mode`). Parametry:
  kategorie w jednym rzędzie nad polami; Wyniki: Kontrole / Koszt / Projekt / Statyka. Na telefonie pasek stanu
  u góry i zakładki na dole. `window.__qm.reveal(selektor)` otwiera miejsce z danym elementem (używają go testy).
- **Przepust zamiast mostu** (runda 19, typ „Przepust / mały most (WR-M Z1)”, `js/culvert.js`, `js/culvertdraw.js`):
  katalog WR-M-21-1, zeszyt Z1 (przeszkody 0,8–5 m szerokości, do 4 m wysokości, klasa obciążenia I, C40/50) —
  karty Z1-2 okrągłe (s. 34), Z1-3 skrzynkowe (s. 35), Z1-4 dwudzielne 2 × U (s. 36), Z1-5 małe mosty ramowe (s. 37),
  momenty z Tab. Z1-9…Z1-12 (s. 30); dane przepisane z tekstu i obrazów stron 2026-12-21, razem 29 pozycji.
  „Auto” wybiera pozycję z najmniejszą ilością betonu na metr, która ma dość światła (szerokość przeszkody, wymagany
  prześwit) i naziom hn ≤ hn max z karty. Długość = korona drogi + skarpy 1:1,5 do głowic, prefabrykaty w pełnych
  elementach 0,99 m. Rysunki: widok na wlot (części w nasypie przerywaną), przekrój podłużny jak karta Z1-1, rzut
  schematyczny, 3D, DXF, raport. **Przyjęte bez źródła** (`CULVERT_ASSUMED`): głowice gr. 0,40 m, szersze o 0,75 m,
  podsypka 0,30 m, dno 0,30 m pod dnem cieku, ceny prefabrykatów i podsypki.
- **Hydraulika przepustu** (runda 20, `js/hydro.js`, sekcja „Hydraulika przepustu” przy cieku) wg wytycznych
  **WR-M-12** „Wytyczne obliczania świateł drogowych mostów i przepustów hydraulicznych” (wersja 01 od 2021-03-02,
  wzorce rekomendowane przez MI — dobrowolne, nie przepis; tekst `~/kreator-mostow/zrodla/WR-M-12.txt`, sprawdzony
  2026-12-21): przepływ miarodajny Q1% (4.4 (2)), sześć typów pracy przepustu ze wzorami 6.2.2.1–6.2.7.1
  (wlot niezatopiony / zatopiony, ruch rwący / spokojny, dławiony wylot), μ = √(1/(1+ζ)) i ζ wlotu (6.1),
  straty na długości (6.1.2), zastępcze n dla ramy z naturalnym dnem (6.1.3), prędkość ≤ 3,5 / 3,0 m/s (4.12 (7)),
  najmniejszy przewód dla klasy drogi i długości (4.12 (8)–(10)), spadek dna ≥ 0,5% (4.12 (4)), spiętrzenie
  do brzegu koryta (4.12 (12)), przypadek niezalecany 6.2 (4). „Auto” bierze tylko przepusty spełniające te warunki;
  gdy żaden nie spełnia — największy otwór i błąd w kontrolach. **Uproszczenia:** prędkość dopływu v1 = 0
  (wyższe spiętrzenie, po bezpiecznej stronie), kolejność rozpoznawania typów nasza (rys. 6.2.8.1 to obrazek),
  szorstkość przyjęta (beton 0,014, naturalne dno 0,030), bez rozmyć i umocnień za wylotem (6.3).
  Rozporządzenie Dz.U. 2022 poz. 1518 (tekst otwarty 2026-12-21, z poprawką Dz.U. 2025 poz. 1352) dzieli przepusty
  na hydrauliczne, techniczne i dla zwierząt (§ 98 ust. 3), ale nie podaje wymagań hydraulicznych — stąd WR-M-12.
  Most nad ciekiem ≤ 5 m dostaje podpowiedź „porównaj z przepustem” (diagram doboru WR-M-21-1, 1–5 m → Z1).
- **Hydraulika mostu** (runda 21, `js/bridgehydro.js`, `calc.bridgeHydro`, sekcja „Hydraulika mostu” nad rzeką) wg
  WR-M-12 (tekst sprawdzony 2026-12-21): przepływ miarodajny Q0,5% (4.4 (1)); światło brutto liczone między skarpami
  stożków 1:1,5 na poziomie wody (definicja s. 10), światło = brutto − filary w wodzie. Dwa przypadki:
  **dno rozmywalne** (domyślne) — 5.3.1 dla koryta zwartego (5.1 (8)): przy Qg = Qm wzór 5.3.1.16 daje stopień
  rozmycia P = (L/Bo)^(−2/3), warunek P ≤ Pmax z tab. 5.2.1 (kolumna „fundament nieopływowy”) → L ≥ Bo·Pmax^(−3/2);
  **dno nierozmywalne / umocnione** — wzór 5.3.2.1 L = Qm/(μm·hmn·v), μm z tab. 5.3.2.1 albo dla filarów
  (0,78 + 0,021√L zaokrąglone, 0,85 + 0,014√L zaostrzone, 0,99 przy L > 100 m, −0,05 przy lodzie i L < 30 m),
  v = min(vkr = √(g·h), vnr·h^(1/5) z tab. 5.2.2/5.2.3 albo vd z tab. 5.2.4) — z przedziałów tablic bierzemy dolną
  wartość. Do tego: spód konstrukcji ≥ 1,0 m (nizinne) / 2,0 m (podgórskie, górskie) nad wodą (4.5 (1)), światło
  brutto ≥ szerokość koryta (4.2 (14)), +15% światła na ciekach górskich i podgórskich, jedno przęsło do 25 m i przęsło
  ≥ 25 m nad korytem (4.11 (3)), lód: Q +15% przy L < 30 m i przęsła ≥ 1/10 koryta (4.9), długość umocnień brzegów (4.8 (1)).
  Przycisk **„Dopasuj most”** wydłuża przęsła (rzeka zostaje na środku) i podnosi niweletę co 5 cm, aż warunki
  są spełnione. Elewacja pokazuje wodę Q0,5% przerywaną linią z zapasem pod spodem. **Uproszczenia:** koryto zwarte
  zamiast pełnej metody z terenami zalewowymi (5.3.1 (5)–(6) — daje dłuższy most, po bezpiecznej stronie), μm z bieżącego
  światła bez iteracji, bez wybojów przy filarach (5.4) i spiętrzenia (5.5).
- **Arkusz koncepcji A3** (runda 21, `js/sheet.js`, menu „Pliki i eksport” → „Arkusz koncepcji PDF A3”): jedna
  strona A3 pozioma (`@page sheetA3`, nazwana strona CSS) — elewacja / widok na wlot i przekrój **w prawdziwej skali**
  (rysunki SVG są w metrach; wybierana najmniejsza typowa skala 1:20…1:5000, przy której rysunek mieści się w polu;
  przy przewyższeniu pionowym podpis „skala pozioma”), rzut schematyczny, obraz 3D, dane obiektu, koszt z podziałem,
  uwagi z kontroli (najpierw błędy i ostrzeżenia) i tabliczka (obiekt, stadium KONCEPCJA, nr K-01, skale, data,
  puste pola Opracował / Sprawdził). Test: `tests/sheet_pdf.mjs` drukuje arkusz przez Chromium do PDF,
  `run_browser.sh` sprawdza `pdfinfo`: 1 strona, A3 pozioma.
- **Skrypt do nakładki Kreator Mostów** (runda 21, `js/cadexport.js`, menu „Pliki i eksport” → „Skrypt … SCR”):
  plik `.scr` z odpowiedziami na pytania poleceń nakładki AutoCAD-a `~/kreator-mostow` — MOST_PRZEKROJ (belki Z5,
  układ własny: jezdnia i chodniki z modelu), MOST_PODLUZNY (jedno przęsło, posadowienie, spadek ≥ 1%), MOST_FILAR
  (Z9-FP1), MOST_Z6 (Z6-RL 20–40 m), MOST_PRZEPUST (Z1-2 / Z1-3, wariant i naziom). Nakładka zna tylko karty katalogu,
  więc wybierana jest najbliższa karta (Z5 ± 1,5 m, Z6 ± 2,5 m) z ostrzeżeniem; reszta (płytowy, żelbetowy, kładka,
  Z1-4, Z1-5) — komunikat „do narysowania ręcznie”. Plik: ASCII, CRLF, bez pustych linii (w AutoCAD-zie pusta linia =
  Enter). Od 2026-12-23 pobierany jako **plik `.lsp`** (`cadexport.lspText`): Chrome/Edge blokują pobieranie `.scr`
  (to też rozszerzenie wygaszacza ekranu, czyli programu) — także wewnątrz `.zip` („Niepotwierdzony NNN.crdownload”),
  a `SCRIPT` zawsze dokleja `.scr` (plik `.txt` nie działa — sprawdzone w AutoCAD 2024). Plik `.lsp` po wczytaniu
  zapisuje skrypt `qm_kreator.scr` w `TEMPPREFIX` i uruchamia go `(command "_.SCRIPT" ...)`; bez wczytanej nakładki
  tylko wyświetla komunikat. Mechanizm sprawdzony w accoreconsole 2024 (zapisany skrypt identyczny z `.scr`,
  wykonany do końca). Użycie: `APPLOAD` → kreator-mostow.lsp, potem `APPLOAD` → pobrany plik .lsp (AutoCAD zapyta o plik spoza zaufanych lokalizacji —
  „Wczytaj raz”). **Sprawdzone 2026-12-21 w AutoCAD 2024 (accoreconsole)** na kopii szablonu biura: 5 skryptów,
  każda odpowiedź trafia w swoje pytanie, rysunki bez błędów LISP (audyt ezdxf 0 błędów). Klasa drogi do filara
  bierze się z pola „klasa drogi” hydrauliki przepustu (domyślnie D).
- **Opis techniczny** (runda 21, `js/opis.js`, menu „Pliki i eksport” → „Opis techniczny Word (RTF)”): opis koncepcji
  z modelu — przedmiot (z działkami z Geoportalu), podstawy (tylko dokumenty, z których program faktycznie korzysta),
  uwarunkowania, rozwiązanie konstrukcyjne (układ, przekrój, ustrój, karty podpór, posadowienie, niweleta), hydraulika
  WR-M-12, obliczenia wstępne, koszt, wszystkie błędy i ostrzeżenia z kontroli, zastrzeżenia. RTF = zwykły tekst ze
  znacznikami, Word otwiera go jak dokument (polskie litery jako `\uNNNN?`). Sprawdzone 2026-12-21: Word (COM) →
  PDF, 2 strony A4, nagłówki, listy i tabele poprawne.
- **Dylatacje wg WR-M-71** (runda 21, `js/joints.js`, pole „Punkt stały” w sekcji Przęsła i podpory): przesuw
  każdego końca = α · Δt · odległość od punktu stałego (tab. 5.2.1: beton 10·10⁻⁶ / 65 °C, stal 12·10⁻⁶ / 100 °C,
  zespolona 10·10⁻⁶ / 100 °C), przy przęśle ≥ 50 m + obrót 0,003 rad × wysokość ustroju (5.2 (4)–(5)); typ
  zabezpieczenia z tab. 5.2.2 (uciąglenie 5, asfaltowe 40, mechaniczno-asfaltowe 70, jednomodułowe 80,
  wielomodułowe n × 80 / palczaste do 800 mm; 150 mm tylko dla kładek — przypis 1). Wynik w kontrolach i w opisie
  technicznym. Pominięte: skurcz/pełzanie (5.2 (6) — przy montażu po 3/6 mies.), hamowanie i wiatr. Cena dylatacji
  w kosztorysie bez zmian (jedna stawka za metr). Na elewacji: symbole łożysk (pełny trójkąt = nieprzesuwne,
  trójkąt z kreską = przesuwne) i przesuw dylatacji przy końcach. Przy okazji: napisy wymiarów mają białą obwódkę,
  a w małej skali (arkusz 1:1000) pole rysunku powiększa się w górę, żeby napisy nie były ucięte; arkusz A3 po
  takim powiększeniu ponownie ustawia wymiary w mm, więc skala zostaje dokładna w obu kierunkach (test).
- **Odwodnienie pomostu wg WR-M-71 10.2.2** (runda 21, `deckDrainage` w `js/calc.js`): wpusty przy obu krawężnikach
  co ≤ 15 m (spadek ≤ 2,0%) albo ≤ 25 m (spadek > 2,0%), przy pochyleniu > 5% po 2 dodatkowe przed dylatacją;
  liczba trafia do kosztorysu (wcześniej stałe 15 m) i do kontroli. **Uwaga:** w wytycznych oba warunki p. (7)
  zapisano „większym niż 2,0%” — to literówka, przyjęta interpretacja jest napisana w komunikacie.
- **Zestawienie łożysk wg WR-M-71 rozdz. 4** (runda 21, `js/bearings.js`): w zakładce Statyka i w opisie
  technicznym (4.7) tabela dla każdej linii podpór — liczba łożysk, układ wg 4.2 (6) (na linii punktu stałego
  1 nieprzesuwne + prowadzone wzdłuż osi podpory; na pozostałych 1 prowadzone wzdłuż mostu + swobodne), reakcja
  max/min na łożysko z obwiedni MES (równy podział) i przesuw od temperatury. Nowa kontrola: **odrywanie** —
  R min < 0 (stałe × 1,0, ruch tylko tam, gdzie odciąża) to błąd wg 4.3 (12) „nie dopuszcza się naprężeń
  rozciągających w łożyskach” (np. przęsła 40 + 8 m). Generator RTF obsługuje teraz tabele z dowolną liczbą kolumn.
  Tabela jest też w raporcie PDF, a w DXF elewacji opisy „łoż. nieprzesuwne / przesuwne ±X mm” nad każdą podporą
  i typ dylatacji przy końcach (warstwa QM_OPIS).
- **Bariery ochronne wg WR-M-71 12.2** (runda 21, `js/barriers.js`): nowe pole „Klasa drogi na obiekcie” w sekcji
  Przekrój (to samo pole co klasa drogi przepustu; ustawia je też odczyt przetargu, np. „klasa Z” → GP/G/Z).
  Kontrole: lico bariery od krawędzi pasa ruchu (= opaska) ≥ 1,00 m (A, S, GP, G, Z) / 0,75 m (L, D) na krawędzi
  obiektu, ≥ 0,50 m gdy bariera oddziela chodnik (12.2 (3)–(4)); długość czynna bariery skrajnej 60 / 40 / 28–48–60 m
  wg klasy i prędkości (12.2 (6)) i ile trzeba dołożyć na dojazdach. Klasa trafia też do filara w skrypcie Kreatora.
- **Dostęp dla utrzymania** (runda 21, `js/access.js`): schody skarpowe dla obsługi wg WR-M-71 rozdz. 18 przy każdym
  przyczółku — z pobocza do podnóża skarpy i (gdy pod obiektem jest stożek) z terenu do odsadzki dla dostępu do
  łożysk (18.1 (4)); liczba stopni ≤ 18 cm / ≥ 27 cm, długość biegu na skarpie 1:1,5, balustrada przy H > 1,0 m.
  W kontrolach i w opisie technicznym (4.8); bez ceny w kosztorysie (brak źródła ceny). Gdy na obiekcie nie ma
  chodnika — ostrzeżenie o chodniku dla obsługi ≥ 0,90 × 1,90 m (WR-M-11 8.3).
- **Zestawienie wyposażenia** (runda 21, `js/equipment.js`): jedna tabela — łożyska z podziałem na nieprzesuwne /
  prowadzone / swobodne, dylatacje (typ, długość, przesuw), bariery na obiekcie i dołożenie na dojazdach,
  balustrady, wpusty, izolacja, nawierzchnia, schody dla obsługi. W raporcie PDF, w opisie technicznym (4.9)
  i na końcu CSV. Nic nie liczy od nowa — zbiera wyniki modułów, które mają źródła.
- **Kontrole: najpierw problemy** (runda 21): lista sortowana błędy → ostrzeżenia → w porządku, a przełącznik
  „tylko uwagi” chowa pozycje w porządku (wybór pamiętany w przeglądarce).
- **Wycena projektu w raporcie PDF i CSV** (runda 21): sekcja „Wycena projektu (dokumentacji)” w raporcie mostu
  i przepustu (kategoria, W%, fazy, dodatki, netto/VAT/brutto) i te same pozycje na końcu CSV — liczone tą samą
  funkcją `designFee` co karta w wynikach.
- Wersja na telefon: dolne zakładki Parametry / Rysunek / 3D / Wyniki, większe uchwyty dla palca;
  na średnich ekranach pasek przycisków przewija się zamiast chować przyciski.

## Przepisy (sprawdzone 2026-12-18 w tekście aktu z API Sejmu)

Rozporządzenie Ministra Infrastruktury z 24 czerwca 2022 r. w sprawie przepisów techniczno-budowlanych
dotyczących dróg publicznych (Dz.U. 2022 poz. 1518, zmiana: Dz.U. 2025 poz. 1352 — nie zmienia poniższych):
- § 80 ust. 1 — wysokość skrajni jezdni: 5,00 m (klasa A, S), 4,50 m (GP, G, Z, L, D); ust. 2 — zmniejszenie
  np. do 4,20 m tylko w trudnych warunkach / przy nieprzebudowywanych obiektach, za zgodami.
- § 29 — chodnik ≥ 1,80 m; w trudnych warunkach ≥ 1,00 m z miejscami do wymijania.
- § 42 ust. 4 — droga dla pieszych i rowerów ≥ 3,00 m; na moście lub wiadukcie dopuszcza się ≥ 2,50 m.

Prześwit nad wodą (domyślnie 1,0 m): to nie przepis, tylko wytyczne WR-M-12 4.5 (1): 1,0 m nad wodą miarodajną
dla rzek nizinnych, 2,0 m dla rzek podgórskich i potoków górskich; dla mostów woda miarodajna Q0,5% (4.4 (1)).
Ostatecznie — pozwolenie wodnoprawne / warunki zarządcy wód. Kopie aktów: `.claude_tmp/law/`.

- Spadek podłużny niwelety (±8%): dwa uchwyty na końcach mostu, różne wysokości podpór, prześwit w najniższym
  punkcie nad przeszkodą, kontrola spadku dla pieszych (§ 31: max 6%).
- Osiadanie podpór (domyślnie 10 mm, każda osobno, γ = 1,2) i różnica temperatur góra–dół pomostu
  (PN-EN 1991-1-5 tabl. 6.1: beton +15/−8 K, zespolone +15/−18 K, γ·ψ₀ = 0,9) w obwiedni belki ciągłej.
  Wartości ΔT podane z pamięci normy — do sprawdzenia z załącznikiem krajowym.

## Ceny — źródła porównawcze (sprawdzone 2026-12-18)

Aktualnych (2024–26), darmowych cen jednostkowych robót mostowych nie znaleziono (bieżące dane są w płatnych
Sekocenbud / Orgbud; kosztorysy w przetargach publikowane są zwykle bez cen). W edytorze przy każdej pozycji
jest cena porównawcza:
- S10 — Sekocenbud, ceny 2010: https://inzynierbudownictwa.pl/ceny-robot-i-ich-struktura-w-obiektach-mostowych/
- KIO25 — ceny materiałów z przetargu GDDKiA 2025 (wyrok KIO 909/26): https://orzeczenia.uzp.gov.pl/Home/PdfContent/34020?Kind=KIO
- Koszt całych inwestycji (zł/m² pomostu, z dojazdami itp.): Narew-Wizna DK64 ~18 tys., Piła DK10 ~13 tys.,
  Zimnodół DK94 ~21,5 tys., kładka Modlnica nad S52 ~21 tys. (inzynierbudownictwa.pl, radiokrakow.pl).
  Szacunek QuickMost liczy sam obiekt, więc wychodzi niżej (ok. 7–9 tys. zł/m²).

**Ceny jednostkowe w `js/calc.js` (`DEFAULT_PRICES`) to założenia orientacyjne, nie sprawdzone ceny
rynkowe.** Wskaźniki zbrojenia i przekroje belek też są uproszczone — to narzędzie do wczesnej koncepcji.

## Pliki

- `index.html` + `js/landing.js` — strona startowa z działającym demo.
- `app.html` + `js/app.js` — edytor.
- `js/calc.js` — obliczenia (bez przeglądarki, testowalne w Node).
- `js/elevation.js`, `js/section.js`, `js/view3d.js` — rysunki i 3D.
- `js/culvert.js` (katalog przepustów Z1, dobór, ilości, kontrole), `js/culvertdraw.js` (rysunki i DXF przepustu),
- `js/hydro.js` (hydraulika przepustu), `js/bridgehydro.js` (hydraulika mostu) — obie wg WR-M-12.
- `js/dokumenty.js` (reguły: jakie dokumenty, terminy, podstawy), `js/docsui.js` (okno „Dokumenty”), `js/pisma.js` (pisma i listy),
- `js/sieci.js` (kolizje sieci z fundamentami), `js/netdraw.js` (sieci na rysunkach).
- `js/optimize.js` — „Znajdź tańszy układ przęseł” (przegląd typów i podziałów przęseł).
- `js/model.js` — szablony, zapis, link.
- `vendor/three/` — lokalna kopia Three.js r170 (licencja MIT).
- `vendor/leaflet/` — lokalna kopia Leaflet 1.9.4 (mapa, licencja BSD-2).
- `js/geo.js` (Geoportal: NMT, ULDK, UUG, przeliczenie współrzędnych), `js/site.js` (okno mapy),
  `js/variants.js`, `js/help.js`, `js/chart.js`.

## Testy

```
bash tests/install.sh      # raz: playwright-core do testu w przeglądarce
bash tests/run_tests.sh
bash tests/run_geo.sh --online   # przeliczenia współrzędnych + prawdziwe usługi Geoportalu
bash tests/run_projekty.sh # „Moje projekty”: przejście ze starej wersji, linki
bash tests/run_folder.sh   # zakładka „Pliki”: przegląd folderu
bash tests/run_browser.sh  # wymaga Chromium z Playwright w ~/.cache/ms-playwright (łączy się też z Geoportalem)
```

Pierwszy sprawdza statykę i koszty (wzory z tablic Winklera), drugi klika edytor w prawdziwej przeglądarce
i zapisuje zrzuty do `tests/screens/`.
