// docsui.js — okno „Dokumenty i wnioski”: lista, harmonogram, sieci. Dane liczą dokumenty.js i sieci.js, pisma robi pisma.js.
import { download } from './model.js';
import { round } from './calc.js';
import * as D from './dokumenty.js';
import * as N from './sieci.js';
import * as P from './pisma.js';
import { docFees, feeTotal, range } from './oplaty.js';
import { buildPlan, isWinter } from './budowa.js';
import { calendarIcs } from './kalendarz.js';
import { setupFolder } from './folderui.js';
import { UTIL_KINDS } from './otoczenie.js';
import { renderElevation } from './elevation.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 1) => round(v, d).toLocaleString('pl-PL');
const copy = o => JSON.parse(JSON.stringify(o));
const opts = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(typeof v === 'string' ? v : v.label)}</option>`).join('');
const plural = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
const ICON = {
  word: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.75h5.5L12.5 4.75v9.5h-8.5z"/><path d="M9.25 1.75v3.25h3.25M6.5 8.5h4M6.5 11h4"/></svg>',
  go: '<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>',
};
// zakres z przetargu (tender.js) -> pozycja na liście
const TENDER = { mapa: 'mapa', geologia: 'geotechnika', srodowisko: 'dsu', wodnoprawny: 'operat', zielen: 'zielen', inwentaryzacja: 'ekspertyza', rozbiorka: 'rozbiorka', ruch: 'ruch', zrid: 'zgoda', pb: 'pzt', pw: 'pt' };
const months = d => (d < 45 ? `${Math.max(1, Math.round(d / 7))} tyg.` : `${fmt(d / 30.4, 0)} mies.`);

// Skrót w panelu wyników (zakładka „Projekt”)
export function docsCardHTML(m) {
  const list = D.docList(m), s = D.docSummary(m, list), p = D.procedure(m), S = D.schedule(m, list);
  return `<div class="dc-card">
    <div class="dc-top"><b>Dokumenty i wnioski</b><span>${s.done} z ${s.n} gotowe</span></div>
    <div class="dc-bar" role="img" aria-label="Gotowe ${s.pct}%"><i style="width:${s.pct}%"></i></div>
    <p>Tryb: <b>${esc(D.PROCS[p.key])}</b>${S.total ? `, do zgody ok. ${months(S.total)}` : ''}</p>
    ${s.next.length ? `<ul>${s.next.slice(0, 3).map(x => `<li>${esc(x.title)}</li>`).join('')}</ul>` : ''}
    <button type="button" class="btn small" data-open-docs="lista">Otwórz listę ${ICON.go}</button>
  </div>`;
}

export function setupDocs({ getModel, setModel, toast, safeName, openTender, openProject }) {
  const dlg = document.querySelector('#docsDialog'), $ = s => dlg.querySelector(s);
  const open = new Set();
  let tab = 'lista', netForm = { kind: 'woda', x: '', depth: '', over: false, name: '' };

  const change = fn => { const m = copy(getModel()); m.docs = D.cleanDocs(m.docs); m.nets = m.nets || []; fn(m); setModel(m); render(); };

  function sideHTML(m) {
    const d = D.cleanDocs(m.docs), F = D.docFacts(m), p = D.procedure(m, F);
    const auto = [F.river && (F.ditch ? 'rów pod obiektem' : 'ciek pod obiektem'), F.floodMap && 'zalew na mapie powodziowej', F.nets.length && `${F.nets.length} ${plural(F.nets.length, 'rodzaj sieci', 'rodzaje sieci', 'rodzajów sieci')}`,
      F.mpzp && (F.mpzp.found ? 'plan miejscowy' : 'brak planu miejscowego')].filter(Boolean);
    return `<label class="f">Droga<select data-doc="road">${opts(D.ROADS, d.road)}</select></label>
      <label class="f">Rodzaj robót<select data-doc="work">${opts(D.WORKS, d.work)}</select></label>
      <label class="f">Tryb<select data-doc="proc">${opts(Object.fromEntries(Object.entries(D.PROCS).filter(([k]) => k !== 'brak')), d.proc)}</select></label>
      <div class="dc-proc"><b>${esc(D.PROCS[p.key])}</b><p>${esc(p.why)}</p>${p.basis ? `<small>${esc(p.basis)}</small>` : ''}</div>
      <fieldset class="dc-ctx"><legend>Co jest na miejscu</legend>
        ${Object.entries(D.CTX).filter(([k]) => k !== 'row' || F.river).map(([k, [t, why]]) => `<label title="${esc(why)}"><input type="checkbox" data-ctx="${k}"${d.ctx[k] ? ' checked' : ''}> ${esc(t)}</label>`).join('')}
      </fieldset>
      <p class="hint">${auto.length ? `Z projektu program wie już: ${esc(auto.join(', '))}.` : 'Teren pobrany w oknie „Lokalizacja” uzupełni listę o sieci, powódź i plan miejscowy.'}</p>`;
  }

  const PAID = ['wniosek', 'zgłoszenie', 'umowa'];         // przy tych pozycjach pytanie o opłatę ma sens
  function itemHTML(x, scope, fee) {
    const isIn = [...scope].some(k => TENDER[k] === x.id);
    return `<li class="doc st${x.status}${x.main ? ' main' : ''}">
      <select class="doc-st" data-st="${x.id}" aria-label="Status: ${esc(x.title)}">${D.STATUS.map((t, i) => `<option value="${i}"${i === x.status ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <details data-id="${x.id}"${open.has(x.id) ? ' open' : ''}>
        <summary><span class="doc-t">${esc(x.title)}</span>${x.need === 'tak' ? '' : '<span class="tag maybe">sprawdź, czy potrzebne</span>'}${isIn ? '<span class="tag req">w przetargu</span>' : ''}${fee && fee.tag ? `<span class="doc-fee${fee.hi === 0 ? ' free' : ''}">${esc(fee.tag)}</span>` : ''}<span class="doc-w">${esc(x.where)}${x.term ? ` · ${esc(x.term)}` : ''}</span></summary>
        <div class="doc-b"><p>${esc(x.why)}</p>
          ${x.attach.length ? `<p class="doc-l">Załączniki</p><ul>${x.attach.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
          ${x.note ? `<p>${esc(x.note)}</p>` : ''}
          ${fee ? `<p><b>Opłata:</b> ${esc(fee.text)} <span class="doc-law">(${esc(fee.basis)})</span></p>` : PAID.includes(x.type) ? '<p><b>Opłata:</b> program jej nie zna, zapytaj adresata.</p>' : ''}
          <p class="doc-law">Podstawa: ${esc(x.basis)}</p>
          ${x.letter ? `<button type="button" class="btn small" data-letter="${x.id}">${ICON.word} ${x.letter === 'kip' ? 'Szkic karty (Word)' : 'Projekt pisma (Word)'}</button>` : ''}
        </div>
      </details></li>`;
  }

  function listHTML(m, list) {
    const s = D.docSummary(m, list), scope = (m.tender && m.tender.scope) || [], fees = docFees(m, list), sum = feeTotal(m, list, fees);
    return `<p class="dir-hint">Masz już część dokumentów na dysku? <button type="button" class="btn small" data-dtab="pliki">Sprawdź folder</button></p>
      ${s.next.length ? `<div class="dc-next"><b>Możesz zacząć od razu</b><div>${s.next.slice(0, 5).map(x => `<button type="button" data-jump="${x.id}">${esc(x.title)}</button>`).join('')}</div></div>` : ''}
      <div class="dc-fees"><b>Opłaty urzędowe: ${range(sum.lo, sum.hi)}</b><p>Tyle zostało do zapłacenia za pozycje potrzebne na pewno, bez cen projektanta i geodety.${sum.open.length ? ` Bez kwoty: ${esc(sum.open.join(', ').toLowerCase())}.` : ''}${sum.proxy ? ` ${esc(sum.proxy)}` : ''}</p></div>
      ${D.STAGES.map(([k, name, desc]) => {
        const xs = list.filter(x => x.stage === k);
        if (!xs.length) return '';
        return `<section class="dc-stage"><h3>${name} <small>${desc}</small><span>${xs.filter(x => x.status === 3).length}/${xs.length}</span></h3><ul>${xs.map(x => itemHTML(x, scope, fees[x.id])).join('')}</ul></section>`;
      }).join('')}
      <details class="dc-acts"><summary>Akty prawne, z których korzysta lista (sprawdzone ${D.LAW_DATE})</summary><ul>${D.ACTS.map(([, n, p]) => `<li>${esc(n)} — ${esc(p)}</li>`).join('')}</ul></details>
      <p class="hint">Lista pomaga zaplanować koncepcję. Zakres dla konkretnej sprawy potwierdza urząd.</p>`;
  }

  // podziałka: co miesiąc, a przy długim harmonogramie co 2–3 miesiące
  function monthTicks(start, T) {
    const every = T > 900 ? 3 : T > 450 ? 2 : 1, ticks = [], t = new Date(start);
    t.setDate(1); t.setMonth(t.getMonth() + 1);
    for (; (t - start) / 864e5 < T; t.setMonth(t.getMonth() + every)) ticks.push([(t - start) / 864e5, t.toLocaleDateString('pl-PL', { month: 'short' }).replace('.', ''), t.getMonth() < every ? t.getFullYear() : '']);
    return ticks;
  }
  const monthYear = d => d.toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' });

  function buildHTML(m) {
    const B = buildPlan(m), T = B.total;
    if (!T) return '<p class="dc-empty">Wszystkie roboty mają wpisane 0 tygodni.</p>';
    const pc = v => (v / T * 100).toFixed(2) + '%', ticks = monthTicks(B.start, T), all = Math.round((B.end - B.begin) / 864e5), cold = [];
    if (B.winter) for (let i = 0, s = -1; i <= T; i++) { const w = i < T && isWinter(D.addDays(B.start, i)); if (w && s < 0) s = i; if (!w && s >= 0) { cold.push([s, i]); s = -1; } }
    const top = Math.max(...B.years.map(y => y.value));
    return `<div class="tl-head"><div><span>Razem do końca robót</span><b>ok. ${months(all)}</b><small>zgody ${B.permits ? months(B.permits) : 'gotowe'}, wykonawca i roboty ${months(T)}, koniec około ${monthYear(B.end)}</small></div></div>
      <label class="chk tl-maybe"><input type="checkbox" data-winter${B.winter ? ' checked' : ''}> przerwa zimowa: bez betonu, izolacji i asfaltu od 15 grudnia do 1 marca</label>
      <p class="tl-key"><span><i class="k-prep"></i>roboty</span><span><i class="k-crit"></i>opóźnia całość</span>${cold.length ? '<span><i class="k-cold"></i>zima</span>' : ''}</p>
      <div class="tl build"><div class="tl-row tl-axis"><span></span><span></span><div class="tl-track">${ticks.map(([x, l, y]) => `<em style="left:${pc(x)}">${l}${y ? `<b>${y}</b>` : ''}</em>`).join('')}</div></div>
        ${B.rows.map(r => `<div class="tl-row${r.crit ? ' crit' : ''}">
          <span class="tl-n" title="${esc(r.title + (r.how ? ': ' + r.how : ''))}">${esc(r.title)}</span>
          <label class="tl-w" title="${esc(r.how || 'Założenie')}"><input type="number" min="0" max="104" step="1" value="${r.weeks}" data-weeks="${r.id}" aria-label="Tygodnie: ${esc(r.title)}"${r.user ? ' class="custom"' : ''}> tyg.</label>
          <div class="tl-track">${cold.map(([a, b]) => `<s style="left:${pc(a)};width:${pc(b - a)}"></s>`).join('')}${ticks.map(([x]) => `<u style="left:${pc(x)}"></u>`).join('')}
            ${r.e > r.s ? `<i class="b-prep" style="left:${pc(r.s)};width:${pc(r.e - r.s)}" title="${D.addDays(B.start, r.s).toLocaleDateString('pl-PL')} – ${D.addDays(B.start, r.e).toLocaleDateString('pl-PL')}${r.paused ? `, w tym ${r.paused} dni przerwy zimowej` : ''}"></i>` : ''}</div></div>`).join('')}</div>
      <h3>Ile pieniędzy w którym roku</h3>
      <div class="yr">${B.years.map(y => `<div><b>${y.year}</b><span><i style="width:${(y.value / top * 100).toFixed(1)}%"></i></span><em>${Math.round(y.value).toLocaleString('pl-PL')} zł</em></div>`).join('')}</div>
      <p class="hint">Koszt robót netto z rezerwą, rozłożony na dni trwania robót. Tygodnie liczą się z ilości betonu, stali i powierzchni przy założonych wydajnościach (dwie brygady przy podporach). Wpisz własne, jeśli znasz lepsze; puste pole przywraca wyliczone. Czekania na pozwolenie na użytkowanie tu nie ma.</p>`;
  }

  function timeHTML(m, list) {
    const S = D.schedule(m, list), T = S.max;
    if (!T) return '<p class="dc-empty">Dla tego obiektu nie ma już na co czekać.</p>';
    const pc = v => (v / T * 100).toFixed(2) + '%';
    const ticks = monthTicks(S.start, T);
    const end = D.addDays(S.start, S.total), rows = [...S.rows].sort((a, b) => a.s - b.s || a.e - b.e);
    return `<div class="tl-head"><div><span>Do zgody na budowę</span><b>${S.total ? `ok. ${months(S.total)}` : 'gotowe'}</b><small>koniec około ${end.toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })}</small></div>
        <label class="f">Start prac<input type="date" data-start value="${esc((m.docs && m.docs.start) || '')}"></label></div>
      <label class="chk tl-maybe"><input type="checkbox" data-maybe${m.docs && m.docs.maybe ? ' checked' : ''}> licz też pozycje „sprawdź, czy potrzebne”${S.skipped ? ` (pominięto ${S.skipped})` : ''}</label>
      <p class="tl-key"><span><i class="k-prep"></i>przygotowanie</span><span><i class="k-wait"></i>czekanie na urząd (założenie)</span><span><i class="k-law"></i>termin z ustawy</span><span><i class="k-crit"></i>opóźnia całość</span></p>
      <div class="tl"><div class="tl-row tl-axis"><span></span><span></span><div class="tl-track">${ticks.map(([x, l, y]) => `<em style="left:${pc(x)}">${l}${y ? `<b>${y}</b>` : ''}</em>`).join('')}</div></div>
        ${rows.map(r => `<div class="tl-row${r.crit ? ' crit' : ''}${r.status === 3 ? ' done' : ''}">
          <span class="tl-n" title="${esc(r.title)}">${esc(r.title)}</span>
          <label class="tl-w" title="Ile tygodni zajmie przygotowanie"><input type="number" min="0" max="104" step="1" value="${r.prep}" data-weeks="${r.id}" aria-label="Tygodnie przygotowania: ${esc(r.title)}"${r.prepUser ? ' class="custom"' : ''}> tyg.</label>
          <div class="tl-track">${ticks.map(([x]) => `<u style="left:${pc(x)}"></u>`).join('')}
            ${r.p > r.s ? `<i class="b-prep" style="left:${pc(r.s)};width:${pc(r.p - r.s)}"></i>` : ''}
            ${r.e > r.p ? `<i class="${r.law ? 'b-law' : 'b-wait'}" style="left:${pc(r.p)};width:${pc(r.e - r.p)}" title="${r.law ? 'Termin z ustawy' : 'Założenie'}: ${r.e - r.p} dni"></i>` : ''}
            ${r.e === r.s ? `<i class="b-dot" style="left:${pc(r.s)}"></i>` : ''}</div></div>`).join('')}</div>
      <p class="hint">Czasy przygotowania i czekania bez terminu ustawowego to założenia: wpisz własne tygodnie. Terminy z ustawy liczą się od kompletnego wniosku, a uzupełnienia i odwołania je wydłużają. Pozycje „gotowe” nie zajmują już czasu.</p>`;
  }

  function netsHTML(m) {
    const c = N.netCollisions(m), kinds = N.netKinds(m), pub = D.ROADS[D.cleanDocs(m.docs).road].pub;
    const piers = [...new Set(c.filter(n => n.pier != null && (n.level === 'fund' || n.level === 'wykop')).map(n => n.pier))];
    return `<svg id="netsElev" class="nets-elev drawing" aria-label="Widok z boku z sieciami i wykopami"></svg>
      <p class="hint">Przerywana linia: wykop ze skarpą 1:1 i 1 m miejsca do pracy (założenie). Kolorowy pas: niepewność położenia z GESUT.</p>
      ${piers.length ? `<div class="nets-fix">${piers.map(i => `<button type="button" class="btn small" data-shift="${i}">Przesuń podporę P${i + 1} poza sieci</button>`).join('')}</div>` : ''}
      ${c.length ? `<div class="var-wrap"><table class="nets-tab"><thead><tr><th>Sieć</th><th>Położenie</th><th>Ocena</th><th>Co zrobić</th><th></th></tr></thead><tbody>
        ${c.map(n => `<tr><td class="nets-n"><i class="net-sw" style="background:${n.color}"></i>${esc(n.label)}${n.name ? `<small>${esc(n.name)}</small>` : ''}</td>
          <td>${n.src === 'gesut' ? `${fmt(n.x0, 0)}–${fmt(n.x1, 0)} m<small>GESUT</small>` : `${fmt(n.x)} m<small>${n.over ? 'napowietrzna' : n.depth == null ? 'głębokość nieznana' : `${fmt(n.depth)} m pod terenem`}</small>`}</td>
          <td><span class="lv ${N.NET_LEVELS[n.level].cls}">${N.NET_LEVELS[n.level].label}</span><small>${esc(n.where)}</small></td><td>${esc(n.todo)}</td>
          <td>${n.src === 'reczna' ? `<button type="button" class="btn small ghost" data-del-net="${n.id}">Usuń</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="dc-empty">Program nie zna tu żadnej sieci. Pobierz je z Geoportalu w oknie „Lokalizacja” albo dodaj niżej z mapy do celów projektowych.</p>'}
      <form id="netForm" class="nets-add"><b>Dodaj sieć</b>
        <label class="f">Rodzaj<select name="kind">${UTIL_KINDS.map(k => `<option value="${k.key}"${k.key === netForm.kind ? ' selected' : ''}>${k.label}</option>`).join('')}</select></label>
        <label class="f">Od początku obiektu [m]<input name="x" type="number" step="0.1" required value="${esc(netForm.x)}"></label>
        <label class="f">Głębokość [m]<input name="depth" type="number" step="0.1" min="0" max="30" placeholder="nieznana" value="${esc(netForm.depth)}"></label>
        <label class="f">Opis<input name="name" maxlength="60" placeholder="np. DN160 PE" value="${esc(netForm.name)}"></label>
        <label class="chk"><input type="checkbox" name="over"${netForm.over ? ' checked' : ''}> napowietrzna</label>
        <button class="btn">Dodaj</button></form>
      ${kinds.length ? `<h3>Pisma do właścicieli sieci</h3><div class="nets-let">${kinds.map(k => `<button type="button" class="btn small" data-letter="siec-${k.kind}">${ICON.word} ${esc(k.label)}</button>`).join('')}</div>` : ''}
      <h3>Kto płaci za przełożenie sieci</h3>
      <p class="nets-pay">${pub ? 'To zależy od tego, na jakiej podstawie sieć leży w pasie drogowym. Jeśli na zezwoleniu zarządcy drogi, koszt przełożenia przy budowie, przebudowie lub remoncie ponosi właściciel sieci (ustawa o drogach publicznych art. 39 ust. 5; dla telekomunikacji osobne zasady w ust. 5a). Przy skrzyżowaniu drogi z istniejącą siecią koszt przywrócenia ponosi zarządca drogi, a ulepszenia właściciel (art. 32 ust. 3 i 4). Dlatego w piśmie warto zapytać o decyzję lub umowę.'
        : 'Droga jest wewnętrzna, więc przepisy o pasie drogowym nie działają. Decyduje umowa albo służebność przesyłu z właścicielem sieci.'}</p>`;
  }

  function render() {
    if (!dlg.open) return;
    const m = getModel(), list = D.docList(m), s = D.docSummary(m, list), main = $('.dc-main'), top = main.scrollTop;
    $('#docsProg').innerHTML = `<b>${s.done}</b> z ${s.n} gotowe${s.wip ? `, ${s.wip} w toku` : ''}`;
    $('#docsBar').style.width = s.pct + '%';
    dlg.querySelectorAll('.dc-tabs [data-dtab]').forEach(b => { const on = b.dataset.dtab === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    dlg.dataset.tab = tab;
    $('.dc-side').innerHTML = sideHTML(m);
    main.innerHTML = tab === 'lista' ? listHTML(m, list) : tab === 'czas' ? timeHTML(m, list) : tab === 'budowa' ? buildHTML(m) : tab === 'pliki' ? folder.html() : netsHTML(m);
    main.scrollTop = top;
    if (tab === 'sieci') renderElevation($('#netsElev'), m, null, { showMoments: false, interactive: false, dig: true });
  }

  const folder = setupFolder({ dlg, toast, safeName, openTender, openProject, getList: () => D.docList(getModel()), getName: () => getModel().name, render: () => { if (tab === 'pliki') render(); },
    applyStatus: st => change(m => { Object.assign(m.docs.status, st); }) });

  dlg.addEventListener('toggle', e => { const d = e.target.closest && e.target.closest('details[data-id]'); if (d) d.open ? open.add(d.dataset.id) : open.delete(d.dataset.id); }, true);
  dlg.addEventListener('change', e => {
    const t = e.target, v = t.dataset;
    if (v.doc) change(m => { m.docs[v.doc] = t.value; });
    else if (v.ctx) change(m => { m.docs.ctx[v.ctx] = t.checked; });
    else if (v.st) change(m => { m.docs.status[v.st] = Number(t.value); });
    else if (v.weeks) change(m => { if (t.value === '') delete m.docs.weeks[v.weeks]; else m.docs.weeks[v.weeks] = Number(t.value); });
    else if ('maybe' in v) change(m => { m.docs.maybe = t.checked; });
    else if ('winter' in v) change(m => { m.docs.winter = t.checked; });
    else if ('start' in v) change(m => { m.docs.start = t.value; });
    else if (t.form && t.form.id === 'netForm') netForm[t.name] = t.type === 'checkbox' ? t.checked : t.value;
  });
  dlg.addEventListener('submit', e => {
    if (e.target.id !== 'netForm') return;
    e.preventDefault();
    const f = new FormData(e.target), x = f.get('x');
    if (x === '' || !Number.isFinite(Number(x))) return toast('Wpisz odległość od początku obiektu w metrach.');
    if ((getModel().nets || []).length >= 30) return toast('Maksymalnie 30 sieci.');
    netForm = { kind: f.get('kind'), x: '', depth: '', over: false, name: '' };
    change(m => { const id = Math.max(0, ...m.nets.map(n => Number(n.id.slice(1)) || 0)) + 1; m.nets.push({ id: 'r' + id, kind: f.get('kind'), x: Number(x), depth: f.get('depth'), over: f.get('over') === 'on', name: f.get('name') }); });
  });
  dlg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const v = b.dataset, m = getModel();
    if (v.dtab) { tab = v.dtab; $('.dc-main').scrollTop = 0; render(); }
    else if (v.jump) { open.add(v.jump); render(); const d = $(`details[data-id="${v.jump}"]`); if (d) { d.scrollIntoView({ block: 'center' }); d.querySelector('summary').focus({ preventScroll: true }); } }
    else if (v.letter) {
      const item = D.docList(m).find(x => x.id === v.letter), rtf = item && P.letterRtf(m, item);
      if (rtf) { download(`${safeName()}_${v.letter}.rtf`, rtf, 'application/rtf'); toast('Zapisano projekt pisma. Otwórz w Wordzie i uzupełnij pola w nawiasach.', 4500); }
    } else if (v.delNet) change(mm => { mm.nets = mm.nets.filter(n => n.id !== v.delNet); });
    else if (v.shift) {
      const r = N.shiftPier(m, Number(v.shift));
      if (!r) return toast('Nie ma bezpiecznego miejsca w pobliżu: przesunięcie wpada w inną sieć albo psuje kontrole. Przełóż sieć lub zmień układ przęseł.', 6000);
      setModel(r.m); render();
      toast(`Podpora P${Number(v.shift) + 1} przesunięta o ${fmt(Math.abs(r.dx))} m w ${r.dx > 0 ? 'prawo' : 'lewo'}. Cofniesz to przyciskiem „Cofnij”.`, 5000);
    } else if (v.exp === 'word') { download(`${safeName()}_dokumenty.rtf`, P.checklistRtf(m), 'application/rtf'); toast('Zapisano listę dokumentów (Word).'); }
    else if (v.exp === 'csv') { download(`${safeName()}_dokumenty.csv`, P.checklistCsv(m), 'text/csv'); toast('Zapisano listę dokumentów (Excel).'); }
    else if (v.exp === 'ics') { download(`${safeName()}_terminy.ics`, calendarIcs(m), 'text/calendar'); toast('Zapisano terminy zgód i robót. Otwórz plik, a kalendarz doda je z przypomnieniem tydzień wcześniej.', 5000); }
    else if (v.exp === 'pakiet') { download(`${safeName()}_pakiet_pism.rtf`, P.packageRtf(m), 'application/rtf'); toast('Zapisano wszystkie projekty pism w jednym pliku.', 4500); }
  });

  const show = (t = 'lista') => { tab = t; if (!dlg.open) dlg.showModal(); render(); };
  document.addEventListener('click', e => { const b = e.target.closest('[data-open-docs]'); if (b) show(b.dataset.openDocs); });
  return { show, render };
}
