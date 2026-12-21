// app.js — klej edytora: stan projektu, formularz, historia (cofnij), przeliczanie i rysowanie.
import * as C from './calc.js';
import { TEMPLATES, clone, normalize, saveLocal, loadLocal, toHash, fromHash, download, saveHistory, loadHistory } from './model.js';
import { buildReport } from './report.js';
import { setupSite } from './site.js';
import { setupVariants } from './variants.js';
import { setupHelp, q as helpQ } from './help.js';
import { costChartHTML } from './chart.js';
import { bridgeDXF } from './dxf.js';
import { renderPlan } from './plan.js';
import { feeHTML, wireFee } from './feeui.js';
import { setupTender } from './tenderui.js';
import { setupElevation, renderElevation } from './elevation.js';
import { renderSection } from './section.js';
import { createView3D, orthoState, getTerrainStyle } from './view3d.js';
import { CULVERTS, CULVERT_KINDS, culvertShape, culvertStatics } from './culvert.js';
import { INLETS, ROAD_CLASSES } from './hydro.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fmt = (v, d = 2) => C.round(v, d).toLocaleString('pl-PL');

// ---------- Stan ----------
const fromLink = fromHash(location.hash);
const savedHist = fromLink ? null : loadHistory();
let model = fromLink || (savedHist && clone(savedHist.hist[savedHist.idx])) || loadLocal() || clone(C.defaultModel());
const hist = savedHist ? savedHist.hist : [clone(model)];
let hIdx = savedHist ? savedHist.idx : 0;
if (fromLink) { saveLocal(model); saveHistory(hist, hIdx); }
let prevTotal = null;

// Pole w modelu po ścieżce "obstacle.center"
const getPath = (o, p) => p.split('.').reduce((a, k) => a[k], o);
const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

function setModel(m, { commit = true, live = false } = {}) {
  model = normalize(m);
  if (commit) {
    hist.splice(hIdx + 1);
    hist.push(clone(model));
    if (hist.length > 100) hist.shift();
    hIdx = hist.length - 1;
    saveLocal(model);
    saveHistory(hist, hIdx);
  }
  render(live);
}

// ---------- Formularz ----------
const typeSel = $('[data-key="type"]');
Object.entries(C.TYPES).forEach(([k, t]) => typeSel.add(new Option(t.label, k)));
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

// Dozwolone zakresy pól: [min, max, opis]. 0 w polach "auto" znaczy "dobierz automatycznie".
const LIMITS = {
  deckLevel: [1, 60, 'Niweleta'], girderH: [0.3, 6, 'Wysokość dźwigarów'], girderCount: [2, 30, 'Liczba dźwigarów'],
  slabThk: [0.15, 0.5, 'Grubość płyty'], lanes: [0, 6, 'Liczba pasów'], laneWidth: [2.5, 5, 'Szerokość pasa'],
  shoulder: [0, 3, 'Opaska'], sidewalkL: [0, 6, 'Chodnik lewy'], sidewalkR: [0, 6, 'Chodnik prawy'],
  'obstacle.center': [-500, 2000, 'Środek przeszkody'], 'obstacle.width': [1, 500, 'Szerokość przeszkody'],
  'obstacle.clearance': [0, 20, 'Wymagany prześwit'], grade: [-8, 8, 'Spadek podłużny'], settlement: [0, 100, 'Osiadanie podpory'], skew: [0, 45, 'Kąt skosu'], 'water.manual': [-100, 3000, 'Rzędna wody'],
  'hydro.Q': [0, 500, 'Przepływ Q1%'], 'hydro.H2': [0, 20, 'Woda za przepustem'], 'hydro.H1max': [0, 20, 'Dopuszczalna woda przed przepustem'],
  'hydro.slope': [0, 20, 'Spadek dna przepustu'], 'found.pileL': [6, 40, 'Długość pali'],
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
  // poziom wody: tylko dla rzeki z terenem z Geoportalu; scenariusze bez danych z mapy — wyszarzone
  document.body.classList.toggle('has-water', !!g.water);
  document.body.classList.toggle('water-manual', !!g.water && model.water.mode === 'manual');
  const lv = model.site && model.site.flood && model.site.flood.levels;
  [...waterSel.options].forEach(o => { if (o.value.startsWith('q')) o.disabled = !(lv && lv[o.value]); });
  $('#waterAbs').textContent = g.water ? `(${fmt(g.water.abs)} m n.p.m.)` : '';
  // Lokalizacja z Geoportalu (jeśli wskazana)
  const s = model.site;
  $('#siteBadge').innerHTML = s
    ? `📍 Teren z Geoportalu (NMT), poziom 0 = ${fmt(s.h0, 2)} m n.p.m.${s.parcels.length ? `, ${s.parcels.length} dział${s.parcels.length === 1 ? 'ka' : s.parcels.length < 5 ? 'ki' : 'ek'}` : ''} ${helpQ('site')}`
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
}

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

