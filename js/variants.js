// variants.js — warianty projektu: zapis pod nazwą i tabela porównawcza (koszt, statyka, kontrole).
import * as C from './calc.js';
import { clone, normalize } from './model.js';

const KEY = 'quickmost.variants';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 0) => C.round(v, d).toLocaleString('pl-PL');

export function loadVariants() {
  try { return (JSON.parse(localStorage.getItem(KEY) || '[]') || []).map(v => ({ ...v, model: normalize(v.model) })); } catch (e) { return []; }
}
export function saveVariants(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) { /* pełna pamięć */ } }

// Wskaźniki jednego wariantu do porównania
export function metrics(m) {
  const k = C.costs(m), env = C.envelope(m), ch = C.checks(m), G = env.girder;
  if (k.culvert) {
    // przepust: bez belek i ugięć; „zginanie” = wykorzystanie naziomu hn / hn max z karty katalogu
    const s = k.culvert;
    return {
      type: C.TYPES[m.type].label, spans: `${s.kind.card} ${s.it.label}`, L: s.Lp, B: s.Bz, h: s.it.G, n: 0, slab: true,
      total: k.total, perM2: k.perM2, beton: k.q.beton_m3 + k.q.przepust_prefabr_m3, stal: k.q.stal_zbr_kg / 1000,
      bend: Math.max(0, s.hn / s.it.hnMax), shear: 0, defl: Infinity, freq: NaN,
      errs: ch.filter(c => c.level === 'err').length, warns: ch.filter(c => c.level === 'warn').length, clearance: s.it.H,
    };
  }
  const worst = G.defl.reduce((a, d) => (d.ratio < a.ratio ? d : a), G.defl[0]);
  return {
    type: C.TYPES[m.type].label, spans: k.g.spans.map(s => fmt(s, 1)).join(' + '), L: k.g.L, B: k.g.B, h: k.g.h, n: k.g.n, slab: k.g.isSlab,
    total: k.total, perM2: k.perM2, beton: k.q.beton_m3, stal: (k.q.stal_zbr_kg + k.q.stal_konstr_kg + k.q.stal_spr_kg) / 1000,
    bend: G.cap.bend, shear: G.cap.shear, defl: worst && Number.isFinite(worst.ratio) ? worst.ratio : Infinity, freq: env.freq,
    errs: ch.filter(c => c.level === 'err').length, warns: ch.filter(c => c.level === 'warn').length, clearance: k.g.underside,
  };
}

// Wiersze tabeli: [etykieta, funkcja formatująca, który kierunek jest lepszy (min/max/null)]
const ROWS = [
  ['Typ', m => esc(m.type), null],
  ['Przęsła [m]', m => m.spans, null],
  ['Długość × szerokość', m => `${fmt(m.L, 1)} × ${fmt(m.B, 1)} m`, null],
  ['Dźwigary / płyta', m => (m.slab ? `płyta h ${fmt(m.h, 2)} m` : `${m.n} × h ${fmt(m.h, 2)} m`), null],
  ['Koszt netto', m => fmt(m.total) + ' zł', 'total', 'min'],
  ['Koszt na m²', m => fmt(m.perM2) + ' zł', 'perM2', 'min'],
  ['Beton', m => fmt(m.beton) + ' m³', 'beton', 'min'],
  ['Stal (wszystka)', m => fmt(m.stal, 1) + ' t', 'stal', 'min'],
  ['Wykorzystanie: zginanie', m => fmt(m.bend * 100) + '%', 'bend', 'min'],
  ['Wykorzystanie: ścinanie', m => fmt(m.shear * 100) + '%', 'shear', 'min'],
  ['Ugięcie od ruchu', m => (Number.isFinite(m.defl) ? 'L/' + fmt(m.defl) : '—'), 'defl', 'max'],
  ['Częstotliwość f₁', m => (Number.isFinite(m.freq) ? fmt(m.freq, 2) + ' Hz' : '—'), null],
  ['Prześwit', m => fmt(m.clearance, 2) + ' m', 'clearance', 'max'],
  ['Kontrole: błędy / uwagi', m => `<span class="${m.errs ? 'bad' : 'good'}">${m.errs}</span> / ${m.warns}`, 'errs', 'min'],
];

export function setupVariants({ getModel, setModel, toast, onChange = () => {} }) {
  const dlg = $('#varDialog');
  let list = loadVariants();

  function render() {
    const cols = [{ id: '_cur', name: 'Bieżący projekt', model: getModel(), current: true }, ...list];
    const ms = cols.map(c => metrics(c.model));
    const best = {};
    ROWS.forEach(([, , key, dir]) => {
      if (!key || !dir || cols.length < 2) return;
      const vals = ms.map(x => x[key]).filter(Number.isFinite);
      best[key] = dir === 'min' ? Math.min(...vals) : Math.max(...vals);
    });
    $('#varTable').innerHTML = `<thead><tr><th></th>${cols.map(c => `<th>${esc(c.name)}${c.saved ? `<div class="hint">${esc(c.saved)}</div>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${ROWS.map(([label, f, key]) => `<tr><td class="rl">${label}</td>${ms.map(x => `<td class="${key && best[key] === x[key] ? 'best' : ''}">${f(x)}</td>`).join('')}</tr>`).join('')}
      <tr><td></td>${cols.map(c => (c.current ? '<td></td>' : `<td class="acts"><button class="btn small" data-load="${c.id}">Wczytaj</button> <button class="btn small ghost" data-del="${c.id}">Usuń</button></td>`)).join('')}</tr></tbody>`;
    $('#varEmpty').style.display = list.length ? 'none' : 'block';
    dlg.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => {
      const v = list.find(x => x.id === b.dataset.load);
      setModel(clone(v.model)); dlg.close(); toast(`Wczytano wariant: ${v.name}`);
    }));
    dlg.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
      list = list.filter(x => x.id !== b.dataset.del); saveVariants(list); onChange(); render();
    }));
  }

  $('#btnVariants').addEventListener('click', () => { render(); dlg.showModal(); });
  $('#varSave').addEventListener('click', () => {
    const m = getModel();
    const name = ($('#varName').value || '').trim() || (m.type === 'przepust' ? `Wariant ${list.length + 1} (przepust ${C.costs(m).culvert.it.label})`
      : `Wariant ${list.length + 1} (${m.spans.length} przęsła, ${C.TYPES[m.type].label.split(' ')[0]})`);
    if (list.length >= 8) return toast('Maksymalnie 8 wariantów — usuń któryś.');
    list.push({ id: 'v' + Date.now().toString(36), name: name.slice(0, 60), model: clone(m), saved: new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }) });
    saveVariants(list); onChange(); $('#varName').value = ''; render();
    toast(`Zapisano wariant: ${name}`);
  });
  return { get list() { return list; }, set list(v) { list = v.map(x => ({ ...x, model: normalize(x.model) })); saveVariants(list); onChange(); } };
}
