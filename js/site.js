// site.js — okno "Lokalizacja": mapa (ortofotomapa + działki z Geoportalu), wskazanie początku i końca mostu,
// pobranie profilu terenu (NMT) i listy działek (ULDK), wstawienie ich do projektu.
// Leaflet jest ładowany jako zwykły skrypt (globalne L) w app.html.
import * as G from './geo.js';
import * as C from './calc.js';
import * as OSM from './osm.js';
import * as OT from './otoczenie.js';

const ORTO = 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution';
const KIEG = 'https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaEwidencjiGruntow';

const $ = s => document.querySelector(s);
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('pl-PL');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function setupSite({ getModel, setModel, toast, onApplied }) {
  const dlg = $('#siteDialog');
  let map = null, pts = [], markers = [], line = null, fetched = null, busy = false;
  let osm = null, osmRef = null, osmLayer = null;     // drogi i wody z OpenStreetMap wokół mostu

  function initMap() {
    if (map) return;
    map = L.map('siteMap', { zoomControl: true }).setView([52.1, 19.4], 6);
    L.tileLayer.wms(ORTO, { layers: 'Raster', format: 'image/jpeg', maxZoom: 20, attribution: 'Ortofotomapa © GUGiK' }).addTo(map);
    // działki pojawiają się dopiero przy dużym przybliżeniu (tak działa usługa KIEG)
    L.tileLayer.wms(KIEG, { layers: 'dzialki,numery_dzialek', format: 'image/png', transparent: true, minZoom: 16, maxZoom: 20,
      attribution: 'Działki © GUGiK (KIEG)' }).addTo(map);
    // warstwy do włączenia w rogu mapy: uzbrojenie terenu (sieci) i plany miejscowe — obie z krajowych usług GUGiK
    const util = L.tileLayer.wms(OT.KIUT, { layers: OT.KIUT_LAYERS, format: 'image/png', transparent: true, minZoom: 15, maxZoom: 20,
      attribution: 'Uzbrojenie terenu © GUGiK (KIUT, dane powiatów)' });
    const plans = L.tileLayer.wms(OT.MPZP, { layers: OT.MPZP_LAYERS, format: 'image/png', transparent: true, opacity: 0.65, minZoom: 13, maxZoom: 20,
      attribution: 'Plany miejscowe © GUGiK (KIMPZP, dane gmin)' });
    L.control.layers(null, { 'Uzbrojenie terenu (sieci)': util, 'Plany miejscowe (MPZP)': plans }, { collapsed: false, position: 'topright' }).addTo(map);
    map.on('click', e => addPoint(e.latlng.lat, e.latlng.lng));
  }

  function clearPoints() {
    markers.forEach(mk => mk.remove()); markers = [];
    if (line) { line.remove(); line = null; }
    pts = []; fetched = null;
    $('#siteResult').innerHTML = '';
    $('#siteApply').disabled = true;
  }

  function addPoint(lat, lon) {
    if (busy) return;
    if (pts.length >= 2) clearPoints();
    pts.push({ lat, lon });
    const mk = L.circleMarker([lat, lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#f08a3c', fillOpacity: 1 })
      .bindTooltip(pts.length === 1 ? 'Początek (lewy przyczółek)' : 'Koniec (prawy przyczółek)', { permanent: true, direction: 'top', offset: [0, -8] })
      .addTo(map);
    markers.push(mk);
    if (pts.length === 2) {
      line = L.polyline(pts.map(p => [p.lat, p.lon]), { color: '#f08a3c', weight: 5 }).addTo(map);
      if (!map.getBounds().contains(line.getBounds())) map.fitBounds(line.getBounds(), { padding: [60, 60], maxZoom: 18 });
      const L2 = G.distance(pts[0], pts[1]);
      status(`Długość mostu: ${fmt(L2)} m. Kliknij „Pobierz teren i działki”.`);
      $('#siteFetch').disabled = L2 < 3 || L2 > 2000;
      if (L2 > 2000) status('Odcinek dłuższy niż 2 km — wskaż krótszy.');
    } else {
      status('Teraz kliknij koniec mostu (prawy przyczółek).');
      $('#siteFetch').disabled = true;
    }
  }

  function status(t) { $('#siteStatus').textContent = t; }

  const midOf = () => pts.length === 2 ? { lat: (pts[0].lat + pts[1].lat) / 2, lon: (pts[0].lon + pts[1].lon) / 2 } : pts[0];

  // Drogi i wody z OpenStreetMap — pobieramy raz dla okolicy (ponownie, gdy most przesunie się o > 80 m)
  async function loadOsm(ref) {
    if (osm && osmRef && G.distance(osmRef, ref) < 80) return osm;
    osm = await OSM.fetchOsm(ref.lat, ref.lon, 250);
    osmRef = ref;
    return osm;
  }

  function drawOsm(cross) {
    if (osmLayer) osmLayer.remove();
    osmLayer = L.layerGroup().addTo(map);
    osm.areas.forEach(a => L.polygon(a.pts, { color: '#2f7fc1', weight: 1, fillOpacity: 0.25, interactive: false }).addTo(osmLayer));
    osm.rivers.forEach(r => L.polyline(r.pts, { color: '#2f7fc1', weight: 3, interactive: false }).addTo(osmLayer));
    osm.roads.forEach(r => L.polyline(r.pts, { color: cross && r === cross.road ? '#ffd23f' : '#ffffff', weight: cross && r === cross.road ? 5 : 2,
      opacity: 0.85, dashArray: cross && r === cross.road ? null : '4 4', interactive: false }).addTo(osmLayer));
  }

  // „Most na osi drogi”: szukamy w OpenStreetMap drogi przecinającej rzekę najbliżej wskazanego miejsca
  // i ustawiamy oba końce mostu na osi tej drogi (środek nad wodą, długość z szerokości wody albo obecna).
  // opt.near — punkt odniesienia (np. środek działek z przetargu), opt.length — długość mostu (np. z dokumentów),
  // opt.river — nazwa rzeki z dokumentów (wolimy przecięcie z tą rzeką). Zwraca true, gdy most został ustawiony.
  async function roadAxis(opt = {}) {
    if (busy) return false;
    initMap();
    const c = map.getCenter();
    const ref = opt.near || (pts.length ? midOf() : { lat: c.lat, lon: c.lng });
    if (!opt.near && !pts.length && map.getZoom() < 14) { status('Przybliż mapę do miejsca mostu (albo kliknij punkt przy drodze) i wtedy „Most na osi drogi”.'); return false; }
    const prefA = opt.near ? null : pts[0] || null;
    busy = true;
    // serwery OSM bywają wolne (do minuty) — pokazujemy, ile już czekamy
    const t0 = Date.now();
    const tick = setInterval(() => status(`Szukam drogi i rzeki w OpenStreetMap… ${Math.round((Date.now() - t0) / 1000)} s (serwery bywają przeciążone, czekam do 60 s)`), 1000);
    status('Szukam drogi i rzeki w OpenStreetMap…');
    try {
      await loadOsm(ref);
      clearInterval(tick);
      const m = getModel();
      const cross = OSM.findCrossing(osm, ref, { foot: m.type === 'kladka', river: opt.river, road: opt.road });
      if (!cross) { status('W pobliżu nie ma dróg w OpenStreetMap — wskaż początek i koniec mostu ręcznie.'); return false; }
      const L0 = opt.length || OSM.suggestLength(cross) || m.spans.reduce((a, b) => a + b, 0);
      const { a, b } = OSM.bridgeEnds(cross, L0, prefA);
      busy = false;
      clearPoints();
      addPoint(a.lat, a.lon); addPoint(b.lat, b.lon);
      drawOsm(cross);
      const over = cross.river ? `nad: ${cross.riverName || 'ciek bez nazwy'}` : 'droga nie przecina wody w OSM — most w najbliższym punkcie drogi';
      status(`Oś drogi: ${cross.roadName}, ${over}${cross.waterWidth ? ` (woda ok. ${fmt(cross.waterWidth)} m)` : ''}. ` +
        `Most ${fmt(L0)} m ustawiony wzdłuż drogi — popraw końce klikając, albo „Pobierz teren i działki”.`);
      return true;
    } catch (e) {
      status('Nie udało się pobrać danych z OpenStreetMap: ' + e.message);
      return false;
    } finally { clearInterval(tick); busy = false; }
  }

  async function doFetch() {
    if (pts.length !== 2 || busy) return;
    busy = true; $('#siteFetch').disabled = true;
    try {
      const L0 = G.distance(pts[0], pts[1]);
      status('Pobieram wysokości terenu (NMT)…');
      const { L: Lm, profile } = await G.fetchProfile(pts[0], pts[1], { step: L0 > 400 ? 2 : 1, ext: 20 });
      // siatka terenu wokół mostu (prawdziwy kształt doliny w 3D)
      const h0 = G.interp(profile.map(p => [p.s, p.h]), 0);
      // gęstość: krótki most — punkt co ~2 m (widać wąskie koryto), długi — co ~6 m; razem ≤ 10 000 punktów
      const X = Lm + 120, W = Math.max(60, Math.min(150, 0.5 * Lm + 40));
      const nx = Math.max(40, Math.min(160, Math.round(X / 2) + 1));
      const nz = Math.max(31, Math.min(61, Math.round(2 * W / 2.5) + 1)) | 1;   // nieparzyste: wiersz z = 0 leży na osi mostu
      const grid = await G.fetchGrid(pts[0], pts[1], { x0: -60, x1: Lm + 60, nx, z0: -W, z1: W, nz }, h0,
        (i, n) => status(`Pobieram siatkę terenu wokół mostu (NMT)… ${i}/${n} punktów`));
      status('Sprawdzam działki pod mostem (ULDK)…');
      const parcels = await G.fetchParcels(pts[0], pts[1], { step: Math.max(5, Lm / 40), onProgress: (i, n) => status(`Sprawdzam działki pod mostem (ULDK)… ${i}/${n}`) });
      let flood = null;
      if ($('#siteFlood').checked) {
        status('Sprawdzam strefy zagrożenia powodziowego (mapy Wód Polskich)… to może potrwać do minuty');
        flood = await G.fetchFlood(pts[0], pts[1], profile, { onProgress: (i, n) => status(`Sprawdzam strefy powodziowe (Wody Polskie, ISOK)… ${i}/${n}`) })
          .catch(() => null);
      }
      // uzbrojenie terenu w osi mostu i plan miejscowy (GUGiK) — informacyjnie, błąd nie przerywa reszty
      let utilities = null, mpzp = null;
      if ($('#siteUtil').checked) {
        status('Sprawdzam uzbrojenie terenu (sieci) i plan miejscowy (Geoportal)…');
        [utilities, mpzp] = await Promise.all([
          OT.fetchUtilities(pts[0], pts[1], { onProgress: (i, n) => status(`Sprawdzam uzbrojenie terenu w osi mostu (KIUT)… ${i}/${n}`) }).catch(() => null),
          OT.fetchPlan(pts[0], pts[1]).catch(() => null),
        ]);
      }
      // rzeka i drogi do rzutu z góry (OpenStreetMap) — bez nich też działa, więc błąd tylko pomijamy
      status('Pobieram drogi i rzekę z OpenStreetMap…');
      const osmNow = await loadOsm(midOf()).catch(() => null);
      fetched = { Lm, profile, parcels, grid, flood, utilities, mpzp, osm:osmNow ? OSM.clipOsm(osmNow, midOf(), Math.max(160, Lm / 2 + 100)) : null };
      showResult();
      status(parcels.failed
        ? `Gotowe, ale ${parcels.failed} punktów nie udało się sprawdzić (usługa działek odpowiadała zbyt wolno) — lista działek może być niepełna. Możesz pobrać ponownie.`
        : 'Gotowe. Sprawdź profil i działki, potem „Wstaw do projektu”.');
      $('#siteApply').disabled = false;
    } catch (e) {
      status('Nie udało się: ' + e.message);
    } finally {
      busy = false; $('#siteFetch').disabled = pts.length !== 2;
    }
  }

  function showResult() {
    const { Lm, profile, parcels } = fetched;
    const hs = profile.map(p => p.h), hmin = Math.min(...hs), hmax = Math.max(...hs);
    const water = G.detectWater(profile, Lm);
    const s0 = profile[0].s, s1 = profile[profile.length - 1].s;
    const W = 520, H = 120, sx = s => (s - s0) / (s1 - s0) * W, sy = h => H - 8 - (h - hmin) / Math.max(1, hmax - hmin) * (H - 24);
    const path = profile.map((p, i) => `${i ? 'L' : 'M'}${sx(p.s).toFixed(1)},${sy(p.h).toFixed(1)}`).join(' ');
    $('#siteResult').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" class="site-prof">
        <path d="${path} L${W},${H} L0,${H} Z" class="ground"/>
        <path d="${path}" class="ground-line" style="stroke-width:1.5"/>
        <line x1="${sx(0)}" x2="${sx(Lm)}" y1="10" y2="10" stroke="#f08a3c" stroke-width="3"/>
        <text x="4" y="22" class="t">${fmt(hmax)} m n.p.m.</text><text x="4" y="${H - 12}" class="t">${fmt(hmin)} m n.p.m.</text>
        <text x="${sx(Lm / 2)}" y="24" class="t" text-anchor="middle">most ${fmt(Lm)} m</text>
        ${water ? `<rect x="${sx(water.center - water.width / 2)}" y="${sy(hmin) - 4}" width="${sx(water.center + water.width / 2) - sx(water.center - water.width / 2)}" height="5" fill="#4a90c2"/>` : ''}
      </svg>
      <label class="chk site-water"><input type="checkbox" id="siteWater" ${water ? 'checked' : 'disabled'}>
        ${water ? `wykryto wodę: ok. ${fmt(water.width)} m szerokości, ${fmt(water.center)} m od początku — ustaw jako przeszkodę „rzeka”` : 'nie wykryto wody pod mostem (przeszkodę ustawisz ręcznie)'}</label>
      ${floodHTML(fetched.flood)}
      ${envHTML(fetched.utilities, fetched.mpzp, $('#siteUtil').checked)}
      <div class="site-parcels"><b>Działki pod mostem (${parcels.length}):</b>
        ${parcels.length ? `<ul>${parcels.map(p => `<li>${esc(p.nr)} — obręb ${esc(p.obreb)}, ${esc(p.gmina)} <span class="hint">(${esc(p.id)})</span></li>`).join('')}</ul>` : '<p class="hint">Nie znaleziono działek (np. teren wód lub brak danych).</p>'}
      </div>`;
  }

  function apply() {
    if (!fetched) return;
    const m = JSON.parse(JSON.stringify(getModel()));
    const t = G.toTerrain(fetched.profile, fetched.Lm);
    if ($('#siteFit').checked) {
      m.spans = fitSpans(m.spans, fetched.Lm, (C.TYPES[m.type] || C.TYPES.zelbet).maxSpan);
      const oldL = getModel().spans.reduce((a, b) => a + b, 0), k = fetched.Lm / oldL;
      if (m.obstacle) { m.obstacle.center = Math.round(m.obstacle.center * k * 2) / 2; m.obstacle.width = Math.round(m.obstacle.width * k * 2) / 2; }
    }
    // rzeka wykryta z profilu terenu -> ustaw przeszkodę (zachowaj wymagany prześwit, jeśli była rzeką)
    const water = G.detectWater(fetched.profile, fetched.Lm);
    if (water && $('#siteWater').checked) {
      const keep = m.obstacle && m.obstacle.type === 'rzeka' ? m.obstacle.clearance : C.OBSTACLES.rzeka.clearance;
      m.obstacle = { type: 'rzeka', center: water.center, width: water.width, clearance: keep };
    }
    m.terrain = t.terrain;
    const today = new Date().toISOString().slice(0, 10);
    m.site = { a: pts[0], b: pts[1], h0: t.h0, length: t.length, parcels: fetched.parcels, date: today,
      label: $('#siteSearch').value || '', grid: fetched.grid, osm: fetched.osm,
      flood: fetched.flood ? { levels: fetched.flood.levels, date: today, failed: fetched.flood.failed } : null,
      utilities: fetched.utilities ? { ...fetched.utilities, date: today } : null, mpzp: fetched.mpzp };
    // domyślnie woda stuletnia (Q1%), jeśli mapa powodziowa ją ma — typowy scenariusz do projektowania mostów
    const lv = fetched.flood && fetched.flood.levels;
    m.water = { mode: lv && lv.q1 ? 'q1' : lv && lv.q10 ? 'q10' : 'nmt', manual: (m.water && m.water.manual) || 0 };
    setModel(m);
    dlg.close();
    toast(`Wstawiono teren z Geoportalu (${fetched.profile.length} punktów) i ${fetched.parcels.length} działek.`);
    if (onApplied) onApplied(m);
  }

  async function search() {
    const q = $('#siteSearch').value.trim();
    if (!q) return;
    initMap();
    status('Szukam adresu…');
    try {
      const r = await G.geocode(q);
      if (!r) return status('Nie znaleziono adresu — spróbuj np. „Kraków, Wawel 1” albo samą miejscowość.');
      map.setView([r.lat, r.lon], 17);
      status(`Znaleziono: ${r.label}. Kliknij na mapie początek mostu.`);
    } catch (e) { status('Wyszukiwanie nie działa: ' + e.message); }
  }

  $('#btnSite').addEventListener('click', () => {
    dlg.showModal();
    initMap();
    setTimeout(() => {
      map.invalidateSize();
      const m = getModel();
      if (m.site && !pts.length) map.fitBounds([[m.site.a.lat, m.site.a.lon], [m.site.b.lat, m.site.b.lon]], { padding: [60, 60], maxZoom: 18 });
    }, 50);
    $('#siteClear').disabled = !getModel().terrain;
    if (!pts.length) status('Wyszukaj miejsce albo przybliż mapę, potem kliknij początek mostu (lewy przyczółek).');
  });
  $('#siteSearchBtn').addEventListener('click', search);
  $('#siteSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } });
  $('#siteFetch').addEventListener('click', doFetch);
  $('#siteApply').addEventListener('click', apply);
  $('#siteReset').addEventListener('click', clearPoints);
  $('#siteRoad').addEventListener('click', () => roadAxis());
  $('#siteClear').addEventListener('click', () => {
    const m = JSON.parse(JSON.stringify(getModel()));
    m.terrain = null; m.site = null;
    setModel(m); dlg.close(); toast('Usunięto teren — znów płaski.');
  });
  // do testów automatycznych: wstrzyknięcie punktów bez klikania w mapę
  window.__qm_site = { addPoint, doFetch, apply, roadAxis, get fetched() { return fetched; }, get points() { return pts; },
    setView: (lat, lon, z = 17) => { initMap(); map.setView([lat, lon], z); } };

  // Otwarcie okna na działkach z przetargu i — gdy auto — zbudowanie całego modelu bez klikania:
  // oś drogi z OSM -> teren i działki z Geoportalu -> wstawienie do projektu. Gdy krok się nie uda, okno zostaje
  // otwarte z komunikatem, a resztę można dokończyć ręcznie.
  let parcelBoxes = null;
  async function openAt(list, label, { auto = false, length = 0, river = '' } = {}) {
    dlg.showModal();
    initMap();
    await new Promise(r => setTimeout(r, 50));
    map.invalidateSize();
    if (parcelBoxes) parcelBoxes.remove();
    parcelBoxes = L.layerGroup().addTo(map);
    // od najmniejszej: działka pod rzeką albo drogą bywa długa na kilometry, a most stoi przy tej małej
    const size = p => G.distance({ lat: p.bbox[1], lon: p.bbox[0] }, { lat: p.bbox[3], lon: p.bbox[2] });
    const withBox = list.filter(p => p.bbox).sort((p, q) => size(p) - size(q));
    const boxes = withBox.map(p => [[p.bbox[1], p.bbox[0]], [p.bbox[3], p.bbox[2]]]);
    boxes.forEach((b, i) => L.rectangle(b, { color: '#ffd23f', weight: 2, fill: false, interactive: false })
      .bindTooltip(`dz. ${withBox[i].nr}`, { permanent: true, direction: 'center', className: 'parcel-tip' }).addTo(parcelBoxes));
    const near = boxes.filter((b, i) => i === 0 || size(withBox[i]) < 500);   // duże działki nie oddalają mapy
    if (boxes.length) map.fitBounds(L.latLngBounds(near.flat()), { padding: [80, 80], maxZoom: 18 });
    clearPoints();
    if (label) $('#siteSearch').value = label;
    const where = `Działki z przetargu: ${list.map(p => p.nr).join(', ')} (obręb ${list[0].obreb}, gm. ${list[0].gmina}).`;
    if (!auto || !boxes.length) {
      status(`${where} Kliknij „Most na osi drogi” — znajdę drogę i rzekę w tym miejscu — albo wskaż początek i koniec mostu ręcznie.`);
      return false;
    }
    const all = L.latLngBounds(boxes[0]).getCenter();          // środek najmniejszej działki
    const ok = await roadAxis({ near: { lat: all.lat, lon: all.lng }, length, river });
    if (!ok) { $('#siteStatus').textContent = where + ' ' + $('#siteStatus').textContent; return false; }
    fetched = null;                              // żeby nie wstawić wyników z poprzedniego pobrania
    await doFetch();
    if (!fetched) return false;
    apply();
    return true;
  }

  // To samo bez działek: punkt przecięcia drogi z rzeką znaleziony po nazwach z dokumentów (miejscowość, rzeka, nr drogi)
  async function openAtPoint(center, label, { length = 0, river = '', road = '' } = {}) {
    dlg.showModal();
    initMap();
    await new Promise(r => setTimeout(r, 50));
    map.invalidateSize();
    if (parcelBoxes) { parcelBoxes.remove(); parcelBoxes = null; }
    map.setView([center.lat, center.lon], 17);
    clearPoints();
    if (label) $('#siteSearch').value = label;
    const ok = await roadAxis({ near: center, length, river, road });
    if (!ok) return false;
    fetched = null;
    await doFetch();
    if (!fetched) return false;
    apply();
    return true;
  }
  return { openAt, openAtPoint };
}

// Uzbrojenie terenu i plan miejscowy w oknie lokalizacji
function envHTML(u, p, asked) {
  if (!asked) return '';
  const sw = k => `<i style="background:${k.color}"></i>`;
  const ks = u ? OT.UTIL_KINDS.filter(k => u.kinds[k.key]) : [];
  const util = !u ? '<p class="hint">Uzbrojenie terenu: usługa nie odpowiedziała — spróbuj pobrać ponownie.</p>'
    : ks.length ? `<ul class="site-utils">${ks.map(k => `<li>${sw(k)}sieć ${k.label} — ${u.kinds[k.key].at.map(s => fmt(s, 0)).join(', ')} m od początku mostu</li>`).join('')}</ul>`
      : `<p class="hint">${esc(OT.utilitiesSummary(u))}.</p>`;
  const plan = !p ? '<p class="hint">Plan miejscowy: usługa nie odpowiedziała.</p>'
    : !p.found ? '<p class="hint">Plan miejscowy: w usłudze krajowej nie ma planu w miejscu mostu (gmina go nie ma albo nie udostępnia).</p>'
      : `<p>${p.name ? `Plan „${esc(p.name)}”` : 'Plan miejscowy'}${p.symbol ? `, teren <b>${esc(p.symbol)}</b>` : ''}${p.purpose ? ` — ${esc(p.purpose)}` : ''}` +
        `${p.act ? `, uchwała ${esc(p.act)}` : ''}${p.www ? ` · <a href="${esc(p.www)}" target="_blank" rel="noopener">uchwała / rysunek planu</a>` : ''}` +
        `${p.raw ? `<br><span class="hint">${esc(p.raw)}</span>` : ''}</p>`;
  return `<div class="site-env"><b>Uzbrojenie terenu w osi mostu</b> <span class="hint">(GESUT z powiatów, usługa KIUT — orientacyjnie, rozstrzyga mapa do celów projektowych)</span>${util}
    <b>Plan miejscowy (MPZP)</b>${plan}</div>`;
}

// Opis wyników map powodziowych w oknie lokalizacji
function floodHTML(flood) {
  if (!flood) return `<p class="hint">Strefy powodziowe: nie sprawdzono (zaznacz opcję i pobierz ponownie) albo usługa Wód Polskich nie odpowiedziała.</p>`;
  const rows = G.FLOOD_SCEN.map(sc => {
    const v = flood.levels[sc.key];
    return `<li><b>${sc.label}</b>: ${v ? `woda ok. <b>${fmt(v.level, 2)} m n.p.m.</b>${v.beyondStart || v.beyondEnd ? ' — zalew sięga poza most' : ''}` : 'brak zalewu w tym miejscu'}</li>`;
  }).join('');
  return `<div class="site-flood"><b>Strefy zagrożenia powodziowego (mapy Wód Polskich, ISOK):</b><ul>${rows}</ul>
    <p class="hint">Poziom wody szacowany z zasięgu zalewu i wysokości terenu (NMT) — orientacyjnie, dokładne rzędne podaje operat hydrologiczny.${flood.failed ? ` ${flood.failed} punktów nie odpowiedziało.` : ''}</p></div>`;
}

// Dopasowanie przęseł do nowej długości mostu L:
// najpierw proporcjonalnie; jeśli któreś przęsło wyszłoby za długie dla typu mostu (albo > 300 m),
// dobieramy nową liczbę przęseł ~0,8·maxSpan, skrajne nieco krótsze (0,8 sąsiedniego) — typowy układ belki ciągłej.
export function fitSpans(spans, L, maxSpan) {
  const oldL = spans.reduce((a, b) => a + b, 0);
  let out = spans.map(s => s * L / oldL);
  if (Math.max(...out) > Math.min(300, maxSpan * 1.2)) {
    const target = Math.min(300, maxSpan * 0.8);
    const n = Math.min(15, Math.max(1, Math.ceil(L / target)));
    if (n <= 2) out = Array(n).fill(L / n);
    else {
      const inner = L / (n - 2 + 1.6);                      // 2 przęsła skrajne po 0,8 wewnętrznego
      out = [0.8 * inner, ...Array(n - 2).fill(inner), 0.8 * inner];
    }
  }
  out = out.map(s => Math.max(3, Math.round(s * 2) / 2));   // zaokrąglenie do 0,5 m
  const diff = L - out.reduce((a, b) => a + b, 0);         // reszta na ostatnie przęsło
  out[out.length - 1] = Math.max(3, Math.round((out[out.length - 1] + diff) * 100) / 100);
  return out;
}

// Spherical Mercator (EPSG:3857) — do statycznej mapy w raporcie
export function to3857(lat, lon) {
  const R = 6378137;
  return { x: R * lon * Math.PI / 180, y: R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) };
}

// Ortofotomapa jako tekstura terenu w 3D. Model ma oś x wzdłuż mostu (od początku a), oś z w prawo.
// Liczymy prostokąt (EPSG:3857) obejmujący pas terenu x∈[x0,x1], z∈[-halfW,halfW] i funkcję uv(x,z) dla wierzchołków.
// Odwzorowanie (x,z) -> 3857 jest liniowe (obrót + skala), więc tekstura na trójkątach nie jest zniekształcona.
export function orthoFrame(site, x0, x1, halfW, maxPx = 2048) {
  const A = to3857(site.a.lat, site.a.lon), Bm = to3857(site.b.lat, site.b.lon);
  const dx = Bm.x - A.x, dy = Bm.y - A.y, len3857 = Math.hypot(dx, dy);
  const Ltrue = G.distance(site.a, site.b) || 1;
  const k = len3857 / Ltrue;                         // metry Mercatora na metr rzeczywisty (~1/cos φ)
  const ux = dx / len3857, uy = dy / len3857;        // kierunek mostu
  const rx = uy, ry = -ux;                           // w prawo od kierunku mostu (patrząc od a do b)
  const P = (x, z) => ({ X: A.x + (x * ux + z * rx) * k, Y: A.y + (x * uy + z * ry) * k });
  const corners = [P(x0, -halfW), P(x0, halfW), P(x1, -halfW), P(x1, halfW)];
  const minX = Math.min(...corners.map(c => c.X)), maxX = Math.max(...corners.map(c => c.X));
  const minY = Math.min(...corners.map(c => c.Y)), maxY = Math.max(...corners.map(c => c.Y));
  const w = maxX - minX, h = maxY - minY;
  const sc = maxPx / Math.max(w, h);
  const W = Math.max(64, Math.round(w * sc)), H = Math.max(64, Math.round(h * sc));
  const url = `${ORTO}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Raster&STYLES=&CRS=EPSG:3857&BBOX=${[minX, minY, maxX, maxY].map(v => v.toFixed(1)).join(',')}&WIDTH=${W}&HEIGHT=${H}&FORMAT=image/jpeg`;
  const uvAt = (x, z) => { const p = P(x, z); return [(p.X - minX) / w, (p.Y - minY) / h]; };
  return { url, uvAt };
}

// Adresy obrazków mapy (ortofotomapa + działki) wokół mostu — do raportu
export function siteMapUrls(site, w = 720, h = 300) {
  const a = to3857(site.a.lat, site.a.lon), b = to3857(site.b.lat, site.b.lon);
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const span = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y) * w / h, 60) * 1.6;  // zapas wokół mostu
  const hw = span / 2, hh = hw * h / w;
  const bbox = [cx - hw, cy - hh, cx + hw, cy + hh].map(v => v.toFixed(1)).join(',');
  const q = (base, layers, fmtImg, extra = '') => `${base}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layers}&STYLES=&CRS=EPSG:3857&BBOX=${bbox}&WIDTH=${w}&HEIGHT=${h}&FORMAT=${fmtImg}${extra}`;
  const px = p => ({ x: (p.x - (cx - hw)) / (2 * hw) * w, y: ((cy + hh) - p.y) / (2 * hh) * h });
  return { orto: q(ORTO, 'Raster', 'image/jpeg'), kieg: q(KIEG, 'dzialki,numery_dzialek', 'image/png', '&TRANSPARENT=true'),
    kiut: q(OT.KIUT, OT.KIUT_LAYERS, 'image/png', '&TRANSPARENT=true'), A: px(a), B: px(b), w, h };
}
