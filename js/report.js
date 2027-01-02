// report.js — raport do druku / zapisu jako PDF (przeglądarka: Drukuj -> Zapisz jako PDF).
// Raport budujemy w ukrytym bloku #report; przy drukowaniu CSS pokazuje tylko jego.
import * as C from './calc.js';
import { feeTotal, range } from './oplaty.js';
import { renderElevation } from './elevation.js';
import { renderSection } from './section.js';

import { costChartHTML } from './chart.js';
import { siteMapUrls } from './site.js';
import * as OT from './otoczenie.js';
import { buildPlan } from './budowa.js';
import { renderPlan } from './plan.js';
import { culvertStatics } from './culvert.js';
import { designFee, FEE_ACT, LEVELS } from './fee.js';
import { wrbOf } from './feeui.js';
import { equipment } from './equipment.js';
import { docList, procedure, schedule, PROCS, STAGES, STATUS, LAW_DATE } from './dokumenty.js';
import { netCollisions, NET_LEVELS } from './sieci.js';

const fmt = (v, d = 2) => C.round(v, d).toLocaleString('pl-PL');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Sekcja „Wycena projektu (dokumentacji)” — te same liczby co karta w panelu wyników (js/fee.js)
function feeSection(m, k, g) {
  const r = designFee(m, wrbOf(k), g);
  const row = (a, b) => `<tr><td>${a}</td><td class="num">${b}</td></tr>`;
  return `
  <h2>Wycena projektu (dokumentacji)</h2>
  <table class="r-tab two">
    ${row(`${r.catInfo.label} (${esc(r.cat === r.auto.cat ? r.auto.why : r.catInfo.desc)}), ${LEVELS[r.level]}`, `W = ${fmt(r.W, 2)}%`)}
    ${row('Planowany koszt robót obiektu (bez rezerwy)', C.fmtPLN(r.wrb))}
    ${r.road ? row(`${esc(r.road.label)}: ${fmt(r.road.W, 2)}% × ${C.fmtPLN(r.road.wrb)}`, C.fmtPLN(r.road.value)) : ''}
    ${r.phases.map(p => row(`${p.label} (${fmt(p.pct, 1)}%)`, C.fmtPLN(p.value))).join('')}
    ${r.extras.filter(e => e.value > 0).map(e => row(esc(e.label), C.fmtPLN(e.value))).join('')}
    <tr class="sumrow total"><td>Razem netto (VAT 23%: ${C.fmtPLN(r.vat)}, brutto ${C.fmtPLN(r.gross)})</td><td class="num">${C.fmtPLN(r.net)}</td></tr>
  </table>
  <p class="r-small">Szacunek wg ${FEE_ACT}: koszt prac projektowych = W% × planowany koszt robót, podział na fazy wg § 10 ust. 6. Rozporządzenie służy zamawiającemu do oszacowania wartości zamówienia — oferty bywają niższe lub wyższe. Mapy, geologia, operaty i inwentaryzacje nie wchodzą w tę kwotę (§ 10 ust. 5)${r.extrasSum > 0 ? ' — wpisane osobno powyżej' : ''}.</p>`;
}

