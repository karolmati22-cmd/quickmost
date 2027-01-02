// app.js — klej edytora: stan projektu, formularz, historia (cofnij), przeliczanie i rysowanie.
import * as C from './calc.js';
import { TEMPLATES, clone, normalize, saveLocal, loadLocal, toHash, fromHash, download, saveHistory, loadHistory } from './model.js';
import { buildReport } from './report.js';
import { buildSheet } from './sheet.js';
import { kreatorScript, lspText } from './cadexport.js';
import { opisRtf } from './opis.js';
import { setupSite } from './site.js';
import { setupVariants, loadVariants } from './variants.js';
import * as PJ from './projekty.js';
import { setupOptimizer } from './optimize.js';
import { setupHelp, q as helpQ } from './help.js';
import { costChartHTML } from './chart.js';
import { bridgeDXF } from './dxf.js';
import { renderPlan } from './plan.js';
import { feeHTML, wireFee, wrbOf } from './feeui.js';
import * as FE from './fee.js';
import { setupTender } from './tenderui.js';
import { setupDocs, docsCardHTML } from './docsui.js';
import { checklistRtf } from './pisma.js';
import { netCollisions } from './sieci.js';
import { setupElevation, renderElevation } from './elevation.js';
import { renderSection } from './section.js';
import { createView3D, orthoState, getTerrainStyle } from './view3d.js';
import { CULVERTS, CULVERT_KINDS, culvertShape, culvertStatics } from './culvert.js';
import { INLETS, ROAD_CLASSES } from './hydro.js';
import { FOUNDS, BED_SOILS, WINGS, RIVER_KINDS } from './bridgehydro.js';
import { FIXED } from './joints.js';
import { equipment } from './equipment.js';
import { createRide } from './ride.js';
import { PAINTS } from './paint.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = (v, d = 2) => C.round(v, d).toLocaleString('pl-PL');

// ---------- Stan ----------
const fromLink = fromHash(location.hash);
// „Moje projekty” (js/projekty.js): każdy most ma własny zapis. Projekt sprzed tej funkcji trafia do listy, zanim cokolwiek go nadpisze.
let projId = PJ.currentId(), fresh = false, switching = true;
if (!projId || !PJ.readProject(projId)) {
  const old = loadLocal();
  projId = PJ.newId(); fresh = !old;
  if (old) PJ.writeProject({ id: projId, updated: Date.now(), fresh: false, model: old, variants: loadVariants() });
} else fresh = PJ.readProject(projId).fresh;
const savedHist = fromLink ? null : loadHistory();
let model = fromLink || (savedHist && clone(savedHist.hist[savedHist.idx])) || loadLocal() || clone(C.defaultModel());
const hist = savedHist ? savedHist.hist : [clone(model)];
let hIdx = savedHist ? savedHist.idx : 0;
let prevTotal = null;

// Pole w modelu po ścieżce "obstacle.center"
const getPath = (o, p) => p.split('.').reduce((a, k) => a[k], o);
const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

// Zapis bieżącego stanu: ostatni projekt (start strony), historia „cofnij” i rekord na liście projektów
let fullWarned = false;
function persist({ touch = true } = {}) {
  if (touch) fresh = false;
  saveLocal(model); saveHistory(hist, hIdx); PJ.setCurrentId(projId);
  const old = touch ? null : PJ.readProject(projId);
  const ok = PJ.writeProject({ id: projId, updated: old ? old.updated : Date.now(), fresh, model, variants: variants.list });
  if (!ok && !fullWarned) { fullWarned = true; toast('Pamięć przeglądarki jest pełna i zmiany się nie zapisują. Otwórz „Moje projekty”, zapisz kopię i usuń stare.', 9000); }
  // w adresie był link do innej wersji: po zmianie odświeżenie strony ma wczytać bieżący projekt, nie stary link
  if (touch && location.hash.startsWith('#p=')) window.history.replaceState(null, '', location.pathname);
}
function openProject(r) {
  switching = true;
  projId = r.id; fresh = r.fresh; model = normalize(r.model);
  hist.splice(0, hist.length, clone(model)); hIdx = 0; prevTotal = null;
  variants.list = r.variants;
  switching = false;
  persist({ touch: false });
  render(); v3d.resetCamera(model);
}
// Nowy most: nietknięty szablon zastępujemy, a zaczęty projekt zostaje na liście
function newProject(m, vars = [], isFresh = true) {
  openProject({ id: fresh ? projId : PJ.newId(), fresh: isFresh, model: m, variants: vars });
}

function setModel(m, { commit = true, live = false } = {}) {
  model = normalize(m);
  if (commit) {
    hist.splice(hIdx + 1);
    hist.push(clone(model));
    if (hist.length > 100) hist.shift();
    hIdx = hist.length - 1;
    persist();
  }
  render(live);
}

// ---------- Formularz ----------
const typeSel = $('[data-key="type"]');
Object.entries(C.TYPES).forEach(([k, t]) => typeSel.add(new Option(t.label, k)));
// Wybór typu kafelkami: mały przekrój, zakres przęseł i różnica kosztu względem obecnego typu.
// Lista <select> zostaje w kodzie (ukryta wizualnie) — kafelek ustawia jej wartość i wywołuje to samo „change”.
const TYPE_TILES = {
  plytowy: ['Płytowy', '<path d="M3 9h34v5H3z" class="f"/>'],
  ramowy: ['Rama zintegrowana', '<path d="M3 7h34v4H3z M4 11h3v9H4z M33 11h3v9h-3z" class="f"/>'],
  zelbet: ['Płytowo-belkowy', '<path d="M3 6h34v3H3z M7 9h3v7H7z M18.5 9h3v7h-3z M30 9h3v7h-3z" class="f"/>'],
  sprezony: ['Belki prefabrykowane', '<path d="M3 5h34v3H3z" class="f"/><path d="M7 8v8M5 16h4M14.5 8v8M12.5 16h4M22 8v8M20 16h4M29.5 8v8M27.5 16h4M35 8v8M33 16h3"/>'],
  skrzynkowy: ['Skrzynkowy', '<path d="M2 5h36v3H2z" class="f"/><path d="M10 8l3 10h14l3-10" stroke-width="2.2"/><path d="M13 17.2h14" stroke-width="2.4"/>'],
  zespolony: ['Stalowo-betonowy', '<path d="M3 5h34v3H3z" class="f"/><path d="M8 9h6M11 9v8M8 17h6M26 9h6M29 9v8M26 17h6" class="st"/>'],
  kladka: ['Kładka', '<path d="M5 11h30v2H5z" class="f"/><path d="M6 11V4M34 11V4M6 5h28"/>'],
  przepust: ['Przepust', '<path d="M2 7h36"/><circle cx="20" cy="14" r="5"/><path d="M2 20h36" stroke-dasharray="2 2"/>'],
};
const typeGrid = $('#typeGrid');
typeGrid.innerHTML = Object.keys(C.TYPES).map(k => `<button type="button" class="type-tile" role="radio" data-type="${k}" title="${C.TYPES[k].label}">
  <svg viewBox="0 0 40 22" aria-hidden="true">${TYPE_TILES[k][1]}</svg><b>${TYPE_TILES[k][0]}</b><small></small><i class="dc"></i></button>`).join('');
