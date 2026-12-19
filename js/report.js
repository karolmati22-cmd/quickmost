// report.js — raport do druku / zapisu jako PDF (przeglądarka: Drukuj -> Zapisz jako PDF).
// Raport budujemy w ukrytym bloku #report; przy drukowaniu CSS pokazuje tylko jego.
import * as C from './calc.js';
import { renderElevation } from './elevation.js';
import { renderSection } from './section.js';

const fmt = (v, d = 2) => C.round(v, d).toLocaleString('pl-PL');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function buildReport(container, m, png3d) {
  const g = C.geometry(m);
  const k = C.costs(m);
  const env = C.envelope(m);
  const ch = C.checks(m);
  const G = env.girder, L = env.loads;
  const worst = G.defl.reduce((a, d) => (d.ratio < a.ratio ? d : a), G.defl[0]);
  const ob = m.obstacle;
  const today = new Date().toLocaleDateString('pl-PL');
  const row = (a, b) => `<tr><td>${a}</td><td class="num">${b}</td></tr>`;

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
    ${row('Przęsła', g.spans.map(s => fmt(s, 2)).join(' + ') + ' m')}
    ${row('Długość całkowita / szerokość', `${fmt(g.L, 2)} m / ${fmt(g.B, 2)} m`)}
    ${row('Powierzchnia pomostu', `${fmt(g.B * g.L, 0)} m²`)}
    ${row('Niweleta nad terenem (lewy / prawy koniec)', `${fmt(g.levelAt(0), 2)} / ${fmt(g.levelAt(g.L), 2)} m, spadek ${fmt(g.grade, 2)}%`)}
    ${row('Dźwigary', `${g.n} szt., h = ${fmt(g.h, 2)} m${m.girderH ? '' : ' (auto)'}`)}
    ${row('Przekrój', g.isFoot ? `kładka, szerokość użytkowa ${fmt(g.walk, 2)} m` : `${m.lanes} × ${fmt(m.laneWidth, 2)} m, opaski ${fmt(m.shoulder, 2)} m, chodniki ${fmt(m.sidewalkL, 2)} / ${fmt(m.sidewalkR, 2)} m`)}
    ${row('Przeszkoda', ob.type === 'brak' ? 'brak' : `${C.OBSTACLES[ob.type].label}, szer. ${fmt(ob.width, 1)} m, wymagany prześwit ${fmt(ob.clearance, 2)} m`)}
    ${row('Prześwit pod mostem', `${fmt(g.underside, 2)} m`)}
  </table>

  <h2>Elewacja i obwiednia momentów</h2>
  <svg class="r-elev drawing"></svg>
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
    ${row('Dźwigar skrajny: udział η (Courbon)', fmt(G.etaEdge, 3))}
    ${row('Dźwigar skrajny: M<sub>Ed</sub> przęsłowy / podporowy', `${fmt(G.MEdPos, 0)} / ${fmt(G.MEdNeg, 0)} kNm`)}
    ${row('Dźwigar skrajny: V<sub>Ed</sub>', `${fmt(G.VEd, 0)} kN`)}
    ${row('Wykorzystanie: zginanie / ścinanie', `${Math.round(G.cap.bend * 100)}% / ${Math.round(G.cap.shear * 100)}%`)}
    ${row('Ugięcie od ruchu (max)', worst && Number.isFinite(worst.ratio) ? `${fmt(worst.y * 1000, 0)} mm = L/${Math.round(worst.ratio)}` : '—')}
    ${row('Częstotliwość drgań f<sub>1</sub>', Number.isFinite(env.freq) ? `${fmt(env.freq, 2)} Hz` : '—')}
  </table>
  <p class="r-small">${L.phased ? `Fazy budowy: belki i płyta (g₁ = ${fmt(L.g1, 1)} kN/m) jako przęsła swobodne, wyposażenie (g₂ = ${fmt(L.g2, 1)} kN/m) i ruch na belce ciągłej. ` : ''}${esc(L.qNote)}. MES, kombinacja 1,35·g + 1,35·q, rozdział poprzeczny metodą Courbona. ${g.spans.length > 1 ? 'Uwzględniono osiadanie podpór (γ = 1,2) i różnicę temperatur (γ·ψ₀ = 0,9). ' : ''}Pominięto: skurcz i pełzanie, zmęczenie, naprężenia SLS.</p>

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
  `;
  renderElevation(container.querySelector('.r-elev'), m, env, { showMoments: true, interactive: false });
  renderSection(container.querySelector('.r-sect'), m);
}
