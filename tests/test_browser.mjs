// Test edytora w prawdziwej przeglądarce (Chromium bez okna).
// Uruchom: bash tests/run_browser.sh  (sam startuje serwer na 127.0.0.1:8765)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'fs';
import os from 'os';

const BASE = 'http://127.0.0.1:8765';
const OUT = new URL('./screens/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const exe = `${os.homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;

let fails = 0;
const ok = (name, v, extra = '') => { console.log(`${v ? 'OK  ' : 'FAIL'} ${name} ${extra}`); if (!v) fails++; };

const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
// Prawy panel pokazuje Parametry (jedna kategoria naraz) albo Wyniki. Zanim test wpisze coś w pole albo sprawdzi,
// czy jest widoczne, otwieramy miejsce z tym elementem — tak jak zrobiłby to użytkownik (window.__qm.reveal).
const reveal = async sel => {
  if (typeof sel !== 'string') return;
  const m = /data-key="([^"]+)"/.exec(sel);
  const css = sel.split(' >> ')[0];   // „>> nth=0” to składnia Playwrighta, nie CSS
  await page.evaluate(k => { try { return window.__qm && window.__qm.reveal(k); } catch (e) { return false; } }, m ? m[1] : css).catch(() => {});
};
for (const fn of ['fill', 'selectOption', 'isVisible', 'click', 'press']) {
  const orig = page[fn].bind(page);
  // isVisible odsłania tylko pola formularza (kategorię parametrów) — inaczej samo sprawdzenie przełączałoby zakładki wyników
  page[fn] = async (sel, ...rest) => { if (fn !== 'isVisible' || /data-key=/.test(sel)) await reveal(sel); return orig(sel, ...rest); };
}
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
// błędy ładowania z zewnętrznych usług (Geoportal, Wody Polskie bywają przeciążone — aplikacja ponawia) nie są błędami aplikacji
page.on('console', m => {
  if (m.type() !== 'error') return;
  const url = (m.location() && m.location().url) || '';
  if (/Failed to load resource/.test(m.text()) && !url.startsWith(BASE)) return;
  errors.push('console: ' + m.text() + (url ? ` [${url.slice(0, 80)}]` : ''));
});

// OpenStreetMap (Overpass) w testach zawsze podstawiony sztucznymi danymi — test nie odpytuje cudzego serwera.
// Sztuczna okolica mostu w Gostycynie: droga ukośna (10° od wschodu) przecina rzekę „Testowa” (pas wody 20 m) w punkcie C.
const OSM_C = { lat: 53.5130777, lon: 17.8850502 };
const osmFixture = (() => {
  const kx = 111320 * Math.cos(OSM_C.lat * Math.PI / 180), ky = 110540;
  const ll = (x, y) => ({ lat: OSM_C.lat + y / ky, lon: OSM_C.lon + x / kx });
  const a = 10 * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
  const road = [-150, -60, 0, 60, 150].map(s => ll(s * ux, s * uy));
  const river = [-200, -50, 50, 200].map(y => ll(2 * Math.sin(y / 40), y));
  const water = [ll(-10, -200), ll(-10, 200), ll(10, 200), ll(10, -200), ll(-10, -200)];
  return { elements: [
    { type: 'way', id: 1, tags: { highway: 'tertiary', name: 'Testowa droga', ref: '1038C' }, geometry: road },
    { type: 'way', id: 2, tags: { waterway: 'river', name: 'Testowa' }, geometry: river },
    { type: 'way', id: 3, tags: { natural: 'water', water: 'river' }, geometry: water },
  ] };
})();
let overpassCalls = 0;
for (const host of ['**/overpass-api.de/**', '**/maps.mail.ru/**'])
  await ctx.route(host, route => { overpassCalls++; route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(osmFixture) }); });

async function dragHandle(selector, dx, dy = 0) {
  // rysunek bywa właśnie przerysowywany (np. po zmianie rozmiaru) — wtedy element znika na chwilę; ponów
  let box = null;
  for (let i = 0; i < 10 && !box; i++) {
    await page.waitForTimeout(150);
    box = await page.locator(selector).first().boundingBox().catch(() => null);
  }
  if (!box) throw new Error('Nie znaleziono uchwytu: ' + selector);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + dx * i / 8, y + dy * i / 8);
  await page.mouse.up();
}

// ---------- Strona startowa ----------
await page.goto(BASE + '/index.html');
await page.waitForTimeout(500);
const t0 = await page.textContent('#dTotal');
ok('landing: koszt w demo', /zł/.test(t0), t0);
const s0 = await page.textContent('#dSpans');
await dragHandle('#demoElev [data-handle="pier"]', -60);
const s1 = await page.textContent('#dSpans');
const t1 = await page.textContent('#dTotal');
ok('landing: przeciągnięcie podpory zmienia przęsła', s0 !== s1, `${s0} -> ${s1}`);
ok('landing: i koszt', t0 !== t1, `${t0} -> ${t1}`);
ok('landing: 8 kart szablonów (z przepustem, ramą i skrzynką)', (await page.locator('.tpl-card').count()) === 8);
ok('landing: sekcja „Dla kogo” (10 funkcji) i przycisk „Zgłoś uwagę” do GitHub Issues',
  (await page.locator('#dla-kogo dt').count()) === 10 && ((await page.getAttribute('#uwagi a.btn', 'href')) || '').startsWith('https://github.com/karolmati22-cmd/quickmost/issues/new'));
await page.waitForFunction(() => window.__demo3d, null, { timeout: 15000 }).catch(() => {});
ok('landing: żywy model 3D', await page.evaluate(() => !!window.__demo3d && document.querySelector('#demo3d canvas').width > 200));
await page.click('#demoRide'); await page.waitForTimeout(1500);
ok('landing: ciężarówka jedzie, widać ugięcie', /mm/.test(await page.textContent('#dM')) && await page.evaluate(() => !!document.querySelector('#demoElev #ride .rd-defl')));
await page.click('#demoRide');
ok('landing: po zatrzymaniu wraca moment', /kNm/.test(await page.textContent('#dM')) && await page.evaluate(() => !document.querySelector('#demoElev #ride')));
ok('landing: krój Overpass wczytany', await page.evaluate(() => document.fonts.check('16px Overpass', 'Zażółć')));
await page.screenshot({ path: OUT + 'landing.png', fullPage: true });

// ---------- Edytor ----------
await page.goto(BASE + '/app.html');
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/app.html');
await page.waitForTimeout(1200);
const cost = await page.textContent('#costTotal');
ok('edytor: koszt policzony', /zł/.test(cost), cost);
ok('edytor: kontrole są', (await page.locator('#checks li').count()) > 0);
// model z błędem (chodnik 0,8 m) i ostrzeżeniem (bariera bez chodnika, opaska 0,5 < 0,75 m) — żeby sortowanie miało co sortować
const mBefore = await page.evaluate(() => JSON.stringify(window.__qm.model));
await page.evaluate(() => window.__qm.setModel({ ...window.__qm.model, sidewalkL: 0.8, sidewalkR: 0, lanes: 2, shoulder: 0.5 }));
await page.waitForTimeout(300);
const lv = await page.$$eval('#checks li', ls => ls.map(l => l.className));
const rk = { err: 0, warn: 1, ok: 2 };
ok('kontrole: najpierw błędy, potem ostrzeżenia, na końcu „w porządku”', lv.includes('err') && lv.includes('warn') && lv.every((c, i) => i === 0 || rk[lv[i - 1]] <= rk[c]), lv.join(','));
// lista kontroli jest w inspektorze „Wyniki”: otwiera ją przycisk z licznikami w pasku stanu
await page.click('#sbChecks');
ok('pasek stanu: liczniki kontroli otwierają Wyniki → Kontrole',
  (await page.getAttribute('.inspector', 'data-mode')) === 'results' && await page.isVisible('#checks') &&
  Number(await page.textContent('#sbErr')) === lv.filter(c => c === 'err').length);
await page.check('#onlyIssues');
const visOk = await page.$$eval('#checks li.ok', ls => ls.filter(l => l.offsetParent !== null).length);
const visIss = await page.$$eval('#checks li.warn, #checks li.err', ls => ls.filter(l => l.offsetParent !== null).length);
ok('kontrole: „tylko uwagi” ukrywa pozycje w porządku', visOk === 0 && visIss === lv.filter(c => c !== 'ok').length, `${visOk}/${visIss}`);
await page.uncheck('#onlyIssues');
await page.evaluate(s => window.__qm.setModel(JSON.parse(s)), mBefore);
await page.waitForTimeout(300);
ok('edytor: tabela kosztów', (await page.locator('#boq tbody tr').count()) > 5);

