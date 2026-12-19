// Tworzy przykładowy raport PDF dla szablonu: node tests/make_report.mjs <id_szablonu>
import { chromium } from 'playwright-core';
import os from 'os';

const id = process.argv[2] || 'wiadukt';
const BASE = 'http://127.0.0.1:8765';
const out = new URL(`./screens/raport_${id}.pdf`, import.meta.url).pathname;
const browser = await chromium.launch({ executablePath: `${os.homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
await page.goto(BASE + '/app.html');
await page.evaluate(() => localStorage.clear());
await page.goto(BASE + '/app.html');
await page.click('#btnTemplates');
await page.click(`[data-tpl="${id}"]`);
await page.waitForTimeout(1200);
await page.evaluate(() => window.__qm_report());
await page.emulateMedia({ media: 'print' });
await page.pdf({ path: out, format: 'A4', printBackground: true });
await browser.close();
console.log('zapisano', out);
