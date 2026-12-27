// tenderui.js — okno „Przetarg”: wczytanie dokumentów z ogłoszenia, przegląd i poprawki znalezisk, zastosowanie do projektu.
import { readFileText } from './docread.js';
import { expand, classify } from './folder.js';
import { parseTender, applyTender, parcelQueries } from './tender.js';
import { fitSpans } from './site.js';
import { parcelByName, geocodePlace } from './geo.js';
import { findSiteByRoad } from './osm.js';
import * as C from './calc.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = s => Number(String(s).replace(/\s/g, '').replace(',', '.'));
const fmtN = v => String(v).replace('.', ',');
// pola, które zmieniają model (reszta to informacje)
const APPLIES = new Set(['title', 'kind', 'type', 'river', 'overroad', 'spans', 'nspans', 'span', 'length', 'carriageway', 'lanes', 'walk', 'walkSides', 'skew', 'clearance', 'roadClass']);
// pola pokazywane w kolumnie obok tabeli: dane ogłoszenia i lokalizacja
const NOTICE = [['buyer', 'Zamawiający'], ['contract', 'Rodzaj zamówienia'], ['notice', 'Numer ogłoszenia'], ['ocds', 'Identyfikator postępowania'],
  ['offers', 'Termin składania ofert'], ['deadline', 'Termin realizacji'], ['value', 'Kwota na sfinansowanie'], ['wadium', 'Wadium'], ['cpv', 'Kody CPV']];
const LOCATION = [['place', 'Miejscowość'], ['gmina', 'Gmina'], ['obreb', 'Obręb'], ['parcels', 'Działki'], ['road', 'Droga'], ['km', 'Kilometraż']];

// Jak edytować każde pole: pole tekstowe, liczba z jednostką albo lista wyboru.
// fmt: wartość -> tekst w polu, parse: tekst z pola -> wartość (null = puste / błędne)
const numEd = (unit, int = false) => ({ t: 'num', unit, fmt: fmtN, parse: s => { const v = num(s); return s.trim() && isFinite(v) && v > 0 ? (int ? Math.round(v) : v) : null; } });
const EDIT = {
  title: { t: 'text', fmt: String, parse: s => s.trim() || null },
  river: { t: 'text', fmt: String, parse: s => s.trim() || null },
  spans: { t: 'text', unit: 'm', fmt: v => v.map(fmtN).join(' + '), parse: s => { const a = s.split('+').map(num).filter(x => isFinite(x) && x > 0); return a.length ? a : null; } },
  nspans: numEd('', true), span: numEd('m'), length: numEd('m'), carriageway: numEd('m'), walk: numEd('m'), clearance: numEd('m'),
  skew: { t: 'num', unit: '°', fmt: fmtN, parse: s => { const v = num(s); return s.trim() && isFinite(v) && v >= 0 && v < 60 ? v : null; } },
  lanes: { t: 'text', fmt: v => v.w ? `${v.n} × ${fmtN(v.w)}` : String(v.n),
    parse: s => { const m = /(\d)\s*(?:[x×]\s*(\d+(?:[.,]\d+)?))?/.exec(s); return m ? { n: Number(m[1]), w: m[2] ? num(m[2]) : null } : null; } },
  kind: { t: 'sel', opts: [['most', 'most drogowy'], ['wiadukt', 'wiadukt'], ['kladka', 'kładka pieszo-rowerowa']] },
  type: { t: 'sel', opts: Object.entries(C.TYPES).map(([k, v]) => [k, v.label]) },
  overroad: { t: 'sel', opts: [['droga', 'droga'], ['droga_as', 'droga ekspresowa / autostrada']] },
  walkSides: { t: 'sel', opts: [[1, 'z jednej strony'], [2, 'po obu stronach']] },
  roadClass: { t: 'sel', opts: ['A', 'S', 'GP', 'G', 'Z', 'L', 'D'].map(k => [k, 'klasa ' + k]) },
};
// najważniejsze pola, których dokument nie podał — pokazujemy puste do wpisania
const MISSING = [['type', 'Konstrukcja'], ['length', 'Długość obiektu [m]'], ['carriageway', 'Szerokość jezdni [m]']];