// Dokumenty i wnioski (js/dokumenty.js) oraz sieci (js/sieci.js) — te same dane co w oknie „Dokumenty”
function docsSection(m) {
  const list = docList(m), P = procedure(m), S = schedule(m, list), nets = netCollisions(m);
  return `${nets.length ? `
  <h2>Sieci uzbrojenia terenu</h2>
  <table class="r-tab" id="rNets"><thead><tr><th>Sieć</th><th>Położenie</th><th>Ocena</th><th>Co zrobić</th></tr></thead><tbody>
    ${nets.map(n => `<tr><td>${esc(n.label)}${n.name ? ` (${esc(n.name)})` : ''}</td><td>${n.src === 'gesut' ? `${fmt(n.x0, 0)}–${fmt(n.x1, 0)} m (GESUT)` : `${fmt(n.x, 1)} m`}</td><td>${NET_LEVELS[n.level].label}, ${esc(n.where)}</td><td>${esc(n.todo)}</td></tr>`).join('')}
  </tbody></table>` : ''}
  <h2>Dokumenty i wnioski</h2>
  <p class="r-small">Tryb: ${esc(PROCS[P.key])}. ${esc(P.why)}${S.total ? ` Szacowany czas do zgody na budowę: ok. ${fmt(S.total / 30.4, 0)} mies. (terminy ustawowe i założenia).` : ''} Opłaty urzędowe do zapłacenia: ${(f => range(f.lo, f.hi))(feeTotal(m, list))}.</p>
  <table class="r-tab r-docs" id="rDocs"><thead><tr><th>Dokument</th><th>Gdzie</th><th>Podstawa</th><th>Status</th></tr></thead><tbody>
    ${STAGES.map(([k, name]) => { const xs = list.filter(x => x.stage === k); return xs.length ? `<tr class="sumrow"><td colspan="4">${name}</td></tr>${xs.map(x => `<tr><td>${esc(x.title)}${x.need === 'tak' ? '' : ' (sprawdź)'}</td><td>${esc(x.where)}</td><td>${esc(x.basis)}</td><td>${STATUS[x.status]}</td></tr>`).join('')}` : ''; }).join('')}
  </tbody></table>
  <p class="r-small" id="rBuild">${(W => `Budowa z wyborem wykonawcy: ok. ${fmt(W.total / 30.4, 0)} mies. Wydatki netto: ${W.years.map(y => `${y.year}: ${fmt(y.value, 0)} zł`).join(', ')} (szacunek z założonych wydajności).`)(buildPlan(m))}</p>
  <p class="r-small">Przepisy sprawdzone ${LAW_DATE}. „Sprawdź” — zależy od urzędu lub danych, których program nie zna. Zakres dla konkretnej sprawy potwierdza urząd.</p>`;
}

// Uzbrojenie terenu i plan miejscowy (js/otoczenie.js) — tabelka w sekcji „Lokalizacja”
function envRows(s) {
  if (!s.utilities && !s.mpzp) return '';
  const rows = [];
  if (s.utilities) rows.push(['Uzbrojenie terenu w osi mostu', OT.utilitiesSummary(s.utilities)]);
  if (s.mpzp) rows.push(['Plan miejscowy (MPZP)', s.mpzp.found
    ? [s.mpzp.name && `„${s.mpzp.name}”`, s.mpzp.symbol && `teren ${s.mpzp.symbol}`, s.mpzp.purpose, s.mpzp.act && `uchwała ${s.mpzp.act}`].filter(Boolean).join(', ') || 'plan jest (szczegóły w usłudze gminy)'
    : 'brak planu w usłudze krajowej']);
  return `<table class="r-tab two">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join('')}</table>
  <p class="r-small">Sieci: dane GESUT powiatów w usłudze Krajowej Integracji Uzbrojenia Terenu (GUGiK), sprawdzone w punktach co ${fmt(s.utilities ? s.utilities.step : 0, 0)} m wzdłuż osi — orientacyjnie, rozstrzyga mapa do celów projektowych. Plany: Krajowa Integracja MPZP (GUGiK).</p>`;
}

