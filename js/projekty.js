// projekty.js — „Moje projekty”: wiele mostów w pamięci przeglądarki, każdy pod własnym kluczem quickmost.p.<id>.
// Rekord: { id, updated, fresh, model, variants }. fresh = nietknięty szablon — następny szablon może go zastąpić.
import * as C from './calc.js';
import { normalize, download } from './model.js';
import { docSummary } from './dokumenty.js';
import { renderElevation } from './elevation.js';

const PRE = 'quickmost.p.', CUR = 'quickmost.current';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function readProject(id) {
  try {
    const r = JSON.parse(localStorage.getItem(PRE + id));
    return r && r.model ? { id, updated: Number(r.updated) || 0, fresh: r.fresh === true, model: normalize(r.model), variants: Array.isArray(r.variants) ? r.variants : [] } : null;
  } catch (e) { return null; }
}
export function listProjects() {
  const ids = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PRE)) ids.push(k.slice(PRE.length)); } } catch (e) { /* tryb prywatny */ }
  return ids.map(readProject).filter(Boolean).sort((a, b) => b.updated - a.updated);
}
// false = brak miejsca. Historia „cofnij” jest duża i mniej ważna od projektu, więc w razie czego ustępuje miejsca.
export function writeProject(r) {
  const put = () => localStorage.setItem(PRE + r.id, JSON.stringify(r));
  try { put(); return true; } catch (e) { /* pełna pamięć */ }
  try { localStorage.removeItem('quickmost.history'); put(); return true; } catch (e) { return false; }
}
export const removeProject = id => { try { localStorage.removeItem(PRE + id); } catch (e) { /* */ } };
export const currentId = () => { try { return localStorage.getItem(CUR); } catch (e) { return null; } };
export const setCurrentId = id => { try { localStorage.setItem(CUR, id); } catch (e) { /* */ } };
export const sameModel = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

// Kopia zapasowa wszystkich projektów i jej wczytanie (identyczne pomijamy)
export const backupJson = () => JSON.stringify({ quickmostBackup: 1, date: new Date().toISOString(), projects: listProjects().map(({ model, variants, updated }) => ({ model, variants, updated })) });
export function restoreBackup(data) {
  const have = listProjects(), out = { added: 0, skipped: 0, failed: 0 };
  (Array.isArray(data.projects) ? data.projects : []).slice(0, 200).forEach(p => {
    if (!p || !p.model) { out.failed++; return; }
    const model = normalize(p.model), variants = Array.isArray(p.variants) ? p.variants : [];
    if (have.some(h => sameModel(h.model, model) && h.variants.length === variants.length)) { out.skipped++; return; }
    const r = { id: newId(), updated: Number(p.updated) || Date.now(), fresh: false, model, variants };
    if (writeProject(r)) { have.push(r); out.added++; } else out.failed++;
  });
  return out;
}

const when = t => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return !t ? '' : days === 0 ? 'dziś' : days === 1 ? 'wczoraj' : new Date(t).toLocaleDateString('pl-PL');
};

export function setupProjects({ getId, sync, open, create, toast }) {
  const dlg = $('#projDialog');
  let removed = null;
  function render() {
    const all = listProjects(), cur = getId();
    $('#projCount').textContent = `${all.length} ${all.length === 1 ? 'projekt' : all.length % 10 > 1 && all.length % 10 < 5 && (all.length % 100 < 12 || all.length % 100 > 14) ? 'projekty' : 'projektów'} w tej przeglądarce`;
    $('#projUndo').innerHTML = removed ? `Usunięto „${esc(removed.model.name)}”. <button type="button" class="btn small" data-pj="undo">Przywróć</button>` : '';
    $('#projList').innerHTML = all.map(r => {
      const m = r.model, g = C.geometry(m), s = docSummary(m);
      return `<article class="pj${r.id === cur ? ' cur' : ''}">
        <button type="button" class="pj-open" data-pj="open" data-id="${r.id}" aria-label="Otwórz projekt ${esc(m.name)}"><svg class="tpl-thumb" data-pjt="${r.id}" aria-hidden="true"></svg>
          <b>${esc(m.name)}</b><span>${esc(C.TYPES[m.type].label)}${m.type === 'przepust' ? '' : `, ${C.round(g.L, 1).toLocaleString('pl-PL')} m`}</span>
          <em>${C.fmtPLN(C.costs(m).total)}</em><small>dokumenty ${s.done}/${s.n}${r.variants.length ? `, warianty ${r.variants.length}` : ''}</small></button>
        <footer><small>${r.id === cur ? 'otwarty teraz' : when(r.updated)}</small><button type="button" class="btn small ghost" data-pj="copy" data-id="${r.id}">Duplikuj</button><button type="button" class="btn small ghost" data-pj="del" data-id="${r.id}">Usuń</button></footer></article>`;
    }).join('');
    all.forEach(r => renderElevation($(`[data-pjt="${r.id}"]`), r.model, null, { showMoments: false, interactive: false }));
  }
  dlg.addEventListener('click', e => {
    const b = e.target.closest('[data-pj]');
    if (!b) return;
    const r = b.dataset.id && readProject(b.dataset.id), full = () => toast('Pamięć przeglądarki jest pełna. Zapisz kopię i usuń niepotrzebne projekty.', 6000);
    switch (b.dataset.pj) {
      case 'open': if (r) { open(r); dlg.close(); toast(`Otwarto: ${r.model.name}`); } break;
      case 'copy': if (r) { const c = { ...r, id: newId(), updated: Date.now(), fresh: false, model: { ...r.model, name: `${r.model.name} (kopia)`.slice(0, 80) } }; writeProject(c) ? render() : full(); } break;
      case 'del': if (r) {
        removed = r; removeProject(r.id);
        if (r.id === getId()) { const next = listProjects()[0]; next ? open(next) : create(C.defaultModel()); }
        render();
      } break;
      case 'undo': if (removed) { if (writeProject(removed)) { removed = null; render(); } else full(); } break;
      case 'backup': download(`QuickMost_kopia_${new Date().toLocaleDateString('sv-SE')}.json`, backupJson()); toast('Zapisano kopię wszystkich projektów. Wczytasz ją w menu „Pliki i eksport”.', 5000); break;
      case 'new': dlg.close(); $('#btnTemplates').click(); break;
    }
  });
  const show = () => { sync(); removed = null; if (!dlg.open) dlg.showModal(); render(); };
  document.querySelectorAll('[data-open-projects]').forEach(b => b.addEventListener('click', show));
  return { show };
}