typeGrid.addEventListener('click', e => {
  const b = e.target.closest('.type-tile');
  if (!b || b.dataset.type === model.type) return;
  typeSel.value = b.dataset.type;
  typeSel.dispatchEvent(new Event('change'));
});
// Odświeżenie kafelków: zaznaczenie, zakres przęseł, czy typ „sięga” obecnego przęsła i różnica kosztu (te same przęsła,
// wysokość i liczba dźwigarów dobrane automatycznie). Kładka i przepust to inne obiekty — bez porównania kosztu.
function syncTypeTiles(g) {
  const road = !['kladka', 'przepust'].includes(model.type);
  const base = road ? C.costs({ ...model, girderH: 0, girderCount: 0 }).total : 0;
  typeGrid.querySelectorAll('.type-tile').forEach(b => {
    const k = b.dataset.type, t = C.TYPES[k], on = k === model.type;
    const tooShort = k !== 'przepust' && g.maxSpan > t.maxSpan + 1e-9;
    b.setAttribute('aria-checked', on ? 'true' : 'false');
    b.classList.toggle('out', tooShort && !on);
    b.querySelector('small').textContent = k === 'przepust' ? 'otwór do 5 m' : tooShort ? `przęsło > ${t.maxSpan} m` : `przęsła do ${t.maxSpan} m`;
    let dc = '';
    if (road && !on && !tooShort && !['kladka', 'przepust'].includes(k)) {
      const d = C.costs({ ...model, type: k, girderH: 0, girderCount: 0 }).total / base - 1;
      dc = `${d > 0 ? '+' : '−'}${Math.abs(Math.round(d * 100))}%`;
      b.querySelector('.dc').className = 'dc ' + (d < -0.005 ? 'dn' : 'up');
    } else b.querySelector('.dc').className = 'dc';
    b.querySelector('.dc').textContent = on ? 'wybrany' : dc;
    b.classList.remove('bad');
  });
  // Czy inny typ ma błędy, których obecny nie ma (np. za mała nośność)? Kontrole dla 6 typów to ~150 ms,
  // więc liczymy je dopiero po chwili bez zmian (nie przy każdym ruchu podpory) i oznaczamy kafelek „błędy”.
  clearTimeout(tileTimer);
  if (!road) return;
  tileTimer = setTimeout(() => {
    const cur = new Set(C.checks(model).filter(c => c.level === 'err').map(c => c.text));
    typeGrid.querySelectorAll('.type-tile').forEach(b => {
      const k = b.dataset.type;
      if (k === model.type || ['kladka', 'przepust'].includes(k) || b.classList.contains('out')) return;
      const bad = C.checks({ ...model, type: k, girderH: 0, girderCount: 0 }).filter(c => c.level === 'err' && !cur.has(c.text));
      if (bad.length) { b.classList.add('bad'); b.querySelector('.dc').textContent = 'błędy'; b.title = `${C.TYPES[k].label} — ${bad[0].text}`; }
      else b.title = C.TYPES[k].label;
    });
    C.envelope(model);   // z powrotem w pamięci obliczeń obwiednia obecnego modelu
  }, 450);
}
let tileTimer = null;
const obSel = $('[data-key="obstacle.type"]');
Object.entries(C.OBSTACLES).forEach(([k, t]) => obSel.add(new Option(t.label, k)));
const waterSel = $('[data-key="water.mode"]');
Object.entries(C.WATER_MODES).forEach(([k, t]) => waterSel.add(new Option(t, k)));
// przepust: rodzaj (karta Z1) i wymiar — lista wymiarów zależy od rodzaju, więc budujemy ją w syncForm
const cvKind = $('#cvKind'), cvSize = $('#cvSize');
cvKind.add(new Option('auto — najmniej betonu', 'auto'));
Object.entries(CULVERT_KINDS).forEach(([k, t]) => cvKind.add(new Option(`${t.label} (${t.card})`, k)));
// hydraulika przepustu (WR-M-12): kształt wlotu i klasa drogi
Object.entries(INLETS).forEach(([k, t]) => $('#hyInlet').add(new Option(t.label, k)));
Object.entries(ROAD_CLASSES).forEach(([k, t]) => $('#hyRoad').add(new Option(`klasa ${t}`, k)));
Object.entries(ROAD_CLASSES).forEach(([k, t]) => $('#brRoad').add(new Option(`klasa ${t}`, k)));   // to samo pole dla mostu (bariery, filar)
// hydraulika mostu (WR-M-12): fundament (tab. 5.2.1), grunt dna (tab. 5.2.2–5.2.4), skrzydła (tab. 5.3.2.1), rodzaj cieku
Object.entries(FOUNDS).forEach(([k, t]) => $('#bhFund').add(new Option(t.P ? `${t.label} (P ≤ ${String(t.P).replace('.', ',')})` : t.label, k)));
Object.entries(BED_SOILS).forEach(([k, t]) => $('#bhSoil').add(new Option(`${t.label} (${String(t.v[0]).replace('.', ',')} m/s)`, k)));
Object.entries(WINGS).forEach(([k, t]) => $('#bhWings').add(new Option(`${t.label} (μ = ${String(t.mu).replace('.', ',')})`, k)));
Object.entries(RIVER_KINDS).forEach(([k, t]) => $('#bhRiver').add(new Option(`${t.label} (spód ≥ ${String(t.fb.toFixed(1)).replace('.', ',')} m nad wodą)`, k)));
Object.entries(FIXED).forEach(([k, t]) => $('#jFixed').add(new Option(t, k)));   // punkt stały do dylatacji (WR-M-71)

// Dozwolone zakresy pól: [min, max, opis]. 0 w polach "auto" znaczy "dobierz automatycznie".
const LIMITS = {
  deckLevel: [1, 60, 'Niweleta'], girderH: [0.3, 6, 'Wysokość dźwigarów'], girderCount: [2, 30, 'Liczba dźwigarów'],
  slabThk: [0.15, 0.5, 'Grubość płyty'], lanes: [0, 6, 'Liczba pasów'], laneWidth: [2.5, 5, 'Szerokość pasa'],
  shoulder: [0, 3, 'Opaska'], sidewalkL: [0, 6, 'Chodnik lewy'], sidewalkR: [0, 6, 'Chodnik prawy'],
  'obstacle.center': [-500, 2000, 'Środek przeszkody'], 'obstacle.width': [1, 500, 'Szerokość przeszkody'],
  'obstacle.clearance': [0, 20, 'Wymagany prześwit'], grade: [-8, 8, 'Spadek podłużny'], settlement: [0, 100, 'Osiadanie podpory'], skew: [0, 45, 'Kąt skosu'], 'water.manual': [-100, 3000, 'Rzędna wody'],
  'hydro.Q': [0, 500, 'Przepływ Q1%'], 'hydro.H2': [0, 20, 'Woda za przepustem'], 'hydro.H1max': [0, 20, 'Dopuszczalna woda przed przepustem'],
  'hydro.slope': [0, 20, 'Spadek dna przepustu'],
  'bhydro.Q': [0, 20000, 'Przepływ Q0,5%'], 'bhydro.hm': [0, 30, 'Głębokość średnia'], 'bhydro.hw': [0, 30, 'Zwierciadło nad dnem'],
  'bhydro.Bo': [0, 5000, 'Szerokość zwierciadła'], 'found.pileL': [6, 40, 'Długość pali'],
};
const AUTO = new Set(['girderH', 'girderCount']);
function clampField(key, v) {
  const lim = LIMITS[key];
  if (!lim || (AUTO.has(key) && v === 0)) return v;
  let c = Math.min(lim[1], Math.max(lim[0], v));
  if (key === 'lanes' || key === 'girderCount') c = Math.round(c);
  if (c !== v) toast(`${lim[2]}: dozwolone ${String(lim[0]).replace('.', ',')}–${String(lim[1]).replace('.', ',')} — ustawiono ${String(c).replace('.', ',')}.`);
  return c;
}

$$('[data-key]').forEach(inp => {
  inp.addEventListener('change', () => {
    const m = clone(model);
    const key = inp.dataset.key;
    let v = inp.tagName === 'SELECT' ? inp.value : (inp.value === '' ? 0 : Number(String(inp.value).replace(',', '.')));
    if (inp.type === 'number' && !Number.isFinite(v)) { syncForm(); return toast('To nie jest liczba.'); }
    if (inp.tagName !== 'SELECT') v = clampField(key, v);
    setPath(m, key, v);
    // most drogowy musi mieć jezdnię albo chodnik
    if (m.type !== 'kladka' && m.lanes === 0 && m.sidewalkL + m.sidewalkR === 0) { m.lanes = 1; toast('Most bez pasów i chodników nie ma sensu — ustawiono 1 pas.'); }
    if (m.type === 'kladka' && m.sidewalkL + m.sidewalkR < 1.5) { m.sidewalkL = Math.max(1.5, m.sidewalkL); toast('Kładka musi mieć co najmniej 1,5 m szerokości użytkowej.'); }
    if (key === 'obstacle.type') m.obstacle.clearance = C.OBSTACLES[v].clearance;
    if (key === 'type' && v === 'kladka') { m.lanes = 0; if (m.sidewalkL + m.sidewalkR < 2.5) m.sidewalkL = 3.5; }
    if (key === 'type' && v !== 'kladka' && m.lanes === 0) { m.lanes = 2; }
    if (key === 'culvert.kind') m.culvert.size = 'auto';          // inny rodzaj = inne wymiary
    if (key === 'type' && v === 'przepust' && model.type !== 'przepust') {
      // przejście na przepust: niweleta mostu bywa za wysoka (naziom > hn max) — ustaw 1 m ziemi nad przepustem
      const g = C.geometry(m), s = culvertShape(m, g);
      if (s.hn < 0 || s.hn > s.it.hnMax) {
        m.deckLevel = C.round(Math.max(1, s.top + 1.0 - (Number(m.grade) || 0) / 100 * s.xc), 1);
        toast(`Przepust ${s.it.label}: niweleta ustawiona na ${String(m.deckLevel).replace('.', ',')} m (ok. 1 m ziemi nad przepustem).`);
      }
    }
    setModel(m);
  });
});

