// Zakładka „Pliki”: przegląd prawdziwego folderu w prawdziwej przeglądarce.
// Uruchom: bash tests/run_folder.sh
// Osobny proces: w długim teście przeglądarka nie dostarcza folderu do pola (zawiesza się poza aplikacją).
import { chromium } from 'playwright-core';
import os from 'os';
const BASE = 'http://127.0.0.1:8765', OUT = new URL('./screens/', import.meta.url).pathname;
let fails = 0;
const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n} ${x}`); };
const browser = await chromium.launch({ executablePath: `${os.homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await ctx.newPage();
page.on('pageerror', e => ok('bez błędów strony', false, e.message));
await page.goto(BASE + '/app.html'); await page.waitForTimeout(800);
await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close());
  const q = window.__qm, m = JSON.parse(JSON.stringify(q.model));
  Object.assign(m, { type: 'zespolony', spans: [40, 55, 40], deckLevel: 9, docs: { road: 'wewnetrzna', ctx: { zabytek: true } }, obstacle: { type: 'rzeka', center: 67.5, width: 45, clearance: 1.5 } }); q.setModel(m); });
await page.click('#btnDocs');
// przegląd folderu: prawdziwe pliki na dysku, prawdziwy PDF
{
  const fs = await import('fs'), dir = OUT + 'folder_test', put = (n, s) => { fs.mkdirSync(`${dir}/${n}`.replace(/\/[^/]*$/, ''), { recursive: true }); fs.writeFileSync(`${dir}/${n}`, s); };
  const pp = await ctx.newPage();
  await pp.setContent('<h1>OPERAT WODNOPRAWNY</h1><p>na budowę mostu przez rzekę, inwestor: zarząd powiatu, opracowanie z rysunkami</p>');
  put('Woda/skan_014.pdf', await pp.pdf({ format: 'A4' })); await pp.close();
  put('Geotechnika/otwory.xlsx', 'PK test'); put('Decyzja środowiskowa.txt', 'DECYZJA o środowiskowych uwarunkowaniach'); put('Wniosek konserwator.txt', 'Wniosek'); put('pusty.pdf', ''); put('notatka.txt', 'telefon do geodety');
  put('OPZ kładka.docx', fs.readFileSync(new URL('./fixtures/opz_kladka.docx', import.meta.url)));
  await page.click('.dc-tabs [data-dtab="pliki"]');
  ok('pliki: ekran startowy z wyborem folderu', await page.isVisible('[data-dir="pick"]'));
  // folder podajemy polu wprost przez CDP (setInputFiles zawiesza się na folderze w tej wersji Chromium)
  const cdp = await ctx.newCDPSession(page), { root } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#dirIn' });
  await cdp.send('DOM.setFileInputFiles', { nodeId, files: [dir] });
  await page.waitForSelector('.dir-sum', { timeout: 30000 });
  const foundT = await page.$$eval('.dir-t', b => b.map(x => x.textContent)), all = await page.textContent('.dc-main');
  ok('pliki: PDF rozpoznany po treści, arkusz po folderze, decyzja po nazwie', foundT.includes('Operat wodnoprawny') && foundT.some(t => /geotech/i.test(t)) && foundT.includes('Decyzja o środowiskowych uwarunkowaniach'), JSON.stringify(foundT));
  ok('pliki: pusty plik zgłoszony', /pusty\.pdf.*0 bajtów/s.test(all));
  ok('pliki: statusy nie zmieniają się same', await page.evaluate(() => !window.__qm.model.docs.status.operat));
  await page.screenshot({ path: OUT + 'app_pliki.png' });
  await page.click('[data-dir="save"]');
  ok('pliki: zapis etapów na liście', await page.evaluate(() => { const s = window.__qm.model.docs.status; return s.operat === 3 && s.dsu === 3 && s.konserwator === 1; }), JSON.stringify(await page.evaluate(() => window.__qm.model.docs.status)));
  await page.locator('.dir-extra summary').click();
  await page.locator('[data-assign$="notatka.txt"]').selectOption('grunty');
  ok('pliki: ręczne przypisanie', (await page.$$eval('.dir-t', b => b.map(x => x.textContent))).some(t => /Wypisy z rejestru/.test(t)));
  ok('pliki: przycisk budowy mostu z przetargu', await page.locator('[data-dir="tender"]').count() === 1);
  fs.rmSync(dir, { recursive: true });
  // droga Chrome/Edge: prawdziwy uchwyt folderu (z pamięci strony, bo okna systemowego test nie kliknie)
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory(), d = await root.getDirectoryHandle('Most', { create: true }), sub = await d.getDirectoryHandle('Geotechnika', { create: true });
    const w = async (h, n, s) => { const f = await (await h.getFileHandle(n, { create: true })).createWritable(); await f.write(s); await f.close(); };
    await w(d, 'KIP.txt', 'karta'); await w(sub, 'wyniki.txt', 'liczby'); await w(d, '~$KIP.txt', 'x');
    window.showDirectoryPicker = async () => d;
  });
  await page.click('[data-dir="pick"]');
  await page.waitForFunction(() => /^2 pliki/.test((document.querySelector('.dir-sum b') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
  ok('pliki: uchwyt folderu z podfolderem, bez plików tymczasowych', /^2 pliki/.test(await page.textContent('.dir-sum b')) && await page.locator('.dir-t').count() === 2, await page.textContent('.dir-sum'));
  ok('pliki: sam podfolder daje „w toku”', await page.locator('[data-pick="geotechnika"]').inputValue() === '1');
  await page.evaluate(async () => { const d = await window.showDirectoryPicker(); const f = await (await d.getFileHandle('Operat wodnoprawny.txt', { create: true })).createWritable(); await f.write('nowy'); await f.close(); });
  await page.click('[data-dir="again"]');
  await page.waitForFunction(() => /^3 pliki/.test((document.querySelector('.dir-sum b') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
  ok('pliki: „Sprawdź ponownie” widzi nowy plik', /^3 pliki/.test(await page.textContent('.dir-sum b')));
}
// skróty: projekt QuickMost i dokumenty przetargu prosto z folderu
await page.evaluate(async () => { const d = await window.showDirectoryPicker(), w = async (n, t) => { const f = await (await d.getFileHandle(n, { create: true })).createWritable(); await f.write(t); await f.close(); };
  const m = JSON.parse(JSON.stringify(window.__qm.model)); m.name = 'Z folderu';
  await w('stary.quickmost.json', JSON.stringify({ quickmost: 2, model: m, variants: [] }));
  await w('OPZ.txt', 'Opis przedmiotu zamówienia. Budowa mostu trzyprzęsłowego o konstrukcji zespolonej stalowo-betonowej, układ przęseł 12,5 + 17,0 + 12,5 m. Szerokość jezdni 7,0 m (2 x 3,50 m).'); });
await page.click('[data-dir="again"]'); await page.waitForSelector('[data-dir="project"]');
await page.click('[data-dir="project"]'); await page.waitForTimeout(600);
ok('pliki: otwarcie projektu z folderu', await page.evaluate(() => window.__qm.model.name) === 'Z folderu');
await page.click('#btnDocs'); await page.click('.dc-tabs [data-dtab="pliki"]');
await page.click('[data-dir="tender"]'); await page.waitForTimeout(1500);
ok('pliki: most z dokumentów przetargu w folderze', await page.evaluate(() => window.__qm.model.spans.join()) === '12.5,17,12.5', await page.evaluate(() => window.__qm.model.spans.join()));
// archiwum ZIP: opłaty na liście i okno „Przetarg”
await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
await page.click('#btnDocs'); await page.click('.dc-tabs [data-dtab="lista"]');
ok('opłaty: suma i kwoty na liście', /\d zł/.test(await page.textContent('.dc-fees b')) && await page.locator('.doc-fee').count() > 3, await page.textContent('.dc-fees'));
await page.click('.dc-tabs [data-dtab="pliki"]');
const ZIP = new URL('./fixtures/przetarg.zip', import.meta.url).pathname;
await page.setInputFiles('#dirFiles', ZIP);
await page.waitForFunction(() => /^3 pliki/.test((document.querySelector('.dir-sum b') || {}).textContent || ''), null, { timeout: 15000 }).catch(() => {});
ok('ZIP: pliki ze środka w przeglądzie', /1 archiwum ZIP/.test(await page.textContent('.dir-sum')) && (await page.$$eval('.dir-t', b => b.map(x => x.textContent))).some(t => /geotech/i.test(t)), await page.textContent('.dir-sum'));
await page.screenshot({ path: OUT + 'app_zip.png' });
await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); const q = window.__qm, m = JSON.parse(JSON.stringify(q.model)); m.spans = [30]; q.setModel(m); });
await page.click('#btnTender'); await page.setInputFiles('#tenderFiles', ZIP); await page.waitForTimeout(3000);
ok('ZIP: okno „Przetarg” czyta OPZ z archiwum', /OPZ/.test(await page.textContent('#tenderFileList')) && await page.evaluate(() => window.__qm.model.spans.join()) !== '30', await page.textContent('#tenderFileList') + ' ' + await page.evaluate(() => window.__qm.model.spans.join()));
await browser.close();
console.log(fails ? `${fails} BŁĘDÓW` : 'TESTY FOLDERU OK');
process.exit(fails ? 1 : 0);