// Sekcja „Lokalizacja”: ortofotomapa z działkami (Geoportal, pobierana przy druku) i lista działek
function siteSection(s) {
  const u = siteMapUrls(s);
  return `
  <h2>Lokalizacja (Geoportal)</h2>
  <div class="r-map">
    <img src="${u.orto}" alt="Ortofotomapa" width="${u.w}" height="${u.h}">
    <img src="${u.kieg}" alt="" width="${u.w}" height="${u.h}">
    ${s.utilities ? `<img src="${u.kiut}" alt="" width="${u.w}" height="${u.h}">` : ''}
    <svg viewBox="0 0 ${u.w} ${u.h}"><line x1="${u.A.x}" y1="${u.A.y}" x2="${u.B.x}" y2="${u.B.y}" stroke="#d6402f" stroke-width="5" stroke-linecap="round"/>
      <circle cx="${u.A.x}" cy="${u.A.y}" r="6" fill="#d6402f" stroke="#fff" stroke-width="2"/><circle cx="${u.B.x}" cy="${u.B.y}" r="6" fill="#d6402f" stroke="#fff" stroke-width="2"/></svg>
  </div>
  ${s.flood ? `<table class="r-tab two">${[['q10', 'Q10% (raz na 10 lat)'], ['q1', 'Q1% (raz na 100 lat)'], ['q02', 'Q0,2% (raz na 500 lat)']].map(([k, lab]) => {
    const v = s.flood.levels[k];
    return `<tr><td>Woda powodziowa ${lab}</td><td class="num">${v ? `ok. ${fmt(v.level, 2)} m n.p.m.${v.beyondStart || v.beyondEnd ? ' (zalew poza mostem)' : ''}` : 'brak zalewu'}</td></tr>`;
  }).join('')}</table>
  <p class="r-small">Zasięg zalewu: mapy zagrożenia powodziowego Wód Polskich (ISOK, usługa INSPIRE NZ.Fluvial); poziom wody oszacowany z wysokości terenu (NMT) na granicy zalewu — orientacyjnie, rzędne do projektu z operatu hydrologicznego.</p>` : ''}
  ${envRows(s)}
  <p class="r-small">Początek ${s.a.lat.toFixed(6)}, ${s.a.lon.toFixed(6)} · koniec ${s.b.lat.toFixed(6)}, ${s.b.lon.toFixed(6)} (WGS84) · długość ${fmt(s.length, 1)} m · teren z NMT, poziom 0 = ${fmt(s.h0, 2)} m n.p.m. · dane GUGiK pobrane ${esc(s.date)}.</p>
  ${s.parcels.length ? `<table class="r-tab"><thead><tr><th>Działka</th><th>Obręb</th><th>Gmina</th><th>Identyfikator</th></tr></thead><tbody>
    ${s.parcels.map(p => `<tr><td>${esc(p.nr)}</td><td>${esc(p.obreb)}</td><td>${esc(p.gmina)}</td><td>${esc(p.id)}</td></tr>`).join('')}</tbody></table>
    <p class="r-small">Działki pod osią mostu (ULDK, informacyjnie — nie zastępuje wypisu z ewidencji gruntów).</p>` : ''}`;
}