function syncForm() {
  // przepust: lista wymiarów dla wybranego rodzaju (przed wpisaniem wartości do pól)
  const isCulvert = model.type === 'przepust';
  document.body.classList.toggle('is-culvert', isCulvert);
  if (isCulvert) {
    const kind = model.culvert.kind;
    const list = CULVERTS.filter(c => !CULVERT_KINDS[kind] || c.kind === kind);
    const key = kind + '|' + list.length;
    if (cvSize.dataset.list !== key) {
      cvSize.innerHTML = '';
      cvSize.add(new Option('auto — dobór z kart', 'auto'));
      list.forEach(c => cvSize.add(new Option(`${CULVERT_KINDS[kind] ? '' : CULVERT_KINDS[c.kind].card + ' '}${c.label}`, c.id)));
      cvSize.dataset.list = key;
    }
    const s = culvertShape(model, C.geometry(model));
    $('#cvHint').textContent = `(${s.kind.card}: ${s.it.label}, hn ≤ ${String(s.it.hnMax).replace('.', ',')} m)`;
    const hy = s.hy;
    $('#hyRes').textContent = hy
      ? `Wynik: typ pracy ${hy.type}, woda przed wlotem ${fmt(hy.head)} m, prędkość ${fmt(hy.v, 1)} m/s (max ${fmt(hy.vMax, 1)}), głębokość krytyczna ${fmt(hy.hkr)} m.`
      : 'Wpisz Q1% z operatu hydrologicznego — QuickMost dobierze przepust także z warunku prędkości i spiętrzenia.';
  }
  document.body.classList.toggle('obst-river', model.obstacle.type === 'rzeka');
  document.body.classList.toggle('bed-erod-on', model.bhydro.bed === 'rozmywalne');
  if (!isCulvert && model.obstacle.type === 'rzeka') {
    const bh = C.bridgeHydro(model);
    $('#bhRes').textContent = !bh ? 'Wpisz Q0,5% z operatu hydrologicznego — QuickMost sprawdzi światło mostu i wzniesienie spodu nad wodą.'
      : bh.err ? bh.err
      : `Wynik: światło ${fmt(bh.L, 1)} m, wymagane ${fmt(bh.Lmin, 1)} m; spód ${Number.isFinite(bh.fbMin) ? fmt(bh.fbMin) : '—'} m nad wodą (wymagane ${fmt(bh.fbReq, 1)} m).`;
    $('#bhFit').disabled = !bh || !!bh.err || (bh.L >= bh.Lmin - 1e-6 && !(bh.fbMin < bh.fbReq - 1e-6));
  }
  document.body.classList.toggle('on-piles', model.found.soil === 'slaby');
  $$('[data-key]').forEach(inp => {
    const v = getPath(model, inp.dataset.key);
    inp.value = (inp.dataset.key === 'girderH' || inp.dataset.key === 'girderCount') && !v ? '' : v;
  });
  $('#projName').value = model.name;
  const g = C.geometry(model);
  $('#autoH').textContent = `(auto ${fmt(g.autoH)})`;
  $('#autoN').textContent = `(auto ${g.autoN})`;
  // podpowiedź przy kształcie podpór: ile słupów i jaka średnica; przy jednym przęśle podpór pośrednich nie ma
  const p0 = g.pierHeights.length ? C.pierShape(model, g, 0) : null;
  $('#pierHint').textContent = !p0 ? '(1 przęsło — brak podpór pośrednich)'
    : p0.form === 'slupy' ? `(${p0.card}: ${p0.n} × Ø${fmt(p0.d)} m${p0.cap ? ' + oczep' : ''})` : `(${p0.card}: gr. ${fmt(p0.t)} m)`;
  document.body.classList.toggle('is-foot', g.isFoot);
  document.body.classList.toggle('is-slab', g.isSlab);
  document.body.classList.toggle('is-frame', !!g.isFrame);   // rama: bez łożysk — chowamy wybór punktu stałego
  $('#nLbl').textContent = g.isBox ? 'Liczba skrzynek' : 'Liczba dźwigarów';
  // poziom wody: tylko dla rzeki z terenem z Geoportalu; scenariusze bez danych z mapy — wyszarzone
  document.body.classList.toggle('has-water', !!g.water);
  document.body.classList.toggle('water-manual', !!g.water && model.water.mode === 'manual');
  const lv = model.site && model.site.flood && model.site.flood.levels;
  [...waterSel.options].forEach(o => { if (o.value.startsWith('q')) o.disabled = !(lv && lv[o.value]); });
  $('#waterAbs').textContent = g.water ? `(${fmt(g.water.abs)} m n.p.m.)` : '';
  // Lokalizacja z Geoportalu (jeśli wskazana)
  const s = model.site;
  $('#siteBadge').innerHTML = s
    ? `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.5s4.75-4.4 4.75-8a4.75 4.75 0 0 0-9.5 0c0 3.6 4.75 8 4.75 8z"/><circle cx="8" cy="6.5" r="1.75"/></svg> Teren z Geoportalu (NMT), poziom 0 = ${fmt(s.h0, 2)} m n.p.m.${s.parcels.length ? `, ${s.parcels.length} dział${s.parcels.length === 1 ? 'ka' : s.parcels.length < 5 ? 'ki' : 'ek'}` : ''} ${helpQ('site')}`
    : '';
  document.body.classList.toggle('no-obst', model.obstacle.type === 'brak');
  // lista przęseł
  const box = $('#spans');
  const existing = box.querySelectorAll('input');
  if (existing.length === model.spans.length) {
    // ta sama liczba przęseł: tylko wpisz wartości (nie odbieraj kursora z pola)
    existing.forEach((inp, i) => { inp.value = model.spans[i]; });
  } else {
    box.innerHTML = '';
    model.spans.forEach((s, i) => {
      const lab = document.createElement('label');
      lab.className = 'span-in';
      lab.innerHTML = `<span>P${i + 1}</span><input type="number" step="0.5" min="3" value="${s}"><span>m</span>`;
      lab.querySelector('input').addEventListener('change', e => {
        const i = [...box.querySelectorAll('input')].indexOf(e.target); // indeks z DOM — lista bywa aktualizowana w miejscu
        let v = Number(String(e.target.value).replace(',', '.'));
        if (!Number.isFinite(v)) { toast('To nie jest liczba.'); return syncForm(); }
        if (v < 3 || v > 300) { v = Math.min(300, Math.max(3, v)); toast(`Przęsło: dozwolone 3–300 m — ustawiono ${v}.`); }
        const m = clone(model); m.spans[i] = v; setModel(m);
      });
      box.appendChild(lab);
    });
  }
  // pasek proporcji przęseł: szerokość odcinka = długość przęsła, najdłuższe wyróżnione
  const mx = Math.max(...model.spans);
  $('#spanBar').innerHTML = model.spans.length > 1
    ? model.spans.map(s => `<span style="--w:${s}" class="${s === mx ? 'max' : ''}">${fmt(s, 1)}</span>`).join('') : '';
  // rozkład szerokości: jezdnia + chodniki + gzymsy = B
  $('#widthSum').textContent = g.isFoot
    ? `Szerokość kładki ${fmt(g.B)} m (użytkowa ${fmt(g.walk)} m + gzymsy 2 × ${fmt(C.CAP_W)} m).`
    : `Szerokość mostu ${fmt(g.B)} m = jezdnia ${fmt(g.carriageway)} + chodniki ${fmt(g.walk)} + gzymsy 2 × ${fmt(C.CAP_W)} m.`;
  $('#typeNote').textContent = C.TYPES[model.type].note || '';
  syncTypeTiles(g);
  // kategoria mogła zniknąć (np. „Woda” po zmianie rzeki na drogę) — wtedy wróć do „Ustrój”
  const act = $('.rail-b.active');
  if (act && getComputedStyle(act).display === 'none') showParamTab('ustroj', { remember: false });
}

// Do której kategorii lewego panelu należy komunikat kontroli (po słowach kluczowych) — kropka na pasku i skok po kliknięciu
const CHECK_TABS = [
  ['przeszkoda', /^Uzbrojenie terenu|^MPZP|^Sieci/],
  ['woda', /WR-M-12|hydraul|Q0,5|Q1%|rozmyci|spiętrz|prędkość wody|światło mostu/i],
  ['grunt', /posadowien|pal[eia]? |pali |osiadan|grunt/i],
  ['przeszkoda', /prześwit|skrajni|przeszkod|na drodze pod|w nurcie|korycie/i],
  ['przekroj', /chodnik|pas(y|ów)? ruchu|szerokość (mostu|kładki|jezdni)|barier|balustrad|opask/i],
  ['przesla', /przęsł|podpor|filar|łożysk|dylatac|punkt stały|płyt[ay] przejściow|skrzydł|stożk/i],
  ['ustroj', /.*/],
];
const checkTab = text => CHECK_TABS.find(([, re]) => re.test(text))[0];

$('#projName').addEventListener('change', e => { const m = clone(model); m.name = e.target.value || 'Mój most'; setModel(m); });
$('#addSpan').addEventListener('click', () => {
  const m = clone(model);
  if (m.spans.length >= 15) return toast('Maksymalnie 15 przęseł.');
  m.spans.push(m.spans[m.spans.length - 1] || 20);
  setModel(m);
});
$('#delSpan').addEventListener('click', () => {
  if (model.spans.length < 2) return toast('Most musi mieć co najmniej jedno przęsło.');
  const m = clone(model); m.spans.pop(); setModel(m);
});
// „wyrównaj”: ta sama długość mostu, wszystkie przęsła równe (co 0,1 m, reszta w środkowym)
$('#evenSpans').addEventListener('click', () => {
  const m = clone(model), n = m.spans.length, L = m.spans.reduce((a, b) => a + b, 0);
  if (n < 2) return toast('Jedno przęsło — nie ma czego wyrównywać.');
  m.spans = Array(n).fill(Math.round(L / n * 10) / 10);
  const mid = Math.floor((n - 1) / 2);
  m.spans[mid] = C.round(m.spans[mid] + L - m.spans.reduce((a, b) => a + b, 0), 2);
  setModel(m);
  toast(`Przęsła wyrównane: ${n} × ~${fmt(L / n, 1)} m.`);
});

// ---------- Widoki ----------
const elev = $('#elev'), sect = $('#sect');
const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* */ } };
const stored = (k, def) => { try { return localStorage.getItem(k) ?? def; } catch (e) { return def; } };
const v3d = createView3D($('#view3d'), { hour: Number(stored('qm-hour', 10.5)) || 0 });
setupElevation(elev, () => model, (m, o) => setModel(m, { commit: !!o.commit, live: !!o.live }));
$('#showMoments').addEventListener('change', () => render());
// Hydraulika mostu: wydłuż przęsła proporcjonalnie, aż światło spełni wymaganie WR-M-12 (najwyżej 60 kroków).
// Bez terenu z Geoportalu rzeka zostaje na środku (przesuwamy jej oś o połowę przyrostu); z terenem most rośnie w prawo.
// Potem podnosi niweletę, aż spód będzie dość wysoko nad wodą (4.5 (1)); wyższa niweleta przesuwa stożki, więc powtarzamy.
$('#bhFit').addEventListener('click', () => {
  const m = clone(model);
  const len = () => m.spans.reduce((a, b) => a + b, 0);
  const L0 = len(), D0 = m.deckLevel;
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < 60; i++) {
      const bh = C.bridgeHydro(m);
      if (!bh || bh.err || bh.L >= bh.Lmin - 1e-6) break;
      const f = Math.min(1.5, Math.max(1.02, bh.Lmin / bh.L));
      const before = len();
      m.spans = m.spans.map(s => Math.min(300, Math.ceil(s * f * 2) / 2));
      const dL = len() - before;
      if (dL <= 0) break;
      if (!m.terrain) m.obstacle.center = C.round(m.obstacle.center + dL / 2, 2);
    }
    const bh = C.bridgeHydro(m);
    if (!bh || bh.err || !Number.isFinite(bh.fbMin) || bh.fbMin >= bh.fbReq - 1e-6) break;
    m.deckLevel = Math.min(60, Math.ceil((m.deckLevel + bh.fbReq - bh.fbMin) * 20) / 20);   // w górę, co 5 cm
  }
  const bh = C.bridgeHydro(m), L1 = len();
  if (L1 === L0 && m.deckLevel === D0) return toast('Most już spełnia warunki — bez zmian.');
  setModel(m);
  const parts = [];
  if (L1 !== L0) parts.push(`długość ${fmt(L0, 1)} → ${fmt(L1, 1)} m`);
  if (m.deckLevel !== D0) parts.push(`niweleta ${fmt(D0)} → ${fmt(m.deckLevel)} m`);
  const left = bh && !bh.err && (bh.L < bh.Lmin - 1e-6 || bh.fbMin < bh.fbReq - 1e-6);
  toast(`Dopasowano: ${parts.join(', ')}${left ? ' — nadal nie spełnia wszystkiego, zobacz kontrole' : ''}. Sprawdź smukłość i koszt.`);
});
$('#btnCam').addEventListener('click', () => v3d.resetCamera(model));

