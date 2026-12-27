// Zrzuty ekranu do przeglądu wyglądu (nie test): strona startowa i edytor w kilku szerokościach.
// Uruchom: bash tests/run_shots.sh  -> pliki w tests/screens/look_*.png
import { chromium } from 'playwright-core';
import { mkdirSync } from 'fs';
import os from 'os';

const BASE = 'http://127.0.0.1:8765';
const OUT = new URL('./screens/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const exe = `${os.homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const which = process.argv[2] || 'all';
const errors = [];

async function shot(name, url, vw, vh, { full = false, mobile = false, act = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  // bez samouczka przy pierwszym wejściu
  await ctx.addInitScript(() => { try { localStorage.setItem('quickmost.tour', '1'); } catch (e) {} });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(name + ': ' + e.message));
  await page.goto(BASE + url);
  await page.waitForTimeout(1500);
  if (act) await act(page);
  await page.screenshot({ path: OUT + `look_${name}.png`, fullPage: full });
  await ctx.close();
}

// Okno „Dokumenty”: most przez rzekę z trzema sieciami i kilkoma statusami
if (which === 'all' || which === 'docs') {
  const fill = async p => {
    await p.evaluate(() => { const q = window.__qm, m = JSON.parse(JSON.stringify(q.model));
      Object.assign(m, { name: 'Most przez rzekę', type: 'zespolony', spans: [40, 55, 40], deckLevel: 9, obstacle: { type: 'rzeka', center: 67.5, width: 45, clearance: 1.5 } });
      m.nets = [{ id: 'r1', kind: 'gaz', x: 38.5, depth: 1.4, name: 'DN160 PE' }, { id: 'r2', kind: 'woda', x: 22, depth: 1.8 }, { id: 'r3', kind: 'tele', x: 100, depth: 0.8 }, { id: 'r4', kind: 'elektr', x: 118, over: true }];
      m.docs = { road: 'powiatowa', ctx: { drzewa: true }, status: { mapa: 3, grunty: 3, geotechnika: 1, kip: 2 } };
      q.setModel(m); });
    await p.waitForTimeout(500);
  };
  const open = (tab, extra) => async p => { await fill(p); await p.evaluate(() => document.querySelector('#btnDocs').click()); await p.click(`.dc-tabs [data-dtab="${tab}"]`); if (extra) await extra(p); await p.waitForTimeout(400); };
  const det = async p => { await p.click('details[data-id="wodne"] summary'); await p.evaluate(() => document.querySelector('details[data-id="wodne"]').scrollIntoView({ block: 'center' })); };
  await shot('docs_lista', '/app.html', 1440, 900, { act: open('lista') });
  await shot('docs_szczegoly', '/app.html', 1440, 900, { act: open('lista', det) });
  await shot('docs_czas', '/app.html', 1440, 900, { act: open('czas') });
  await shot('docs_budowa', '/app.html', 1440, 900, { act: open('budowa') });
  await shot('docs_390_budowa', '/app.html', 390, 844, { mobile: true, act: open('budowa', async p => { await p.evaluate(() => { document.querySelector('.dc-main').scrollIntoView(); }); }) });
  const many = async p => { await fill(p); for (const id of ['kladka', 'przepust', 'wiadukt', 'estakada']) { await p.evaluate(i => document.querySelector(`[data-tpl="${i}"]`).click(), id); await p.waitForTimeout(150);
    await p.evaluate(() => { const m = JSON.parse(JSON.stringify(window.__qm.model)); m.docs.status = { mapa: 3 }; window.__qm.setModel(m); }); } await p.waitForTimeout(3500); await p.evaluate(() => document.querySelector('#btnProjects').click()); await p.waitForTimeout(500); };
  await shot('docs_projekty', '/app.html', 1440, 900, { act: many });
  await shot('docs_390_projekty', '/app.html', 390, 844, { mobile: true, act: many });
  const T = (path, s) => ({ path, s });
  const demo = [T('Projekt/01 Mapy/Mapa do celów projektowych.dwg', 'AC1032'), T('Projekt/01 Mapy/wypisy z rejestru gruntow.txt', 'wypis'), T('Projekt/02 Geotechnika/opinia geotechniczna.txt', 'a'), T('Projekt/02 Geotechnika/otwory 1-4.xlsx', 'PK'),
    T('Projekt/03 Srodowisko/KIP.txt', 'kip'), T('Projekt/03 Srodowisko/KIP_v2.txt', 'kip 2'), T('Projekt/03 Srodowisko/Decyzja środowiskowa.txt', 'decyzja'), T('Projekt/04 Woda/Wniosek o pozwolenie wodnoprawne.txt', 'wniosek'), T('Projekt/OPZ.txt', 'opis'), T('Projekt/zdjecia/most_1.jpg', 'zly'), T('Projekt/skan.pdf', ''), T('Projekt/notatki ze spotkania.txt', 'tekst')];
  const files = async p => { await fill(p); await p.evaluate(() => { const m = JSON.parse(JSON.stringify(window.__qm.model)); m.docs.status = {}; window.__qm.setModel(m); document.querySelector('[data-open-docs="pliki"]').click(); });
    await p.waitForTimeout(200); await p.evaluate(d => { const dt = new DataTransfer(); d.forEach(x => { const f = new File([x.s], x.path.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: x.path }); dt.items.add(f); });
      const i = document.querySelector('#dirIn'), fs = d.map((x, k) => { const f = new File([x.s], x.path.split('/').pop(), { lastModified: 1e12 + k }); Object.defineProperty(f, 'webkitRelativePath', { value: x.path }); return f; });
      Object.defineProperty(i, 'files', { value: fs, configurable: true }); i.dispatchEvent(new Event('change')); }, demo); await p.waitForTimeout(900); };
  await shot('docs_pliki_start', '/app.html', 1440, 900, { act: open('pliki') });
  await shot('docs_pliki', '/app.html', 1440, 900, { act: files });
  await shot('docs_390_pliki', '/app.html', 390, 844, { mobile: true, act: files });
  await shot('docs_sieci', '/app.html', 1440, 900, { act: open('sieci') });
  await shot('docs_app', '/app.html', 1440, 900, { act: async p => { await fill(p); await p.click('[data-itab="results"]'); await p.click('[data-rtab="fee"]'); await p.waitForTimeout(500); } });
  await shot('docs_app_plan', '/app.html', 1500, 900, { act: async p => { await fill(p); await p.click('[data-draw="plan"]'); await p.waitForTimeout(500); } });
  await shot('docs_390', '/app.html', 390, 844, { mobile: true, act: open('lista') });
  await shot('docs_390_czas', '/app.html', 390, 844, { mobile: true, act: open('czas', async p => { await p.evaluate(() => { document.querySelector('.dc-main').scrollIntoView(); }); }) });
  await shot('docs_390_sieci', '/app.html', 390, 844, { mobile: true, act: open('sieci', async p => { await p.evaluate(() => { document.querySelector('.dc-main').scrollIntoView(); }); }) });
}

