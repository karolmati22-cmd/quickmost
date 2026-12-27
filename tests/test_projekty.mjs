// Przejście ze starej wersji (jeden projekt w przeglądarce) na „Moje projekty” — nic nie może zginąć.
// Uruchom: bash tests/run_projekty.sh
import { chromium } from 'playwright-core';
import os from 'os';
import { TEMPLATES, normalize, toHash } from '../js/model.js';
const BASE = 'http://127.0.0.1:8765';
let fails = 0;
const ok = (n, c, x = '') => { if (!c) fails++; console.log(`${c ? 'OK  ' : 'FAIL'} ${n} ${x}`); };
const tpl = id => normalize(TEMPLATES.find(t => t.id === id).model);
const b = await chromium.launch({ executablePath: `${os.homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const old = { ...tpl('rzeka'), name: 'Stary projekt' }, vars = [{ id: 'v1', name: 'Wariant A', model: tpl('gminny'), saved: 'x' }];
const start = async (hash, seed = true) => {
  const ctx = await b.newContext(), p = await ctx.newPage();
  p.on('pageerror', e => ok('bez błędów strony', false, e.message));
  await p.goto(BASE + '/README.md');
  if (seed) await p.evaluate(([m, v]) => { localStorage.setItem('quickmost.project', JSON.stringify(m)); localStorage.setItem('quickmost.variants', JSON.stringify(v)); localStorage.setItem('quickmost.tour', '1'); }, [old, vars]);
  await p.goto(BASE + '/app.html' + hash); await p.waitForTimeout(900);
  return p;
};
const recs = p => p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('quickmost.p.')).map(k => JSON.parse(localStorage[k])).map(r => [r.model.name, r.variants.length]));
let p = await start('');
ok('stary projekt otwarty i na liście z wariantem', JSON.stringify(await recs(p)) === '[["Stary projekt",1]]', JSON.stringify(await recs(p)));
p = await start(toHash(tpl('kladka')));
let r = await recs(p);
ok('link nie kasuje starego projektu ani jego wariantów', r.length === 2 && r.some(x => x[0] === 'Stary projekt' && x[1] === 1) && r.some(x => x[1] === 0), JSON.stringify(r));
await p.reload(); await p.waitForTimeout(900);
ok('odświeżenie strony z linkiem nie robi kopii', (await recs(p)).length === 2);
await p.evaluate(() => { const m = JSON.parse(JSON.stringify(window.__qm.model)); m.name = 'Zmieniony'; window.__qm.setModel(m); });
await p.reload(); await p.waitForTimeout(900);
ok('zmiany w projekcie z linku przetrwają odświeżenie', await p.evaluate(() => window.__qm.model.name) === 'Zmieniony' && (await recs(p)).length === 2, JSON.stringify(await recs(p)));
p = await start('', false);
await p.evaluate(() => document.querySelector('[data-tpl="kladka"]').click()); await p.waitForTimeout(300);
await p.evaluate(() => document.querySelector('[data-tpl="wiadukt"]').click()); await p.waitForTimeout(300);
ok('nietknięte szablony nie zaśmiecają listy', (await recs(p)).length === 1, JSON.stringify(await recs(p)));
await b.close();
console.log(fails ? `${fails} BŁĘDÓW` : 'TESTY PROJEKTÓW OK');
process.exit(fails ? 1 : 0);
