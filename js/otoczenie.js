// otoczenie.js — co jeszcze jest w miejscu mostu, z usług GUGiK (bez klucza, z przeglądarki):
//  * uzbrojenie terenu — Krajowa Integracja Uzbrojenia Terenu (KIUT, dane GESUT z powiatów),
//  * miejscowy plan zagospodarowania przestrzennego — Krajowa Integracja MPZP (KIMPZP, dane z gmin).
// Obie usługi to WMS: obrazki warstw do mapy i GetFeatureInfo („co jest w tym punkcie”). Odpowiedzi
// przychodzą z serwerów powiatów i gmin, każdy w trochę innym formacie — dlatego odczyt jest „na słowa kluczowe”.

export const KIUT = 'https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaUzbrojeniaTerenu';
export const KIUT_LAYERS = 'przewod_wodociagowy,przewod_kanalizacyjny,przewod_elektroenergetyczny,przewod_gazowy,przewod_cieplowniczy,' +
  'przewod_telekomunikacyjny,przewod_specjalny,przewod_niezidentyfikowany,przewod_urzadzenia';
export const MPZP = 'https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaMiejscowychPlanowZagospodarowaniaPrzestrzennego';
export const MPZP_LAYERS = 'plany,raster,wektor-str,wektor-lzb,wektor-pow,wektor-lin,wektor-pkt,granice';

// rodzaje sieci: klucz, nazwa, kolor (jak na mapach zasadniczych), słowa w odpowiedzi usługi
export const UTIL_KINDS = [
// (code — początek kodu obiektu GESUT, np. SUWP = przewód wodociągowy; porównywany z wielkimi literami)
  { key: 'woda', label: 'wodociągowa', color: '#2f6fd6', re: /wodoci/i, code: /^SUW/ },
  { key: 'kan', label: 'kanalizacyjna', color: '#8a5a2b', re: /kanaliz/i, code: /^SUK/ },
  { key: 'elektr', label: 'elektroenergetyczna', color: '#d63a2f', re: /elektro/i, code: /^SUE/ },
  { key: 'gaz', label: 'gazowa', color: '#c9a400', re: /gazow/i, code: /^SUG/ },
  { key: 'cieplo', label: 'ciepłownicza', color: '#c44fb0', re: /ciepł|cieplow/i, code: /^SUC/ },
  { key: 'tele', label: 'telekomunikacyjna', color: '#e07a1f', re: /telekom/i, code: /^SUT/ },
  { key: 'inna', label: 'inna / niezidentyfikowana', color: '#555', re: /specjaln|niezident/i, code: /^SU[SNX]/ },
];

const merc = (lat, lon) => { const R = 6378137; return { x: R * lon * Math.PI / 180, y: R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) }; };
const dist = (a, b) => {
  const R = 6371000, f1 = a.lat * Math.PI / 180, f2 = b.lat * Math.PI / 180;
  const df = f2 - f1, dl = (b.lon - a.lon) * Math.PI / 180;
  return 2 * R * Math.asin(Math.sqrt(Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2));
};

async function getText(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.text(); }
  finally { clearTimeout(t); }
}

// Zapytanie „co jest w punkcie”: kwadrat r m wokół punktu, piksel = 1 m (serwery łapią obiekty w promieniu kilku pikseli)
function gfiUrl(base, layers, lat, lon, fmt, r = 50) {
  const p = merc(lat, lon), n = 2 * r + 1;
  return `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetFeatureInfo&LAYERS=${layers}&QUERY_LAYERS=${layers}&STYLES=` +
    `&CRS=EPSG:3857&BBOX=${(p.x - r).toFixed(1)},${(p.y - r).toFixed(1)},${(p.x + r).toFixed(1)},${(p.y + r).toFixed(1)}` +
    `&WIDTH=${n}&HEIGHT=${n}&I=${r}&J=${r}&INFO_FORMAT=${encodeURIComponent(fmt)}&FEATURE_COUNT=20`;
}