if (which === 'all' || which === 'landing') {
  await shot('landing_1440', '/index.html', 1440, 900, { full: true });
  await shot('landing_390', '/index.html', 390, 844, { full: true, mobile: true });
}
if (which === 'all' || which === 'app') {
  await shot('app_1500', '/app.html', 1500, 900);
  await shot('app_1280', '/app.html', 1280, 800);
  await shot('app_1366', '/app.html', 1366, 768);
  await shot('app_1024', '/app.html', 1024, 768);
  await shot('app_390', '/app.html', 390, 844, { mobile: true });
  await shot('app_390_draw', '/app.html', 390, 844, { mobile: true, act: async p => { await p.tap('[data-mtab="draw"]'); await p.waitForTimeout(400); } });
  await shot('app_390_3d', '/app.html', 390, 844, { mobile: true, act: async p => { await p.tap('[data-mtab="3d"]'); await p.waitForTimeout(600); } });
  await shot('app_1024_3d', '/app.html', 1024, 768, { act: async p => { await p.click('.seg-b:nth-child(2)'); await p.waitForTimeout(600); } });
  await shot('app_menu', '/app.html', 1500, 900, { act: async p => { const b = await p.$('#btnFile'); if (b) { await b.click(); await p.waitForTimeout(300); } } });
  await shot('app_checks', '/app.html', 1500, 900, { act: async p => { await p.click('#sbChecks'); await p.waitForTimeout(300); } });
  await shot('app_390_res', '/app.html', 390, 844, { mobile: true, act: async p => { await p.tap('[data-mtab="results"]'); await p.waitForTimeout(400); } });
  await shot('app_stat', '/app.html', 1500, 900, { act: async p => { await p.click('[data-itab="results"]'); await p.click('[data-rtab="statics"]'); await p.waitForTimeout(300); } });
  await shot('dlg_tpl', '/app.html', 1440, 900, { act: async p => { await p.click('#btnTemplates'); await p.waitForTimeout(400); } });
  await shot('dlg_var', '/app.html', 1440, 900, { act: async p => { await p.click('#btnVariants'); await p.waitForTimeout(400); } });
  await shot('dlg_site', '/app.html', 1440, 900, { act: async p => { await p.click('#btnSite'); await p.waitForTimeout(1500); } });
  await shot('dlg_tender', '/app.html', 1440, 900, { act: async p => { await p.click('#btnTender'); await p.waitForTimeout(400); } });
  // okno przetargu po wczytaniu ogłoszenia (bez miejscowości — zostaje otwarte, nie szuka miejsca w sieci)
  const BZP = 'Ogłoszenie o zamówieniu\n1.4) Nazwa zamawiającego: Powiatowy Zarząd Dróg w Tucholi\n2.3.) Nazwa zamówienia albo umowy ramowej: Zaprojektowanie i budowa mostu przez rzekę Brdę w ciągu drogi powiatowej nr 1038C\n' +
    '2.5.) Numer ogłoszenia: 2026/BZP 00412345/01\n4.2.2.) Kod CPV: 45221111-3 - Roboty budowlane w zakresie mostów drogowych\n4.2.10.) Okres realizacji zamówienia albo umowy ramowej: 14 miesięcy\n' +
    'Most dwuprzęsłowy z belek prefabrykowanych strunobetonowych, układ przęseł 18,0 + 18,0 m. Dwa pasy ruchu, chodniki obustronne, szerokość chodnika 2,0 m.\n' +
    'Zakres: projekt budowlany, projekt wykonawczy, operat wodnoprawny, decyzja ZRID, nadzór autorski.\nWadium: 20 000,00 zł\n8.1.) Termin składania ofert: 2026-02-10 10:00';
  await shot('dlg_tender_res', '/app.html', 1440, 900, { act: async p => {
    await p.click('#btnTender'); await p.click('.td-paste summary'); await p.fill('#tenderText', BZP); await p.click('#tenderRead'); await p.waitForTimeout(800);
  } });
  await shot('app_after_tender', '/app.html', 1440, 900, { act: async p => {
    await p.click('#btnTender'); await p.click('.td-paste summary'); await p.fill('#tenderText', BZP); await p.click('#tenderRead'); await p.waitForTimeout(800);
    await p.click('#tenderDialog form button'); await p.waitForTimeout(800);
  } });
  await shot('dlg_tender_390','/app.html', 390, 844, { mobile: true, act: async p => {
    await p.click('#btnTender'); await p.click('.td-paste summary'); await p.fill('#tenderText', BZP); await p.click('#tenderRead'); await p.waitForTimeout(800);
  } });
  await shot('help_pop','/app.html', 1440, 900, { act: async p => { await p.click('[data-help="cost"]'); await p.waitForTimeout(300); } });
  await shot('app_cost', '/app.html', 1500, 900, { act: async p => { await p.click('[data-itab="results"]'); await p.click('[data-rtab="cost"]'); await p.waitForTimeout(300); } });
}
if (which === 'all' || which === 'types') {
  // każdy szablon: edytor po wczytaniu (rysunek, przekrój) i widok 3D
  const tpl = id => async p => { await p.click('#btnTemplates'); await p.waitForTimeout(300); await p.click(`[data-tpl="${id}"]`); await p.waitForTimeout(700); };
  for (const id of ['rama', 'estakada']) {
    await shot(`type_${id}`, '/app.html', 1500, 900, { act: tpl(id) });
    await shot(`type_${id}_3d`, '/app.html', 1500, 900, { act: async p => { await tpl(id)(p); await p.click('.seg-b:nth-child(2)'); await p.waitForTimeout(900); } });
  }
}
console.log(errors.length ? 'BŁĘDY:\n' + errors.join('\n') : 'bez błędów strony');
await browser.close();
