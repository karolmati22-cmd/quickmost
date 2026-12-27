// folder.js — przegląd folderu z dokumentacją: co to za plik, czy da się otworzyć, który dokument z listy już jest.
// Wszystko dzieje się w przeglądarce: pliki nie są nigdzie wysyłane ani zmieniane.
import { probeText } from './docread.js';
import { zipList, zipRead } from './zip.js';

// „Decyzja_środowiskowa-2024.pdf” -> „decyzja srodowiskowa 2024 pdf”
export const plain = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const NETS = [['gaz', /\bgaz|\bpsg\b/], ['woda', /wodociag/], ['kan', /kanaliz|sanitarn/], ['elektr', /energet|elektr|tauron|\bpge\b|\benea\b|energa/], ['tele', /teleko|teletech|orange|swiatlow/], ['cieplo', /cieplown|\bcieplo/]];
// Kolejność ma znaczenie: najpierw nazwy bardziej szczegółowe. id = pozycja z js/dokumenty.js.
export const RULES = [
  ['przetarg', 'dokument przetargu', /\bopz\b|\bs[i]?wz\b|\bpfu\b|ogloszeni\w* o (zamow|przetarg)|opis\w* przedmiotu zamow|program\w* funkcjonalno/],
  ['kip', 'karta informacyjna przedsięwzięcia', /\bkip\b|kart\w* informacyjn\w* przeds/],
  ['dsu', 'decyzja środowiskowa', /srodowiskow\w* uwarunk|uwarunkowan\w* srodowisk|decyzj\w* srodowisk|wnios\w* (o )?(wydanie )?(decyzji )?srodowisk|\bdsu\b|\bdus\b/],
  ['natura', 'ocena wpływu na obszar chroniony', /natura 2000|raport\w* (ooś|oos|o oddzialyw)/],
  ['operat', 'operat wodnoprawny', /operat\w* wodno/],
  ['wodne', 'pozwolenie albo zgłoszenie wodnoprawne', /wodnoprawn|wodno prawn/],
  ['uzytkowanie-obiektu', 'pozwolenie na użytkowanie', /pozwoleni\w* na uzytkowan/],
  ['uzytkowanie', 'grunt pod wodą', /uzytkowan\w* grunt|zajeci\w* teren\w* wod/],
  ['opinie', 'opinie do ZRID', /opini\w* (\w+ ){0,5}zrid|zrid opini/],
  ['rozbiorka', 'rozbiórka', /rozbiork/],
  ['zgoda', 'zgoda na budowę', /\bzrid\b|realizacj\w* inwestycji drogow|pozwoleni\w* na budow|\bpnb\b|zgloszeni\w* (budowy|remontu|robot)/],
  ['brd', 'audyt brd', /audyt\w* (\w+ )?(brd|bezpieczenstw)/],
  ['mapa', 'mapa do celów projektowych', /map\w* do cel\w* proj|\bmdcp\b/],
  ['lokalizacja', 'plan miejscowy albo decyzja lokalizacyjna', /\bmpzp\b|plan\w* miejscow|celu publiczn|\bulicp\b|warunk\w* zabudowy/],
  ['powykonawcza', 'inwentaryzacja powykonawcza', /powykonawcz/],
  ['grunty', 'wypisy z rejestru gruntów', /wypis|map\w* ewidenc|rejestr\w* grunt/],
  ['geologia', 'dokumentacja geologiczno-inżynierska', /geologiczno inz|dokumentacj\w* geolog/],
  ['geotechnika', 'geotechnika', /geotech|badan\w* podloz|odwiert|otwor\w* (wiertn|badawcz)/],
  ['hydrologia', 'obliczenia hydrologiczne', /hydrolog|hydraulicz|przeplyw\w* miarodajn/],
  ['drzewa', 'zezwolenie na usunięcie drzew', /(zezwolen|decyzj|wnios)\w* (\w+ ){0,4}(drzew|wycink)/],
  ['zielen', 'inwentaryzacja zieleni', /dendrolog|inwentaryzacj\w* (\w+ )?(zielen|drzew)/],
  ['konserwator', 'konserwator zabytków', /konserwator|\bwkz\b/],
  ['kolej', 'uzgodnienie z koleją', /\bpkp\b|\bplk\b|kolejow/],
  ['narada', 'narada koordynacyjna', /narad\w* koordyn|\bzud\b/],
  ['kanal', 'kanał technologiczny', /kanal\w* technolog/],
  ['przebudowa-sieci', 'projekt przebudowy sieci', /(przebudow|zabezpieczen|przelozen)\w* (\w+ )?(sieci|gazoc|wodoc|kabl|linii)/],
  ['siec', 'warunki techniczne sieci', /(warunk\w* (tech|przebud|przyl)|uzgodnien)/],
  ['rdos', 'zgłoszenie do RDOŚ', /\brdos\b/],
  ['ruch', 'organizacja ruchu', /organizacj\w* ruchu/],
  ['ekspertyza', 'ocena istniejącego obiektu', /ekspertyz|ocen\w* stanu|przeglad\w* (\w+ )?(mostu|obiekt|roczn|pieciolet|podstaw|rozszerz)|inwentaryzacj\w* (\w+ )?(obiekt|most|istniej|kladk|przepust|wiadukt)/],
  ['start', 'zawiadomienie o rozpoczęciu robót', /zawiadomien\w* (\w+ ){0,3}rozpocz/],
  ['dziennik', 'dziennik budowy, plan BIOZ', /dziennik\w* budowy|plan\w* bioz/],
  ['pzt', 'projekt budowlany', /zagospodarowan\w* teren|\bpzt\b|architektoniczno bud|\bpab\b|projekt\w* budowlan/],
  ['pt', 'projekt techniczny', /projekt\w* techniczn/],
  ['inne:kosztorys', 'kosztorys albo przedmiar', /kosztorys|przedmiar/],
  ['inne:stwiorb', 'specyfikacja robót (STWiORB)', /stwior|\bsst\b|specyfikacj\w* techn/],
  ['inne:pw', 'projekt wykonawczy', /projekt\w* wykonawcz/],
  ['inne:koncepcja', 'koncepcja', /koncepcj/],
  ['inne:pelnomocnictwo', 'pełnomocnictwo', /pelnomocnictw/],
];
export const LABEL = Object.fromEntries(RULES.map(([id, l]) => [id, l]));