// Odpowiedź KIUT -> lista nazw obiektów, np. ['przewód wodociągowy', 'Przewód telekomunikacyjny'].
// Formaty: XML z <NAZWA_OBIEKTU>, tekst „nazwa_obiektu = '…'”, albo sam kod obiektu (SUWP, SUTP…).
export function parseUtilities(txt) {
  const names = [];
  for (const m of String(txt).matchAll(/nazwa_obiektu\s*(?:=\s*'|>)\s*([^'<\n]+)/gi)) if (m[1].trim()) names.push(m[1].trim());
  if (!names.length) for (const m of String(txt).matchAll(/kod_obiektu\s*(?:=\s*'|>)\s*([A-Z]{3,5})/gi)) names.push(m[1].toUpperCase());
  return names;
}
// Nazwa obiektu -> rodzaj sieci
export function kindOf(name) {
  const k = UTIL_KINDS.find(u => u.re.test(name)) || UTIL_KINDS.find(u => u.code.test(String(name).trim()));
  return k ? k.key : null;
}
// Odpowiedź KIUT -> [{ kind, name }]. Odpowiedź jest podzielona na warstwy („siec_wodociagowa”…), więc urządzenie
// bez rodzaju w nazwie (np. „zasuwa lub zawór”) dostaje rodzaj z nazwy warstwy.
export function parseUtilityKinds(txt) {
  const out = [];
  for (const block of String(txt).split(/(?=<ROWSET name=|Layer '|<\w+_layer>)/)) {
    const bn = (/ROWSET name="([^"]+)"|Layer '([^']+)'|<(\w+)_layer>/.exec(block) || []).slice(1).find(Boolean) || '';
    for (const name of parseUtilities(block)) {
      const kind = kindOf(name) || kindOf(bn.replace(/_/g, ' '));
      if (kind) out.push({ kind, name });
    }
  }
  return out;
}

// Uzbrojenie wzdłuż osi mostu: punkty co ~L/12 (5–15 m) od 10 m przed do 10 m za mostem.
// Zwraca { kinds: { woda: { n, at:[s…], names:[…] } … }, points, failed, empty }
// empty = ile punktów zwróciło „brak danych” (powiat nie udostępnia GESUT albo poza zasięgiem).
export async function fetchUtilities(a, b, { onProgress, ext = 10 } = {}) {
  const L = dist(a, b) || 1;
  const step = Math.min(15, Math.max(5, L / 12));
  const ss = [];
  for (let s = -ext; s <= L + ext + 1e-6; s += step) ss.push(Math.round(s * 10) / 10);
  const pos = s => ({ lat: a.lat + (b.lat - a.lat) * s / L, lon: a.lon + (b.lon - a.lon) * s / L });
  const kinds = {};
  let failed = 0, empty = 0, done = 0, i = 0;
  const worker = async () => {
    while (i < ss.length) {
      const s = ss[i++], p = pos(s);
      try {
        const txt = await getText(gfiUrl(KIUT, KIUT_LAYERS, p.lat, p.lon, 'text/plain', 25), 15000);
        if (/nie zwróciła wyników|brak wyniku|brak danych|no features/i.test(txt) && !/nazwa_obiektu/i.test(txt)) empty++;
        for (const { kind: k, name } of parseUtilityKinds(txt)) {
          const e = kinds[k] || (kinds[k] = { n: 0, at: [], names: [] });
          if (!e.at.includes(s)) { e.at.push(s); e.n++; }
          if (!e.names.includes(name.toLowerCase())) e.names.push(name.toLowerCase());
        }
      } catch { failed++; }
      done++; if (onProgress) onProgress(done, ss.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  Object.values(kinds).forEach(e => e.at.sort((x, y) => x - y));
  return { kinds, points: ss.length, failed, empty, step };
}

// Odpowiedź KIMPZP (text/plain) -> { found, name, symbol, purpose, act, www, raw }
// Formaty z gmin bywają różne: „@warstwa\nnagłówek;…\nwartości;…” (ArcGIS), „klucz = 'wartość'” (MapServer), GeoServer…
export function parsePlan(txt) {
  const t = String(txt || '').trim();
  if (!t || /no features|brak wyniku|nie zwróciła wyników|^\s*<\?xml[\s\S]*ServiceException/i.test(t)) return { found: false };
  const rec = {};
  // ArcGIS: wiersz nagłówków ze średnikami, pod nim wartości
  const lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (let k = 0; k < lines.length - 1; k++) {
    if (lines[k].split(';').length > 3 && lines[k + 1].split(';').length >= lines[k].split(';').length - 1 && !/^@/.test(lines[k + 1])) {
      const hs = lines[k].split(';'), vs = lines[k + 1].split(';');
      hs.forEach((h, j) => { if (h.trim() && vs[j] && vs[j].trim() && !(h.trim() in rec)) rec[h.trim()] = vs[j].trim(); });
      k++;
    }
  }
  // ArcGIS w jednym wierszu: „@Warstwa nagłówek1;…;nagłówekN; wartość1;…;wartośćN; ” (tyle samo nagłówków co wartości)
  if (!Object.keys(rec).length) {
    for (const block of t.split('@').filter(b => b.includes(';'))) {
      const tok = block.split(';');
      if (tok.length < 7) continue;
      const n = Math.floor(tok.length / 2);
      const hs = tok.slice(0, n), vs = tok.slice(n, 2 * n);
      hs[0] = hs[0].trim().split(/\s+/).pop();                // przed pierwszym nagłówkiem jest nazwa warstwy
      hs.forEach((h, j) => { if (h.trim() && vs[j] && vs[j].trim() && !(h.trim() in rec)) rec[h.trim()] = vs[j].trim(); });
    }
  }
  // MapServer: klucz = 'wartość'
  for (const m of t.matchAll(/([\p{L}_][\p{L}\d_ .]{1,40}?)\s*=\s*'([^']*)'/gu)) if (m[2].trim() && !(m[1].trim() in rec)) rec[m[1].trim()] = m[2].trim();
  const pick = re => { const k = Object.keys(rec).find(x => re.test(x)); return k ? rec[k] : ''; };
  const www = pick(/^(www|url|link|adres|hiperlacze|hiperłącze)/i);
  const out = {
    found: true,
    name: pick(/^nazwa(?!_obiektu)|nazwa.?mpzp|tytu[lł]|^plan/i),
    symbol: pick(/^oznaczenie$|^symbol|^oznacz/i),
    purpose: pick(/opis.?oznac|przeznacz|^opis|funkcj/i),
    act: [pick(/^uchwa[lł]/i), pick(/data.?uchwa/i)].filter(Boolean).join(' z '),
    www: /^https?:\/\//i.test(www) ? www : '',
  };
  if (!out.name && !out.symbol && !out.purpose) out.raw = t.replace(/\s+/g, ' ').slice(0, 300);
  return out;
}

// Plan miejscowy w środku mostu (i — gdy tam nic — na obu końcach)
export async function fetchPlan(a, b) {
  const mid = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
  for (const p of [mid, a, b]) {
    const txt = await getText(gfiUrl(MPZP, MPZP_LAYERS, p.lat, p.lon, 'text/plain', 10), 25000);
    const r = parsePlan(txt);
    if (r.found) return { ...r, at: p === mid ? 'środek mostu' : p === a ? 'początek mostu' : 'koniec mostu' };
  }
  return { found: false };
}

// Kontrole do listy w edytorze (gdy lokalizacja była pobrana z uzbrojeniem / planem)
export function siteChecks(m) {
  const s = m && m.site, out = [];
  if (!s) return out;
  const u = s.utilities;
  if (u) {
    const ks = UTIL_KINDS.filter(k => u.kinds && u.kinds[k.key]);
    if (ks.length) out.push({ level: 'warn', text: `Uzbrojenie terenu w osi mostu (GESUT z KIUT): sieć ${ks.map(k => k.label).join(', ')}. ` +
      'Możliwe kolizje z podporami i wykopami — potrzebne warunki i uzgodnienia z gestorami sieci, ewentualnie projekt przebudowy ' +
      'albo zabezpieczenia (rury osłonowe, przełożenie, podwieszenie pod pomostem). Dane orientacyjne — rozstrzyga mapa do celów projektowych.' });
    else if (u.points && u.empty >= u.points - u.failed) out.push({ level: 'ok', text: 'Uzbrojenie terenu: powiat nie udostępnia danych GESUT w usłudze krajowej (KIUT) — sieci sprawdzisz na mapie do celów projektowych.' });
    else out.push({ level: 'ok', text: 'Uzbrojenie terenu: w osi mostu nie ma sieci w danych GESUT (KIUT) — potwierdź na mapie do celów projektowych.' });
  }
  const p = s.mpzp;
  if (p && p.found) {
    const what = [p.symbol, p.purpose].filter(Boolean).join(' — ');
    // symbole dróg w planach zaczynają się od K (KDZ, KDL, 1KDD…); w opisie: drogi, ulice, komunikacja
    const transport = /^\s*\d*\s*K/.test(p.symbol || '') || /komunikac|drog|ulic|transport|kolej/i.test(p.purpose || '');
    out.push({ level: what && !transport ? 'warn' : 'ok', text: `MPZP w miejscu mostu (${p.at || 'oś'}): ${p.name ? `plan „${p.name}”` : 'plan miejscowy'}${what ? `, teren ${what}` : ''}${p.act ? `, uchwała ${p.act}` : ''}.` +
      (what && !transport ? ' Przeznaczenie nie jest komunikacyjne — sprawdź zgodność z planem (dla drogi publicznej lokalizację ustala decyzja ZRID).' : '') });
  } else if (p) out.push({ level: 'ok', text: 'MPZP: w miejscu mostu usługa krajowa (KIMPZP) nie pokazuje planu — gmina go nie ma albo nie udostępnia. Lokalizację ustali decyzja (dla drogi publicznej ZRID).' });
  return out;
}

// Krótki opis do okna / raportu
export function utilitiesSummary(u) {
  if (!u) return '';
  const ks = UTIL_KINDS.filter(k => u.kinds && u.kinds[k.key]);
  if (ks.length) return ks.map(k => `${k.label} (${u.kinds[k.key].n} ${u.kinds[k.key].n === 1 ? 'punkt' : 'pkt'} na osi)`).join(', ');
  if (u.empty >= u.points - u.failed) return 'brak danych GESUT z tego powiatu w usłudze krajowej';
  return 'nie znaleziono sieci w osi mostu';
}