export function buildReport(container, m, png3d) {
  const g = C.geometry(m);
  const k = C.costs(m);
  const env = C.envelope(m);
  const ch = C.checks(m);
  if (k.culvert) return buildCulvertReport(container, m, png3d, g, k, ch);
  const G = env.girder, L = env.loads;
  const worst = G.defl.reduce((a, d) => (d.ratio < a.ratio ? d : a), G.defl[0]);
  const ob = m.obstacle;
  const today = new Date().toLocaleDateString('pl-PL');
  const row = (a, b) => `<tr><td>${a}</td><td class="num">${b}</td></tr>`;
  const who = g.isSlab ? 'Pasmo płyty 1 m' : 'Dźwigar skrajny';

  container.innerHTML = `
  <header class="r-head">
    <div><b>QuickMost</b> · koncepcja mostu</div>
    <div>${today}</div>
  </header>
  <h1>${esc(m.name)}</h1>
  <p class="r-note">Wstępna koncepcja z narzędzia QuickMost. Wyniki uproszczone — nie zastępują projektu budowlanego ani kosztorysu.</p>

  <h2>Parametry</h2>
  <table class="r-tab two">
    ${row('Typ konstrukcji', C.TYPES[m.type].label)}
    ${row('Przyczółki', (a => `masywne wg karty ${a.card} (WR-M-21-1), skrzydła podwieszone ${fmt(a.wingLen, 1)} m (Z8-SM), stożki 1:1,5${a.pp ? `, płyty przejściowe ${fmt(a.pp.Lpp, 1)} m (WR-M-11 6.6)` : ''}`)(C.abutmentShape(g, -1)))}
    ${g.pierHeights.length ? row('Podpory pośrednie', (p => p.form === 'slupy' ? `słupy wg karty ${p.card}: ${p.n} × Ø${fmt(p.d, 1)} m${p.cap ? ' z oczepem (oczep przyjęty)' : ' wprost pod łożyskami'}` : `ściana (filar) wg karty ${p.card}, gr. ${fmt(p.t, 1)} m, końce zaostrzone`)(C.pierShape(m, g, 0))) : ''}
    ${g.skew > 0 ? row('Skos podpór', `${fmt(g.skew, 0)}° (długość linii podpory ${fmt(g.Bs, 2)} m)`) : ''}
    ${row('Przęsła', g.spans.map(s => fmt(s, 2)).join(' + ') + ' m')}
    ${row('Długość całkowita / szerokość', `${fmt(g.L, 2)} m / ${fmt(g.B, 2)} m`)}
    ${row('Powierzchnia pomostu', `${fmt(g.B * g.L, 0)} m²`)}
    ${row('Niweleta nad terenem (lewy / prawy koniec)', `${fmt(g.levelAt(0), 2)} / ${fmt(g.levelAt(g.L), 2)} m, spadek ${fmt(g.grade, 2)}%`)}
    ${row(g.isSlab ? 'Płyta' : 'Dźwigary', g.isSlab ? `pełna, grubość ${fmt(g.h, 2)} m${m.girderH ? '' : ' (auto)'}` : `${g.n} szt., h = ${fmt(g.h, 2)} m${m.girderH ? '' : ' (auto)'}`)}
    ${row('Przekrój', g.isFoot ? `kładka, szerokość użytkowa ${fmt(g.walk, 2)} m` : `${m.lanes} × ${fmt(m.laneWidth, 2)} m, opaski ${fmt(m.shoulder, 2)} m, chodniki ${fmt(m.sidewalkL, 2)} / ${fmt(m.sidewalkR, 2)} m`)}
    ${row('Przeszkoda', ob.type === 'brak' ? 'brak' : `${C.OBSTACLES[ob.type].label}, szer. ${fmt(ob.width, 1)} m, wymagany prześwit ${fmt(ob.clearance, 2)} m`)}
    ${row('Prześwit pod mostem', `${fmt(g.underside, 2)} m${g.water ? ` nad wodą ${g.water.label} (${fmt(g.water.abs, 2)} m n.p.m.)` : ''}`)}
  </table>
  ${m.site ? siteSection(m.site) : ''}

  <h2>Elewacja i obwiednia momentów</h2>
  <svg class="r-elev drawing"></svg>
  <h2>Rzut z góry</h2>
  <svg class="r-plan drawing"></svg>
  <div class="r-row">
    <div class="r-col"><h2>Przekrój poprzeczny</h2><svg class="r-sect drawing"></svg></div>
    <div class="r-col"><h2>Model 3D</h2>${png3d ? `<img class="r-3d" src="${png3d}" alt="Widok 3D">` : '<p class="r-small">Brak obrazu — przełącz widok na „3D” lub „Rysunek + 3D” i wygeneruj raport ponownie.</p>'}</div>
  </div>

  <h2>Kontrole</h2>
  <ul class="checks r-checks">${ch.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join('')}</ul>

  <h2>Statyka</h2>
  <table class="r-tab two">
    ${row('Ciężar własny g<sub>k</sub>', `${fmt(L.gk, 1)} kN/m`)}
    ${row('Ruch: obciążenie równomierne q<sub>k</sub>', `${fmt(L.qk, 1)} kN/m`)}
    ${L.isFoot ? '' : row('Ruch: oś tandemów TS (wszystkie pasy)', `${fmt(L.Pk, 0)} kN`)}
    ${row('Cały most: M<sub>Ed</sub> przęsłowy / podporowy', `${fmt(env.MEdPos, 0)} / ${fmt(env.MEdNeg, 0)} kNm`)}
    ${row('Cały most: max reakcja podpory', `${fmt(Math.max(...env.Rmax), 0)} kN`)}
    ${g.spans.length > 1 ? row(`Osiadanie ${fmt(env.indirect.delta * 1000, 0)} mm / temperatura +${env.indirect.heat}/−${env.indirect.cool} K: moment`, `±${fmt(env.indirect.MsetMax, 0)} / ±${fmt(env.indirect.MTMax, 0)} kNm`) : ''}
    ${env.indirect.MShMax > 0 ? row('Skurcz płyty (εcs = 0,3‰, nL = 18): moment wtórny', `${fmt(env.indirect.MShMax, 0)} kNm`) : ''}
    ${env.girder.sls ? row('Sploty 0,6": ULS / SLS dekompresja (kombinacja częsta)', `${env.girder.cap.strands.uls} / ${env.girder.cap.strands.sls} szt.`) : ''}
    ${G.etaEdge == null ? '' : row('Dźwigar skrajny: udział η (Courbon)', fmt(G.etaEdge, 3))}
    ${row(`${who}: M<sub>Ed</sub> przęsłowy / podporowy`, `${fmt(G.MEdPos, 0)} / ${fmt(G.MEdNeg, 0)} kNm`)}
    ${row(`${who}: V<sub>Ed</sub>`, `${fmt(G.VEd, 0)} kN`)}
    ${row('Wykorzystanie: zginanie / ścinanie', `${Math.round(G.cap.bend * 100)}% / ${Math.round(G.cap.shear * 100)}%`)}
    ${row('Ugięcie od ruchu (max)', worst && Number.isFinite(worst.ratio) ? `${fmt(worst.y * 1000, 0)} mm = L/${Math.round(worst.ratio)}` : '—')}
    ${row('Częstotliwość drgań f<sub>1</sub>', Number.isFinite(env.freq) ? `${fmt(env.freq, 2)} Hz` : '—')}
  </table>
  <p class="r-small">${L.phased ? `Fazy budowy: belki i płyta (g₁ = ${fmt(L.g1, 1)} kN/m) jako przęsła swobodne, wyposażenie (g₂ = ${fmt(L.g2, 1)} kN/m) i ruch na belce ciągłej. ` : ''}${esc(L.qNote)}. MES, kombinacja 1,35·g + 1,35·q, ${g.isSlab ? 'płyta liczona pasmem 1 m.' : 'rozdział poprzeczny metodą Courbona.'} ${g.spans.length > 1 ? 'Uwzględniono osiadanie podpór (γ = 1,2) i różnicę temperatur (γ·ψ₀ = 0,9). ' : ''}Pominięto: skurcz i pełzanie, zmęczenie, naprężenia SLS.</p>
  ${(bs => bs ? `<h3>Łożyska (WR-M-71 rozdz. 4)</h3>
  <table class="r-tab boq" id="rBearings">
    <thead><tr><th>Linia podpór</th><th>Układ łożysk</th><th class="num">R max / min na łożysko</th><th class="num">Przesuw</th></tr></thead>
    <tbody>${bs.map(r => `<tr><td>${esc(r.name)}${r.fixed ? ' (punkt stały)' : ''}</td><td>${r.nb} szt.: ${esc(r.layout)}</td><td class="num">${fmt(r.perMax, 0)} / ${fmt(r.perMin, 0)} kN</td><td class="num">${r.u < 0.5 ? '0' : `±${fmt(r.u / 2, 0)}`} mm</td></tr>`).join('')}</tbody>
  </table>
  <p class="r-small">Reakcje ULS z obwiedni MES podzielone równo na łożyska linii (dźwigar skrajny w praktyce więcej). R min: stałe × 1,0 i ruch tam, gdzie odciąża — ujemna oznacza odrywanie (4.3 (12)). Przesuw = α·Δt·odległość od punktu stałego (tab. 5.2.1).</p>` : '')(C.bearings(m, g))}
  ${(eq => eq ? `<h3>Zestawienie wyposażenia</h3>
  <table class="r-tab boq" id="rEquip">
    <thead><tr><th>Element</th><th class="num">Ilość</th><th>Uwagi</th></tr></thead>
    <tbody>${eq.map(r => `<tr><td>${esc(r[0])}</td><td class="num">${esc(r[1])}</td><td class="r-small">${esc(r[2])}</td></tr>`).join('')}</tbody>
  </table>` : '')(equipment(m))}

  <h2>Zestawienie i szacunek kosztów (netto)</h2>
  <table class="r-tab boq">
    <thead><tr><th>Pozycja</th><th class="num">Ilość</th><th class="num">Cena jedn.</th><th class="num">Wartość</th></tr></thead>
    <tbody>
    ${k.rows.map(r => `<tr><td>${r.label}${r.custom ? ' *' : ''}</td><td class="num">${fmt(r.qty, r.unit === 'kg' ? 0 : 1)} ${r.unit}</td><td class="num">${fmt(r.price, 2)} zł</td><td class="num">${C.fmtPLN(r.value)}</td></tr>`).join('')}
    <tr class="sumrow"><td colspan="3">Rezerwa 15%</td><td class="num">${C.fmtPLN(k.reserve)}</td></tr>
    <tr class="sumrow total"><td colspan="3">Razem netto (${C.fmtPLN(k.perM2)} / m²)</td><td class="num">${C.fmtPLN(k.total)}</td></tr>
    </tbody>
  </table>
  <p class="r-small">Ceny jednostkowe z robocizną to założenia orientacyjne${k.rows.some(r => r.custom) ? '; * = cena wpisana przez użytkownika' : ''}. Ilości ze wskaźników. Szacunek obejmuje sam obiekt; dla porównania ${(g.isFoot ? C.BENCHMARK.foot : C.BENCHMARK.road).text} — tam z dojazdami, objazdem i rozbiórką.</p>
  <h2>Z czego składa się koszt</h2>
  <div class="cost-chart r-chart">${costChartHTML(C.costBreakdown(m))}</div>
  ${feeSection(m, k, g)}
  ${docsSection(m)}
  `;
  renderElevation(container.querySelector('.r-elev'), m, env, { showMoments: true, interactive: false });
  renderSection(container.querySelector('.r-sect'), m);
  renderPlan(container.querySelector('.r-plan'), m);
}