// 3D: czy canvas coś narysował (nie jest jednolity)
if (errors.length) console.log('Błędy do tej pory:', errors);
const uniq = await page.evaluate(() => {
  const c = document.querySelector('#view3d canvas');
  if (!c) return 0;
  const tmp = document.createElement('canvas'); tmp.width = 60; tmp.height = 40;
  const g = tmp.getContext('2d'); g.drawImage(c, 0, 0, 60, 40);
  const d = g.getImageData(0, 0, 60, 40).data; const s = new Set();
  for (let i = 0; i < d.length; i += 4) s.add(d[i] >> 3 << 10 | d[i + 1] >> 3 << 5 | d[i + 2] >> 3);
  return s.size;
});
ok('edytor: 3D coś rysuje', uniq > 20, `(${uniq} kolorów)`);
await page.screenshot({ path: OUT + 'app_start.png' });

// przeciągnięcie podpory
const before = await page.evaluate(() => window.__qm.model.spans.slice());
await dragHandle('#elev [data-handle="pier"]', 80);
const after = await page.evaluate(() => window.__qm.model.spans.slice());
const sum = a => a.reduce((x, y) => x + y, 0);
ok('edytor: podpora przesunięta', before[0] !== after[0], `${before} -> ${after}`);
ok('edytor: długość mostu bez zmian', Math.abs(sum(before) - sum(after)) < 1e-6);
ok('edytor: pokazano różnicę kosztu', ((await page.textContent('#costDelta')) || '').includes('zł'), await page.textContent('#costDelta'));
await page.screenshot({ path: OUT + 'app_after_drag.png' });

// niweleta w górę
const dl0 = await page.evaluate(() => window.__qm.model.deckLevel);
await dragHandle('#elev [data-handle="deck"]', 0, -40);
const dl1 = await page.evaluate(() => window.__qm.model.deckLevel);
ok('edytor: niweleta podniesiona', dl1 > dl0, `${dl0} -> ${dl1}`);

// cofnij x2
await page.click('#btnUndo'); await page.click('#btnUndo');
const undone = await page.evaluate(() => window.__qm.model.spans.slice());
ok('edytor: Cofnij przywraca przęsła', JSON.stringify(undone) === JSON.stringify(before), `${undone}`);

// zmiana typu w formularzu
await page.selectOption('[data-key="type"]', 'zespolony');
await page.waitForTimeout(300);
ok('edytor: typ zespolony -> stal konstrukcyjna w zestawieniu', (await page.textContent('#boq')).includes('Stal konstrukcyjna'));

// nowy układ: zakładki wyników, licznik ostrzeżeń, menu plików, zwijane sekcje
await page.click('[data-itab="results"]');
ok('wyniki: na starcie zakładka Kontrole', await page.isVisible('#checks') && !(await page.isVisible('#boq')));
await page.click('[data-rtab="cost"]');
ok('wyniki: zakładka Koszt pokazuje zestawienie, koszt zostaje u góry', await page.isVisible('#boq') && await page.isVisible('#costTotal') && !(await page.isVisible('#checks')));
const nWarnErr = await page.locator('#checks li.warn, #checks li.err').count();
ok('wyniki: licznik przy „Kontrole” = liczba ostrzeżeń i błędów', (await page.textContent('#checkBadge')) === (nWarnErr ? String(nWarnErr) : ''), `${await page.textContent('#checkBadge')} / ${nWarnErr}`);
ok('menu plików: zamknięte na starcie', !(await page.isVisible('#btnCsv')));
await page.click('#btnFile');
ok('menu plików: otwiera się pod przyciskiem', await page.isVisible('#btnCsv') && await page.isVisible('#btnDxf') && await page.isVisible('#btnSave'));
await page.screenshot({ path: OUT + 'app_menu_pliki.png' });
await page.keyboard.press('Escape');
ok('menu plików: Escape zamyka', !(await page.isVisible('#btnCsv')));
await page.click('[data-itab="params"]');
ok('inspektor: „Parametry” chowa wyniki, koszt zostaje w pasku stanu', !(await page.isVisible('#boq')) && await page.isVisible('#costTotal') && await page.isVisible('.panel.params'));
await page.click('.rail-b[data-ptab="przekroj"]');
ok('panel: kategoria „Przekrój” pokazuje pasy, chowa niweletę', await page.locator('[data-key="lanes"]').isVisible() && !(await page.locator('[data-key="deckLevel"]').isVisible()));
await page.click('.rail-b[data-ptab="grunt"]');
ok('panel: kategoria „Grunt” z osiadaniem; jednostka w polu', await page.locator('[data-key="settlement"]').isVisible()
  && (await page.getAttribute('.inp:has([data-key="settlement"])', 'data-u')) === 'mm');
await page.click('.rail-b[data-ptab="ustroj"]');
ok('panel: kategoria zapamiętana w przeglądarce', (await page.evaluate(() => localStorage.getItem('qm-ptab'))) === 'ustroj');

// własna cena
await page.fill('[data-price="beton"]', '2500');
await page.press('[data-price="beton"]', 'Enter');
await page.waitForTimeout(200);
ok('edytor: własna cena zapisana', await page.evaluate(() => window.__qm.model.prices.beton === 2500));

// szablon kładki
await page.click('#btnTemplates');
await page.click('[data-tpl="kladka"]');
await page.waitForTimeout(800);
ok('edytor: szablon kładki', await page.evaluate(() => window.__qm.model.type === 'kladka'));
ok('edytor: przy kładce ukryte pasy ruchu', !(await page.isVisible('[data-key="lanes"]')));
await page.screenshot({ path: OUT + 'app_kladka.png' });

// most przez rzekę + widok 3D
await page.click('#btnTemplates');
await page.click('[data-tpl="rzeka"]');
await page.click('.seg-b[data-view="3d"]');
await page.waitForTimeout(800);
await page.screenshot({ path: OUT + 'app_rzeka_3d.png' });
await page.click('.seg-b[data-view="plan"]');
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + 'app_rzeka_plan.png' });
await page.click('.seg-b[data-view="all"]');

// link: projekt w adresie
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
await page.click('#btnShare');
const url = page.url();
const p2 = await ctx.newPage();
await p2.goto(url);
await p2.waitForTimeout(800);
const same = await p2.evaluate(() => JSON.stringify(window.__qm.model));
const orig = await page.evaluate(() => JSON.stringify(window.__qm.model));
ok('edytor: link odtwarza ten sam projekt', same === orig);

// zapis lokalny przetrwa odświeżenie
await page.goto(BASE + '/app.html');
await page.waitForTimeout(800);
ok('edytor: projekt pamiętany po odświeżeniu', await page.evaluate(() => window.__qm.model.type === 'zespolony' && window.__qm.model.name === 'Most przez rzekę'));

// CSV
await page.click('#btnFile');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnCsv')]);
ok('menu plików: zamyka się po wyborze', !(await page.isVisible('#btnCsv')));
const path = await dl.path();
const csv = (await import('fs')).readFileSync(path, 'utf8');
ok('edytor: CSV ma średniki i sumę', csv.includes(';') && csv.includes('Razem netto'), dl.suggestedFilename());
ok('CSV: wycena projektu z fazami i brutto', csv.includes('Wycena projektu wg rozp. MRiT') && csv.includes('w tym: Projekt budowlany') && csv.includes('Projekt razem brutto'));
ok('CSV: zestawienie wyposażenia (łożyska, dylatacje, schody)', csv.includes('"Zestawienie wyposażenia"') && csv.includes('"Łożyska"') && csv.includes('Dylatacja') && csv.includes('Schody skarpowe dla obsługi'));

// walidacja: za szeroki pas i za krótkie przęsło są przycinane
await page.fill('[data-key="laneWidth"]', '50');
await page.press('[data-key="laneWidth"]', 'Enter');
await page.waitForTimeout(200);
ok('walidacja: pas 50 m -> 5 m', await page.evaluate(() => window.__qm.model.laneWidth === 5), await page.inputValue('[data-key="laneWidth"]'));
await page.fill('#spans input >> nth=0', '1');
await page.press('#spans input >> nth=0', 'Enter');
await page.waitForTimeout(200);
ok('walidacja: przęsło 1 m -> 3 m', await page.evaluate(() => window.__qm.model.spans[0] === 3), await page.inputValue('#spans input >> nth=0'));

// historia "cofnij" przetrwa odświeżenie
await page.reload();
await page.waitForTimeout(800);
await page.click('#btnUndo');
await page.waitForTimeout(200);
ok('historia po odświeżeniu: Cofnij przywraca przęsło', await page.evaluate(() => window.__qm.model.spans[0] === 40), JSON.stringify(await page.evaluate(() => window.__qm.model.spans)));

// zepsuty link nie wysypuje edytora
const p3 = await ctx.newPage();
await p3.goto(BASE + '/app.html#p=' + Buffer.from(JSON.stringify({ spans: ['x', -5, 1e9], lanes: 'abc', type: 'rakieta' })).toString('base64url'));
await p3.waitForTimeout(800);
ok('zepsuty link: model poprawiony', await p3.evaluate(() => { const m = window.__qm.model; return m.type === 'sprezony' && m.spans.length === 2 && m.spans[1] === 300 && m.lanes === 2; }),
  JSON.stringify(await p3.evaluate(() => window.__qm.model.spans)));
await p3.close();

