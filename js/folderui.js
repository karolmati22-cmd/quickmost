// folderui.js — zakładka „Pliki” w oknie „Dokumenty”: wybór folderu, postęp, wynik przeglądu. Logika: folder.js.
import * as F from './folder.js';
import { download } from './model.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, a, b, c) => `${n} ${n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const ST = [[0, 'nie zmieniaj'], [1, 'w toku'], [2, 'złożone'], [3, 'gotowe']];

export function setupFolder({ dlg, getList, getName, applyStatus, openTender, openProject, render, toast, safeName }) {
  let res = null, handle = null, busy = null, run = 0, picks = {};
  const inDir = document.createElement('input'), inFiles = document.createElement('input');
  [inDir, inFiles].forEach(i => { i.type = 'file'; i.multiple = true; i.hidden = true; dlg.append(i); });
  inDir.id = 'dirIn'; inFiles.id = 'dirFiles'; inDir.webkitdirectory = true;
  const canDir = 'webkitdirectory' in inDir && !/Android|iPhone|iPad/i.test(navigator.userAgent);

  async function start(getEntries) {
    const my = ++run;
    res = null; picks = {}; busy = { text: 'Otwieram folder…', pct: 0 }; render();
    const tell = (text, pct) => { busy = { text, pct }; const t = dlg.querySelector('#dirText'), b = dlg.querySelector('#dirBar'); if (t) { t.textContent = text; b.style.width = pct + '%'; } };
    try {
      const entries = await getEntries(n => { if (my === run) tell(`Znaleziono ${plural(n, 'plik', 'pliki', 'plików')}…`, 0); });
      if (my !== run) return;
      const r = await F.scan(entries.slice(0, F.MAX_FILES), getList(), { stopped: () => my !== run, onProgress: (i, n, name) => tell(`${i + 1} z ${n}: ${name}`, i / n * 100) });
      if (my !== run || !r) return;
      res = r; res.cut = r.cut || entries.length >= F.MAX_FILES;
    } catch (e) { if (my === run) toast('Nie udało się przejrzeć folderu. Spróbuj wybrać go jeszcze raz.', 5000); }
    if (my === run) { busy = null; render(); }
  }
  const fromInput = list => async () => [...list].map(f => ({ path: f.webkitRelativePath || `pliki/${f.name}`, file: f })).filter(x => F.wanted(x.path));
  [inDir, inFiles].forEach(i => i.addEventListener('change', () => { if (i.files.length) { handle = null; start(fromInput([...i.files])); } i.value = ''; }));

  async function pick() {
    if (!window.showDirectoryPicker) return inDir.click();
    try { handle = await window.showDirectoryPicker({ mode: 'read' }); } catch (e) { if (e.name !== 'AbortError') inDir.click(); return; }
    start(n => F.walk(handle, { onCount: n }));
  }

  const buttons = again => `<div class="dir-btns">${canDir ? `<button type="button" class="btn${again ? '' : ' primary'}" data-dir="pick">${again ? 'Inny folder' : 'Wybierz folder'}</button>` : ''}
    ${again && handle ? '<button type="button" class="btn" data-dir="again">Sprawdź ponownie</button>' : ''}
    <button type="button" class="btn${canDir ? '' : ' primary'}" data-dir="files">Wybierz pojedyncze pliki</button></div>`;
  const short = p => p.split('/').slice(1).join('/') || p;
  const fileLi = f => `<li><span>${esc(short(f.path))}</span>${f.by && f.by !== 'nazwa' ? `<small>rozpoznany po ${f.by === 'treść' ? 'treści' : 'nazwie folderu'}</small>` : ''}${F.note(f) ? `<small class="${f.level}">${esc(F.note(f))}</small>` : ''}</li>`;

  function html() {
    if (busy) return `<div class="dir-start"><h3>Przeglądam pliki</h3><p id="dirText" class="dir-now">${esc(busy.text)}</p><div class="dc-bar"><i id="dirBar" style="width:${busy.pct}%"></i></div><div class="dir-btns"><button type="button" class="btn" data-dir="stop">Przerwij</button></div></div>`;
    if (!res) return `<div class="dir-start"><h3>Sprawdź, co już masz na dysku</h3>
      <p>Wybierz folder z dokumentacją mostu. Program przejrzy go razem z podfolderami i archiwami ZIP, rozpozna dokumenty z listy, pokaże braki i pliki, z którymi coś jest nie tak.</p>
      ${buttons(false)}
      <p class="hint">Pliki zostają na Twoim komputerze: strona tylko je czyta, nic nie wysyła i nic nie zmienia. Przeglądarka zapyta o zgodę na odczyt${window.showDirectoryPicker ? '' : ' i może nazwać to „przesyłaniem”'}.${canDir ? '' : ' Na telefonie całego folderu zwykle nie da się wybrać, ale możesz zaznaczyć kilka plików naraz.'}</p></div>`;
    const list = getList(), by = Object.fromEntries(list.map(x => [x.id, x]));
    Object.assign(res, F.summary(res.files, list));
    if (!res.files.length) return `<p class="dc-empty">W tym folderze nie ma plików do sprawdzenia.</p>${buttons(true)}`;
    const ids = list.filter(x => res.found[x.id]).map(x => x.id), val = id => picks[id] ?? Math.max(...res.found[id].map(f => f.status));
    const changes = ids.filter(id => val(id) > 0 && val(id) !== by[id].status);
    const extra = res.files.filter(f => !by[f.id] && !['przetarg', 'projekt', 'archiwum'].includes(f.id)), zips = res.files.filter(f => f.id === 'archiwum').length, folders = new Set(res.files.filter(f => !f.inZip).map(f => f.path.slice(0, f.path.lastIndexOf('/')))).size;
    const fits = x => `<option value="">nie z listy</option>${list.map(d => `<option value="${d.id}">${esc(d.title)}</option>`).join('')}`;
    return `<div class="dir-sum"><div><b>${plural(res.files.length, 'plik', 'pliki', 'plików')}</b><span>w ${folders === 1 ? '1 folderze' : `${folders} folderach`}${zips ? ` i ${zips} ${zips === 1 ? 'archiwum' : 'archiwach'} ZIP` : ''}</span></div>
        <div><b>${ids.length}</b><span>${plural(ids.length, 'dokument', 'dokumenty', 'dokumentów').replace(/^\d+ /, '')} z listy</span></div><div><b>${res.missing.length}</b><span>brakuje</span></div><div class="${res.problems.length ? 'warn' : ''}"><b>${res.problems.length}</b><span>do obejrzenia</span></div></div>
      ${res.cut ? `<p class="dc-empty">Folder jest bardzo duży. Przejrzałem pierwsze ${F.MAX_FILES} plików, więc wybierz raczej folder jednego projektu.</p>` : ''}
      ${res.tender.length || res.projects.length ? `<div class="dc-next"><b>Z tych plików można od razu skorzystać</b><div>
        ${res.tender.length ? `<button type="button" data-dir="tender">Zbuduj most z dokumentów przetargu (${res.tender.length})</button>` : ''}
        ${res.projects.map(f => `<button type="button" data-dir="project" data-path="${esc(f.path)}">Otwórz ${esc(f.name)}</button>`).join('')}</div></div>` : ''}
      ${ids.length ? `<section class="dc-stage"><h3>Znalezione <small>Sprawdź etap i zapisz go na liście</small></h3><ul>${ids.map(id => `<li class="doc st${val(id)}"><select class="doc-st" data-pick="${id}" aria-label="Etap: ${esc(by[id].title)}">${ST.map(([v, t]) => `<option value="${v}"${v === val(id) ? ' selected' : ''}>${t}</option>`).join('')}</select>
          <div><b class="dir-t">${esc(by[id].title)}</b>${by[id].status && by[id].status === val(id) ? '<span class="tag maybe">już zapisane</span>' : ''}<ul class="dir-files">${res.found[id].slice(0, 6).map(fileLi).join('')}${res.found[id].length > 6 ? `<li>i jeszcze ${res.found[id].length - 6}</li>` : ''}</ul></div></li>`).join('')}</ul>
        <button type="button" class="btn primary dir-save" data-dir="save"${changes.length ? '' : ' disabled'}>${changes.length ? `Zapisz w projekcie „${esc(getName())}” (${changes.length})` : 'Lista jest aktualna'}</button></section>` : ''}
      ${res.missing.length ? `<section class="dc-stage"><h3>Tego nie ma w folderze <small>Potrzebne do zgody na budowę</small></h3><ul class="dir-miss">${res.missing.map(x => `<li><b>${esc(x.title)}</b><span>${esc(x.where)}</span></li>`).join('')}</ul></section>` : ''}
      ${res.problems.length ? `<section class="dc-stage"><h3>Pliki do obejrzenia</h3><ul class="dir-files wide">${res.problems.slice(0, 100).map(fileLi).join('')}</ul></section>` : ''}
      ${extra.length ? `<details class="dir-extra"${ids.length ? '' : ' open'}><summary>Pozostałe pliki (${extra.length})</summary><p class="hint">Jeśli któryś jest dokumentem z listy, wskaż go ręcznie.</p><ul class="dir-files wide">${extra.slice(0, 200).map(f => `<li><span>${esc(short(f.path))}</span>${f.id ? `<small>${esc(F.LABEL[f.id] || F.LABEL[f.id.split('-')[0]] || '')}${f.id.startsWith('inne:') ? '' : ', nie ma go na liście dla tego mostu'}</small>` : ''}${f.level === 'err' ? '' : `<select data-assign="${esc(f.path)}" aria-label="Przypisz ${esc(f.name)}">${fits(f)}</select>`}</li>`).join('')}</ul>${extra.length > 200 ? `<p class="hint">Pokazuję 200 z ${extra.length}. Pełną listę zapiszesz do Excela.</p>` : ''}</details>` : ''}
      ${buttons(true)}<div class="dir-btns"><button type="button" class="btn small" data-dir="csv">Zestawienie plików (Excel)</button></div>
      <p class="hint">Program rozpoznaje dokumenty po nazwie, początku treści i folderze, więc może się pomylić. Nie ocenia, czy dokument jest poprawny i aktualny.</p>`;
  }

  dlg.addEventListener('change', e => {
    const v = e.target.dataset;
    if (v.pick) { picks[v.pick] = Number(e.target.value); render(); }
    else if (v.assign && e.target.value) {
      const f = res.files.find(x => x.path === v.assign), item = getList().find(x => x.id === e.target.value);
      f.id = item.id; f.by = 'nazwa'; f.status = F.guessStatus(item.type, f.name); render();
    }
  });
  dlg.addEventListener('click', e => {
    const b = e.target.closest('[data-dir]');
    if (!b) return;
    switch (b.dataset.dir) {
      case 'pick': pick(); break;
      case 'again': start(n => F.walk(handle, { onCount: n })); break;
      case 'files': inFiles.click(); break;
      case 'stop': run++; busy = null; render(); break;
      case 'save': {
        const st = {};
        Object.keys(res.found).forEach(id => { const v = picks[id] ?? Math.max(...res.found[id].map(f => f.status)); if (v > 0) st[id] = v; });
        applyStatus(st); toast('Etapy zapisane na liście i w harmonogramie. Cofniesz to przyciskiem „Cofnij”.', 4500); break;
      }
      case 'tender': dlg.close(); openTender(res.tender.map(f => f.file)); break;
      case 'project': dlg.close(); openProject(res.projects.find(f => f.path === b.dataset.path).file); break;
      case 'csv': download(`${safeName()}_pliki.csv`, F.filesCsv(res, getList()), 'text/csv'); toast('Zapisano zestawienie plików (Excel).'); break;
    }
  });
  return { html };
}