// Scena 3D: pora dnia, ruch, kamera (js/scene.js). Wybór pamięta przeglądarka.
const hourText = h => `${Math.floor(h) % 24}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
$('#v3Hour').value = v3d.hour; $('#v3HourT').textContent = hourText(v3d.hour);
$('#v3Hour').addEventListener('input', e => { const h = Number(e.target.value); v3d.setHour(h); $('#v3HourT').textContent = hourText(h); store('qm-hour', h); });
if (stored('qm-traffic', '1') === '0') v3d.setTraffic(false);
const press = (sel, on) => $(sel).setAttribute('aria-pressed', on);
press('#v3Traffic', v3d.traffic);
$('#v3Traffic').addEventListener('click', () => { v3d.setTraffic(!v3d.traffic); press('#v3Traffic', v3d.traffic); store('qm-traffic', v3d.traffic ? '1' : '0'); });
$('#v3Ride').addEventListener('click', () => v3d.setMode(v3d.mode === 'ride' ? 'orbit' : 'ride'));
$('#v3Fly').addEventListener('click', () => v3d.setMode(v3d.mode === 'fly' ? 'orbit' : 'fly'));
v3d.onMode(mode => { press('#v3Ride', mode === 'ride'); press('#v3Fly', mode === 'fly'); });
addEventListener('keydown', e => { if (e.key === 'Escape' && v3d.mode !== 'orbit') v3d.setMode('orbit'); });

// Jasny albo ciemny wygląd: same zmienne CSS (:root[data-theme]), bez przerysowywania
const root = document.documentElement;
const markTheme = () => { const d = root.dataset.theme === 'dark'; press('#btnTheme', d); $('#btnTheme').title = d ? 'Jasny wygląd' : 'Ciemny wygląd'; $('#btnTheme').setAttribute('aria-label', 'Ciemny wygląd'); };
markTheme();
$('#btnTheme').addEventListener('click', () => { if (root.dataset.theme === 'dark') delete root.dataset.theme; else root.dataset.theme = 'dark'; store('qm-theme', root.dataset.theme || 'light'); markTheme(); });

// Kolor stali i balustrad (zapisany w projekcie)
$('#paints').innerHTML = PAINTS.map(p => `<button type="button" role="radio" data-paint="${p.id}" style="--c:#${p.hex.toString(16).padStart(6, '0')}" title="${p.name}" aria-label="${p.name}"></button>`).join('');
$('#paints').addEventListener('click', e => { const b = e.target.closest('[data-paint]'); if (b) setModel({ ...clone(model), paint: b.dataset.paint }); });
function syncPaint() {
  $$('[data-paint]').forEach(b => b.setAttribute('aria-checked', b.dataset.paint === model.paint));
  $('#paintName').textContent = (PAINTS.find(p => p.id === model.paint) || PAINTS[0]).name;
}

// Próba obciążeniowa: pojazd na elewacji i ten sam pojazd w 3D (js/ride.js)
const ride = createRide(elev, {
  getModel: () => model, getEnv: () => C.envelope(model), onPos: (v, x) => v3d.setTest(v, x),
  onState: s => {
    $('#rideY').textContent = fmt(s.y, 1); $('#rideM').textContent = fmt(s.M, 0); $('#rideR').textContent = fmt(s.R, 0);
    $('#rideS').textContent = s.sup === 0 || s.sup === s.nSup - 1 ? 'przyczółek' : `podpora ${s.sup}`;
    const p = $('#ridePos'); p.max = s.to; if (document.activeElement !== p || s.playing) p.value = s.x;
    $('#ridePlay').textContent = s.playing ? 'Zatrzymaj' : 'Jedź';
  },
});
function setRide(on, opts) {
  if (on && (drawMode !== 'elev' || model.type === 'przepust')) return;
  if (on) {
    $('#rideVeh').innerHTML = ride.vehicles().map(v => `<option value="${v.id}">${v.label}</option>`).join('');
    $('#rideBar').hidden = false; render();
    ride.setVehicle($('#rideVeh').value);
    ride.start(opts || { play: !matchMedia('(prefers-reduced-motion: reduce)').matches });
  } else { ride.stop(); $('#rideBar').hidden = true; render(); }
  press('#btnRide', on);
}
$('#btnRide').addEventListener('click', () => setRide(!ride.active));
$('#ridePlay').addEventListener('click', () => ride.toggle());
$('#rideVeh').addEventListener('change', e => ride.setVehicle(e.target.value));
$('#ridePos').addEventListener('input', e => ride.seek(Number(e.target.value)));
$('#rideWorst').addEventListener('click', () => ride.worst());
// Teren z Geoportalu w 3D: proste kolory (domyślnie) albo zdjęcie lotnicze; wybór pamięta przeglądarka
const markTerrain = () => $$('[data-terrain]').forEach(x => x.classList.toggle('active', x.dataset.terrain === getTerrainStyle()));
markTerrain();
$$('[data-terrain]').forEach(b => b.addEventListener('click', () => { v3d.setTerrainStyle(b.dataset.terrain, model); markTerrain(); }));
$$('.seg-b').forEach(b => b.addEventListener('click', () => {
  $$('.seg-b').forEach(x => x.classList.toggle('active', x === b));
  $('.editor').className = 'editor view-' + b.dataset.view;
  render(); // rysunki zmieniły rozmiar — napisy trzeba przeskalować
}));
// Elewacja albo rzut z góry (w tym samym okienku rysunku)
let drawMode = 'elev';
$$('[data-draw]').forEach(b => b.addEventListener('click', () => {
  if (ride.active && b.dataset.draw !== 'elev') setRide(false);
  drawMode = b.dataset.draw;
  $$('[data-draw]').forEach(x => x.classList.toggle('active', x === b));
  // <svg> nie ma właściwości .hidden (ma ją tylko HTML) — ustawiamy sam atrybut
  $('#elev').toggleAttribute('hidden', drawMode !== 'elev');
  $('#plan').toggleAttribute('hidden', drawMode !== 'plan');
  $('.card.elev').classList.toggle('plan-mode', drawMode === 'plan');
  render();
}));

// Telefon: dolne zakładki (na komputerze ukryte przez CSS)
document.body.dataset.mtab = 'draw';
$$('[data-mtab]').forEach(b => b.addEventListener('click', () => {
  document.body.dataset.mtab = b.dataset.mtab;
  $$('[data-mtab]').forEach(x => x.classList.toggle('active', x === b));
  if (b.dataset.mtab === 'params' || b.dataset.mtab === 'results') showInspector(b.dataset.mtab);   // ten sam prawy panel
  if (b.dataset.mtab === '3d') requestAnimationFrame(() => v3d.resetCamera(model));
}));
// Prawy panel („inspektor”): Parametry albo Wyniki. Na telefonie to samo wybierają dolne zakładki.
const insp = $('.inspector');
function showInspector(mode) {
  insp.dataset.mode = mode;
  $$('[data-itab]').forEach(b => { const on = b.dataset.itab === mode; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  if (innerWidth <= 820) {
    const mt = $(`.mtabs [data-mtab="${mode}"]`);
    if (mt && document.body.dataset.mtab !== mode) mt.click();
  }
}
$$('[data-itab]').forEach(b => b.addEventListener('click', () => showInspector(b.dataset.itab)));
// Zakładki w wynikach (Kontrole / Koszt / Projekt / Statyka); koszt i wskaźniki są zawsze w pasku nad rysunkiem
function showResultsTab(name) {
  showInspector('results');
  $$('[data-rtab]').forEach(b => { const on = b.dataset.rtab === name; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  $$('[data-rpane]').forEach(p => p.classList.toggle('active', p.dataset.rpane === name));
}
$$('[data-rtab]').forEach(b => b.addEventListener('click', () => showResultsTab(b.dataset.rtab)));
$('#sbChecks').addEventListener('click', () => showResultsTab('checks'));

// Lewy panel: kategorie parametrów (pasek z ikonami). Widać jedną kategorię naraz; wybór zapamiętany w przeglądarce.
const PTAB = 'qm-ptab';
function showParamTab(name, { remember = true } = {}) {
  const btn = $(`.rail-b[data-ptab="${name}"]`);
  if (!btn || getComputedStyle(btn).display === 'none') name = 'ustroj';   // kategoria niedostępna dla tego obiektu
  $$('.rail-b').forEach(b => { const on = b.dataset.ptab === name; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  $$('[data-ptab-pane]').forEach(p => p.classList.toggle('active', p.dataset.ptabPane === name));
  if (remember) try { localStorage.setItem(PTAB, name); } catch (e) { /* */ }
}
$$('.rail-b').forEach(b => b.addEventListener('click', () => { showParamTab(b.dataset.ptab); $('#pbody').scrollTop = 0; }));
// strzałki góra/dół na pasku kategorii przechodzą między nimi (jak w zakładkach)
$('.panel.params .rail').addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const vis = $$('.rail-b').filter(b => getComputedStyle(b).display !== 'none');
  const i = vis.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const nx = vis[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : vis.length - 1)) % vis.length];
  nx.focus(); showParamTab(nx.dataset.ptab);
});
// pokaż kategorię z danym polem i ustaw na nim kursor (używają tego kontrole i testy)
function showField(key) {
  const inp = $(`[data-key="${key}"]`) || $(key);
  const pane = inp && inp.closest('[data-ptab-pane]');
  if (!pane) return false;
  showInspector('params');
  showParamTab(pane.dataset.ptabPane);
  inp.scrollIntoView({ block: 'center' });
  return true;
}
// pokaż element w prawym panelu: pole parametru albo coś z wyników (np. zakładkę „Koszt”) — dla testów i skrótów
function reveal(sel) {
  try { if (showField(sel)) return true; } catch (e) { /* to nie nazwa pola — szukamy dalej jako selektora */ }
  const el = typeof sel === 'string' && (() => { try { return $(sel); } catch (e) { return null; } })();
  if (!el) return false;
  if (el.closest('.panel.results')) showInspector('results');
  else if (el.closest('.panel.params')) showInspector('params');
  const pane = el.closest('[data-rpane]');
  if (pane && !pane.classList.contains('active')) showResultsTab(pane.dataset.rpane);
  return true;
}
try { showParamTab(localStorage.getItem(PTAB) || 'ustroj', { remember: false }); } catch (e) { /* */ }
// kliknięcie komunikatu kontroli otwiera kategorię parametrów, której dotyczy
$('#checks').addEventListener('click', e => {
  const li = e.target.closest('li[data-tab]');
  if (!li || e.target.closest('.help, a')) return;
  showInspector('params');
  showParamTab(li.dataset.tab);
  const b = $(`.rail-b[data-ptab="${li.dataset.tab}"]`);
  if (b) { b.classList.remove('pulse'); void b.offsetWidth; b.classList.add('pulse'); }
});

// Menu „Pliki i eksport” (popover = warstwa nad stroną, nie ucina go żaden panel): stawiamy je pod przyciskiem
const fileMenu = $('#fileMenu');
fileMenu.addEventListener('toggle', e => {
  if (e.newState !== 'open') return;
  const r = $('#btnFile').getBoundingClientRect();
  fileMenu.style.top = `${r.bottom + 6}px`;
  fileMenu.style.left = `${Math.max(8, Math.min(r.right - fileMenu.offsetWidth, innerWidth - fileMenu.offsetWidth - 8))}px`;
});
// po wyborze pozycji menu się zamyka (z opóźnieniem, żeby „Wczytaj” zdążył otworzyć okno wyboru pliku)
fileMenu.addEventListener('click', e => {
  const item = e.target.closest('.menu-i');
  if (!item) return;
  if (item.tagName === 'LABEL') setTimeout(() => fileMenu.hidePopover(), 0);
  else fileMenu.hidePopover();
});

// Zmiana rozmiaru okna: przerysuj (najwyżej raz na klatkę)
let rafResize = 0;
new ResizeObserver(() => { cancelAnimationFrame(rafResize); rafResize = requestAnimationFrame(() => render()); }).observe($('.views'));

let raf3d = 0;
function render(live = false) {
  const env = C.envelope(model);
  const k = C.costs(model);
  if (drawMode === 'plan') renderPlan($('#plan'), model);
  else renderElevation(elev, model, env, { showMoments: $('#showMoments').checked });
  if (ride.active) {
    if (model.type === 'przepust') { ride.stop(); $('#rideBar').hidden = true; press('#btnRide', false); }
    else {
      const ids = ride.vehicles(), sel = $('#rideVeh');
      if (ids.map(v => v.label).join() !== [...sel.options].map(o => o.textContent).join()) { sel.innerHTML = ids.map(v => `<option value="${v.id}">${v.label}</option>`).join(''); ride.setVehicle(sel.value); } else ride.redraw();
    }
  }
  syncPaint();
  renderSection(sect, model);
  // 3D przebudowujemy najwyżej raz na klatkę (przy przeciąganiu jest dużo zdarzeń)
  cancelAnimationFrame(raf3d);
  raf3d = requestAnimationFrame(() => v3d.update(model));
  $('#terrainSeg').hidden = !(model.site && model.terrain);
  syncForm();
  renderResults(k, env, live);
  $('#btnUndo').disabled = hIdx === 0;
  $('#btnRedo').disabled = hIdx >= hist.length - 1;
  document.title = `${model.name} — QuickMost`;
}

function renderResults(k, env, live) {
  const g = k.g;
  $('#costTotal').textContent = C.fmtPLN(k.total);
  $('#mtCost').textContent = k.total >= 1e6 ? `${fmt(k.total / 1e6, 1)} mln zł` : `${fmt(k.total / 1e3, 0)} tys. zł`;
  const cv = k.culvert;   // przepust (albo undefined dla mostu)
  $('#costPer').textContent = cv ? `${C.fmtPLN(k.total / cv.Lp)} / m długości przepustu · netto, z rezerwą 15%`
    : `${C.fmtPLN(k.perM2)} / m² pomostu · netto, z rezerwą 15%`;
  const bm = g.isFoot ? C.BENCHMARK.foot : C.BENCHMARK.road;
  $('#costBench').textContent = cv ? 'Szacunek obejmuje sam przepust z głowicami — bez nasypu drogi, nawierzchni, umocnień koryta, objazdu i projektu. Ceny prefabrykatów i podsypki są przyjęte (bez źródła) — wpisz własne.'
    : `Dla porównania ${bm.text}. Ten szacunek obejmuje sam obiekt — bez dojazdów, objazdu, rozbiórki i projektu.`;
  // "Przesuń podporę. Zobacz, co się zmieni." — różnica względem stanu sprzed przeciągania
  const base = hist[hIdx] ? C.costs(hist[hIdx]).total : k.total;
  const diff = k.total - (live ? base : (prevTotal ?? k.total));
  const d = $('#costDelta');
  if (Math.abs(diff) >= 1) {
    d.textContent = (diff > 0 ? '+' : '−') + C.fmtPLN(Math.abs(diff)) + (live ? ' względem stanu przed przesunięciem' : ' po ostatniej zmianie');
    d.className = 'delta ' + (diff > 0 ? 'up' : 'down');
  } else { d.textContent = ''; d.className = 'delta'; }
  if (!live) prevTotal = k.total;

  const kp = cv ? [
    ['Światło', `${cv.it.label}`], ['Długość', `${fmt(cv.Lp, 2)} m`], ['Naziom hn', `${fmt(cv.hn)} m`],
    ['Beton monolit.', `${fmt(k.q.beton_m3, 1)} m³`], ['Stal zbr.', `${fmt(k.q.stal_zbr_kg / 1000, 1)} t`],
    cv.kind.precast ? ['Prefabrykaty', `${cv.nElem} szt.`] : ['Karta', cv.kind.card],
  ] : [
    ['Długość', `${fmt(g.L, 1)} m`], ['Szerokość', `${fmt(g.B)} m`], ['Pow. pomostu', `${fmt(g.B * g.L, 0)} m²`],
    ['Beton', `${fmt(k.q.beton_m3, 0)} m³`], ['Stal zbr.', `${fmt(k.q.stal_zbr_kg / 1000, 1)} t`],
    k.q.stal_konstr_kg > 0 ? ['Stal konstr.', `${fmt(k.q.stal_konstr_kg / 1000, 1)} t`] : ['Prefabrykaty', `${fmt(k.q.prefabr_m3, 0)} m³`],
  ];
  $('#kpis').innerHTML = kp.map(([a, b]) => `<div class="kpi"><span>${a}</span><b>${b}</b></div>`).join('');

  const ch = C.checks(model);
  // najpierw błędy, potem ostrzeżenia, na końcu „w porządku” (sort stabilny — kolejność w grupie bez zmian)
  const rank = { err: 0, warn: 1, ok: 2 };
  $('#checks').innerHTML = [...ch].sort((a, b) => rank[a.level] - rank[b.level])
    .map(c => `<li class="${c.level}" data-tab="${checkTab(c.text)}" title="Kliknij — pokaż parametry, od których to zależy">${c.text}</li>`).join('');
  // kropki na pasku kategorii: czerwona = błąd, żółta = uwaga w tej kategorii
  const flags = {};
  ch.forEach(c => { if (c.level !== 'ok') { const t = checkTab(c.text); if (flags[t] !== 'err') flags[t] = c.level; } });
  $$('.rail-b').forEach(b => { if (flags[b.dataset.ptab]) b.dataset.flag = flags[b.dataset.ptab]; else delete b.dataset.flag; });
  // licznik na zakładce „Kontrole”: błędy na czerwono, same ostrzeżenia na żółto, nic = pusty
  const nErr = ch.filter(c => c.level === 'err').length, nWarn = ch.filter(c => c.level === 'warn').length;
  const badge = $('#checkBadge');
  badge.textContent = nErr + nWarn || '';
  badge.className = 'badge' + (nErr ? ' err' : nWarn ? ' warn' : '');
  badge.title = nErr + nWarn ? `${nErr} błędów, ${nWarn} ostrzeżeń` : '';
  const ib = $('#inspBadge');   // ten sam licznik na przycisku „Wyniki” w prawym panelu
  ib.textContent = badge.textContent; ib.className = badge.className; ib.title = badge.title;
  // liczniki w pasku nad rysunkiem
  const pl = (n, a, b, c) => ` ${n === 1 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
  $('#sbErr').nextElementSibling.textContent = pl(nErr, 'błąd', 'błędy', 'błędów'); $('#sbWarn').nextElementSibling.textContent = pl(nWarn, 'uwaga', 'uwagi', 'uwag');
  $('#sbErr').textContent = nErr; $('#sbWarn').textContent = nWarn; $('#sbOk').textContent = ch.length - nErr - nWarn;
  $('#sbChecks').dataset.state = nErr ? 'err' : nWarn ? 'warn' : 'ok';
  // gdy kontrole mają błąd, przycisk optymalizatora proponuje naprawę (szuka układów bez błędów)
  $('#optLbl').textContent = nErr ? 'Układ bez błędów' : 'Tańszy układ';
  $('#btnOpt').classList.toggle('fix', nErr > 0);

  if (cv) renderCulvertStatics(); else renderBridgeStatics(env, g);
  $('#costChart').innerHTML = costChartHTML(C.costBreakdown(model));
  $('#docsCard').innerHTML = docsCardHTML(model);
  const nc = netCollisions(model, g), nBad = nc.filter(n => n.level === 'fund' || n.level === 'wykop').length;
  $('#netsInfo').textContent = nc.length ? `Znane sieci: ${nc.length}, w kolizji z fundamentem lub wykopem: ${nBad}.` : 'Brak danych o sieciach. Pobierz je w oknie „Lokalizacja” albo wpisz z mapy.';
  $('#fee').innerHTML = feeHTML(model, k, g);
  wireFee($('#fee'), () => model, m => setModel(m));

  const rows = k.rows.map(r => `<tr>
      <td>${r.label}</td>
      <td class="num">${fmt(r.qty, r.unit === 'kg' ? 0 : 1)} ${r.unit}</td>
      <td class="num"><input class="price${r.custom ? ' custom' : ''}" data-price="${r.key}" type="number" step="any" value="${r.price}" title="Cena za ${r.unit} — wpisz własną"></td>
      <td class="num">${C.fmtPLN(r.value)}</td></tr>
      <tr><td colspan="4" class="ref">porównanie: ${r.ref}</td></tr>`).join('');
  $('#boq').innerHTML = `<thead><tr><th>Pozycja</th><th>Ilość</th><th>zł/j.m.</th><th>Wartość</th></tr></thead><tbody>${rows}
    <tr class="sumrow"><td colspan="3">Rezerwa 15% (projekt, zaplecze, ruch zastępczy, nieprzewidziane)</td><td class="num">${C.fmtPLN(k.reserve)}</td></tr>
    <tr class="sumrow total"><td colspan="3">Razem netto</td><td class="num">${C.fmtPLN(k.total)}</td></tr></tbody>`;
  $$('[data-price]').forEach(inp => inp.addEventListener('change', () => {
    const m = clone(model);
    const v = Number(inp.value);
    if (inp.value === '' || !Number.isFinite(v)) delete m.prices[inp.dataset.price];
    else m.prices[inp.dataset.price] = v;
    setModel(m);
  }));
}

