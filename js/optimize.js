// optimize.js — „Znajdź tańszy układ”: przegląda typy konstrukcji i podziały na przęsła
// przy tej samej długości mostu, liczy koszt i kontrole każdego wariantu i podaje najtańsze bez błędów.
// To przegląd koncepcyjny: te same uproszczone obliczenia co w edytorze, tylko dla wielu wariantów naraz.
import * as C from './calc.js';
import { clone } from './model.js';

const ROAD_TYPES = ['plytowy', 'ramowy', 'zelbet', 'sprezony', 'skrzynkowy', 'zespolony'];
const MIN_SPAN = 6;        // krótszych przęseł nie proponujemy (zbyt wiele podpór)
const MAX_SPANS = 8;
const EDGE = 1.0;          // odsunięcie podpory od krawędzi przeszkody [m]

// Podział długości L na przęsła; zaokrąglenie do 0,5 m (wymiary „okrągłe” jak w projekcie),
// a reszta do pełnej długości trafia do środkowego przęsła
// (przęsło nad przeszkodą: main = jego indeks; boczne zaokrąglamy w dół, żeby podpory nie weszły na przeszkodę)
function fix(spans, L, main = -1) {
  const r = spans.map((s, j) => (main >= 0 && j !== main ? Math.floor(s * 2) / 2 : Math.round(s * 2) / 2));
  const diff = L - r.reduce((a, b) => a + b, 0);
  const i = main >= 0 ? main : Math.floor((r.length - 1) / 2);
  r[i] = Math.round((r[i] + diff) * 100) / 100;
  return r;
}

// Kandydaci na podział przęseł (listy długości), bez powtórzeń
export function spanLayouts(m, L) {
  const out = new Map();
  const add = (s, main = -1) => {
    if (!s.length || s.some(x => !(x >= MIN_SPAN - 1e-9))) return;
    const f = fix(s, L, main);
    out.set(f.join('|'), f);
  };
  for (let n = 1; n <= MAX_SPANS; n++) {
    add(Array(n).fill(L / n));                                     // równe przęsła
    if (n >= 3) {                                                  // skrajne krótsze (0,8 × środkowe) — typowe dla belek ciągłych
      const inner = L / (2 * 0.8 + (n - 2));
      add([0.8 * inner, ...Array(n - 2).fill(inner), 0.8 * inner]);
    }
  }
  // przęsło główne nad przeszkodą: podpory tuż poza jezdnią / korytem, reszta podzielona po równo
  const ob = m.obstacle || {};
  if (ob.type && ob.type !== 'brak' && ob.width > 0) {
    const a = ob.center - ob.width / 2 - EDGE, b = L - (ob.center + ob.width / 2 + EDGE);
    for (let kl = 0; kl <= 3; kl++) {
      for (let kr = 0; kr <= 3; kr++) {
        if ((kl > 0 && a < MIN_SPAN * kl) || (kr > 0 && b < MIN_SPAN * kr)) continue;
        const main = L - (kl ? a : 0) - (kr ? b : 0);
        add([...Array(kl).fill(a / (kl || 1)), main, ...Array(kr).fill(b / (kr || 1))], kl);
      }
    }
  }
  return [...out.values()];
}

// Ocena jednego wariantu: koszt, liczba błędów i uwag, wykorzystanie nośności
export function evaluate(m) {
  const k = C.costs(m);
  const ch = C.checks(m);
  const env = C.envelope(m);
  return {
    total: k.total, perM2: k.perM2,
    errs: ch.filter(c => c.level === 'err').length,
    warns: ch.filter(c => c.level === 'warn').length,
    warnTexts: ch.filter(c => c.level === 'warn').map(c => c.text),
    bend: env.girder && env.girder.cap ? env.girder.cap.bend : NaN,
    h: k.g.h, n: k.g.n, slab: k.g.isSlab,
  };
}

// Lista modeli do sprawdzenia (typ × podział przęseł). Wysokość i liczba dźwigarów — automatycznie.
export function candidates(m, { sameType = false } = {}) {
  if (m.type === 'przepust') return [];
  const L = m.spans.reduce((a, b) => a + Number(b), 0);
  const types = m.type === 'kladka' ? ['kladka'] : sameType ? [m.type] : ROAD_TYPES;
  const out = [];
  const layouts = spanLayouts(m, L);
  for (const type of types) {
    for (const spans of layouts) {
      if (Math.max(...spans) > C.TYPES[type].maxSpan) continue;
      const c = clone(m);
      c.type = type; c.spans = spans; c.girderH = 0; c.girderCount = 0;
      out.push(c);
    }
  }
  return out;
}

