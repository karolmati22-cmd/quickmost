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
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
// błędy ładowania z zewnętrznych usług (Geoportal, Wody Polskie bywają przeciążone — aplikacja ponawia) nie są błędami aplikacji
page.on('console', m => {
  if (m.type() !== 'error') return;
  const url = (m.location() && m.location().url) || '';
  if (/Failed to load resource/.test(m.text()) && !url.startsWith(BASE)) return;
  errors.push('console: ' + m.text() + (url ? ` [${url.slice(0, 80)}]` : ''));
});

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
ok('landing: 5 kart szablonów', (await page.locator('.tpl-card').count()) === 5);
await page.screenshot({ path: OUT + 'landing.png', fullPage: true });

// ---------- Edytor ----------
await page.goto(BASE + '/app.html');
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/app.html');
await page.waitForTimeout(1200);
const cost = await page.textContent('#costTotal');
ok('edytor: koszt policzony', /zł/.test(cost), cost);
ok('edytor: kontrole są', (await page.locator('#checks li').count()) > 0);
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
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btnCsv')]);
const path = await dl.path();
const csv = (await import('fs')).readFileSync(path, 'utf8');
ok('edytor: CSV ma średniki i sumę', csv.includes(';') && csv.includes('Razem netto'), dl.suggestedFilename());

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
await page.pdf({ path: OUT + 'raport.pdf', format: 'A4', printBackground: true });
await page.emulateMedia({ media: 'screen' });
const pdfBytes = (await import('fs')).readFileSync(OUT + 'raport.pdf');
const pages = (pdfBytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
ok('raport PDF: powstał', pdfBytes.length > 20000, `${Math.round(pdfBytes.length / 1024)} kB, ${pages} str.`);
ok('raport PDF: 2–4 strony', pages >= 2 && pages <= 4);

// spadek podłużny: pole formularza i uchwyt lewego końca niwelety
await page.fill('[data-key="grade"]', '3');
await page.press('[data-key="grade"]', 'Enter');
// czekamy na wynik (do 5 s), a nie stałą pauzę — przeliczenie bywa wolniejsze
const gradeOk = await page.waitForFunction(() => window.__qm.model.grade === 3, null, { timeout: 5000 }).then(() => true, () => false);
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

// most płytowy z szablonu
await page.click('#btnTemplates');
await page.click('[data-tpl="plytowy"]');
await page.waitForTimeout(600);
ok('szablon płytowy: typ i ukryte pola dźwigarów', await page.evaluate(() => window.__qm.model.type === 'plytowy') && !(await page.isVisible('[data-key="girderCount"]')));
await page.screenshot({ path: OUT + 'app_plytowy.png' });

// warianty: zapisz dwa i porównaj
await page.click('#btnVariants');
await page.fill('#varName', 'Płytowy 10 m');
await page.click('#varSave');
await page.click('#varDialog form button');
await page.click('#btnTemplates');
await page.click('[data-tpl="gminny"]');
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
const [dxf] = await Promise.all([page.waitForEvent('download'), page.click('#btnDxf')]);
const dxfTxt = (await import('fs')).readFileSync(await dxf.path(), 'utf8');
ok('DXF: plik z sekcjami i warstwami', dxfTxt.includes('AC1009') && dxfTxt.includes('QM_KONSTR') && dxfTxt.trim().endsWith('EOF'), dxf.suggestedFilename());

// moje ceny: zapisz w jednym projekcie, wstaw w innym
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

ok('brak błędów JS w konsoli', errors.length === 0, errors.join(' | '));
await browser.close();
console.log(fails ? `\n${fails} BŁĘDÓW` : '\nWSZYSTKIE TESTY PRZEGLĄDARKI OK');
process.exit(fails ? 1 : 0);