// raport PDF
await page.evaluate(() => window.__qm_report());
await page.emulateMedia({ media: 'print' });
await page.evaluate(() => window.dispatchEvent(new Event('beforeprint'))); // jak przy prawdziwym drukowaniu
const img = await page.evaluate(() => { const i = document.querySelector('#report .r-3d'); return i ? [i.naturalWidth, i.naturalHeight] : null; });
ok('raport: obraz 3D ma sensowny rozmiar także podczas drukowania', img && img[0] > 200 && img[1] > 100, JSON.stringify(img));
const feeRep = await page.textContent('#report');
const rbRows = await page.$$eval('#rBearings tbody tr', rs => rs.length);
ok('raport: zestawienie wyposażenia', (await page.$$eval('#rEquip tbody tr', rs => rs.length)) >= 6);
ok('raport: zestawienie łożysk — wiersz na każdą linię podpór', rbRows === (await page.evaluate(() => window.__qm.model.spans.length)) + 1, String(rbRows));
ok('raport: wycena projektu (kategoria, fazy, brutto) zgodna z kartą w wynikach', feeRep.includes('Wycena projektu (dokumentacji)') && feeRep.includes('Projekt budowlany')
  && feeRep.includes('brutto') && feeRep.includes('Dz.U. 2021 poz. 2458'));