// Statyka przepustu: wartości z tablic katalogu (QuickMost nie liczy przepustu MES)
function renderCulvertStatics() {
  const st = culvertStatics(model, C.geometry(model)), s = st.s, it = s.it;
  const pct = u => Math.round(u * 100) + '%';
  const ucls = u => (u > 1 ? 'err' : u > 0.85 ? 'warn' : 'ok');
  $('#statics').innerHTML = `
    <div class="st-sub">${s.kind.label} ${it.label} — karta ${s.kind.card}</div>
    <div class="st-row"><span>Grubość ścianki G</span><b>${fmt(it.G)} m</b></div>
    <div class="st-row"><span>Naziom hn / dopuszczalny</span><b>${fmt(s.hn)} / ${fmt(it.hnMax)} m</b></div>
    <div class="st-row"><span>Wykorzystanie naziomu hn / hn max</span><b><i class="u ${ucls(st.util)}">${pct(Math.max(0, st.util))}</i></b></div>
    <div class="st-sub">Momenty obliczeniowe na 1 m (Tab. ${st.tab})</div>
    ${st.moments.map(x => `<div class="st-row"><span>${x.name}</span><b>${x.value} kNm/m</b></div>`).join('')}
    <div class="st-row"><span>Zbrojenie (karta)</span><b>${it.rebar} kg/m³</b></div>
    ${s.hy ? `<div class="st-sub">Hydraulika Q1% = ${fmt(s.hy.Q)} m³/s (WR-M-12, rozdz. 6)</div>
    <div class="st-row"><span>Typ pracy przepustu</span><b>${s.hy.type}${s.hy.submerged ? ' (wlot zatopiony)' : ''}</b></div>
    <div class="st-row"><span>Woda przed wlotem</span><b>${fmt(s.hy.head)} m</b></div>
    <div class="st-row"><span>Głębokość krytyczna / normalna</span><b>${fmt(s.hy.hkr)} / ${Number.isFinite(s.hy.hn) ? fmt(s.hy.hn) : 'pełny'} m</b></div>
    <div class="st-row"><span>Prędkość / dopuszczalna</span><b><i class="u ${ucls(s.hy.v / s.hy.vMax)}">${fmt(s.hy.v, 1)} / ${fmt(s.hy.vMax, 1)} m/s</i></b></div>` : ''}
    <p class="hint">Wartości z katalogu WR-M-21-1, zeszyt Z1 (klasa obciążenia I, beton C40/50, zasypka φ = 32°, γ = 19 kN/m³). Katalog sprawdził nośność dla naziomu do hn max — QuickMost porównuje tylko naziom i nie liczy przepustu MES. ${it.M.length > 1 ? 'M1, M2, M3 — przekroje jak na rys. Z1-5 katalogu.' : ''}</p>`;
}

