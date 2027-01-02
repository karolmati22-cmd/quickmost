// landing.js — interaktywne demo na stronie startowej i karty szablonów.
import * as C from './calc.js';
import { TEMPLATES, clone, normalize, toHash } from './model.js';
import { setupElevation, renderElevation } from './elevation.js';
import { createRide } from './ride.js';

const $ = s => document.querySelector(s);
const fmt = (v, d = 0) => C.round(v, d).toLocaleString('pl-PL');

const start = normalize({ ...C.defaultModel(), name: 'Most przez rzekę', type: 'zespolony', spans: [36, 48, 36], girderCount: 6, deckLevel: 8, paint: 'czerwien',
  obstacle: { type: 'rzeka', center: 60, width: 34, clearance: 1 } });
let model = clone(start);
let base = C.costs(model).total;
const svg = $('#demoElev');
let v3 = null, raf = 0;                       // model 3D dochodzi później (Three.js waży ponad 1 MB), rysunek działa od razu
const ride = createRide(svg, {
  getModel: () => model, getEnv: () => C.envelope(model), onPos: (v, x) => v3 && v3.setTest(v, x),
  onState: s => { $('#dMl').textContent = 'Ugięcie pod pojazdem'; $('#dM').textContent = fmt(s.y, 1) + ' mm'; },
});

function render() {
  const env = C.envelope(model);
  const k = C.costs(model);
  renderElevation(svg, model, env, { showMoments: true });
  cancelAnimationFrame(raf); raf = requestAnimationFrame(() => v3 && v3.update(model));
  $('#dTotal').textContent = C.fmtPLN(k.total);
  const diff = k.total - base;
  const d = $('#dDelta');
  d.textContent = Math.abs(diff) < 1 ? 'Zmieni się, gdy ruszysz podporę' : (diff > 0 ? '+' : '−') + C.fmtPLN(Math.abs(diff)) + ' względem startu';
  d.className = 'delta ' + (Math.abs(diff) < 1 ? '' : diff > 0 ? 'up' : 'down');
  $('#dSpans').textContent = model.spans.map(s => fmt(s, 1)).join(' + ') + ' m';
  $('#dConc').textContent = fmt(k.q.beton_m3) + ' m³';
  if (ride.active) ride.redraw(); else { $('#dMl').innerHTML = 'M<sub>Ed</sub> przęsłowy'; $('#dM').textContent = fmt(env.MEdPos) + ' kNm'; }
  const ch = C.checks(model);
  const bad = ch.filter(c => c.level !== 'ok').length;
  const b = $('#dChk');
  b.textContent = bad ? `${bad} ${bad === 1 ? 'uwaga' : bad % 10 > 1 && bad % 10 < 5 && (bad < 10 || bad > 20) ? 'uwagi' : 'uwag'}` : 'bez uwag';
  b.style.color = ch.some(c => c.level === 'err') ? 'var(--err)' : bad ? 'var(--warn-ink)' : 'var(--ok)';
}
setupElevation(svg, () => model, m => { model = normalize(m); render(); });
$('#demoReset').addEventListener('click', () => { model = clone(start); render(); });
$('#demoRide').addEventListener('click', e => {
  const on = !ride.active;
  if (on) ride.start(); else { ride.stop(); render(); }
  e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? 'Zatrzymaj przejazd' : 'Przejedź ciężarówką';
});
$('#demoHour').addEventListener('input', e => v3 && v3.setHour(Number(e.target.value)));
import('./view3d.js').then(({ createView3D }) => {
  v3 = createView3D($('#demo3d'), { hour: Number($('#demoHour').value), page: true });
  v3.update(model);
  window.__demo3d = v3;
}).catch(() => { $('.stage-3d').hidden = true; });   // bez WebGL zostaje sam rysunek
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