// Rozpoznanie w tekście: wygrywa wzorzec, który stoi najbliżej początku (tytuł), a przy remisie wcześniejszy na liście
function match(text, first = false) {
  let best = null;
  for (const [id, , re] of RULES) {
    const m = re.exec(text);
    if (!m) continue;
    let key = id;
    if (id === 'siec') { const n = NETS.find(([, r]) => r.test(text)); if (!n) continue; key = 'siec-' + n[0]; }
    if (first) return key;
    if (!best || m.index < best.at) best = { key, at: m.index };
  }
  return best && best.key;
}
export function classify(path, text = '') {
  const parts = path.split('/'), name = plain(parts.pop());
  const id = match(name, true);
  if (id) return { id, by: 'nazwa' };
  const t = text && match(plain(text.slice(0, 4000)).slice(0, 1500));
  if (t) return { id: t, by: 'treść' };
  for (const dir of parts.slice(1).reverse()) { const d = match(plain(dir), true); if (d) return { id: d, by: 'folder' }; }   // bez folderu głównego
  return null;
}

// Jak daleko jest sprawa: 1 w toku, 2 złożone, 3 gotowe. Sam wniosek w folderze nie znaczy, że ktoś go złożył.
export function guessStatus(type, name, text = '', own = false) {
  const n = plain(name), t = plain(text.slice(0, 3000)).slice(0, 900);
  if (own || /\b(szkic|robocz\w*|draft|wzor|do uzupelnienia)\b/.test(n)) return 1;
  if (/\bupo\b|potwierdzen\w* (zlozen|nadan|wplyw|odbior)/.test(n)) return 2;
  if (['opracowanie', 'dokument'].includes(type)) return 3;
  if (/\bwnios|\bzgloszen|\bzawiadomien/.test(n)) return 1;
  if (/\b(decyzj|pozwolen|zezwolen|umow|porozumien|uzgodnien|warunk|opini|protokol|postanowien|zaswiadczen)|\bdsu\b|\bdus\b|\bpnb\b/.test(n)) return 3;
  if (/^(\w+ ){0,40}(decyzja|postanowienie|zaswiadczenie|umowa|protokol) /.test(t) && !/\bwniosek\b/.test(t.slice(0, 300))) return 3;
  return 1;
}