function renderBridgeStatics(env, g) {
  const L = env.loads, G = env.girder;
  const worst = G.defl.reduce((a, d) => (d.ratio < a.ratio ? d : a), G.defl[0]);
  const pct = u => Math.round(u * 100) + '%';
  const ucls = u => (u > 1 ? 'err' : u > 0.85 ? 'warn' : 'ok');
  const H = helpQ;
  $('#statics').innerHTML = `
    <div class="st-sub">Cały most</div>
    <div class="st-row"><span>Ciężar własny g<sub>k</sub> ${H('gk')}</span><b>${fmt(L.gk, 1)} kN/m</b></div>
    <div class="st-row"><span>Ruch: równomierne q<sub>k</sub> ${H('qk')}</span><b>${fmt(L.qk, 1)} kN/m</b></div>
    ${L.isFoot ? '' : `<div class="st-row"><span>Ruch: oś tandemów TS ${H('ts')}</span><b>${fmt(L.Pk, 0)} kN</b></div>`}
    <div class="st-row"><span>M<sub>Ed</sub> przęsłowy (max) ${H('med')}</span><b>${fmt(env.MEdPos, 0)} kNm</b></div>
    <div class="st-row"><span>M<sub>Ed</sub> podporowy (min)</span><b>${fmt(env.MEdNeg, 0)} kNm</b></div>
    <div class="st-row"><span>Max reakcja podpory ${H('reaction')}</span><b>${fmt(Math.max(...env.Rmax), 0)} kN</b></div>
    ${model.spans.length > 1 ? `
    <div class="st-row"><span>Osiadanie ${fmt(env.indirect.delta * 1000, 0)} mm: moment ${H('indirect')}</span><b>±${fmt(env.indirect.MsetMax, 0)} kNm</b></div>
    <div class="st-row"><span>Temperatura +${env.indirect.heat} / −${env.indirect.cool} K: moment</span><b>±${fmt(env.indirect.MTMax, 0)} kNm</b></div>
    ${env.indirect.MShMax > 0 ? `<div class="st-row"><span>Skurcz płyty (εcs = 0,3‰): moment wtórny</span><b>${fmt(env.indirect.MShMax, 0)} kNm</b></div>` : ''}` : ''}
    ${env.girder.sls ? `<div class="st-row"><span>Sploty: ULS / SLS (dekompresja) ${H('sls')}</span><b>${env.girder.cap.strands.uls} / ${env.girder.cap.strands.sls} szt.</b></div>` : ''}
    <div class="st-sub">${g.isSlab ? 'Pasmo płyty 1 m (pod najcięższym pasem)' : 'Dźwigar skrajny (najbardziej obciążony)'}</div>
    ${G.etaEdge == null ? '' : `<div class="st-row"><span>Udział η (Courbon) ${H('eta')}</span><b>${fmt(G.etaEdge, 2)}</b></div>`}
    <div class="st-row"><span>M<sub>Ed</sub> przęsłowy / podporowy</span><b>${fmt(G.MEdPos, 0)} / ${fmt(G.MEdNeg, 0)} kNm</b></div>
    <div class="st-row"><span>V<sub>Ed</sub> ${H('ved')}</span><b>${fmt(G.VEd, 0)} kN</b></div>
    <div class="st-row"><span>Nośność: zginanie / ścinanie ${H('util')}</span><b><i class="u ${ucls(G.cap.bend)}">${pct(G.cap.bend)}</i> / <i class="u ${ucls(G.cap.shear)}">${pct(G.cap.shear)}</i></b></div>
    <div class="st-row"><span>Ugięcie od ruchu (max) ${H('defl')}</span><b>${worst && Number.isFinite(worst.ratio) ? `${fmt(worst.y * 1000, 0)} mm = L/${Math.round(worst.ratio)}` : '—'}</b></div>
    <div class="st-row"><span>Częstotliwość drgań f<sub>1</sub> ${H('freq')}</span><b>${Number.isFinite(env.freq) ? fmt(env.freq, 2) + ' Hz' : '—'}</b></div>
    ${(b => b ? `<div class="st-sub">Łożyska (WR-M-71 rozdz. 4) ${H('bearings')}</div>
    <table class="st-tab" id="bearingTab"><thead><tr><th>Linia podpór</th><th class="num">R max / min na łożysko</th><th class="num">Przesuw</th></tr></thead><tbody>
    ${b.map(r => `<tr${r.Rmin < 0 ? ' class="err"' : ''}><td>${r.name}${r.fixed ? ' <b title="punkt stały">●</b>' : ''}<small>${r.nb} szt.: ${r.layout}</small></td><td class="num">${fmt(r.perMax, 0)} / ${fmt(r.perMin, 0)} kN</td><td class="num">${r.u < 0.5 ? '0' : `±${fmt(r.u / 2, 0)}`} mm</td></tr>`).join('')}
    </tbody></table>` : '')(C.bearings(model, g))}
    <p class="hint">${L.phased ? `Fazy budowy: belki i płyta (g₁ = ${fmt(L.g1, 1)} kN/m) jako przęsła swobodne, wyposażenie (g₂ = ${fmt(L.g2, 1)} kN/m) i ruch na belce ciągłej. ` : ''}${L.qNote}. Belka ciągła liczona MES, obciążenia ruchome ustawiane w najgorszych miejscach, kombinacja 1,35·g + 1,35·q. ${g.isSlab ? 'Płyta liczona pasmem 1 m; tandem rozłożony na szerokość pasa umownego (~3 m). ' : 'Rozdział na dźwigary metodą Courbona (sztywny pomost). '}${model.spans.length > 1 ? 'Osiadanie (γ = 1,2, każda podpora osobno) i różnica temperatur góra–dół (PN-EN 1991-1-5, γ·ψ₀ = 0,9) dodane do obwiedni. ' : ''}Nośność bardzo uproszczona; bez skurczu, pełzania i zmęczenia.</p>`;
}
// „Moje ceny”: zestaw własnych cen zapamiętany w przeglądarce, do wstawiania w kolejnych projektach
const MYP = 'quickmost.myprices';
const myPrices = () => { try { return JSON.parse(localStorage.getItem(MYP) || 'null'); } catch (e) { return null; } };
$('#saveMyPrices').addEventListener('click', () => {
  const n = Object.keys(model.prices).length;
  if (!n) return toast('Najpierw wpisz własną cenę w polu „zł/j.m.” (zmienione pola są żółte).');
  try { localStorage.setItem(MYP, JSON.stringify(model.prices)); } catch (e) { /* */ }
  toast(`Zapamiętano ${n} własn${n === 1 ? 'ą cenę' : n < 5 ? 'e ceny' : 'ych cen'}. „Wstaw moje” doda je do innego projektu.`);
});
$('#useMyPrices').addEventListener('click', () => {
  const p = myPrices();
  if (!p || !Object.keys(p).length) return toast('Nie masz jeszcze zapisanych cen — wpisz je i kliknij „zapisz jako moje”.');
  const m = clone(model); m.prices = { ...m.prices, ...p }; setModel(m);
  toast(`Wstawiono ${Object.keys(p).length} zapamiętanych cen.`);
});
$('#resetPrices').addEventListener('click', () => { const m = clone(model); m.prices = {}; setModel(m); toast('Przywrócono ceny domyślne.'); });