// Z ocenionych wariantów wybiera najtańsze bez błędów: najlepszy z każdej pary (typ, liczba przęseł),
// żeby lista pokazywała różne rozwiązania, a nie pięć odmian tego samego.
export function pick(m, all, limit = 6) {
  const same = r => r.type === m.type && r.spans.join('|') === m.spans.map(Number).join('|') && !(m.girderH > 0) && !(m.girderCount > 0);
  const ok = all.filter(r => r.errs === 0 && !same(r)).sort((a, b) => a.total - b.total || a.warns - b.warns);
  const seen = new Set(), res = [];
  for (const r of ok) {
    const key = r.type + ':' + r.spans.length;
    if (seen.has(key)) continue;
    seen.add(key); res.push(r);
    if (res.length >= limit) break;
  }
  return res;
}

function run(c) {
  try {
    const r = evaluate(c);
    return Number.isFinite(r.total) ? { model: c, type: c.type, spans: c.spans, ...r } : null;
  } catch (e) { return null; }
}

// Wersja synchroniczna (testy, node)
export function optimize(m, { sameType = false, limit = 6 } = {}) {
  if (m.type === 'przepust') return { culvert: true, results: [], tried: 0 };
  const list = candidates(m, { sameType });
  const all = list.map(run).filter(Boolean);
  return { current: evaluate(m), results: pick(m, all, limit), tried: list.length, rejected: all.filter(r => r.errs > 0).length };
}

// Wersja dla przeglądarki: liczy porcjami i oddaje sterowanie stronie, żeby nie zamrozić okna;
// onProgress(zrobione, wszystkie). Przerwanie: signal.aborted = true.
export async function optimizeAsync(m, { sameType = false, limit = 6, onProgress = () => {}, signal = {} } = {}) {
  if (m.type === 'przepust') return { culvert: true, results: [], tried: 0 };
  const list = candidates(m, { sameType });
  const all = [];
  for (let i = 0; i < list.length; i++) {
    if (signal.aborted) return null;
    const r = run(list[i]);
    if (r) all.push(r);
    if (i % 4 === 3) { onProgress(i + 1, list.length); await new Promise(res => setTimeout(res, 0)); }
  }
  onProgress(list.length, list.length);
  return { current: evaluate(m), results: pick(m, all, limit), tried: list.length, rejected: all.filter(r => r.errs > 0).length };
}

// ---------- Okno „Tańszy układ mostu” (edytor) ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const zl = v => Math.round(v).toLocaleString('pl-PL') + ' zł';
const num = v => String(Math.round(v * 100) / 100).replace('.', ',');
const SHORT = { plytowy: 'Płytowy żelbetowy', ramowy: 'Rama zintegrowana', skrzynkowy: 'Skrzynkowy sprężony', zelbet: 'Płytowo-belkowy żelbetowy', sprezony: 'Belki strunobetonowe', zespolony: 'Stalowo-betonowy zespolony', kladka: 'Kładka stalowa' };
const short = t => SHORT[t] || t;
const spansTxt = s => s.map(num).join(' + ');
const pctTxt = v => (Number.isFinite(v) ? Math.round(v * 100) + '%' : '—');