await page.pdf({ path: OUT + 'raport.pdf', format: 'A4', printBackground: true });
await page.emulateMedia({ media: 'screen' });
const pdfBytes = (await import('fs')).readFileSync(OUT + 'raport.pdf');
const pages = (pdfBytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
ok('raport PDF: powstał', pdfBytes.length > 20000, `${Math.round(pdfBytes.length / 1024)} kB, ${pages} str.`);
ok('raport PDF: 2–5 stron (z listą dokumentów)', pages >= 2 && pages <= 5);

// spadek podłużny: pole formularza i uchwyt lewego końca niwelety
await page.fill('[data-key="grade"]', '3');
await page.press('[data-key="grade"]', 'Enter');
// czekamy na wynik (do 5 s), a nie stałą pauzę — przeliczenie bywa wolniejsze
let gradeOk = await page.waitForFunction(() => window.__qm.model.grade === 3, null, { timeout: 5000 }).then(() => true, () => false);
if (!gradeOk) {   // rzadko pierwsze wpisanie ginie (pole odświeżane w trakcie przeliczania po raporcie) — druga próba
  await page.fill('[data-key="grade"]', '3');
  await page.press('[data-key="grade"]', 'Enter');
  gradeOk = await page.waitForFunction(() => window.__qm.model.grade === 3, null, { timeout: 5000 }).then(() => true, () => false);
}
ok('spadek: 3% zapisane', gradeOk, String(await page.evaluate(() => window.__qm.model.grade)));
const lev0 = await page.evaluate(() => window.__qm.model.deckLevel);
await dragHandle('#elev [data-handle="deckL"]', 0, -30);
const after2 = await page.evaluate(() => ({ d: window.__qm.model.deckLevel, g: window.__qm.model.grade }));
ok('spadek: lewy uchwyt podnosi lewy koniec i zmniejsza spadek', after2.d > lev0 && after2.g < 3, JSON.stringify(after2));
await page.screenshot({ path: OUT + 'app_spadek.png' });

// podpowiedź „?”
await page.click('.help[data-help="deckLevel"]');
ok('podpowiedź: dymek z wyjaśnieniem niwelety', ((await page.textContent('.help-pop')) || '').includes('Niweleta') && await page.isVisible('.help-pop'));
await page.keyboard.press('Escape');

// wykres kosztów
ok('wykres kosztów: 5 części', (await page.locator('#costChart li').count()) === 5);

// posadowienie na palach (runda 20)
{
  const t0 = await page.evaluate(() => window.__qm.model.found.soil);
  ok('pale: pole długości ukryte przy gruncie nośnym', t0 === 'katalog' && !(await page.isVisible('[data-key="found.pileL"]')));
  await page.selectOption('[data-key="found.soil"]', 'slaby');
  await page.waitForTimeout(300);
  ok('pale: grunt słaby -> pole długości, pale w kosztach i ostrzeżenie w kontrolach',
    await page.isVisible('[data-key="found.pileL"]') && (await page.locator('[data-price="pale"]').count()) === 1
    && ((await page.textContent('#checks')) || '').includes('pale wiercone'));
  await page.selectOption('[data-key="found.soil"]', 'katalog');
  await page.waitForTimeout(300);
}

// przepust z kart WR-M Z1 (runda 19)
await page.click('#btnTemplates');
await page.click('[data-tpl="przepust"]');
await page.waitForTimeout(600);
ok('przepust: szablon wczytany, pola mostu ukryte, pola przepustu widoczne',
  await page.evaluate(() => window.__qm.model.type === 'przepust' && document.body.classList.contains('is-culvert'))
  && !(await page.isVisible('#addSpan')) && await page.isVisible('#cvSize') && !(await page.isVisible('[data-key="girderH"]')));
ok('przepust: widok na wlot (otwór + głowica) i przekrój podłużny',
  (await page.locator('#elev .culvert-in').count()) === 1 && (await page.locator('#sect .culvert-in').count()) === 1 && (await page.locator('#elev .hidden-line').count()) > 1);
ok('przepust: wymiar dobrany z kart (Z1-3 2,0 × 1,5)', ((await page.textContent('#cvHint')) || '').includes('Z1-3: 2,0 × 1,5'), await page.textContent('#cvHint'));
ok('przepust: wykres kosztów 5 części, bez błędów w kontrolach', (await page.locator('#costChart li').count()) === 5 && (await page.locator('#checks li.err').count()) === 0);
await page.click('[data-rtab="statics"]');
ok('przepust: statyka z tablicy Z1-10 (M −100/+75)', ((await page.textContent('#statics')) || '').includes('Tab. Z1-10') && (await page.textContent('#statics')).includes('−100/+75'));
// hydraulika WR-M-12 (runda 20): szablon ma Q1% = 2 m³/s
ok('hydraulika: sekcja widoczna nad ciekiem, wynik pod polami i w statyce',
  await page.isVisible('[data-key="hydro.Q"]') && ((await page.textContent('#hyRes')) || '').includes('typ pracy')
  && ((await page.textContent('#statics')) || '').includes('Hydraulika Q1%'), await page.textContent('#hyRes'));
await page.fill('[data-key="hydro.Q"]', '10');
await page.press('[data-key="hydro.Q"]', 'Enter');
await page.waitForTimeout(300);
const hyId = await page.evaluate(async () => { const cv = await import('/js/culvert.js'); const C = await import('/js/calc.js'); const s = cv.culvertShape(window.__qm.model, C.geometry(window.__qm.model)); return s.it.id + ' v=' + s.hy.v.toFixed(2) + ' h=' + s.hy.head.toFixed(2); });
ok('hydraulika: Q1% 10 m³/s -> auto dobiera większy przepust (prędkość i spiętrzenie w normie)', !hyId.startsWith('skrzynkowy-2x1.5') && (await page.locator('#checks li.err').count()) === 0, hyId);
await page.fill('[data-key="hydro.Q"]', '2');
await page.press('[data-key="hydro.Q"]', 'Enter');
await page.waitForTimeout(300);
await page.selectOption('[data-key="obstacle.type"]', 'droga');
await page.waitForTimeout(300);
ok('hydraulika: nad drogą sekcja ukryta', !(await page.isVisible('[data-key="hydro.Q"]')));
await page.selectOption('[data-key="obstacle.type"]', 'rzeka');
await page.waitForTimeout(300);
await page.click('[data-rtab="checks"]');
const cd0 = await page.evaluate(() => window.__qm.model.deckLevel);
await dragHandle('#elev [data-handle="cdeck"]', 0, -60);
const cd1 = await page.evaluate(() => window.__qm.model.deckLevel);
ok('przepust: przeciągnięcie niwelety podnosi drogę', cd1 > cd0, `${cd0} -> ${cd1}`);
await page.selectOption('#cvSize', 'skrzynkowy-1x1');
await page.waitForTimeout(300);
ok('przepust: ręcznie za mały wymiar -> błąd światła', ((await page.textContent('#checks')) || '').includes('Światło 1 m < szerokość przeszkody'));
await page.selectOption('#cvKind', 'ramowy');
await page.waitForTimeout(300);
ok('przepust: zmiana rodzaju na ramę -> wymiar wraca do „auto”', await page.evaluate(() => window.__qm.model.culvert.kind === 'ramowy' && window.__qm.model.culvert.size === 'auto'));
const dxfC = await page.evaluate(async () => (await import('/js/dxf.js')).bridgeDXF(window.__qm.model));
ok('przepust: DXF bez NaN', dxfC.includes('Przekr') && !/NaN|undefined/.test(dxfC));
await page.screenshot({ path: OUT + 'app_przepust.png' });

// hydraulika mostu wg WR-M-12 (runda 21): Q0,5%, światło i spód nad wodą, przycisk „Dopasuj most”
await page.click('#btnTemplates');
await page.click('[data-tpl="gminny"]');
await page.waitForTimeout(500);
ok('hydraulika mostu: sekcja widoczna nad rzeką, bez Q — ostrzeżenie', await page.isVisible('[data-key="bhydro.Q"]') && ((await page.textContent('#checks')) || '').includes('Q0,5%'));
await page.fill('[data-key="bhydro.Q"]', '40'); await page.press('[data-key="bhydro.Q"]', 'Tab');
await page.fill('[data-key="bhydro.hm"]', '1.2'); await page.press('[data-key="bhydro.hm"]', 'Tab');
await page.fill('[data-key="bhydro.hw"]', '1.6'); await page.press('[data-key="bhydro.hw"]', 'Tab');
await page.fill('[data-key="bhydro.Bo"]', '18'); await page.press('[data-key="bhydro.Bo"]', 'Tab');
await page.waitForTimeout(300);
ok('hydraulika mostu: za krótki most -> błąd światła 5.3.1 i linia Q0,5% na elewacji',
  ((await page.textContent('#checks')) || '').includes('5.3.1') && (await page.locator('#checks li.err').count()) >= 1 && (await page.locator('#elev .water-q05').count()) === 1);
await page.click('#bhFit');
await page.waitForTimeout(400);
const fit = await page.evaluate(() => ({ L: window.__qm.model.spans.reduce((a, b) => a + b, 0), d: window.__qm.model.deckLevel }));
ok('hydraulika mostu: „Dopasuj most” wydłuża most i podnosi niweletę, błędów WR-M-12 brak', fit.L > 12 && fit.d > 3.5
  && !(await page.locator('#checks li.err').allTextContents()).some(t => t.includes('WR-M-12')), JSON.stringify(fit));
await page.selectOption('[data-key="bhydro.bed"]', 'nierozmywalne');
await page.waitForTimeout(200);
ok('hydraulika mostu: dno nierozmywalne pokazuje grunt dna, chowa fundament', await page.isVisible('#bhSoil') && !(await page.isVisible('#bhFund')));
await page.screenshot({ path: OUT + 'app_hydraulika_mostu.png' });

// arkusz koncepcji A3 (runda 21): rysunki w skali, tabliczka, dane i koszt
const sh = await page.evaluate(() => window.__qm_sheet());
const shTxt = await page.textContent('#sheet');
ok('arkusz A3: elewacja i przekrój w typowej skali, tabliczka z nazwą i skalą',
  [20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000].includes(sh.elev.S) && sh.sect.S > 0 && shTxt.includes('KONCEPCJA')
  && shTxt.includes('Most na drodze gminnej') && shTxt.includes(`1:${sh.elev.S}`), JSON.stringify(sh));
ok('arkusz A3: trzy rysunki z zawartością, koszt i uwagi', (await page.$$eval('#sheet svg.drawing', a => a.filter(s => s.childElementCount > 0).length)) === 3
  && shTxt.includes('zł') && (await page.locator('#sheet .r-checks li').count()) > 0);
const elevMM = await page.$eval('#sheet .sh-elev svg', s => ({ w: parseFloat(s.style.width), h: parseFloat(s.style.height), vb: s.getAttribute('viewBox').split(' ').map(Number) }));
ok('arkusz A3: szerokość i wysokość elewacji w mm = metry · 1000 / skala', Math.abs(elevMM.w - elevMM.vb[2] * 1000 / sh.elev.S) < 0.01
  && Math.abs(elevMM.h - elevMM.vb[3] * 1000 / sh.elev.S) < 0.01, JSON.stringify(elevMM));

// most płytowy z szablonu
await page.click('#btnTemplates');
await page.click('[data-tpl="plytowy"]');
await page.waitForTimeout(600);
ok('szablon płytowy: typ i ukryte pola dźwigarów', await page.evaluate(() => window.__qm.model.type === 'plytowy') && !(await page.isVisible('[data-key="girderCount"]')));
await page.screenshot({ path: OUT + 'app_plytowy.png' });

// nowe typy: rama zintegrowana (bez łożysk) i skrzynka sprężona
await page.click('#btnTemplates');
await page.click('[data-tpl="rama"]');
await page.waitForTimeout(600);
ok('rama: typ, brak symboli łożysk na elewacji, ukryty punkt stały',
  await page.evaluate(() => window.__qm.model.type === 'ramowy') && (await page.locator('#elev .brg-fixed, #elev .brg-free').count()) === 0
  && !(await page.isVisible('#jFixed')));
ok('rama: kontrola „bez łożysk” na liście', /Rama zintegrowana: bez łożysk/.test(await page.textContent('#checks')));
await page.click('#btnTemplates');
await page.click('[data-tpl="estakada"]');
await page.waitForTimeout(600);
ok('skrzynka: przekrój z komorą, etykieta „Liczba skrzynek”',
  (await page.locator('#sect path[fill-rule="evenodd"]').count()) === 1 && (await page.textContent('#nLbl')) === 'Liczba skrzynek');
await page.selectOption('[data-key="type"]', 'sprezony');
await page.waitForTimeout(300);
ok('zmiana skrzynka → belki: znika komora, wraca „Liczba dźwigarów”',
  (await page.locator('#sect path[fill-rule="evenodd"]').count()) === 0 && (await page.textContent('#nLbl')) === 'Liczba dźwigarów');
await page.click('#btnTemplates');            // z powrotem płytowy — na nim zapisujemy wariant poniżej
await page.click('[data-tpl="plytowy"]');
await page.waitForTimeout(500);

// warianty: zapisz dwa i porównaj
await page.click('#btnVariants');
await page.fill('#varName', 'Płytowy 10 m');
await page.click('#varSave');
await page.click('#varDialog form button');
// warianty należą do projektu, więc zmieniamy bieżący most, a nie wczytujemy szablonu
await page.evaluate(async () => { const { TEMPLATES } = await import('./js/model.js'); window.__qm.setModel(JSON.parse(JSON.stringify(TEMPLATES.find(t => t.id === 'gminny').model))); });
await page.waitForTimeout(500);
await page.click('#btnVariants');
await page.fill('#varName', 'Belkowy 12 m');
await page.click('#varSave');
const varCols = await page.locator('#varTable thead th').count();
ok('warianty: tabela z bieżącym + 2 wariantami', varCols === 4, `kolumny: ${varCols}`);
ok('warianty: zaznaczona najlepsza wartość', (await page.locator('#varTable td.best').count()) > 0);
await page.screenshot({ path: OUT + 'app_warianty.png' });
await page.click('[data-load]');
await page.waitForTimeout(400);
ok('warianty: wczytanie wariantu', await page.evaluate(() => window.__qm.model.type === 'plytowy'));

// „Znajdź tańszy układ przęseł” na wiadukcie
await page.click('#btnTemplates');
await page.click('[data-tpl="wiadukt"]');
await page.waitForTimeout(500);
const optBefore = await page.evaluate(() => JSON.stringify([window.__qm.model.type, window.__qm.model.spans]));
await page.click('#btnOpt');
await page.waitForFunction(() => document.querySelector('#optStatus').textContent.startsWith('Sprawdzono'), null, { timeout: 60000 });
const optRows = await page.locator('#optTable tbody tr').count();
ok('tańszy układ: lista wariantów (obecny + propozycje)', optRows >= 3, `wierszy ${optRows}: ${await page.textContent('#optStatus')}`);
ok('tańszy układ: pierwszy wariant tańszy od obecnego', (await page.getAttribute('#optTable tbody tr:nth-child(2) td:nth-child(4)', 'class')) === 'cheap');
await page.screenshot({ path: OUT + 'app_tanszy.png' });
await page.click('[data-opt-var="0"]');
ok('tańszy układ: dodanie do wariantów', (await page.textContent('[data-opt-var="0"]')) === 'dodano');
await page.click('[data-opt-load="0"]');
await page.waitForTimeout(500);
const optAfter = await page.evaluate(() => JSON.stringify([window.__qm.model.type, window.__qm.model.spans]));
ok('tańszy układ: wczytanie zmienia model, karta kosztu pokazuje oszczędność', optAfter !== optBefore && /−/.test(await page.textContent('#costDelta')), `${optBefore} -> ${optAfter}; ${await page.textContent('#costDelta')}`);
await page.keyboard.press('Control+z');
await page.waitForTimeout(400);
ok('tańszy układ: Ctrl+Z przywraca poprzedni układ', (await page.evaluate(() => JSON.stringify([window.__qm.model.type, window.__qm.model.spans]))) === optBefore);
await page.evaluate(() => window.__qm.setModel({ ...window.__qm.model, spans: [36, 18, 24] }));   // podpora na jezdni (x = 36 m)
await page.waitForTimeout(300);
ok('tańszy układ: przy błędzie przycisk proponuje naprawę', (await page.textContent('#optLbl')) === 'Układ bez błędów' && await page.evaluate(() => document.querySelector('#btnOpt').classList.contains('fix')));
await page.keyboard.press('Control+z');
await page.waitForTimeout(300);

// Lokalizacja z Geoportalu (prawdziwe usługi GUGiK): most Poniatowskiego w Warszawie
await page.click('#btnTemplates');
await page.click('[data-tpl="rzeka"]');
await page.waitForTimeout(400);
await page.click('#btnSite');
await page.waitForTimeout(800);
await page.evaluate(() => { window.__qm_site.addPoint(52.2318, 21.0400); window.__qm_site.addPoint(52.2335, 21.0520); });
await page.click('#siteFetch');
const geoOk = await page.waitForFunction(() => window.__qm_site.fetched, null, { timeout: 90000 }).then(() => true, () => false);
ok('geoportal: profil i działki pobrane', geoOk, await page.textContent('#siteStatus'));
await page.screenshot({ path: OUT + 'app_lokalizacja.png' });
if (geoOk) {
  await page.click('#siteApply');
  await page.waitForTimeout(1200);
  const st = await page.evaluate(() => ({ t: window.__qm.model.terrain && window.__qm.model.terrain.length, L: window.__qm.model.spans.reduce((a, b) => a + b, 0), p: window.__qm.model.site && window.__qm.model.site.parcels.length }));
  const sp = await page.evaluate(() => window.__qm.model.spans);
  ok('geoportal: teren wstawiony, długość ~841 m, działki zapisane', st.t > 100 && Math.abs(st.L - 841) < 2 && st.p > 0, JSON.stringify(st));
  ok('geoportal: przęsła dobrane do typu (≤ 1,2 × 80 m)', Math.max(...sp) <= 96, JSON.stringify(sp));
  const obw = await page.evaluate(() => window.__qm.model.obstacle);
  ok('geoportal: Wisła wykryta jako przeszkoda „rzeka”', obw.type === 'rzeka' && obw.width > 100, JSON.stringify(obw));
  ok('geoportal: elewacja z przewyższeniem pionowym', Number(await page.evaluate(() => document.querySelector('#elev').dataset.kv)) > 1);
  const wst = await page.evaluate(() => ({ grid: !!(window.__qm.model.site.grid && window.__qm.model.site.grid.h.length), flood: window.__qm.model.site.flood, mode: window.__qm.model.water.mode }));
  ok('geoportal: siatka terenu wokół mostu pobrana', wst.grid);
  // uzbrojenie terenu (KIUT) i plan miejscowy (KIMPZP) — prawdziwe usługi GUGiK
  const env = await page.evaluate(() => ({ u: window.__qm.model.site.utilities, p: window.__qm.model.site.mpzp,
    ch: [...document.querySelectorAll('#checks li')].map(l => l.textContent).filter(t => /^Uzbrojenie terenu|^MPZP/.test(t)) }));
  ok('geoportal: uzbrojenie terenu sprawdzone w osi (KIUT) i plan miejscowy (KIMPZP)', env.u && env.u.points > 20 && env.u.failed < env.u.points / 2 && env.p && 'found' in env.p,
    JSON.stringify({ kinds: env.u && Object.keys(env.u.kinds), pts: env.u && env.u.points, failed: env.u && env.u.failed, empty: env.u && env.u.empty, plan: env.p }));
  // sieci z prawdziwego GESUT trafiają do tabeli kolizji (dokumenty → sieci)
  const live = await page.evaluate(async () => { const S = await import('./js/sieci.js'), u = window.__qm.model.site.utilities;
    return { kinds: u ? Object.keys(u.kinds) : [], nets: S.netCollisions(window.__qm.model).filter(n => n.src === 'gesut').map(n => [n.label, Math.round(n.x0), Math.round(n.x1), n.level]) }; });
  ok('geoportal: sieci z GESUT ocenione względem fundamentów', live.kinds.length === 0 || (live.nets.length > 0 && live.nets.every(n => Number.isFinite(n[1]) && n[2] >= n[1] && n[3])), JSON.stringify(live));
  ok('kontrole: wpis o uzbrojeniu i o planie miejscowym',env.ch.length === 2, JSON.stringify(env.ch));
  await page.click('#btnFile');
  const [dlp] = await Promise.all([page.waitForEvent('download'), page.click('#btnProfile')]);
  const prof = (await import('fs')).readFileSync(await dlp.path(), 'utf8').split('\r\n');
  const row0 = prof.find(l => l.startsWith('"0";'));
  ok('profil CSV: co 1 m, rzędne m n.p.m. (teren ok. 80–90 m n.p.m. nad Wisłą), niweleta w obrębie mostu',
    dlp.suggestedFilename().endsWith('_profil.csv') && prof.length > 800 && /m n\.p\.m\./.test(prof[3]) && row0 && Number(row0.split(';')[1].replace(/"/g, '').replace(',', '.')) > 70 && row0.split(';')[2] !== '""',
    `${dlp.suggestedFilename()} ${prof.length} wierszy, ${row0}`);
  ok('geoportal: strefy powodziowe (Q1%) i woda ustawiona na Q1%', wst.flood && wst.flood.levels.q1 && wst.mode === 'q1', JSON.stringify(wst.flood && wst.flood.levels));
  ok('geoportal: poziom wody widoczny w formularzu i na rysunku', await page.isVisible('[data-key="water.mode"]') && (await page.locator('#elev .water-t').count()) > 0);
  await page.click('.seg-b[data-view="3d"]');
  await page.waitForTimeout(1500);
  ok('3D: przełącznik terenu Kolory/Zdjęcie widoczny, domyślnie Kolory',
    await page.isVisible('#terrainSeg') && await page.getAttribute('[data-terrain="kolory"]', 'class').then(c => c.includes('active')));
  await page.screenshot({ path: OUT + 'app_teren_3d_kolory.png' });
  await page.click('[data-terrain="zdjecie"]');
  const orthoOk = await page.waitForFunction(() => window.__qm.ortho.loaded > 0, null, { timeout: 30000 }).then(() => true, () => false);
  ok('geoportal: ortofotomapa wczytana jako tekstura terenu 3D (tryb Zdjęcie)', orthoOk, JSON.stringify(await page.evaluate(() => window.__qm.ortho)));
  await page.waitForTimeout(800);
  await page.screenshot({ path: OUT + 'app_teren_3d.png' });
  await page.click('[data-terrain="kolory"]');
  await page.click('.seg-b[data-view="all"]');
  await page.click('[data-draw="plan"]');
  await page.waitForTimeout(4000);   // ortofotomapa i działki z Geoportalu
  ok('rzut z góry na ortofotomapie (2 warstwy z Geoportalu)', (await page.locator('#plan image').count()) === 2);
  ok('rzut z góry: elewacja naprawdę schowana (nie oba rysunki naraz)', !(await page.isVisible('#elev')));
  await page.screenshot({ path: OUT + 'app_rzut_geo.png' });
  await page.click('[data-draw="elev"]');
  await page.screenshot({ path: OUT + 'app_teren.png' });
  await page.evaluate(() => window.__qm_report());
  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(3000); // mapa z Geoportalu w raporcie
  await page.pdf({ path: OUT + 'raport_teren.pdf', format: 'A4', printBackground: true });
  await page.emulateMedia({ media: 'screen' });
}

// gdyby Geoportal nie odpowiedział, okno lokalizacji zostaje otwarte — zamknij je
await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));

// wysoki zrzut — cały panel wyników (statyka, kontrole) bez przewijania
await page.click('#btnTemplates');
await page.click('[data-tpl="wiadukt"]');
await page.setViewportSize({ width: 1500, height: 1900 });
await page.waitForTimeout(800);
await page.screenshot({ path: OUT + 'app_tall.png' });

// skos w formularzu + eksport DXF
await page.click('#btnTemplates');
await page.click('[data-tpl="wiadukt"]');
await page.waitForTimeout(400);
await page.fill('[data-key="skew"]', '25');
await page.press('[data-key="skew"]', 'Enter');
await page.waitForTimeout(600);
ok('skos: 25° w modelu i ostrzeżenie', await page.evaluate(() => window.__qm.model.skew === 25) && (await page.textContent('#checks')).includes('Skos 25'));
await page.screenshot({ path: OUT + 'app_skos.png' });
await page.click('[data-draw="plan"]');
await page.waitForTimeout(400);
ok('rzut z góry: pomost, podpory i przeszkoda', (await page.locator('#plan .plan-deck').count()) === 1 && (await page.locator('#plan .plan-pier').count()) === 2 && await page.isVisible('#plan'));
await page.screenshot({ path: OUT + 'app_rzut.png' });
await page.click('[data-draw="elev"]');
await page.click('#btnFile');
const [dxf] = await Promise.all([page.waitForEvent('download'), page.click('#btnDxf')]);
const dxfTxt = (await import('fs')).readFileSync(await dxf.path(), 'utf8');
ok('DXF: plik z sekcjami i warstwami', dxfTxt.includes('AC1009') && dxfTxt.includes('QM_KONSTR') && dxfTxt.trim().endsWith('EOF'), dxf.suggestedFilename());
await page.click('#btnFile');
const [scr] = await Promise.all([page.waitForEvent('download'), page.click('#btnKreator')]);
// skrypt przychodzi jako .lsp (przeglądarki blokują .scr): w środku linie skryptu jako napisy LISP-a + SCRIPT
const lspTxt = (await import('fs')).readFileSync(await scr.path(), 'utf8');
const code = lspTxt.split('\r\n').filter(s => !s.startsWith(';;')).join('\n').replace(/"(?:[^"\\]|\\.)*"/g, '""');   // bez napisów
ok('skrypt Kreator Mostów: plik .lsp, tylko ASCII, nawiasy domknięte', scr.suggestedFilename().endsWith('_kreator.lsp')
  && /^[\x20-\x7e\r\n]*$/.test(lspTxt) && (code.match(/\(/g) || []).length === (code.match(/\)/g) || []).length, scr.suggestedFilename());
