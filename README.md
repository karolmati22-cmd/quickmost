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
- Czego nie ma: temperatura, osiadania, fazy budowy (prefabrykaty najpierw jako belki swobodne), skurcz
  i pełzanie, zmęczenie, naprężenia w SLS dla strunobetonu, płyta pomostu, podpory i fundamenty (tylko wskaźniki).
- Ilości i koszt na żywo, różnica kosztu po każdej zmianie, własne ceny, eksport CSV do Excela.
- Szablony, cofnij/ponów (Ctrl+Z / Ctrl+Y), zapis w przeglądarce, plik JSON, link z projektem w adresie,
  eksport PNG widoku 3D.

- Prefabrykaty (belki strunobetonowe): ciężar belek i płyty liczony na przęsłach swobodnych (faza budowy),
  wyposażenie i ruch na belce ciągłej.
- Raport PDF (przycisk „Raport PDF” albo Ctrl+P → „Zapisz jako PDF”): parametry, elewacja, przekrój, 3D,
  kontrole, statyka, kosztorys.
- Walidacja pól (zakresy, liczba przęseł ≤ 15), zabezpieczenie przed zepsutym plikiem/linkiem,
  historia „cofnij” zapamiętana po odświeżeniu (30 kroków).

## Przepisy (sprawdzone 2026-12-18 w tekście aktu z API Sejmu)

Rozporządzenie Ministra Infrastruktury z 24 czerwca 2022 r. w sprawie przepisów techniczno-budowlanych
dotyczących dróg publicznych (Dz.U. 2022 poz. 1518, zmiana: Dz.U. 2025 poz. 1352 — nie zmienia poniższych):
- § 80 ust. 1 — wysokość skrajni jezdni: 5,00 m (klasa A, S), 4,50 m (GP, G, Z, L, D); ust. 2 — zmniejszenie
  np. do 4,20 m tylko w trudnych warunkach / przy nieprzebudowywanych obiektach, za zgodami.
- § 29 — chodnik ≥ 1,80 m; w trudnych warunkach ≥ 1,00 m z miejscami do wymijania.
- § 42 ust. 4 — droga dla pieszych i rowerów ≥ 3,00 m; na moście lub wiadukcie dopuszcza się ≥ 2,50 m.

Niezweryfikowane (nie otwierano tekstu przepisu): prześwit nad wodą (domyślnie 1,0 m) — przyjąć z operatu
wodnoprawnego / warunków zarządcy wód. Kopie aktów: `.claude_tmp/law/`.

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
- `js/model.js` — szablony, zapis, link.
- `vendor/three/` — lokalna kopia Three.js r170 (licencja MIT).

## Testy

```
bash tests/install.sh      # raz: playwright-core do testu w przeglądarce
bash tests/run_tests.sh
bash tests/run_browser.sh  # wymaga Chromium z Playwright w ~/.cache/ms-playwright
```

Pierwszy sprawdza statykę i koszty (wzory z tablic Winklera), drugi klika edytor w prawdziwej przeglądarce
i zapisuje zrzuty do `tests/screens/`.