// Raport przepustu: te same sekcje, ale parametry i statyka z kart katalogu WR-M-21-1 (zeszyt Z1)
function buildCulvertReport(container, m, png3d, g, k, ch) {
  const st = culvertStatics(m, g), s = st.s, it = s.it, ob = m.obstacle;
  const row = (a, b) => `<tr><td>${a}</td><td class="num">${b}</td></tr>`;
  const today = new Date().toLocaleDateString('pl-PL');
  container.innerHTML = `
  <header class="r-head">
    <div><b>QuickMost</b> · koncepcja przepustu</div>
    <div>${today}</div>
  </header>
  <h1>${esc(m.name)}</h1>
  <p class="r-note">Wstępna koncepcja z narzędzia QuickMost. Wyniki uproszczone — nie zastępują projektu budowlanego ani kosztorysu.</p>

  <h2>Parametry</h2>
  <table class="r-tab two">
    ${row('Typ obiektu', `${s.kind.label} wg karty ${s.kind.card} (WR-M-21-1, zeszyt Z1, s. ${s.kind.page})${s.auto ? ', dobrany automatycznie' : ''}`)}
    ${row('Światło B × H', `${it.label}, grubość ścianki G = ${fmt(it.G)} m`)}
    ${row('Długość przepustu', `${fmt(s.Lp)} m${s.nElem ? ` (${s.nElem} prefabrykatów po 0,99 m)` : ''}`)}
    ${row('Naziom hn (od nawierzchni do wierzchu)', `${fmt(s.hn)} m, dopuszczalny ${fmt(it.hnMax)} m`)}
    ${row('Korona drogi', `${fmt(g.B)} m${m.lanes ? ` (${m.lanes} × ${fmt(m.laneWidth)} m, opaski ${fmt(m.shoulder)} m)` : ''}, skarpy 1:1,5`)}
    ${row('Niweleta nad przepustem / dno w świetle', `${fmt(s.deck)} / ${fmt(s.invert)} m`)}
    ${row('Przeszkoda', ob.type === 'brak' ? 'brak' : `${C.OBSTACLES[ob.type].label}, szer. ${fmt(ob.width, 1)} m, wymagany prześwit ${fmt(ob.clearance, 2)} m`)}
  </table>
  ${m.site ? '<p class="r-small">Teren z Geoportalu: dno przepustu przyjęte z wysokości terenu w osi cieku.</p>' : ''}

  <h2>Widok na wlot</h2>
  <svg class="r-elev drawing"></svg>
  <div class="r-row">
    <div class="r-col"><h2>Przekrój podłużny</h2><svg class="r-sect drawing"></svg></div>
    <div class="r-col"><h2>Model 3D</h2>${png3d ? `<img class="r-3d" src="${png3d}" alt="Widok 3D">` : '<p class="r-small">Brak obrazu — przełącz widok na „3D” lub „Rysunek + 3D” i wygeneruj raport ponownie.</p>'}</div>
  </div>
  <h2>Rzut z góry</h2>
  <svg class="r-plan drawing"></svg>

  <h2>Kontrole</h2>
  <ul class="checks r-checks">${ch.map(c => `<li class="${c.level}">${esc(c.text)}</li>`).join('')}</ul>

  <h2>Statyka (z katalogu)</h2>
  <table class="r-tab two">
    ${st.moments.map(x => row(`Moment obliczeniowy ${x.name} (Tab. ${st.tab})`, `${x.value} kNm/m`)).join('')}
    ${row('Wykorzystanie naziomu hn / hn max', `${Math.round(Math.max(0, st.util) * 100)}%`)}
    ${row('Zbrojenie wg karty', `${it.rebar} kg/m³${it.footRebar ? `, ławy ${it.footRebar} kg/m³` : ''}`)}
  </table>
  <p class="r-small">Wartości z katalogu WR-M-21-1, zeszyt Z1: klasa obciążenia I, beton C40/50, stal fyk = 500 MPa. QuickMost nie liczy przepustu MES — sprawdza naziom względem karty. Przyjęte (bez źródła): głowice gr. 0,40 m, podsypka 0,30 m, dno 0,30 m pod dnem cieku.</p>
  ${s.hy ? `<h2>Hydraulika (WR-M-12)</h2>
  <table class="r-tab two">
    ${row('Przepływ miarodajny Q1%', `${fmt(s.hy.Q)} m³/s`)}
    ${row('Typ pracy przepustu (rozdz. 6.2)', `${s.hy.type}${s.hy.submerged ? ' — wlot zatopiony' : ' — wlot niezatopiony'}`)}
    ${row('Woda przed wlotem (nad dnem wlotu)', `${fmt(s.hy.head)} m${s.hydro.H1max > 0 ? ` (dopuszczalne ${fmt(s.hydro.H1max)} m)` : ''}`)}
    ${row('Woda za przepustem H2', s.hydro.H2 > 0 ? `${fmt(s.hydro.H2)} m` : 'swobodny odpływ (nie podano)')}
    ${row('Głębokość krytyczna / normalna', `${fmt(s.hy.hkr)} / ${Number.isFinite(s.hy.hn) ? fmt(s.hy.hn) : 'przewód pełny'} m`)}
    ${row('Prędkość w przepuście / dopuszczalna (4.12 (7))', `${fmt(s.hy.v, 1)} / ${fmt(s.hy.vMax, 1)} m/s`)}
    ${row('Spadek dna / współczynnik wydatku μ', `${fmt(s.hydro.slope)}% / ${fmt(s.hy.mu, 3)}`)}
  </table>
  <p class="r-small">Wytyczne WR-M-12 (MI, 2021, do dobrowolnego stosowania). Uproszczenia: prędkość dopływu pominięta (wyższe spiętrzenie), szorstkość przyjęta (beton 0,014, naturalne dno 0,030), bez rozmyć i umocnień za wylotem. To szacunek do koncepcji — nie zastępuje operatu wodnoprawnego.</p>`
  : `<p class="r-small">${ob.type === 'rzeka' ? 'Bez obliczeń hydraulicznych — nie podano przepływu Q1%; światło dobrane z szerokości cieku i wymaganego prześwitu.' : ''}</p>`}

  <h2>Zestawienie i szacunek kosztów (netto)</h2>
  <table class="r-tab boq">
    <thead><tr><th>Pozycja</th><th class="num">Ilość</th><th class="num">Cena jedn.</th><th class="num">Wartość</th></tr></thead>
    <tbody>
    ${k.rows.map(r => `<tr><td>${r.label}${r.custom ? ' *' : ''}</td><td class="num">${fmt(r.qty, r.unit === 'kg' ? 0 : 1)} ${r.unit}</td><td class="num">${fmt(r.price, 2)} zł</td><td class="num">${C.fmtPLN(r.value)}</td></tr>`).join('')}
    <tr class="sumrow"><td colspan="3">Rezerwa 15%</td><td class="num">${C.fmtPLN(k.reserve)}</td></tr>
    <tr class="sumrow total"><td colspan="3">Razem netto (${C.fmtPLN(k.total / s.Lp)} / m przepustu)</td><td class="num">${C.fmtPLN(k.total)}</td></tr>
    </tbody>
  </table>
  <p class="r-small">Ceny jednostkowe z robocizną to założenia orientacyjne${k.rows.some(r => r.custom) ? '; * = cena wpisana przez użytkownika' : ''}. Szacunek obejmuje sam przepust z głowicami — bez nasypu drogi, nawierzchni, umocnień koryta i objazdu.</p>
  <h2>Z czego składa się koszt</h2>
  <div class="cost-chart r-chart">${costChartHTML(C.costBreakdown(m))}</div>
  ${feeSection(m, k, g)}
  ${docsSection(m)}
  `;
  renderElevation(container.querySelector('.r-elev'), m, null, { interactive: false });
  renderSection(container.querySelector('.r-sect'), m);
  renderPlan(container.querySelector('.r-plan'), m);
}