ok('skrypt Kreator Mostów: zawiera polecenia nakładki, ZOOM i uruchomienie SCRIPT', /"MOST_[A-Z0-9]+"/.test(lspTxt)
  && lspTxt.includes('"_.ZOOM"\r\n        "_E"') && lspTxt.includes('(command "_.SCRIPT" p)') && (await page.textContent('#toast')).includes('APPLOAD'));
await page.click('#btnFile');
const [rtf] = await Promise.all([page.waitForEvent('download'), page.click('#btnOpis')]);
const rtfTxt = (await import('fs')).readFileSync(await rtf.path(), 'utf8');
// dylatacje (WR-M-71): punkt stały zmienia przesuwy końców
await page.selectOption('#jFixed', 'lewy');
await page.waitForTimeout(300);
const jTxt = await page.locator('#checks li', { hasText: 'Dylatacja — prawy' }).first().textContent().catch(() => '');
ok('dylatacje: punkt stały na lewym przyczółku → cały przesuw na prawym końcu', jTxt.includes('lewy przyczółek') && jTxt.includes('tab. 5.2.1'), jTxt.slice(0, 120));
await page.selectOption('#jFixed', 'auto');
await page.waitForTimeout(200);
await page.selectOption('#brRoad', 'AS');
await page.waitForTimeout(200);
const brTxt = await page.textContent('#checks');
ok('bariery: pole „Klasa drogi na obiekcie” widoczne przy moście i zmienia kontrolę 12.2 (6)', await page.isVisible('#brRoad')
  && (await page.evaluate(() => window.__qm.model.hydro.road)) === 'AS' && brTxt.includes('klasy A lub S ≥ 60 m'), brTxt.match(/Bariery:[^.]*/)?.[0]);
