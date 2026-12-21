// sheet.js — arkusz koncepcji A3 (poziomo, jedna strona): rysunki w prawdziwej skali, model 3D, dane, koszt,
// najważniejsze uwagi z kontroli i tabliczka rysunkowa. Drukowany z przeglądarki (Drukuj -> Zapisz jako PDF).
// Skala: rysunki SVG mają współrzędne w metrach, więc szerokość w milimetrach = metry · 1000 / S daje skalę 1:S.
// Elewacja długich mostów ma przewyższenie pionowe (kv) — wtedy skala dotyczy kierunku poziomego i to piszemy.
import * as C from './calc.js';
import { renderElevation } from './elevation.js';
import { renderSection } from './section.js';
import { renderPlan } from './plan.js';
import { culvertShape } from './culvert.js';

const fmt = (v, d = 2) => C.round(v, d).toLocaleString('pl-PL');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const SCALES = [20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];

// Najmniejsza typowa skala (największy rysunek), przy której rysunek w × h [m] mieści się w polu W × H [mm]
export function pickScale(w, h, W, H) {
  return SCALES.find(S => w * 1000 / S <= W + 1e-6 && h * 1000 / S <= H + 1e-6) || null;
}

// Rysunek w skali: render w polu W × H mm, odczyt viewBox, dobór skali, ustawienie rozmiaru w mm i ponowny render
// (napisy i grubości linii zależą od rozmiaru rysunku na stronie). Zwraca opis skali do podpisu.
function drawToScale(svg, draw, W, H) {
  svg.style.width = `${W}mm`; svg.style.height = `${H}mm`;
  draw();
  const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
  if (vb.length !== 4 || !vb.every(Number.isFinite)) return { S: null };
  const S = pickScale(vb[2], vb[3], W, H);
  if (!S) return { S: null };
  // Rysunek może sam powiększyć pole w pionie (miejsce na napisy zależne od skali) — wtedy dopasowujemy wysokość
  // elementu do nowego viewBox, żeby skala pozioma i pionowa została 1:S. Gdy przestaje się mieścić, bierzemy
  // następną, mniejszą skalę.
  for (const s of SCALES.filter(x => x >= S)) {
    svg.style.width = `${vb[2] * 1000 / s}mm`; svg.style.height = `${vb[3] * 1000 / s}mm`;
    draw();
    const v2 = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    svg.style.width = `${v2[2] * 1000 / s}mm`; svg.style.height = `${v2[3] * 1000 / s}mm`;
    if (v2[2] * 1000 / s <= W + 1e-6 && v2[3] * 1000 / s <= H + 1e-6) return { S: s, kv: Number(svg.dataset.kv) || 1 };
  }
  return { S: null };
}

const scaleText = (sc, schematic) => {
  if (schematic || !sc.S) return 'schemat, bez skali';
  return sc.kv > 1 ? `skala pozioma 1:${sc.S}, przewyższenie pionowe ×${String(sc.kv).replace('.', ',')}` : `skala 1:${sc.S}`;
};

