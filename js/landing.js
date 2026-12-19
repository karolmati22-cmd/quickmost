// landing.js — interaktywne demo na stronie startowej i karty szablonów.
import * as C from './calc.js';
import { TEMPLATES, clone, normalize, toHash } from './model.js';
import { setupElevation, renderElevation } from './elevation.js';

const $ = s => document.querySelector(s);
const fmt = (v, d = 0) => C.round(v, d).toLocaleString('pl-PL');

const start = clone(C.defaultModel());
let model = clone(start);
let base = C.costs(model).total;
const svg = $('#demoElev');

function render() {
  const env = C.envelope(model);
  const k = C.costs(model);
  renderElevation(svg, model, env, { showMoments: true });
  $('#dTotal').textContent = C.fmtPLN(k.total);
  const diff = k.total - base;
  const d = $('#dDelta');
  d.textContent = Math.abs(diff) < 1 ? 'Przeciągnij podporę, aby zobaczyć zmianę' : (diff > 0 ? '+' : '−') + C.fmtPLN(Math.abs(diff)) + ' względem startu';
  d.className = 'delta ' + (Math.abs(diff) < 1 ? '' : diff > 0 ? 'up' : 'down');
  $('#dSpans').textContent = model.spans.map(s => fmt(s, 1)).join(' + ') + ' m';
  $('#dConc').textContent = fmt(k.q.beton_m3) + ' m³';
  $('#dSteel').textContent = fmt(k.q.stal_zbr_kg / 1000, 1) + ' t';
  $('#dM').textContent = fmt(env.MEdPos) + ' kNm';
  const ch = C.checks(model);
  const bad = ch.filter(c => c.level !== 'ok').length;
  const b = $('#dChk');
  b.textContent = bad ? `${bad} do sprawdzenia` : 'wszystko OK';
  b.style.color = ch.some(c => c.level === 'err') ? '#ff9a8a' : bad ? '#ffd27a' : '#8fe0b0';
}
setupElevation(svg, () => model, m => { model = normalize(m); render(); });
$('#demoReset').addEventListener('click', () => { model = clone(start); render(); });
render();
new ResizeObserver(() => render()).observe(svg);

// Karty szablonów z miniaturą elewacji
$('#tplCards').innerHTML = TEMPLATES.map(t => `
  <a class="tpl-card" href="app.html${toHash(normalize(t.model))}">
    <svg data-tpl="${t.id}"></svg>
    <div><b>${t.title}</b><span>${t.desc}</span><em>~${C.fmtPLN(C.costs(normalize(t.model)).total)}</em></div>
  </a>`).join('');
TEMPLATES.forEach(t => {
  const m = normalize(t.model);
  renderElevation(document.querySelector(`svg[data-tpl="${t.id}"]`), m, null, { showMoments: false, interactive: false });
});