await page.selectOption('#brRoad', 'LD');
await page.waitForTimeout(200);
await page.click('[data-rtab="statics"]');
const brows = await page.$$eval('#bearingTab tbody tr', rs => rs.map(r => r.textContent));
ok('statyka: zestawienie łożysk — linia na podporę, jeden punkt stały, reakcje w kN', brows.length === (await page.evaluate(() => window.__qm.model.spans.length)) + 1
  && brows.filter(t => t.includes('nieprzesuwne')).length === 1 && brows.every(t => /kN/.test(t)), brows[0]);
await page.screenshot({ path: OUT + 'app_lozyska.png' });
await page.click('[data-rtab="checks"]').catch(() => {});
ok('opis techniczny: plik RTF z tytułem i sekcjami', rtf.suggestedFilename().endsWith('_opis_techniczny.rtf') && rtfTxt.startsWith('{\\rtf1')
  && rtfTxt.includes('Przedmiot opracowania') && rtfTxt.includes('Zastrze'), rtf.suggestedFilename());

// moje ceny: zapisz w jednym projekcie, wstaw w innym
await page.click('[data-rtab="cost"]');
await page.fill('[data-price="beton"]', '2222');
await page.press('[data-price="beton"]', 'Enter');
await page.waitForTimeout(300);
await page.click('#saveMyPrices');
await page.click('#btnTemplates');
await page.click('[data-tpl="kladka"]');
await page.waitForTimeout(400);
await page.click('#useMyPrices');
await page.waitForTimeout(300);
ok('moje ceny: przeniesione do innego projektu', await page.evaluate(() => window.__qm.model.prices.beton === 2222));

// ---------- Przetarg: DOCX i PDF -> most, wycena projektu, działki z ULDK, oś drogi (OSM podstawiony) ----------
{
  const OPZ = `OPIS PRZEDMIOTU ZAMÓWIENIA
Opracowanie dokumentacji projektowej dla zadania pn. „Przebudowa mostu w ciągu drogi powiatowej nr 1038C przez rzekę Brda w miejscowości Piła”.
1. Lokalizacja: obiekt zlokalizowany jest na działkach nr 720/4, 719/2 i 1331, obręb Piła, gmina Gostycyn, km 12+450.
2. Parametry projektowanego obiektu: most trzyprzęsłowy o konstrukcji zespolonej stalowo-betonowej,
układ przęseł 12,5 + 17,0 + 12,5 m, długość całkowita mostu ok. 45,0 m.
Szerokość jezdni 7,0 m (2 x 3,50 m), chodniki obustronne, szerokość chodnika 2,0 m. Klasa techniczna drogi Z.
Kąt skosu 4°. Prześwit pionowy nad wodą Q1% min. 1,0 m.
3. Zakres opracowania: mapa do celów projektowych, badania geotechniczne, projekt budowlany, projekty wykonawcze,
STWiORB, przedmiary robót, kosztorys inwestorski, operat wodnoprawny, pełnienie nadzoru autorskiego.`;
  const pp = await ctx.newPage();
  await pp.setContent(`<pre style="font:12px sans-serif;white-space:pre-wrap">${OPZ}</pre>`);
  await pp.pdf({ path: OUT + 'opz_test.pdf', format: 'A4' });
  await pp.close();
  const readDoc = async file => {
    await page.click('#btnTender');
    await page.setInputFiles('#tenderFiles', [file]);
    // wybranie pliku samo uruchamia czytanie (bez klikania „Czytaj”)
    await page.waitForFunction(() => window.__qm_tender.result && window.__qm_tender.result !== window.__tr0, null, { timeout: 30000 });
    return page.evaluate(() => Object.fromEntries(window.__qm_tender.result.items.map(i => [i.key, i.value])));
  };
  await page.evaluate(() => { window.__tr0 = null; });
  // DOCX: kładka, bez działek -> sam most, od razu
  const d = await readDoc(new URL('./fixtures/opz_kladka.docx', import.meta.url).pathname);
  ok('przetarg DOCX: kładka, potok Bystra, przęsło 24 m, szer. 3 m', d.kind === 'kladka' && d.river === 'Bystra' && d.span === 24 && d.walk === 3, JSON.stringify(d));
  await page.waitForTimeout(600);
  const mk = await page.evaluate(() => window.__qm.model);
  ok('przetarg DOCX: model od razu (bez „Zastosuj”) — kładka 24 m, z koncepcją', mk.type === 'kladka' && mk.spans.join() === '24' && mk.fee.concept === true, JSON.stringify({ t: mk.type, s: mk.spans, c: mk.fee.concept }));
  ok('wycena projektu: kładka jednoprzęsłowa = kat. I', /Kat\. I\b/.test(await page.textContent('#fee')) && /3,75%/.test(await page.textContent('#fee')));
  await page.screenshot({ path: OUT + 'app_przetarg.png' });
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(dd => dd.close()); window.__tr0 = window.__qm_tender.result; });
  // PDF: most przez Brdę z działkami -> automatycznie: most, ULDK (prawdziwe), oś drogi (OSM podstawiony), teren (prawdziwy NMT)
  await page.evaluate(() => { document.querySelector('#siteFlood').checked = false; });   // bez map powodziowych — szybciej
  const p = await readDoc(OUT + 'opz_test.pdf');
  ok('przetarg PDF: przęsła, rzeka, działki, obręb', JSON.stringify(p.spans) === '[12.5,17,12.5]' && p.river === 'Brda' && (p.parcels || []).includes('720/4') && p.obreb === 'Piła', JSON.stringify(p));
  const auto = await page.waitForFunction(() => window.__qm.model.site && window.__qm.model.site.osm, null, { timeout: 240000 }).then(() => true, () => false);
  ok('przetarg PDF: cały model sam — działki z ULDK, most na osi drogi, teren wstawiony', auto, await page.textContent('#siteStatus'));
  const mm = await page.evaluate(() => window.__qm.model);
  const Ls = mm.spans.reduce((a, b) => a + b, 0);
  ok('przetarg PDF: zespolony, 3 przęsła ≈ 42 m, 2×3,5 m, chodniki 2+2, skos 4°',
    mm.type === 'zespolony' && mm.spans.length === 3 && Math.abs(Ls - 42) < 0.6 && mm.lanes === 2 && mm.laneWidth === 3.5 && mm.sidewalkL === 2 && mm.sidewalkR === 2 && mm.skew === 4,
    JSON.stringify({ t: mm.type, s: mm.spans, l: mm.lanes, w: mm.laneWidth, sw: [mm.sidewalkL, mm.sidewalkR], sk: mm.skew }));
  if (auto) {
    const kx = 111320 * Math.cos(OSM_C.lat * Math.PI / 180), ky = 110540;
    const xy = q => [(q.lon - OSM_C.lon) * kx, (q.lat - OSM_C.lat) * ky];
    const [A, B] = [mm.site.a, mm.site.b].map(xy);
    const Lr = Math.hypot(B[0] - A[0], B[1] - A[1]), mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    const angR = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI;
    ok('oś drogi: most nad rzeką (środek < 2 m od przecięcia), wzdłuż drogi (10°), długość z dokumentu 42 m',
      Math.hypot(...mid) < 2 && Math.abs(angR - 10) < 0.5 && Math.abs(Lr - 42) < 0.5,
      JSON.stringify({ L: Lr.toFixed(2), mid: mid.map(v => v.toFixed(2)), ang: angR.toFixed(2) }));
    ok('oś drogi: zapytanie poszło do (podstawionego) Overpass', overpassCalls > 0, String(overpassCalls));
    ok('OSM zapisane w projekcie (droga, rzeka, woda)', (() => { const o = mm.site.osm; return o && o.roads.length === 1 && o.rivers.length === 1 && o.areas.length === 1; })());
    await page.click('[data-draw="plan"]');
    await page.waitForTimeout(3000);
    ok('rzut z góry: rzeka i droga z OpenStreetMap narysowane', (await page.locator('#plan .plan-osm-water').count()) === 1 && (await page.locator('#plan .plan-osm-road').count()) === 1);
    await page.screenshot({ path: OUT + 'app_rzut_osm.png' });
    await page.click('[data-draw="elev"]');
  } else await page.screenshot({ path: OUT + 'app_os_drogi.png' });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(dd => dd.close()));
  const feeTxt = await page.textContent('#fee');
  ok('wycena projektu: kat. II, bez koncepcji (nie ma jej w zakresie), dodatki z przetargu oznaczone',
    /Kat\. II\b/.test(feeTxt) && !feeTxt.includes('Projekt koncepcyjny') && (await page.locator('#fee .tag.req').count()) >= 4, feeTxt.slice(0, 160));
  await page.click('[data-rtab="fee"]');
  await page.selectOption('#fee [data-fee="level"]', 'max');
  await page.waitForTimeout(400);
  ok('wycena projektu: górna granica kat. II = 6%', (await page.textContent('#fee')).includes('W% = 6%'));
  await page.fill('#fee [data-fee-extra="mapa"]', '6000');
  await page.press('#fee [data-fee-extra="mapa"]', 'Enter');
  await page.waitForTimeout(400);
  ok('wycena projektu: kwota za mapę doliczona poza wskaźnikiem', await page.evaluate(() => window.__qm.model.fee.extras.mapa === 6000));
  await page.locator('#fee').screenshot({ path: OUT + 'app_wycena_projektu.png' });

  // Ręczny przycisk „Most na osi drogi” (OSM podstawiony): bez punktów, przy przybliżonej mapie
  await page.click('#btnSite');
  await page.waitForTimeout(600);
  await page.click('#siteReset');
  await page.evaluate(c => window.__qm_site.setView(c.lat, c.lon, 17), OSM_C);
  await page.click('#siteRoad');
  const manual = await page.waitForFunction(() => window.__qm_site.points.length === 2, null, { timeout: 30000 }).then(() => true, () => false);
  ok('przycisk „Most na osi drogi” ustawia most', manual, await page.textContent('#siteStatus'));
  await page.screenshot({ path: OUT + 'app_os_drogi.png' });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(dd => dd.close()));
}