// ---------- Czy plik jest cały ----------
const DWG = { AC1015: '2000', AC1018: '2004', AC1021: '2007', AC1024: '2010', AC1027: '2013', AC1032: '2018' };
const ext = n => (/\.([a-z0-9]{1,8})$/i.exec(n) || ['', ''])[1].toLowerCase();
const ascii = async blob => String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()));
export async function checkFile(file) {
  const e = ext(file.name), out = { level: 'ok', msg: '', info: '' }, bad = msg => ({ ...out, level: 'err', msg });
  if (!file.size) return bad('plik jest pusty (0 bajtów)');
  const head = await ascii(file.slice(0, 1024));
  if (e === 'pdf') {
    if (!head.includes('%PDF-')) return bad('to nie jest prawidłowy PDF');
    if (!(await ascii(file.slice(Math.max(0, file.size - 2048)))).includes('%%EOF')) return { ...out, level: 'warn', msg: 'PDF nie ma zakończenia, może być ucięty' };
  } else if (['docx', 'xlsx', 'pptx', 'zip'].includes(e)) {
    if (head.startsWith('\xd0\xcf\x11\xe0')) return { ...out, level: 'warn', msg: 'plik ma hasło albo stary format Office' };
    if (!head.startsWith('PK')) return bad(`to nie jest prawidłowy plik ${e.toUpperCase()}`);
  } else if (['rar', '7z'].includes(e)) return { ...out, level: 'warn', msg: `archiwum ${e.toUpperCase()}: rozpakuj je, program otwiera tylko ZIP` };
  else if (e === 'dwg') {
    if (!/^AC\d{4}/.test(head)) return bad('to nie jest prawidłowy rysunek DWG');
    out.info = DWG[head.slice(0, 6)] ? `format DWG ${DWG[head.slice(0, 6)]}` : 'starszy lub nieznany format DWG';
  } else if (['jpg', 'jpeg'].includes(e) && !head.startsWith('\xff\xd8')) return bad('to nie jest prawidłowe zdjęcie JPG');
  else if (e === 'png' && !head.startsWith('\x89PNG')) return bad('to nie jest prawidłowy obraz PNG');
  return out;
}

const SKIP_DIR = /^(\.|node_modules$|__macosx$|\$recycle)/i, SKIP_FILE = /^(~\$|\.|thumbs\.db$|desktop\.ini$)|\.(bak|dwl2?|tmp|lnk|sv\$)$/i;
export const MAX_FILES = 3000;
export const wanted = path => { const p = path.split('/'), f = p.pop(); return !SKIP_FILE.test(f) && !p.slice(1).some(d => SKIP_DIR.test(d)); };

// Pliki z uchwytu folderu (Chrome, Edge). Zwraca [{ path, file }].
export async function walk(dir, { onCount = () => {} } = {}) {
  const out = [];
  const go = async (h, base, depth) => {
    for await (const x of h.values()) {
      if (out.length >= MAX_FILES) return;
      const path = `${base}/${x.name}`;
      if (x.kind === 'directory') { if (depth < 12 && !SKIP_DIR.test(x.name)) { try { await go(x, path, depth + 1); } catch (e) { /* folder bez dostępu */ } } }
      else if (wanted(path)) { try { out.push({ path, file: await x.getFile() }); onCount(out.length); } catch (e) { out.push({ path, file: null }); } }
    }
  };
  await go(dir, dir.name, 0);
  return out;
}

// Archiwa ZIP: pliki ze środka dopisujemy zaraz za archiwum, ze ścieżką „przetarg.zip/OPZ.pdf”. Rozpakowują się tylko do pamięci.
// Zwraca { entries: [{ path, file, inZip, why, zip }], cut }. zip = { n, err } przy archiwum; why = dlaczego nie ma treści.
const MAX_UNZIP = 400e6;
export async function expand(entries, { onName = () => {}, stopped = () => false } = {}) {
  const out = [];
  let left = MAX_UNZIP, cut = false;
  const add = async (x, depth) => {
    if (stopped()) return;
    if (out.length >= MAX_FILES) { cut = true; return; }
    out.push(x);
    if (!x.file || !x.file.size || ext(x.path) !== 'zip') return;
    onName(x.path.split('/').pop());
    x.zip = { n: 0, err: '' };
    if (depth > 2) { x.zip.err = 'archiwum w archiwum w archiwum: rozpakuj je ręcznie'; return; }
    let list;
    try { list = (await zipList(x.file)).filter(e => e.name && wanted(`${x.path}/${e.name}`)); } catch (e) { x.zip.err = e.message; return; }
    x.zip.n = list.length;
    if (list.some(e => e.locked)) x.zip.err = 'archiwum ma hasło, pliki rozpoznane tylko po nazwach';
    for (const e of list) {
      const y = { path: `${x.path}/${e.name}`, file: null, size: e.size, inZip: x.path };
      if (e.locked) y.why = 'w archiwum z hasłem';
      else if (e.size > MAX_READ || e.size > left) y.why = 'duży plik w archiwum, rozpoznany tylko po nazwie';
      else try { const b = await zipRead(x.file, e); left -= e.size; y.file = new File([b], e.name.split('/').pop(), { lastModified: e.time }); } catch (err) { y.bad = err.message; }
      await add(y, depth + 1);
      if (cut || stopped()) return;
    }
  };
  for (const x of entries) { await add({ ...x }, 0); if (cut) break; }
  return { entries: out, cut };
}

