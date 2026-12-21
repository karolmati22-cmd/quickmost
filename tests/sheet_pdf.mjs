// Arkusz koncepcji A3 -> PDF przez Chromium (sprawdza druk tak, jak robi to przeglądarka).
// Uruchom z serwerem na 127.0.0.1:8765: node tests/sheet_pdf.mjs <szablon> <plik.pdf>
import { chromium } from 'playwright-core';
import os from 'node:os';

const [tpl = 'rzeka', out = 'tests/screens/arkusz.pdf'] = process.argv.slice(2);
const exe = `${os.homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto('http://127.0.0.1:8765/app.html');
await page.evaluate(() => localStorage.setItem('qm-tour-done', '1'));
await page.goto('http://127.0.0.1:8765/app.html');
await page.waitForTimeout(800);
await page.evaluate(async id => {
  const T = (await import('/js/model.js')).TEMPLATES;
  window.__qm.setModel(JSON.parse(JSON.stringify(T.find(t => t.id === id).model)));
}, tpl);
await page.waitForTimeout(1200);
const sc = await page.evaluate(() => { const r = window.__qm_sheet(); document.body.classList.add('print-sheet'); return r; });
await page.emulateMedia({ media: 'print' });
await page.pdf({ path: out, preferCSSPageSize: true, printBackground: true });
console.log(JSON.stringify({ tpl, scales: sc, errors }));
await browser.close();