export function setupOptimizer({ getModel, setModel, addVariant, toast }) {
  const $ = s => document.querySelector(s);
  const dlg = $('#optDialog');
  let job = null, last = null;

  function row(r, cur, i) {
    const d = r.total - cur.total, pct = Math.abs(d / cur.total) * 100;
    const sign = d < 0 ? '−' : '+';
    const w = r.warns ? `<span class="w" title="${esc(r.warnTexts.join('\n\n'))}">${r.warns}</span>` : '0';
    const h = r.slab ? `płyta h ${num(r.h)} m` : `${r.n} × h ${num(r.h)} m`;
    return `<tr><td>${esc(short(r.type))}<div class="hint">${h}</div></td><td class="sp">${spansTxt(r.spans)}</td><td>${zl(r.total)}</td>
      <td class="${d < 0 ? 'cheap' : 'dear'}">${sign}${zl(Math.abs(d))} (${sign}${pct.toFixed(0)}%)</td><td>${pctTxt(r.bend)}</td><td>${w}</td>
      <td class="acts"><button class="btn small primary" data-opt-load="${i}">Wczytaj</button> <button class="btn small" data-opt-var="${i}" title="Dodaj do porównania w oknie Warianty">+ wariant</button></td></tr>`;
  }

  function show(res) {
    last = res;
    const cur = res.current, m = getModel();
    const head = '<thead><tr><th>Typ</th><th>Przęsła [m]</th><th>Koszt netto</th><th>Różnica</th><th>Zginanie</th><th>Uwagi</th><th></th></tr></thead>';
    const curRow = `<tr class="cur"><td>${esc(short(m.type))}<div class="hint">obecny projekt</div></td><td class="sp">${spansTxt(m.spans.map(Number))}</td>
      <td>${zl(cur.total)}</td><td>—</td><td>${pctTxt(cur.bend)}</td><td>${cur.errs ? `<span class="bad">${cur.errs} bł.</span> · ` : ''}${cur.warns}</td><td></td></tr>`;
    $('#optTable').innerHTML = head + '<tbody>' + curRow + res.results.map((r, i) => row(r, cur, i)).join('') + '</tbody>';
    const better = res.results.filter(r => r.total < cur.total).length;
    $('#optStatus').textContent = `Sprawdzono ${res.tried} wariantów, ${res.rejected} odrzucono z powodu błędów. `
      + (!res.results.length ? 'Żaden inny wariant nie przeszedł kontroli bez błędów.'
        : cur.errs ? `Obecny układ ma błędy (${cur.errs}) — każdy z poniższych je usuwa.`
        : better ?`Tańszych od obecnego: ${better}.` : 'Obecny układ jest najtańszy z poprawnych.');
    dlg.querySelectorAll('[data-opt-load]').forEach(b => b.addEventListener('click', () => {
      const r = last.results[+b.dataset.optLoad];
      setModel(clone(r.model)); dlg.close();
      toast(`Wczytano: ${short(r.type)}, ${spansTxt(r.spans)} m. Cofnij: Ctrl+Z.`, 4500);
    }));
    dlg.querySelectorAll('[data-opt-var]').forEach(b => b.addEventListener('click', () => {
      const r = last.results[+b.dataset.optVar];
      if (addVariant(`${short(r.type)}, ${spansTxt(r.spans)} m`, clone(r.model))) { b.disabled = true; b.textContent = 'dodano'; }
    }));
  }

  async function start() {
    if (job) job.aborted = true;
    const sig = { aborted: false };
    job = sig;
    const m = clone(getModel());
    const L = m.spans.reduce((a, b) => a + Number(b), 0);
    $('#optIntro').textContent = `Ta sama długość mostu (${num(L)} m), szerokość, niweleta i przeszkoda. `
      + 'Zmieniam typ konstrukcji i podział na przęsła, liczę koszt i kontrole każdego wariantu i pokazuję najtańsze bez błędów.';
    $('#optTable').innerHTML = '';
    $('#optProg').hidden = false; $('#optProg').value = 0;
    $('#optStatus').textContent = 'Liczę…';
    $('#optRun').disabled = true;
    const res = await optimizeAsync(m, { sameType: $('#optSame').checked, signal: sig, onProgress: (a, b) => { $('#optProg').value = a / b; } });
    if (sig.aborted || !res) return;
    job = null;
    $('#optProg').hidden = true; $('#optRun').disabled = false;
    show(res);
  }

  $('#btnOpt').addEventListener('click', () => { dlg.showModal(); start(); });
  const fromVar = $('#varToOpt');   // skrót z pustego okna „Warianty”
  if (fromVar) fromVar.addEventListener('click', () => { $('#varDialog').close(); dlg.showModal(); start(); });
  $('#optRun').addEventListener('click', start);
  $('#optSame').addEventListener('change', start);
  dlg.addEventListener('close', () => { if (job) job.aborted = true; job = null; $('#optRun').disabled = false; $('#optProg').hidden = true; });
}