const READ = new Set(['pdf', 'docx', 'txt', 'rtf']), MAX_READ = 60e6;
// Przegląd plików. list = docList(m). Zwraca { files, found: {id: [pliki]}, tender, projects, problems }
export async function scan(all, list, { onProgress = () => {}, stopped = () => false } = {}) {
  const { entries, cut } = await expand(all, { stopped, onName: n => onProgress(0, all.length, `otwieram ${n}`) });
  const byId = Object.fromEntries(list.map(x => [x.id, x])), files = [];
  for (let i = 0; i < entries.length; i++) {
    if (stopped()) return null;
    const { path, file, zip, why, bad, inZip } = entries[i], name = path.split('/').pop(), e = ext(name);
    onProgress(i, entries.length, name);
    const r = { path, name, file, ext: e, size: file ? file.size : entries[i].size || 0, inZip, id: null, by: '', status: 0, level: 'ok', msg: '', info: '' };
    files.push(r);
    if (bad) { r.level = 'err'; r.msg = bad; continue; }
    if (why) {
      const c = classify(path);
      r.info = why;
      if (c) { r.id = c.id; r.by = c.by; if (byId[c.id]) r.status = c.by === 'folder' ? 1 : guessStatus(byId[c.id].type, name); }
      continue;
    }
    if (!file) { r.level = 'err'; r.msg = 'nie udało się otworzyć (brak dostępu)'; continue; }
    try { Object.assign(r, await checkFile(file)); } catch (err) { r.level = 'err'; r.msg = 'nie udało się odczytać pliku'; continue; }
    if (zip) {
      if (r.level === 'ok') { r.id = 'archiwum'; r.info = `w środku: ${zip.n}`; if (zip.err) { r.level = 'warn'; r.msg = zip.err; } }
      continue;
    }
    if (/\.quickmost\.json$/i.test(name) || /^QuickMost_kopia_.*\.json$/i.test(name)) { r.id = 'projekt'; continue; }
    let c = classify(path), text = '', own = false;
    const item = c && byId[c.id];
    // treść czytamy, gdy nazwa nic nie mówi albo gdy trzeba odróżnić wniosek od decyzji
    if (r.level !== 'err' && READ.has(e) && file.size <= MAX_READ && (!c || c.by === 'folder' || (item && !['opracowanie', 'dokument'].includes(item.type)) || e === 'rtf')) {
      const p = await probeText(file);
      text = p.text;
      if (p.error) { r.level = 'warn'; r.msg = p.error; } else if (p.scan) r.info = 'skan bez tekstu';
      own = e === 'rtf' && /Projekt pisma z QuickMost|Karta informacyjna przedsi/.test(text);
      const draft = own && /_([a-z-]+)\.rtf$/.exec(name);
      c = draft && byId[draft[1]] ? { id: draft[1], by: 'nazwa' } : e === 'rtf' ? c : classify(path, text);
    }
    if (c) { r.id = c.id; r.by = c.by; if (byId[c.id]) r.status = c.by === 'folder' ? 1 : guessStatus(byId[c.id].type, name, text, own); }   // sam podfolder to za mało na „gotowe”
    if (i % 20 === 0) await new Promise(q => setTimeout(q));       // oddaj czas na rysowanie postępu
  }
  await findDuplicates(files, stopped);
  // archiwum, którego cała zawartość leży już obok rozpakowana: jedna uwaga przy archiwum zamiast uwagi przy każdym pliku
  files.filter(f => f.id === 'archiwum' && !f.dup).forEach(z => {
    const inside = files.filter(f => f.inZip === z.path);
    if (inside.length && inside.every(f => f.dup)) { z.copy = true; inside.forEach(f => { f.dup = ''; f.copied = true; }); }
  });
  findVersions(files);
  return { files, cut, ...summary(files, list) };
}