// ---------- Widoki ----------
const elev = $('#elev'), sect = $('#sect');
const v3d = createView3D($('#view3d'));
setupElevation(elev, () => model, (m, o) => setModel(m, { commit: !!o.commit, live: !!o.live }));
$('#showMoments').addEventListener('change', () => render());
$('#btnCam').addEventListener('click', () => v3d.resetCamera(model));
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
  if (b.dataset.mtab === '3d') requestAnimationFrame(() => v3d.resetCamera(model));
}));
// Zakładki w panelu wyników (Kontrole / Koszt / Projekt / Statyka); koszt i wskaźniki są zawsze nad nimi
function showResultsTab(name) {
  $$('[data-rtab]').forEach(b => { const on = b.dataset.rtab === name; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  $$('[data-rpane]').forEach(p => p.classList.toggle('active', p.dataset.rpane === name));
}
$$('[data-rtab]').forEach(b => b.addEventListener('click', () => showResultsTab(b.dataset.rtab)));

// Sekcje lewego panelu: zapamiętujemy, które użytkownik zwinął (w tej przeglądarce)
const closedSecs = new Set(JSON.parse(localStorage.getItem('qm-closed-secs') || '[]'));
$$('details.sec').forEach(d => {
  if (closedSecs.has(d.dataset.sec)) d.open = false;
  d.addEventListener('toggle', () => {
    d.open ? closedSecs.delete(d.dataset.sec) : closedSecs.add(d.dataset.sec);
    localStorage.setItem('qm-closed-secs', JSON.stringify([...closedSecs]));
  });
});
// „?” w nagłówku sekcji pokazuje wyjaśnienie, ale nie zwija sekcji
$$('details.sec > summary .help').forEach(h => h.addEventListener('click', e => e.preventDefault()));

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
  $('#checks').innerHTML = ch.map(c => `<li class="${c.level}">${c.text}</li>`).join('');
  // licznik na zakładce „Kontrole”: błędy na czerwono, same ostrzeżenia na żółto, nic = pusty
  const nErr = ch.filter(c => c.level === 'err').length, nWarn = ch.filter(c => c.level === 'warn').length;
  const badge = $('#checkBadge');
  badge.textContent = nErr + nWarn || '';
  badge.className = 'badge' + (nErr ? ' err' : nWarn ? ' warn' : '');
  badge.title = nErr + nWarn ? `${nErr} błędów, ${nWarn} ostrzeżeń` : '';

  if (cv) renderCulvertStatics(); else renderBridgeStatics(env, g);
  $('#costChart').innerHTML = costChartHTML(C.costBreakdown(model));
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
    <p class="hint">${L.phased ? `Fazy budowy: belki i płyta (g₁ = ${fmt(L.g1, 1)} kN/m) jako przęsła swobodne, wyposażenie (g₂ = ${fmt(L.g2, 1)} kN/m) i ruch na belce ciągłej. ` : ''}${L.qNote}. Belka ciągła liczona MES, obciążenia ruchome ustawiane w najgorszych miejscach, kombinacja 1,35·g + 1,35·q. ${g.isSlab ? 'Płyta liczona pasmem 1 m; tandem rozłożony na szerokość pasa umownego (~3 m). ' : 'Rozdział na dźwigary metodą Courbona (sztywny pomost). '}${model.spans.length > 1 ? 'Osiadanie (γ = 1,2, każda podpora osobno) i różnica temperatur góra–dół (PN-EN 1991-1-5, γ·ψ₀ = 0,9) dodane do obwiedni. ' : ''}Nośność bardzo uproszczona; bez skurczu, pełzania i zmęczenia.</p>`;
}
// „Moje ceny”: zestaw własnych cen zapamiętany w przeglądarce, do wstawiania w kolejnych projektach
const MYP = 'quickmost.myprices';
const myPrices = () => { try { return JSON.parse(localStorage.getItem(MYP) || 'null'); } catch (e) { return null; } };
$('#saveMyPrices').addEventListener('click', () => {
  const n = Object.keys(model.prices).length;
  if (!n) return toast('Najpierw wpisz własną cenę w polu „zł/j.m.” (zmienione pola są pomarańczowe).');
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
function undo() { if (hIdx > 0) { hIdx--; model = clone(hist[hIdx]); saveLocal(model); saveHistory(hist, hIdx); render(); } }
function redo() { if (hIdx < hist.length - 1) { hIdx++; model = clone(hist[hIdx]); saveLocal(model); saveHistory(hist, hIdx); render(); } }
$('#btnUndo').addEventListener('click', undo);
$('#btnRedo').addEventListener('click', redo);
document.addEventListener('keydown', e => {
  if (e.target.matches('input, select, textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
});

// ---------- Szablony ----------
const dlg = $('#tplDialog');
$('#tplList').innerHTML = TEMPLATES.map(t => `<button class="tpl" data-tpl="${t.id}"><b>${t.title}</b><span>${t.desc}</span><em>${C.fmtPLN(C.costs(normalize(t.model)).total)}</em></button>`).join('');
$$('[data-tpl]').forEach(b => b.addEventListener('click', () => {
  const t = TEMPLATES.find(x => x.id === b.dataset.tpl);
  prevTotal = null; // nowy projekt — nie pokazuj "różnicy" względem poprzedniego
  setModel(clone(t.model));
  v3d.resetCamera(model);
  dlg.close();
  toast(`Wczytano szablon: ${t.title}`);
}));
$('#btnTemplates').addEventListener('click', () => dlg.showModal());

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
    const loaded = normalize(data && data.quickmost ? data.model : data);
    if (data && Array.isArray(data.variants)) variants.list = data.variants;
    prevTotal = null; setModel(loaded); v3d.resetCamera(model);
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
$('#btnPng').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = v3d.toPNG(); a.download = `${safeName()}_3d.png`; a.click();
});
// Raport: budujemy ukryty blok i otwieramy okno drukowania (tam: "Zapisz jako PDF")
// Obraz 3D robimy tylko, gdy widok 3D jest widoczny; inaczej (np. tryb "Rysunek" albo trwa drukowanie)
// bierzemy ostatni dobry obraz dla tego samego projektu.
let last3d = { key: '', png: null };
function prepareReport() {
  const key = JSON.stringify(model);
  const box = $('#view3d');
  if (box.clientWidth > 50 && box.clientHeight > 50) last3d = { key, png: v3d.toPNG() };
  buildReport($('#report'), model, last3d.key === key ? last3d.png : null);
}
$('#btnReport').addEventListener('click', () => { prepareReport(); window.print(); });
window.addEventListener('beforeprint', prepareReport); // także Ctrl+P
window.__qm_report = prepareReport; // do testów

$('#btnCsv').addEventListener('click', () => {
  const k = C.costs(model);
  const num = v => C.round(v, 2).toString().replace('.', ',');
  const lines = [['Pozycja', 'Ilość', 'J.m.', 'Cena jedn. [zł]', 'Wartość [zł]']];
  k.rows.forEach(r => lines.push([r.label, num(r.qty), r.unit, num(r.price), num(r.value)]));
  lines.push(['Rezerwa 15%', '', '', '', num(k.reserve)]);
  lines.push(['Razem netto', '', '', '', num(k.total)]);
  // średnik + BOM, żeby polski Excel otworzył plik poprawnie
  const csv = '﻿' + lines.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  download(`${safeName()}_kosztorys.csv`, csv, 'text/csv');
});

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

// Start: lokalizacja (Geoportal), warianty, podpowiedzi
const site = setupSite({ getModel: () => model, setModel: m => { prevTotal = null; setModel(m); }, toast, onApplied: m => v3d.resetCamera(m) });
setupTender({ getModel: () => model, setModel: m => { prevTotal = null; setModel(m); v3d.resetCamera(model); }, toast, openSiteAt: site.openAt, openSiteAtPoint: site.openAtPoint });
const variants = setupVariants({ getModel: () => model, setModel: m => { prevTotal = null; setModel(m); v3d.resetCamera(model); }, toast });
setupHelp();
if (location.hash.startsWith('#p=')) toast('Otworzono projekt z linku.');
if (location.hash === '#szablony') dlg.showModal();
render();
window.__qm = { get model() { return model; }, setModel, ortho: orthoState }; // do testów automatycznych
