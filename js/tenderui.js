// tenderui.js — okno „Przetarg”: wczytanie dokumentów z ogłoszenia, przegląd znalezisk, zastosowanie do projektu.
import { readFileText } from './docread.js';
import { parseTender, applyTender, parcelQueries } from './tender.js';
import { fitSpans } from './site.js';
import { parcelByName, geocodePlace } from './geo.js';
import { findSiteByRoad } from './osm.js';
import * as C from './calc.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// pola, które zmieniają model (reszta to informacje)
const APPLIES = new Set(['title', 'kind', 'type', 'river', 'overroad', 'spans', 'nspans', 'span', 'length', 'carriageway', 'lanes', 'walk', 'walkSides', 'skew', 'clearance']);

export function setupTender({ getModel, setModel, toast, openSiteAt, openSiteAtPoint }) {
  const dlg = $('#tenderDialog');
  let res = null, files = [], docText = '';

  const status = t => { $('#tenderStatus').textContent = t; };

  let reading = false;
  async function read() {
    if (reading) return;
    reading = true;
    try { await readAndBuild(); } finally { reading = false; }
  }

  async function readAndBuild() {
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
    docText = parts.join('\n\n');
    res = parseTender(docText);
    show();
    const n = res.items.filter(i => APPLIES.has(i.key)).length;
    const skipped = errors.length ? ` Pominięto: ${errors.join(' · ')}` : '';
    if (!n) { status(`Przeczytano ${res.chars.toLocaleString('pl-PL')} znaków, ale nie znaleziono parametrów mostu.${skipped}`); return; }
    // od razu budujemy model: najpierw most z dokumentów, potem lokalizacja, teren i oś drogi
    apply({ close: false });
    const before = `Most ustawiony z dokumentów (${n} parametrów).${skipped} `;
    if (parcelQueries(res).length) { status(before + 'Szukam działek i drogi na mapie…'); await locate(); }
    else if (canFindByName()) { status(before + 'Szukam miejsca po nazwach (miejscowość, rzeka, droga)…'); await locateByName(); }
    else {
      status(before + 'W dokumentach nie ma działek ani miejscowości — miejsce wskaż w oknie „Lokalizacja”.');
      toast('Most ustawiony z dokumentów przetargu. Lokalizację wskaż w oknie „Lokalizacja”.');
    }
  }

  const val = k => { const it = res && res.items.find(i => i.key === k); return it ? it.value : ''; };
  const canFindByName = () => !!(val('place') && val('river'));
  const docLength = () => res.items.some(i => ['spans', 'span', 'length'].includes(i.key)) ? getModel().spans.reduce((a, b) => a + b, 0) : 0;

  // Bez działek: miejscowość z dokumentu (Geoportal) -> przecięcie rzeki z drogą (OSM) -> oś, teren, działki
  async function locateByName() {
    const place = val('place'), river = val('river'), road = val('road');
    const t0 = Date.now();
    const tick = setInterval(() => status(`Szukam: ${place}, rzeka ${river}${road ? ', droga ' + road : ''}… ${Math.round((Date.now() - t0) / 1000)} s ` +
      '(serwery OpenStreetMap bywają wolne — czekam do 60 s)'), 1000);
    let cross = null, where = null;
    try {
      where = await geocodePlace(place, docText);
      if (!where) { status(`Most ustawiony, ale Geoportal nie zna miejscowości „${place}” — miejsce wskaż w oknie „Lokalizacja”.`); return false; }
      cross = await findSiteByRoad({ lat: where.lat, lon: where.lon, road, river, foot: getModel().type === 'kladka' });
    } catch (e) {
      status(`Most ustawiony, ale nie udało się znaleźć miejsca: ${e.message}. Spróbuj „Przeczytaj” ponownie albo wskaż miejsce w oknie „Lokalizacja”.`);
      return false;
    } finally { clearInterval(tick); }
    if (!cross) { status(`Most ustawiony, ale w OpenStreetMap nie widać, gdzie rzeka ${river} przecina drogę koło ${where.label} — miejsce wskaż w oknie „Lokalizacja”.`); return false; }
    dlg.close();
    const ok = await openSiteAtPoint(cross.center, where.label, { length: docLength(), river, road });
    if (ok) toast(`Model z przetargu gotowy: ${cross.roadName || 'droga'} × ${cross.riverName || river} koło ${where.label} (znalezione po nazwach — sprawdź miejsce na mapie).`);
    return ok;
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

  // „Zastosuj do mostu” — ponownie, np. po odznaczeniu źle odczytanych pól
  function apply({ close = true } = {}) {
    if (!res) return;
    const chosen = new Set();
    document.querySelectorAll('[data-ti]').forEach(cb => { if (cb.checked) chosen.add(res.items[Number(cb.dataset.ti)].key); });
    const m = applyTender(getModel(), res, chosen, { fitSpans, TYPES: C.TYPES, files });
    setModel(m);
    if (close) {
      dlg.close();
      toast(`Most ustawiony z dokumentów przetargu (${chosen.size} pól). Wycena projektu uwzględnia zakres z przetargu.`);
    }
  }

  // Działki z dokumentów -> ULDK -> okno lokalizacji, które samo ustawia most na osi drogi, pobiera teren i wstawia go
  async function locate() {
    const qs = parcelQueries(res);
    const gm = res.items.find(i => i.key === 'gmina');
    status('Szukam działek w ULDK…');
    const found = [];
    for (const q of qs) {
      try {
        const all = await parcelByName(q);
        // obręb o tej nazwie bywa w kilku gminach — bierzemy tylko z gminy z dokumentu (gdy jest jeden wynik, bierzemy go)
        const inGm = gm ? all.filter(p => p.gmina.toLowerCase() === gm.value.toLowerCase()) : all;
        const p = inGm[0] || (all.length === 1 ? all[0] : null);
        if (p) found.push(p);
      } catch { /* pojedyncza działka nie przeszkadza reszcie */ }
    }
    if (!found.length) {
      if (canFindByName()) return locateByName();
      status('Most ustawiony, ale ULDK nie znalazła działek z dokumentu — miejsce wskaż w oknie „Lokalizacja”.'); return false;
    }
    dlg.close();
    const place = val('place');
    const ok = await openSiteAt(found, place ? `${place}${gm ? ', gm. ' + gm.value : ''}` : '', {
      auto: true, river: val('river'), length: docLength(),
    });
    if (ok) toast('Model z przetargu gotowy: most z dokumentów, ustawiony na osi drogi, z terenem i działkami z Geoportalu.');
    return ok;
  }

  $('#btnTender').addEventListener('click', () => {
    dlg.showModal();
    if (!res) status('Wybierz pliki z ogłoszenia (PDF, DOCX, TXT) albo wklej tekst — model zbuduje się od razu.');
  });
  // wybranie pliku od razu uruchamia czytanie i budowę modelu
  $('#tenderFiles').addEventListener('change', () => { if ($('#tenderFiles').files.length) read(); });
  $('#tenderRead').addEventListener('click', read);
  $('#tenderApply').addEventListener('click', () => apply());
  window.__qm_tender = { read, apply, locate, locateByName, get result() { return res; } };
}