// ---------- Telefon (390×844, ekran dotykowy) ----------
{
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const mp = await mctx.newPage();
  mp.on('pageerror', e => errors.push('mobile pageerror: ' + e.message));
  await mp.goto(BASE + '/app.html');
  await mp.waitForTimeout(1200);
  ok('telefon: dolne zakładki widoczne', await mp.isVisible('.mtabs'));
  ok('telefon: na starcie widać rysunek, nie panele', await mp.isVisible('#elev') && !(await mp.isVisible('.params')));
  const ebox = await mp.locator('#elev').boundingBox();
  ok('telefon: rysunek zajmuje szerokość ekranu', ebox && ebox.width > 340, JSON.stringify(ebox && { w: Math.round(ebox.width), h: Math.round(ebox.height) }));
  await mp.screenshot({ path: OUT + 'tel_rysunek.png' });
  // przeciągnięcie podpory palcem (zdarzenia wskaźnika)
  const s0m = await mp.evaluate(() => window.__qm.model.spans[0]);
  const hb = await mp.locator('#elev [data-handle="pier"]').first().boundingBox();
  await mp.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await mp.mouse.down();
  for (let i = 1; i <= 6; i++) await mp.mouse.move(hb.x + hb.width / 2 + i * 6, hb.y + hb.height / 2);
  await mp.mouse.up();
  ok('telefon: przeciąganie podpory działa', (await mp.evaluate(() => window.__qm.model.spans[0])) !== s0m);
  await mp.tap('[data-mtab="params"]');
  await mp.waitForTimeout(300);
  ok('telefon: zakładka Parametry', await mp.isVisible('[data-key="deckLevel"]') && !(await mp.isVisible('#elev')));
  await mp.screenshot({ path: OUT + 'tel_parametry.png' });
  await mp.tap('[data-mtab="3d"]');
  await mp.waitForTimeout(800);
  const cbox = await mp.locator('#view3d canvas').boundingBox();
  ok('telefon: zakładka 3D — model na cały ekran', cbox && cbox.height > 500, JSON.stringify(cbox && { w: Math.round(cbox.width), h: Math.round(cbox.height) }));
  await mp.screenshot({ path: OUT + 'tel_3d.png' });
  await mp.tap('[data-mtab="results"]');
  await mp.waitForTimeout(300);
  ok('telefon: zakładka Wyniki + koszt na przycisku', await mp.isVisible('#costTotal') && /zł/.test(await mp.textContent('#mtCost')));
  await mp.screenshot({ path: OUT + 'tel_wyniki.png' });
  await mctx.close();
}