// Archiwum ZIP z ogłoszenia: bierzemy OPZ, SWZ, PFU i ogłoszenie, a gdy nazwy nic nie mówią, pierwsze 12 plików z tekstem
async function unpack(list) {
  const out = [], errors = [];
  for (const f of list) {
    if (!/\.zip$/i.test(f.name)) { out.push(f); continue; }
    const { entries } = await expand([{ path: `pliki/${f.name}`, file: f }]);
    const texts = entries.filter(e => e.file && /\.(pdf|docx|txt)$/i.test(e.path)), main = texts.filter(e => (classify('p/' + e.path.split('/').pop()) || {}).id === 'przetarg');
    if (!texts.length) errors.push(`${f.name}: ${(entries[0].zip && entries[0].zip.err) || 'w archiwum nie ma plików PDF, DOCX ani TXT'}`);
    out.push(...(main.length ? main : texts.slice(0, 12)).map(e => e.file));
  }
  return { list: out, errors };
}

export function setupTender({ getModel, setModel, toast, openSiteAt, openSiteAtPoint }) {
  const dlg = $('#tenderDialog');
  let res = null, files = [], docText = '';

  const status = t => { $('#tenderStatus').textContent = t; };
  // pasek kroków: Dokumenty -> Most -> Miejsce; stan: active | done | skip | fail
  const step = (name, state) => { const li = dlg.querySelector(`[data-step="${name}"]`); if (li) li.dataset.state = state || ''; };
  const resetSteps = () => ['read', 'model', 'site'].forEach(s => step(s, ''));

  function showFiles(list) {
    $('#tenderFileList').innerHTML = list.map(f => `<li class="${f.state || ''}" title="${esc(f.msg || '')}"><i></i>${esc(f.name)}` +
      `<small>${f.state === 'err' ? esc(f.msg || 'błąd') : f.state === 'ok' ? `${Math.round(f.chars / 100) / 10} tys. znaków` : f.size ? `${Math.max(1, Math.round(f.size / 1024))} kB` : ''}</small></li>`).join('');
  }

  let reading = false;
  async function read() {
    if (reading) return;
    reading = true;
    try { await readAndBuild(); } finally { reading = false; }
  }

  async function readAndBuild() {
    const picked = [...$('#tenderFiles').files];
    const pasted = $('#tenderText').value.trim();
    if (!picked.length && !pasted) return status('Wybierz pliki albo wklej tekst.');
    resetSteps(); step('read', 'active');
    const parts = [];
    files = [];
    if (picked.some(f => /\.zip$/i.test(f.name))) status('Otwieram archiwum…');
    const { list, errors } = await unpack(picked);
    const rows = list.map(f => ({ name: f.name, size: f.size }));
    showFiles(rows);
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      status(`Czytam ${f.name}…`);
      try { const t = await readFileText(f); parts.push(t); files.push(f.name); rows[i].state = 'ok'; rows[i].chars = t.length; }
      catch (e) { errors.push(e.message); rows[i].state = 'err'; rows[i].msg = e.message; }
      showFiles(rows);
    }
    if (pasted) parts.push(pasted);
    if (!parts.length) { step('read', 'fail'); status(errors.join(' · ')); return; }
    docText = parts.join('\n\n');
    res = parseTender(docText);
    addMissing(res);
    step('read', 'done');
    show();
    const n = found().filter(i => APPLIES.has(i.key)).length;
    const skipped = errors.length ? ` Pominięto: ${errors.join(' · ')}` : '';
    if (!n) {
      step('model', 'fail');
      status(`Przeczytano ${res.chars.toLocaleString('pl-PL')} znaków, ale nie znaleziono parametrów mostu. Wpisz je w tabeli poniżej i kliknij „Zastosuj poprawki do mostu”.${skipped}`);
      return;
    }
    // od razu budujemy model: najpierw most z dokumentów, potem lokalizacja, teren i oś drogi
    apply({ close: false });
    step('model', 'done');
    const before = `Most ustawiony z dokumentów (${n} parametrów).${skipped} `;
    if (parcelQueries(res).length) { step('site', 'active'); status(before + 'Szukam działek i drogi na mapie…'); step('site', await locate() ? 'done' : 'fail'); }
    else if (canFindByName()) { step('site', 'active'); status(before + 'Szukam miejsca po nazwach (miejscowość, rzeka, droga)…'); step('site', await locateByName() ? 'done' : 'fail'); }
    else {
      step('site', 'skip');
      status(before + 'W dokumentach nie ma działek ani miejscowości z rzeką — miejsce wskaż w oknie „Lokalizacja”. Sprawdź odczytane wartości poniżej.');
      toast('Most ustawiony z dokumentów przetargu. Lokalizację wskaż w oknie „Lokalizacja”.');
    }
  }

  // znaleziska z dokumentu (bez pustych wierszy „do wpisania”)
  const found = () => res ? res.items.filter(i => !i.missing) : [];
  function addMissing(r) {
    const has = k => r.items.some(i => i.key === k);
    const kladka = (r.items.find(i => i.key === 'kind') || {}).value === 'kladka';
    for (const [key, label] of MISSING) {
      if (has(key)) continue;
      if (key === 'length' && ['spans', 'span'].some(has)) continue;
      if (key === 'carriageway' && (kladka || has('lanes'))) continue;
      if (key === 'type' && kladka) continue;
      r.items.push({ key, label, value: null, show: '', q: 'nie ma w dokumentach — wpisz, jeśli znasz', missing: true });
    }
  }

  const val = k => { const it = res && res.items.find(i => i.key === k && !i.missing); return it ? it.value : ''; };
  const canFindByName = () => !!(val('place') && val('river'));
  const docLength = () => res.items.some(i => ['spans', 'span', 'length'].includes(i.key) && i.value != null) ? getModel().spans.reduce((a, b) => a + b, 0) : 0;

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
      status(`Most ustawiony, ale nie udało się znaleźć miejsca: ${e.message}. Spróbuj ponownie albo wskaż miejsce w oknie „Lokalizacja”.`);
      return false;
    } finally { clearInterval(tick); }
    if (!cross) { status(`Most ustawiony, ale w OpenStreetMap nie widać, gdzie rzeka ${river} przecina drogę koło ${where.label} — miejsce wskaż w oknie „Lokalizacja”.`); return false; }
    dlg.close();
    const ok = await openSiteAtPoint(cross.center, where.label, { length: docLength(), river, road });
    if (ok) toast(`Model z przetargu gotowy: ${cross.roadName || 'droga'} × ${cross.riverName || river} koło ${where.label} (znalezione po nazwach — sprawdź miejsce na mapie).`);
    return ok;
  }

  // pole do poprawienia wartości (tekst, liczba z jednostką albo lista)
  function editor(it, i) {
    const ed = EDIT[it.key];
    if (!ed) return `<b>${esc(it.show)}</b>`;
    if (ed.t === 'sel') {
      const opts = (it.missing ? '<option value="">— wybierz —</option>' : '') +
        ed.opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(it.value) ? 'selected' : ''}>${esc(l)}</option>`).join('');
      return `<select data-tv="${i}" aria-label="${esc(it.label)}">${opts}</select>`;
    }
    const v = it.value == null ? '' : ed.fmt(it.value);
    return `<span class="inp" ${ed.unit ? `data-u="${esc(ed.unit)}"` : ''}><input data-tv="${i}" value="${esc(v)}" aria-label="${esc(it.label)}"` +
      `${ed.t === 'num' ? ' inputmode="decimal"' : ''}${it.key === 'spans' ? ' placeholder="np. 12 + 18 + 12"' : ''}></span>`;
  }

  function show() {
    const rows = res.items.map((it, i) => !APPLIES.has(it.key) && (NOTICE.some(([k]) => k === it.key) || LOCATION.some(([k]) => k === it.key)) ? '' : `
      <tr class="${it.missing ? 'miss' : ''}">
        <td><input type="checkbox" data-ti="${i}" aria-label="Użyj: ${esc(it.label)}" ${APPLIES.has(it.key) ? (it.missing ? '' : 'checked') : 'disabled title="Tylko informacja"'}></td>
        <td><div class="td-lbl">${esc(it.label)}</div><div class="td-q" title="${esc(it.q)}">${esc(it.q)}</div></td>
        <td>${APPLIES.has(it.key) ? editor(it, i) : `<b>${esc(it.show)}</b>`}</td></tr>`).join('');
    const dl = list => list.map(([k, l]) => { const it = res.items.find(x => x.key === k); return it ? `<dt>${l}</dt><dd title="${esc(it.q)}">${esc(it.show)}</dd>` : ''; }).join('');
    const notice = dl(NOTICE), loc = dl(LOCATION);
    const qs = parcelQueries(res);
    // po wczytaniu pole na pliki robi się niskie, a wklejony tekst się zwija — wynik ma więcej miejsca
    $('#tenderDrop').classList.add('compact');
    $('.td-paste').open = false;
    const scope =res.scope.length ? res.scope.map(k => `<li>${esc(SCOPE_LBL[k] || k)}</li>`).join('') : '';
    $('#tenderResult').innerHTML = found().length ? `
      <div class="td-grid">
        <section>
          <h3>Parametry obiektu <small>odznacz albo popraw, potem „Zastosuj poprawki”</small></h3>
          <table class="td-table"><tbody>${rows}</tbody></table>
        </section>
        <aside>
          ${notice ? `<h3>Ogłoszenie</h3><dl class="td-dl">${notice}</dl>` : ''}
          <h3>Lokalizacja</h3>
          ${loc ? `<dl class="td-dl">${loc}</dl>` : '<p class="hint">Brak działek i miejscowości w dokumentach.</p>'}
          ${qs.length ? `<p><button id="tenderLocate" class="btn">Pokaż działki na mapie</button></p>`
            : canFindByName() ? '<p><button id="tenderLocateName" class="btn">Znajdź miejsce po nazwach</button></p>' : ''}
          <h3>Zakres opracowań</h3>
          ${scope ? `<ul class="td-scope">${scope}</ul>` : '<p class="hint">Nie rozpoznano.</p>'}
          ${res.przebudowa ? '<p class="td-note">Przebudowa / remont — sprawdź też projekt rozbiórki i inwentaryzację istniejącego obiektu.</p>' : ''}
        </aside>
      </div>`
      : '<p class="hint">Nic nie rozpoznano. Upewnij się, że to ogłoszenie, OPZ, SWZ albo PFU z opisem obiektu (a nie np. sam formularz oferty).</p>';
    $('#tenderApply').disabled = !found().some(i => APPLIES.has(i.key)) && !res.items.some(i => i.missing);
    // wpisanie wartości w puste pole zaznacza je
    $('#tenderResult').querySelectorAll('[data-tv]').forEach(el => el.addEventListener('input', () => {
      const cb = $(`[data-ti="${el.dataset.tv}"]`);
      if (cb && !cb.disabled) cb.checked = el.value.trim() !== '';
    }));
    const b1 = $('#tenderLocate'), b2 = $('#tenderLocateName');
    if (b1) b1.addEventListener('click', locate);
    if (b2) b2.addEventListener('click', locateByName);
  }

  // przepisanie poprawek z pól do znalezisk
  function readEdits() {
    document.querySelectorAll('#tenderResult [data-tv]').forEach(el => {
      const it = res.items[Number(el.dataset.tv)], ed = EDIT[it.key];
      if (!ed) return;
      let v;
      if (ed.t === 'sel') v = el.value === '' ? null : ed.opts.find(([o]) => String(o) === el.value)[0];
      else v = ed.parse(el.value);
      const cb = $(`[data-ti="${el.dataset.tv}"]`);
      if (v == null) { if (cb) cb.checked = false; return; }
      it.value = v;
      it.show = ed.t === 'sel' ? ed.opts.find(([o]) => o === v)[1] : ed.fmt(v) + (ed.unit ? ' ' + ed.unit : '');
    });
  }

  // „Zastosuj poprawki do mostu” — po odznaczeniu albo poprawieniu pól
  function apply({ close = true } = {}) {
    if (!res) return;
    readEdits();
    const chosen = new Set();
    document.querySelectorAll('[data-ti]').forEach(cb => { const it = res.items[Number(cb.dataset.ti)]; if (cb.checked && it.value != null) chosen.add(it.key); });
    const m = applyTender(getModel(), { ...res, items: res.items.filter(i => i.value != null) }, chosen, { fitSpans, TYPES: C.TYPES, files });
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
    const fnd = [];
    for (const q of qs) {
      try {
        const all = await parcelByName(q);
        // obręb o tej nazwie bywa w kilku gminach — bierzemy tylko z gminy z dokumentu (gdy jest jeden wynik, bierzemy go)
        const inGm = gm ? all.filter(p => p.gmina.toLowerCase() === gm.value.toLowerCase()) : all;
        const p = inGm[0] || (all.length === 1 ? all[0] : null);
        if (p) fnd.push(p);
      } catch { /* pojedyncza działka nie przeszkadza reszcie */ }
    }
    if (!fnd.length) {
      if (canFindByName()) return locateByName();
      status('Most ustawiony, ale ULDK nie znalazła działek z dokumentu — miejsce wskaż w oknie „Lokalizacja”.'); return false;
    }
    dlg.close();
    const place = val('place');
    const ok = await openSiteAt(fnd, place ? `${place}${gm ? ', gm. ' + gm.value : ''}` : '', {
      auto: true, river: val('river'), length: docLength(),
    });
    if (ok) toast('Model z przetargu gotowy: most z dokumentów, ustawiony na osi drogi, z terenem i działkami z Geoportalu.');
    return ok;
  }

  $('#btnTender').addEventListener('click', () => {
    dlg.showModal();
    if (!res) status('');
  });
  // wybranie pliku od razu uruchamia czytanie i budowę modelu
  $('#tenderFiles').addEventListener('change', () => { if ($('#tenderFiles').files.length) read(); });
  // przeciąganie plików na pole
  const drop = $('#tenderDrop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('over')));
  drop.addEventListener('drop', e => {
    e.preventDefault();
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    $('#tenderFiles').files = e.dataTransfer.files;
    read();
  });
  $('#tenderRead').addEventListener('click', read);
  $('#tenderApply').addEventListener('click', () => apply());
  // pliki wskazane gdzie indziej (przegląd folderu): to samo, co wybranie ich w tym oknie
  function openFiles(list) {
    const dt = new DataTransfer();
    list.forEach(f => dt.items.add(f));
    $('#tenderFiles').files = dt.files; $('#tenderText').value = '';
    if (!dlg.open) dlg.showModal();
    read();
  }
  window.__qm_tender = { read, apply, locate, locateByName, get result() { return res; } };
  return { openFiles };
}

// krótkie nazwy zakresu opracowań (do listy w oknie)
const SCOPE_LBL = {
  koncepcja: 'koncepcja', pb: 'projekt budowlany', pw: 'projekt wykonawczy', stwiorb: 'STWiORB', przedmiar: 'przedmiar robót',
  kosztorys: 'kosztorys inwestorski', mapa: 'mapa do celów projektowych', geologia: 'badania geotechniczne', srodowisko: 'decyzja środowiskowa / KIP',
  wodnoprawny: 'operat wodnoprawny', zielen: 'inwentaryzacja zieleni', inwentaryzacja: 'inwentaryzacja obiektu', nadzor: 'nadzór autorski',
  rozbiorka: 'projekt rozbiórki', ruch: 'organizacja ruchu', zrid: 'ZRID / pozwolenie na budowę',
};