export function summary(files, list) {
  const ids = new Set(list.map(x => x.id)), found = {};
  files.filter(f => ids.has(f.id) && f.level !== 'err').forEach(f => { (found[f.id] = found[f.id] || []).push(f); });
  return { found, tender: files.filter(f => f.id === 'przetarg' && f.file && !f.copied && ['pdf', 'docx', 'txt'].includes(f.ext) && f.level !== 'err'), projects: files.filter(f => f.id === 'projekt'),
    problems: files.filter(f => f.level !== 'ok' || f.dup || f.copy || f.versions),
    missing: list.filter(x => x.stage !== 'bud' && !x.late && x.need === 'tak' && x.status < 3 && !found[x.id]) };
}

// Ta sama zawartość pod kilkoma nazwami: porównujemy skrót SHA-256, ale tylko plików o równym rozmiarze
async function findDuplicates(files, stopped) {
  const groups = {};
  files.filter(f => f.file && f.size > 0 && f.size <= 1e8).forEach(f => { (groups[f.size] = groups[f.size] || []).push(f); });
  for (const g of Object.values(groups).filter(x => x.length > 1)) {
    g.sort((a, b) => (a.inZip ? 1 : 0) - (b.inZip ? 1 : 0));        // oryginałem jest plik rozpakowany, kopią ten w archiwum
    const seen = {};
    for (const f of g) {
      if (stopped()) return;
      try {
        const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.file.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('');
        if (seen[h]) f.dup = seen[h].path; else seen[h] = f;
      } catch (e) { /* plik zniknął w trakcie */ }
    }
  }
}
// „projekt.pdf”, „projekt_v2.pdf”, „projekt (1).pdf”, „projekt_final.pdf” w jednym folderze -> kilka wersji
function findVersions(files) {
  const g = {};
  files.filter(f => !f.dup && !f.copied).forEach(f => {
    const dir = f.path.slice(0, f.path.lastIndexOf('/')), stem = plain(f.name.replace(/\.[^.]+$/, '')).replace(/ (v|ver|wersja|rew|rev|r)? ?\d{1,2}$| (final|ostateczn\w*|popraw\w*|kopia|copy|nowy|nowe|nowa)( \d{1,2})?$/g, '');
    const marked = stem !== plain(f.name.replace(/\.[^.]+$/, ''));
    (g[`${dir}|${stem}|${f.ext}`] = g[`${dir}|${stem}|${f.ext}`] || []).push([f, marked]);
  });
  // „rys 1, rys 2, rys 3” to osobne rysunki, a nie wersje: wymagamy pliku bez dopisku i najwyżej 4 sztuk
  Object.values(g).filter(x => x.length > 1 && x.length <= 4 && x.some(([, k]) => !k)).forEach(x => {
    const newest = x.map(([f]) => f).sort((a, b) => (b.file ? b.file.lastModified : 0) - (a.file ? a.file.lastModified : 0))[0];
    x.forEach(([f]) => { if (f !== newest) f.versions = newest.name; });
  });
}

export function filesCsv(res, list) {
  const T = Object.fromEntries(list.map(x => [x.id, x.title])), S = ['', 'w toku', 'złożone', 'gotowe'];
  // komórka zaczynająca się od = + - @ byłaby w Excelu formułą, a nazwy plików są obce
  const cell = v => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
  const rows = [['Plik', 'Rozmiar [kB]', 'Zmieniony', 'Rozpoznany jako', 'Na podstawie', 'Etap sprawy', 'Uwagi'],
    ...res.files.map(f => [f.path, Math.ceil(f.size / 1024), f.file ? new Date(f.file.lastModified).toLocaleDateString('pl-PL') : '', T[f.id] || LABEL[f.id] || ({ projekt: 'projekt QuickMost', archiwum: 'archiwum ZIP' }[f.id] || ''), f.by, S[f.status] || '', note(f)])];
  if (res.missing.length) rows.push([], ['Brakuje w folderze'], ...res.missing.map(x => [x.title, '', '', '', '', '', x.where]));
  return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
export const note = f => [f.msg, f.dup && `taka sama zawartość jak ${f.dup.split('/').slice(1).join('/') || f.dup}`, f.copy && 'zawartość jest już rozpakowana w folderze', f.versions && `starsza wersja, najnowsza to ${f.versions}`, f.info].filter(Boolean).join('; ');