export function buildSheet(container, m, png3d) {
  const g = C.geometry(m);
  const k = C.costs(m);
  const ch = C.checks(m);
  const isCv = m.type === 'przepust';
  const s = isCv ? culvertShape(m, g) : null;
  const today = new Date().toLocaleDateString('pl-PL');
  const row = (a, b) => `<tr><td>${a}</td><td class="num">${b}</td></tr>`;
  const ob = m.obstacle;
  const bh = isCv ? null : C.bridgeHydro(m, g);
  // dane obiektu — krótko, jak na arkuszu
  const data = isCv ? [
    row('Konstrukcja', `${s.kind.label}, karta ${s.kind.card} (WR-M-21-1)`),
    row('Światło', `${s.it.label}`),
    row('Długość przepustu', `${fmt(s.Lp, 2)} m${s.nElem ? ` (${s.nElem} × 0,99 m)` : ''}`),
    row('Naziom hn / max', `${fmt(s.hn, 2)} / ${fmt(s.it.hnMax, 1)} m`),
    row('Korona drogi', `${fmt(g.B, 2)} m, niweleta +${fmt(s.deck, 2)} m`),
    s.hy ? row('Hydraulika Q1%', `${fmt(m.hydro.Q, 2)} m³/s, v = ${fmt(s.hy.v, 1)} m/s, woda przed wlotem ${fmt(s.hy.head, 2)} m`) : '',
  ] : [
    row('Typ konstrukcji', C.TYPES[m.type].label),
    row('Przęsła', `${g.spans.map(x => fmt(x, 1)).join(' + ')} = ${fmt(g.L, 1)} m`),
    row('Szerokość / pomost', `${fmt(g.B, 2)} m / ${fmt(g.B * g.L, 0)} m²`),
    row(g.isSlab ? 'Płyta' : 'Dźwigary', g.isSlab ? `h = ${fmt(g.h, 2)} m` : `${g.n} szt., h = ${fmt(g.h, 2)} m`),
    row('Przekrój', g.isFoot ? `użytkowa ${fmt(g.walk, 2)} m` : `${m.lanes} × ${fmt(m.laneWidth, 2)} m, chodniki ${fmt(m.sidewalkL, 1)} / ${fmt(m.sidewalkR, 1)} m`),
    row('Niweleta', `+${fmt(g.levelAt(0), 2)} / +${fmt(g.levelAt(g.L), 2)} m, spadek ${fmt(g.grade, 1)}%`),
    ob.type !== 'brak' ? row('Przeszkoda', `${C.OBSTACLES[ob.type].label}, ${fmt(ob.width, 1)} m, prześwit ${fmt(g.underside, 2)} m (wym. ${fmt(ob.clearance, 2)})`) : '',
    bh && !bh.err ? row('Hydraulika Q0,5%', `${fmt(bh.Q, 0)} m³/s, światło ${fmt(bh.L, 1)} m (wym. ${fmt(bh.Lmin, 1)}), spód +${fmt(bh.fbMin, 2)} m nad wodą`) : '',
    row('Posadowienie', g.onPiles ? 'pale wiercone (grunt słaby)' : 'bezpośrednie, ławy wg kart WR-M-21-1'),
  ];
  const parts = C.costBreakdown(m).parts;
  const errs = ch.filter(c => c.level === 'err'), warns = ch.filter(c => c.level === 'warn'), oks = ch.filter(c => c.level === 'ok');
  const notes = [...errs, ...warns, ...oks].slice(0, 8);   // najpierw błędy i ostrzeżenia, resztę pola wypełniają kontrole „w porządku”
  const dTitle = isCv ? 'Widok na wlot' : 'Elewacja';
  const sTitle = isCv ? 'Przekrój podłużny (jak karta Z1-1)' : 'Przekrój poprzeczny';

  container.innerHTML = `
  <div class="sh">
    <div class="sh-main">
      <div class="sh-box sh-elev"><div class="sh-cap"><b>${dTitle}</b> <span class="sc" data-sc="elev"></span></div><div class="sh-draw"><svg class="drawing"></svg></div></div>
      <div class="sh-row">
        <div class="sh-box sh-plan"><div class="sh-cap"><b>Rzut z góry</b> <span class="sc" data-sc="plan"></span></div><div class="sh-draw"><svg class="drawing"></svg></div></div>
        <div class="sh-box sh-sect"><div class="sh-cap"><b>${sTitle}</b> <span class="sc" data-sc="sect"></span></div><div class="sh-draw"><svg class="drawing"></svg></div></div>
      </div>
    </div>
    <div class="sh-side">
      <div class="sh-box sh-3d">${png3d ? `<img src="${png3d}" alt="Model 3D">` : '<p class="r-small">Model 3D: przełącz widok na „3D” albo „Rysunek + 3D” i wygeneruj arkusz ponownie.</p>'}</div>
      <div class="sh-box"><div class="sh-cap"><b>Dane obiektu</b></div><table class="r-tab two">${data.join('')}</table></div>
      <div class="sh-box"><div class="sh-cap"><b>Szacunek kosztu budowy (netto)</b></div>
        <div class="sh-cost"><b>${C.fmtPLN(k.total)}</b><span>${isCv ? `${C.fmtPLN(k.total / s.Lp)} / m przepustu` : `${C.fmtPLN(k.perM2)} / m² pomostu`} · z rezerwą 15%</span></div>
        <table class="r-tab two">${parts.map(p => row(esc(p.label), C.fmtPLN(p.value))).join('')}</table>
      </div>
      <div class="sh-box sh-notes"><div class="sh-cap"><b>Uwagi z kontroli</b> <span class="sc">${errs.length} błędów, ${warns.length} do sprawdzenia, ${oks.length} w porządku</span></div>
        <ul class="checks r-checks">${notes.map(c => `<li class="${c.level}">${esc(c.text.length > 230 ? c.text.slice(0, 227) + '…' : c.text)}</li>`).join('') || '<li class="ok">Brak błędów i ostrzeżeń.</li>'}</ul>
      </div>
      <table class="sh-title">
        <tr><td colspan="2" class="t-name"><small>Obiekt</small>${esc(m.name)}</td></tr>
        <tr><td><small>Stadium</small>KONCEPCJA</td><td><small>Nr rysunku</small>K-01</td></tr>
        <tr><td><small>Zawartość</small>Arkusz koncepcyjny</td><td><small>Skala</small><span data-sc="title"></span></td></tr>
        <tr><td><small>Opracował</small>&nbsp;</td><td><small>Sprawdził</small>&nbsp;</td></tr>
        <tr><td><small>Data</small>${today}</td><td><small>Program</small>QuickMost — szacunek, nie projekt budowlany</td></tr>
      </table>
    </div>
  </div>`;

  // rysunki: pole na arkuszu A3 (404 × 281 mm po marginesach) — elewacja ~270 × 132 mm, rzut i przekrój po ~132 × 92 mm
  const env = isCv ? null : C.envelope(m);
  const q = sel => container.querySelector(sel);
  const scE = drawToScale(q('.sh-elev svg'), () => renderElevation(q('.sh-elev svg'), m, env, { showMoments: false, interactive: false }), 270, 132);
  const scS = drawToScale(q('.sh-sect svg'), () => renderSection(q('.sh-sect svg'), m), 132, 92);
  const pl = q('.sh-plan svg');
  pl.style.width = '132mm'; pl.style.height = '92mm';
  renderPlan(pl, m);
  q('[data-sc="elev"]').textContent = scaleText(scE);
  q('[data-sc="sect"]').textContent = scaleText(scS);
  q('[data-sc="plan"]').textContent = scaleText({}, true);
  q('[data-sc="title"]').textContent = [scE.S && `${dTitle.toLowerCase()} 1:${scE.S}${scE.kv > 1 ? ' (poz.)' : ''}`, scS.S && `przekrój 1:${scS.S}`].filter(Boolean).join(', ') || 'bez skali';
  return { elev: scE, sect: scS };
}