// ---------- Dokumenty i wnioski, sieci ----------
{
  await page.keyboard.press('Escape');
  await page.goto('about:blank');
  await page.goto(BASE + '/app.html');
  await page.waitForTimeout(800);
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await page.evaluate(() => { const q = window.__qm, m = JSON.parse(JSON.stringify(q.model));
    Object.assign(m, { name: 'Test dokumentów', type: 'zespolony', spans: [40, 55, 40], deckLevel: 9, terrain: null, site: null, nets: [], docs: null, obstacle: { type: 'rzeka', center: 67.5, width: 45, clearance: 1.5 } }); q.setModel(m); });
  await page.click('#btnDocs');
  ok('dokumenty: okno z trybem ZRID i listą', await page.locator('#docsDialog .doc').count() > 15 && /ZRID/.test(await page.textContent('.dc-proc')));
  await page.locator('[data-doc="road"]').selectOption('wewnetrzna');
  ok('dokumenty: droga wewnętrzna -> pozwolenie na budowę', /^pozwolenie na budowę/.test((await page.textContent('.dc-proc')).trim()));
  await page.locator('[data-ctx="zabytek"]').check();
  ok('dokumenty: zabytek dodaje konserwatora', await page.locator('details[data-id="konserwator"]').count() === 1);
  await page.locator('[data-st="mapa"]').selectOption('3');
  ok('dokumenty: status zapisany w projekcie i w postępie', await page.evaluate(() => window.__qm.model.docs.status.mapa === 3) && /^1 z/.test(await page.textContent('#docsProg')));
  await page.locator('details[data-id="wodne"] summary').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-letter="wodne"]').click()]);
  ok('dokumenty: projekt pisma pobiera się jako RTF', dl.suggestedFilename() === 'Test_dokumentów_wodne.rtf', dl.suggestedFilename());
  ok('dokumenty: rozwinięta pozycja zostaje otwarta po zmianie', await page.locator('[data-st="wodne"]').selectOption('1').then(() => page.evaluate(() => document.querySelector('details[data-id="wodne"]').open)));
  await page.click('[data-dtab="czas"]');
  const tb = await page.textContent('.tl-head b');
  await page.locator('[data-weeks="pzt"]').fill('60'); await page.locator('[data-weeks="pzt"]').press('Tab');
  ok('harmonogram: dłuższy projekt przesuwa termin', (await page.textContent('.tl-head b')) !== tb, `${tb} -> ${await page.textContent('.tl-head b')}`);
  await page.click('[data-dtab="budowa"]');
  const bb = await page.textContent('.tl-head b');
  await page.locator('[data-weeks="b-podpory"]').fill('80'); await page.locator('[data-weeks="b-podpory"]').press('Tab');
  ok('budowa: dłuższe podpory przesuwają koniec, są wydatki w latach', (await page.textContent('.tl-head b')) !== bb && await page.locator('.yr > div').count() > 0, `${bb} -> ${await page.textContent('.tl-head b')}`);
  const [ic] = await Promise.all([page.waitForEvent('download'), page.click('[data-exp="ics"]')]);
  ok('kalendarz: plik .ics', ic.suggestedFilename() === 'Test_dokumentów_terminy.ics', ic.suggestedFilename());
  await page.click('.dc-tabs [data-dtab="sieci"]');
  await page.locator('#netForm [name="x"]').fill('38.5');
  await page.locator('#netForm [name="kind"]').selectOption('gaz');
  await page.locator('#netForm button').click();
  ok('sieci: dodana sieć gazowa koliduje z podporą P1', /kolizja z fundamentem/.test(await page.textContent('.nets-tab')) && await page.locator('#netsElev .net').count() === 1);
  await page.locator('[data-shift="0"]').click();
  ok('sieci: „Przesuń podporę” usuwa kolizję', /bez kolizji/.test(await page.textContent('.nets-tab')) && await page.evaluate(() => window.__qm.model.spans[0] !== 40));
  await page.locator('#docsDialog .dc-foot form button').click();
  ok('sieci: widoczne na elewacji edytora', await page.locator('#elev .net').count() === 1);
  await page.evaluate(() => window.__qm_report());
  const rep = await page.textContent('#report');
  ok('raport: sekcje „Dokumenty i wnioski” i „Sieci”', rep.includes('Dokumenty i wnioski') && rep.includes('Sieci uzbrojenia terenu') && rep.includes('Pozwolenie konserwatora'));
  // „Moje projekty”: szablon nie nadpisuje zaczętego mostu
  {
    const names = () => page.$$eval('#projList .pj b', bs => bs.map(b => b.textContent));
    const cur = () => page.evaluate(() => window.__qm.model.name);
    await page.click('#btnTemplates'); await page.click('[data-tpl="kladka"]'); await page.waitForTimeout(300);
    const tplName = await cur();
    await page.click('#btnProjects');
    const n1 = await names();
    ok('projekty: po wczytaniu szablonu stary most jest na liście', n1.includes('Test dokumentów') && n1.includes(tplName), JSON.stringify(n1));
    await page.locator('#projList .pj', { hasText: 'Test dokumentów' }).first().locator('.pj-open').click(); await page.waitForTimeout(300);
    ok('projekty: otwarcie przywraca most z sieciami i statusami', await cur() === 'Test dokumentów' && await page.evaluate(() => window.__qm.model.nets.length === 1 && window.__qm.model.docs.status.mapa === 3));
    await page.reload(); await page.waitForTimeout(800);
    ok('projekty: po odświeżeniu otwarty ten sam', await cur() === 'Test dokumentów');
    await page.click('#btnProjects');
    const [bk] = await Promise.all([page.waitForEvent('download'), page.click('[data-pj="backup"]')]), bkPath = await bk.path();
    const n2 = (await names()).length, card = page.locator('#projList .pj.cur');
    await card.locator('[data-pj="del"]').click();
    ok('projekty: usunięcie otwartego otwiera inny', (await names()).length === n2 - 1 && await cur() !== 'Test dokumentów');
    await page.click('[data-pj="undo"]');
    ok('projekty: „Przywróć” cofa usunięcie', (await names()).length === n2);
    await page.locator('#projList .pj', { hasText: 'Test dokumentów' }).first().locator('[data-pj="del"]').click();
    await page.locator('#projDialog .pj-foot form button').click();
    await page.setInputFiles('#fileIn', { name: 'kopia.json', mimeType: 'application/json', buffer: (await import('fs')).readFileSync(bkPath) }); await page.waitForTimeout(500);
    ok('projekty: kopia zapasowa przywraca brakujący i nie dubluje reszty', (await names()).length === n2 && (await names()).includes('Test dokumentów'), JSON.stringify(await names()));
    await page.locator('#projDialog .pj-foot form button').click();
  }
  for (const w of [1280, 1345, 1366, 1401, 1440, 1500, 1585, 1600, 1705, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(120);
    const r = await page.evaluate(() => { const b = document.querySelector('#btnReport').getBoundingClientRect(); return { right: b.right, h: document.querySelector('.topbar').offsetHeight, sw: document.documentElement.scrollWidth }; });
    ok(`pasek górny mieści się przy ${w} px`, r.right <= w && r.h < 60 && r.sw <= w, JSON.stringify(r));
  }
}

// Wygląd i scena 3D: motyw, pora dnia, kamera, kolor stali, próba obciążeniowa, film
{
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.evaluate(() => { const q = window.__qm, m = JSON.parse(JSON.stringify(q.model)); Object.assign(m, { type: 'zespolony', spans: [36, 48, 36], girderH: 2.6, girderCount: 4, deckLevel: 8, grade: 0, skew: 0, terrain: null, site: null, lanes: 2 }); q.setModel(m); });
  await page.waitForTimeout(600);
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('.inspector')).backgroundColor);
  const b0 = await bg(); await page.click('#btnTheme'); const b1 = await bg();
  ok('motyw: ciemny zmienia tło panelu', b0 === 'rgb(255, 255, 255)' && b0 !== b1, `${b0} -> ${b1}`);
  ok('motyw: raport zostaje jasny', await page.evaluate(() => { const r = document.querySelector('#report'), c = getComputedStyle(r); return c.backgroundColor === 'rgb(255, 255, 255)' && c.getPropertyValue('--ink').trim() === '#14241e'; }));
  await page.reload(); await page.waitForTimeout(900);
  ok('motyw: pamiętany po odświeżeniu', await bg() === b1);
  await page.click('#btnTheme');
  // średnia jasność obrazu 3D: w nocy wyraźnie ciemniej niż w południe, a do raportu zawsze dzień
  const lum = fn => page.evaluate(async f => { const q = window.__qm.v3d, i = new Image(); i.src = f === 'day' ? q.toDayPNG() : q.toPNG(); await i.decode();
    const c = document.createElement('canvas'); c.width = 60; c.height = 30; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 60, 30); const d = x.getImageData(0, 0, 60, 30).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] + d[k + 1] + d[k + 2]; return s / (60 * 30 * 3); }, fn);
  const setH = async h => { await page.evaluate(v => { const e = document.querySelector('#v3Hour'); e.value = v; e.dispatchEvent(new Event('input')); }, h); await page.waitForTimeout(500); };
  await setH(12); const noon = await lum('now'); await setH(23); const night = await lum('now'), rep = await lum('day');
  ok('3D: noc ciemniejsza od południa, raport w świetle dnia', night < noon * 0.5 && rep > noon * 0.7, `${noon.toFixed(0)} / ${night.toFixed(0)} / ${rep.toFixed(0)}`);
  ok('3D: podpis godziny', await page.textContent('#v3HourT') === '23:00'); await setH(10.5);
  await page.click('#v3Ride'); await page.waitForTimeout(500);
  ok('3D: przejazd włączony, Esc kończy', await page.evaluate(() => window.__qm.v3d.mode) === 'ride' && (await page.keyboard.press('Escape'), await page.evaluate(() => window.__qm.v3d.mode)) === 'orbit');
  await page.evaluate(() => window.__qm.showField('type')); await page.locator('[data-paint="czerwien"]').click();
  ok('kolor stali: w modelu i na rysunku', await page.evaluate(() => window.__qm.model.paint === 'czerwien' && document.querySelector('#elev').style.getPropertyValue('--steel') === '#b5392c'));
  const cost = await page.textContent('#costTotal');
  await page.click('#btnRide'); await page.waitForTimeout(700);
  const x1 = Number(await page.inputValue('#ridePos')); await page.waitForTimeout(700); const x2 = Number(await page.inputValue('#ridePos'));
  ok('próba: pojazd jedzie', x2 > x1, `${x1} -> ${x2}`);
  await page.click('#rideWorst'); const y1 = Number((await page.textContent('#rideY')).replace(',', '.'));
  await page.selectOption('#rideVeh', 'proba'); await page.click('#rideWorst'); const y4 = Number((await page.textContent('#rideY')).replace(',', '.'));
  ok('próba: 4 ciężarówki uginają bardziej niż jedna, koszt bez zmian', y1 > 0 && y4 > 2 * y1 && await page.textContent('#costTotal') === cost, `${y1} / ${y4} mm`);
  await page.evaluate(() => { const q = window.__qm, m = JSON.parse(JSON.stringify(q.model)); m.spans = [36, 60, 36]; q.setModel(m); }); await page.waitForTimeout(200); await page.click('#rideWorst');
  const y5 = Number((await page.textContent('#rideY')).replace(',', '.'));
  ok('próba: dłuższe przęsło ugina się bardziej', y5 > y4, `${y4} -> ${y5} mm`);
  await page.click('[data-draw="plan"]');
  ok('próba: kończy się przy rzucie z góry', await page.evaluate(() => !window.__qm.ride.active && document.querySelector('#rideBar').hidden));
  await page.click('[data-draw="elev"]');
  const film = await page.evaluate(async () => { const b = await window.__qm.recordFilm(6, [640, 360]); return b && { n: b.size, t: b.type, w: window.__qm.v3d.canvas.width }; });
  ok('film: nagranie z oblotu', film && film.n > 5000 && film.w !== 640 && /video/.test(film.t), JSON.stringify(film));
}

ok('brak błędów JS w konsoli', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(fails ? `\n${fails} BŁĘDÓW` : '\nWSZYSTKIE TESTY PRZEGLĄDARKI OK');
process.exit(fails ? 1 : 0);
