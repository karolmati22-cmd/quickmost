// tenderui.js — okno „Przetarg”: wczytanie dokumentów z ogłoszenia, przegląd znalezisk, zastosowanie do projektu.
import { readFileText } from './docread.js';
import { parseTender, applyTender, parcelQueries } from './tender.js';
import { fitSpans } from './site.js';
import { parcelByName } from './geo.js';
import * as C from './calc.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// pola, które zmieniają model (reszta to informacje)
const APPLIES = new Set(['title', 'kind', 'type', 'river', 'overroad', 'spans', 'nspans', 'span', 'length', 'carriageway', 'lanes', 'walk', 'walkSides', 'skew', 'clearance']);

export function setupTender({ getModel, setModel, toast, openSiteAt }) {
  const dlg = $('#tenderDialog');
  let res = null, files = [];

  const status = t => { $('#tenderStatus').textContent = t; };

  async function read() {
    const list = [...$('#tenderFiles').files];
    const pasted = $('#tenderText').value.trim();
    if (!list.length && !pasted) return status('Wybierz pliki albo wklej tekst.');
    const parts = [];
    files = [];
    const errors = [];
    for (const f of list) {
      status(`Czytam ${f.name}…`);
      try { parts.push(await readFileText(f)); files.push(f.name); }
      catch (e) { errors.push(e.message); }
    }
    if (pasted) parts.push(pasted);
    if (!parts.length) { status(errors.join(' · ')); return; }
    res = parseTender(parts.join('\n\n'));
    show();
    const n = res.items.filter(i => APPLIES.has(i.key)).length;
    status(`Przeczytano ${res.chars.toLocaleString('pl-PL')} znaków. Znaleziono ${res.items.length} informacji (${n} zmienia most). ` +
      (errors.length ? `Pominięto: ${errors.join(' · ')}` : 'Odznacz to, co odczytane źle, i kliknij „Zastosuj”.'));
  }

  function show() {
    const rows = res.items.map((it, i) => `<tr>
        <td><input type="checkbox" data-ti="${i}" ${APPLIES.has(it.key) ? 'checked' : 'disabled title="Tylko informacja"'}></td>
        <td>${esc(it.label)}</td><td><b>${esc(it.show)}</b></td>
        <td class="ref">${esc(it.q)}</td></tr>`).join('');
    const loc = parcelQueries(res);
    $('#tenderResult').innerHTML = res.items.length ? `
      <div class="var-wrap"><table class="var-table tender-table"><thead><tr><th></th><th>Co</th><th>Odczytano</th><th>Fragment dokumentu</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p><b>Zakres opracowań:</b> ${res.scope.length ? esc(res.scope.join(', ')) : 'nie rozpoznano'}${res.przebudowa ? ' · <b>przebudowa / remont</b> — sprawdź też projekt rozbiórki i inwentaryzację' : ''}</p>
      ${loc.length ? `<p><button id="tenderLocate" class="btn">Pokaż działki na mapie</button> <span class="hint">${esc(loc.join('; '))} — usługa działek GUGiK (ULDK)</span></p>` : '<p class="hint">Nie znaleziono obrębu i numerów działek — lokalizację wskażesz w oknie „Lokalizacja”.</p>'}`
      : '<p class="hint">Nic nie rozpoznano. Upewnij się, że to OPZ / SWZ / PFU z opisem obiektu (a nie np. sam formularz oferty).</p>';
    $('#tenderApply').disabled = !res.items.some(i => APPLIES.has(i.key));
    const btn = $('#tenderLocate');
    if (btn) btn.addEventListener('click', locate);
  }

  function apply() {
    if (!res) return;
    const chosen = new Set();
    document.querySelectorAll('[data-ti]').forEach(cb => { if (cb.checked) chosen.add(res.items[Number(cb.dataset.ti)].key); });
    const m = applyTender(getModel(), res, chosen, { fitSpans, TYPES: C.TYPES, files });
    setModel(m);
    dlg.close();
    toast(`Most ustawiony z dokumentów przetargu (${chosen.size} pól). Wycena projektu uwzględnia zakres z przetargu.`);
  }

  async function locate() {
    const qs = parcelQueries(res);
    const gm = res.items.find(i => i.key === 'gmina');
    status('Szukam działek w ULDK…');
    const found = [];
    for (const q of qs) {
      try {
        let list = await parcelByName(q);
        // obręb o tej nazwie bywa w kilku gminach — bierzemy tylko z gminy z dokumentu
        if (gm) list = list.filter(p => p.gmina.toLowerCase() === gm.value.toLowerCase());
        if (list[0]) found.push(list[0]);
      } catch { /* pojedyncza działka nie przeszkadza reszcie */ }
    }
    if (!found.length) return status('ULDK nie znalazła tych działek (sprawdź obręb i numery w dokumencie).');
    dlg.close();
    const place = res.items.find(i => i.key === 'place');
    openSiteAt(found, place ? `${place.value}${gm ? ', gm. ' + gm.value : ''}` : '');
  }

  $('#btnTender').addEventListener('click', () => { dlg.showModal(); status('Wybierz pliki z ogłoszenia (PDF, DOCX, TXT) albo wklej tekst.'); });
  $('#tenderRead').addEventListener('click', read);
  $('#tenderApply').addEventListener('click', apply);
  window.__qm_tender = { read, apply, locate, get result() { return res; } };
}