// ---------- Historia ----------
function undo() { if (hIdx > 0) { hIdx--; model = clone(hist[hIdx]); persist(); render(); } }
function redo() { if (hIdx < hist.length - 1) { hIdx++; model = clone(hist[hIdx]); persist(); render(); } }
$('#btnUndo').addEventListener('click', undo);
$('#btnRedo').addEventListener('click', redo);
document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
});

// ---------- Szablony ----------
const dlg = $('#tplDialog');
$('#tplList').innerHTML = TEMPLATES.map(t => `<button class="tpl" data-tpl="${t.id}"><svg class="tpl-thumb" data-thumb="${t.id}" aria-hidden="true"></svg><b>${t.title}</b><span>${t.desc}</span><em>${C.fmtPLN(C.costs(normalize(t.model)).total)}</em></button>`).join('');
$$('[data-tpl]').forEach(b => b.addEventListener('click', () => {
  const t = TEMPLATES.find(x => x.id === b.dataset.tpl);
  const kept = !fresh && model.name;
  newProject(clone(t.model));
  dlg.close();
  toast(kept ? `Nowy projekt: ${t.title}. Poprzedni („${kept}”) czeka w „Moje projekty”.` : `Wczytano szablon: ${t.title}`, kept ? 4500 : 3200);
}));
// miniatury elewacji rysujemy dopiero po otwarciu okna (zamknięte okno nie ma wymiarów, a rysunek skaluje się do nich)
let thumbsDone = false;
function openTemplates() {
  dlg.showModal();
  if (thumbsDone) return;
  thumbsDone = true;
  TEMPLATES.forEach(t => renderElevation($(`[data-thumb="${t.id}"]`), normalize(t.model), null, { showMoments: false, interactive: false }));
}
$('#btnTemplates').addEventListener('click', openTemplates);

// ---------- Zapis / eksport ----------
const safeName = () => (model.name || 'most').replace(/[^\p{L}\p{N}_-]+/gu, '_');
// Plik projektu: { quickmost: 2, model, variants } (stary format = sam model — też się wczyta)
$('#btnSave').addEventListener('click', () => download(`${safeName()}.quickmost.json`,
  JSON.stringify({ quickmost: 2, model, variants: variants.list }, null, 2)));
$('#fileIn').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data && data.quickmostBackup) {
      const r = PJ.restoreBackup(data);
      projects.show();
      toast(`Z kopii dodano: ${r.added}, już były: ${r.skipped}${r.failed ? `, nie udało się: ${r.failed}` : ''}.`, 5000);
      e.target.value = '';
      return;
    }
    const loaded = normalize(data && data.quickmost ? data.model : data);
    newProject(loaded, data && Array.isArray(data.variants) ? data.variants : [], false);
    toast(`Wczytano projekt${data && data.variants && data.variants.length ? ` i ${data.variants.length} wariant(y)` : ''}.`);
  } catch (err) { toast('To nie jest plik projektu QuickMost.'); }
  e.target.value = '';
});
$('#btnShare').addEventListener('click', async () => {
  const url = location.origin + location.pathname + toHash(model);
  window.history.replaceState(null, '', toHash(model));
  try { await navigator.clipboard.writeText(url); toast('Link skopiowany. Cały projekt jest w linku — nic nie trafia na serwer.'); }
  catch (e) { toast('Link jest w pasku adresu — skopiuj go.'); }
});
$('#btnDxf').addEventListener('click', () => {
  download(`${safeName()}.dxf`, bridgeDXF(model), 'application/dxf');
  toast('Zapisano DXF: elewacja i przekrój, metry, skala 1:1 — otwórz w AutoCAD-zie.');
});
// Skrypt .scr dla nakładki AutoCAD-a „Kreator Mostów”: polecenia MOST_… z kartami katalogu najbliższymi modelowi
$('#btnKreator').addEventListener('click', () => {
  const r = kreatorScript(model);
  // Plik .lsp zamiast .scr: Chrome/Edge blokują pobieranie .scr (to też rozszerzenie wygaszacza ekranu), nawet w .zip.
  // Wczytany APPLOAD-em zapisuje skrypt .scr w folderze tymczasowym AutoCAD-a i sam go uruchamia (cadexport.lspText).
  download(`${safeName()}_kreator.lsp`, lspText(r), 'text/plain');
  const warns = r.notes.filter(n => n.level === 'warn');
  toast(`Zapisano plik .lsp (${r.notes.filter(n => n.level === 'ok').length} poleceń). W AutoCAD-zie: APPLOAD → najpierw kreator-mostow.lsp, potem ten plik — rysunek powstanie sam.`
    + (warns.length ? ` Uwaga: ${warns[0].text}` : ''), warns.length ? 9000 : 5000);
});
// Opis techniczny: RTF (Word otwiera go jak dokument; „Zapisz jako” .docx)
$('#btnOpis').addEventListener('click', () => {
  download(`${safeName()}_opis_techniczny.rtf`, opisRtf(model), 'application/rtf');
  toast('Zapisano opis techniczny — otwórz w Wordzie, uzupełnij i zapisz jako .docx.', 5000);
});
$('#btnDocsWord').addEventListener('click', () => {
  download(`${safeName()}_dokumenty.rtf`, checklistRtf(model), 'application/rtf');
  toast('Zapisano listę dokumentów i wniosków (Word).');
});
$('#btnPng').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = v3d.toPNG(); a.download = `${safeName()}_3d.png`; a.click();
});
// Film: nagrywamy płótno 3D w czasie jednego okrążenia (MediaRecorder = nagrywarka wbudowana w przeglądarkę, nic nie jest wysyłane)
function recordFilm(seconds = 12, size = [1920, 1080]) {
  const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  if (!type || !v3d.canvas.captureStream) { toast('Ta przeglądarka nie potrafi nagrać filmu. Spróbuj w Chrome, Edge albo Firefoksie.', 5000); return Promise.resolve(null); }
  if (!$('#view3d').clientWidth) { toast('Włącz widok 3D i spróbuj jeszcze raz.'); return Promise.resolve(null); }
  return new Promise(res => {
    v3d.setFixedSize(size);
    const rec = new MediaRecorder(v3d.canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 12e6 }), parts = [];
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    rec.onstop = () => { v3d.setMode('orbit'); v3d.setFixedSize(null); $('#btnFilm').disabled = false; res(new Blob(parts, { type: type.split(';')[0] })); };
    $('#btnFilm').disabled = true;
    v3d.setMode('fly', 60 / seconds); rec.start(500);
    toast(`Nagrywam oblot: ${seconds} sekund. Nie zmieniaj karty przeglądarki.`, seconds * 1000);
    setTimeout(() => rec.stop(), seconds * 1000);
  });
}
$('#btnFilm').addEventListener('click', async () => {
  const b = await recordFilm();
  if (!b) return;
  if (!b.size) return toast('Nagranie wyszło puste: ten komputer nie nadąża z obrazem 3D. Zamknij inne karty i spróbuj jeszcze raz.', 6000);
  const a = document.createElement('a'), url = URL.createObjectURL(b);
  a.href = url; a.download = `${safeName()}_oblot.${b.type.includes('mp4') ? 'mp4' : 'webm'}`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Film zapisany w pobranych plikach.');
});
// Raport: budujemy ukryty blok i otwieramy okno drukowania (tam: "Zapisz jako PDF")
// Obraz 3D robimy tylko, gdy widok 3D jest widoczny; inaczej (np. tryb "Rysunek" albo trwa drukowanie)
// bierzemy ostatni dobry obraz dla tego samego projektu.
let last3d = { key: '', png: null };
function prepareReport() {
  const key = JSON.stringify(model);
  const box = $('#view3d');
  if (box.clientWidth > 50 && box.clientHeight > 50) last3d = { key, png: v3d.toDayPNG() };
  buildReport($('#report'), model, last3d.key === key ? last3d.png : null);
}
$('#btnReport').addEventListener('click', () => { prepareReport(); window.print(); });
// Arkusz koncepcji A3: osobny blok #sheet; klasa print-sheet mówi CSS-owi, co drukować (zdejmujemy ją po wydruku)
function prepareSheet() {
  const key = JSON.stringify(model);
  const box = $('#view3d');
  if (box.clientWidth > 50 && box.clientHeight > 50) last3d = { key, png: v3d.toDayPNG() };
  return buildSheet($('#sheet'), model, last3d.key === key ? last3d.png : null);
}
$('#btnSheet').addEventListener('click', () => {
  prepareSheet();
  document.body.classList.add('print-sheet');
  toast('W oknie drukowania wybierz „Zapisz jako PDF” — strona A3 pozioma ustawi się sama.');
  window.print();
});
window.addEventListener('afterprint', () => document.body.classList.remove('print-sheet'));
window.__qm_sheet = prepareSheet; // do testów
window.addEventListener('beforeprint', prepareReport); // także Ctrl+P
window.__qm_report = prepareReport; // do testów

$('#btnCsv').addEventListener('click', () => {
  const k = C.costs(model);
  const num = v => C.round(v, 2).toString().replace('.', ',');
  const lines = [['Pozycja', 'Ilość', 'J.m.', 'Cena jedn. [zł]', 'Wartość [zł]']];
  k.rows.forEach(r => lines.push([r.label, num(r.qty), r.unit, num(r.price), num(r.value)]));
  lines.push(['Rezerwa 15%', '', '', '', num(k.reserve)]);
  lines.push(['Razem netto', '', '', '', num(k.total)]);
  // wycena projektu (dokumentacji) — te same liczby co karta w wynikach (js/fee.js)
  const fe = FE.designFee(model, wrbOf(k), C.geometry(model));
  lines.push([], [`Wycena projektu wg ${FE.FEE_ACT}`, '', '', '', ''],
    [`${fe.catInfo.label}, W = ${num(fe.W)}% planowanego kosztu robót`, num(fe.wrb), 'zł', '', num(fe.bridge)]);
  if (fe.road) lines.push([`${fe.road.label}, W = ${num(fe.road.W)}%`, num(fe.road.wrb), 'zł', '', num(fe.road.value)]);
  fe.phases.forEach(p => lines.push([`  w tym: ${p.label} (${num(p.pct)}%)`, '', '', '', num(p.value)]));
  fe.extras.filter(e => e.value > 0).forEach(e => lines.push([e.label, '', '', '', num(e.value)]));
  lines.push(['Projekt razem netto', '', '', '', num(fe.net)], ['Projekt razem brutto (VAT 23%)', '', '', '', num(fe.gross)]);
  // zestawienie wyposażenia (js/equipment.js): element, ilość, uwagi — w kolumnach Pozycja / Ilość / J.m.
  const eq = equipment(model);
  if (eq) lines.push([], ['Zestawienie wyposażenia', 'Ilość', 'Uwagi', '', ''], ...eq.map(r => [r[0], r[1], r[2], '', '']));
  // średnik + BOM, żeby polski Excel otworzył plik poprawnie
  const csv = '﻿' + lines.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download(`${safeName()}_kosztorys.csv`, csv, 'text/csv');
});

// Profil terenu w osi mostu (CSV): co 1 m teren, niweleta, spód konstrukcji i wysokość nad terenem —
// rzędne w m n.p.m., gdy teren pobrano z Geoportalu (NMT), inaczej względem terenu na lewym przyczółku
$('#btnProfile').addEventListener('click', () => {
  const g = C.geometry(model);
  const h0 = model.site ? model.site.h0 || 0 : 0, abs = !!model.site;
  const xs = Array.isArray(model.terrain) && model.terrain.length ? model.terrain.map(p => p[0]) : [-10, g.L + 10];
  const x0 = Math.floor(Math.min(...xs, 0)), x1 = Math.ceil(Math.max(...xs, g.L));
  const num = v => C.round(v, 2).toString().replace('.', ',');
  const u = abs ? 'm n.p.m.' : 'm wzgl. terenu przy lewym przyczółku';
  const lines = [[`Profil w osi: ${model.name}`], [abs ? `Teren: NMT (GUGiK), pobrany ${model.site.date || ''}; poziom 0 = ${num(h0)} m n.p.m.` : 'Teren z projektu (bez danych z Geoportalu) — rzędne względne'], [],
    ['Odległość od lewego przyczółka [m]', `Teren [${u}]`, `Niweleta [${u}]`, `Spód konstrukcji [${u}]`, 'Spód nad terenem [m]']];
  for (let x = x0; x <= x1 + 1e-9; x += 1) {
    const on = x >= 0 && x <= g.L, t = g.groundAt(x);
    lines.push([num(x), num(h0 + t), on ? num(h0 + g.levelAt(x)) : '', on ? num(h0 + g.bottomAt(x)) : '', on ? num(g.undersideAt(x)) : '']);
  }
  const csv = '﻿' + lines.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download(`${safeName()}_profil.csv`, csv, 'text/csv');
  toast(abs ? 'Profil terenu i niwelety w osi mostu zapisany (co 1 m, rzędne m n.p.m.).' : 'Profil zapisany — bez danych z Geoportalu rzędne są względne. Teren pobierzesz w oknie „Lokalizacja”.');
});

// „tylko uwagi”: ukrywa kontrole „w porządku”; wybór pamiętany w przeglądarce
const ONLY = 'quickmost.onlyIssues';
const setOnly = on => { $('#checks').classList.toggle('hide-ok', on); $('#onlyIssues').checked = on; };
try { setOnly(localStorage.getItem(ONLY) === '1'); } catch (e) { /* */ }
$('#onlyIssues').addEventListener('change', e => { setOnly(e.target.checked); try { localStorage.setItem(ONLY, e.target.checked ? '1' : '0'); } catch (er) { /* */ } });

function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}

// Start: lokalizacja (Geoportal), warianty, podpowiedzi
const site = setupSite({ getModel: () => model, setModel: m => { prevTotal = null; setModel(m); }, toast, onApplied: m => v3d.resetCamera(m) });
// pierwszy odczyt przetargu zaczyna nowy projekt, poprawki w tym samym przetargu zmieniają bieżący
const tender = setupTender({ getModel: () => model, setModel: m => { if (!model.tender) return newProject(m, [], false); prevTotal = null; setModel(m); v3d.resetCamera(model); }, toast, openSiteAt: site.openAt, openSiteAtPoint: site.openAtPoint });
const variants = setupVariants({ getModel: () => model, setModel: m => { prevTotal = null; setModel(m); v3d.resetCamera(model); }, toast, onChange: () => { if (!switching) persist(); } });
switching = false;
const projects = PJ.setupProjects({ getId: () => projId, sync: () => persist({ touch: false }), open: openProject, create: m => { fresh = false; newProject(clone(m)); }, toast });
setupOptimizer({
  getModel: () => model, toast,
  setModel: m => { setModel(m); v3d.resetCamera(model); },   // bez zerowania prevTotal: karta kosztu pokaże oszczędność
  addVariant: (name, m) => {
    if (variants.list.length >= 8) { toast('Maksymalnie 8 wariantów — usuń któryś w oknie Warianty.'); return false; }
    variants.list = [...variants.list, { id: 'v' + Date.now().toString(36), name: name.slice(0, 60), model: m, saved: new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }) }];
    toast(`Dodano do wariantów: ${name}`);
    return true;
  },
});
setupDocs({ getModel: () => model, setModel, toast, safeName, openTender: tender.openFiles,
  openProject: f => { const dt = new DataTransfer(); dt.items.add(f); $('#fileIn').files = dt.files; $('#fileIn').dispatchEvent(new Event('change')); } });
setupHelp();
if (location.hash.startsWith('#p=')) toast('Otworzono projekt z linku.');
if (location.hash === '#szablony') openTemplates();
if (fromLink) {
  // ten sam projekt otwarty drugi raz z linku nie robi kopii na liście
  const same = PJ.listProjects().find(r => PJ.sameModel(r.model, model));
  if (same) openProject(same); else newProject(model);
} else { persist({ touch: false }); render(); }
window.__qm = { get model() { return model; }, setModel, v3d, ride, setRide, recordFilm, ortho: orthoState, showField, reveal }; // do testów automatycznych
