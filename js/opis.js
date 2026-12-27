// opis.js — opis techniczny koncepcji, generowany z modelu, do edycji w Wordzie.
// Najpierw budujemy listę bloków (tytuł, nagłówki, akapity, listy, tabele) — to da się sprawdzić testem —
// a potem zamieniamy ją na RTF. RTF to zwykły tekst ze znacznikami: Word, LibreOffice i WordPad otwierają go
// jak dokument i można go zapisać jako .docx. Polskie litery zapisujemy jako \uNNNN? (RTF nie ma UTF-8).
import * as C from './calc.js';
import { culvertStatics } from './culvert.js';
import { accessStairs, steps } from './access.js';
import { equipment } from './equipment.js';
import * as OT from './otoczenie.js';

const fmt = (v, d = 2) => C.round(v, d).toLocaleString('pl-PL');
const lvl = v => v.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });   // rzędne zawsze z 2 miejscami

// ---------- bloki dokumentu ----------
export function opisBlocks(m) {
  const g = C.geometry(m);
  const k = C.costs(m);
  const ch = C.checks(m);
  const B = [];
  const title = t => B.push({ t: 'title', text: t });
  const h = t => B.push({ t: 'h', text: t });
  const p = t => B.push({ t: 'p', text: t });
  const list = items => items.length && B.push({ t: 'list', items });
  const table = rows => B.push({ t: 'table', rows: rows.filter(Boolean) });
  const ob = m.obstacle || { type: 'brak' };
  const isCv = k.culvert;
  let n = 0;
  const sec = t => h(`${++n}. ${t}`);

  title(`Opis techniczny — koncepcja\n${m.name}`);
  p(`Stadium: koncepcja. Data: ${new Date().toLocaleDateString('pl-PL')}. Opracowano w programie QuickMost na podstawie modelu obiektu; wartości są szacunkowe i wymagają weryfikacji w projekcie budowlanym.`);

  // 1. Przedmiot
  sec('Przedmiot opracowania');
  const site = m.site;
  const parcels = site && site.parcels && site.parcels.length ? site.parcels : [];
  const where = parcels.length ? ` Obiekt położony jest w gminie ${[...new Set(parcels.map(q => q.gmina).filter(Boolean))].join(', ') || '—'}, obręb ${[...new Set(parcels.map(q => q.obreb).filter(Boolean))].join(', ') || '—'}, na działkach nr ${parcels.map(q => q.nr).filter(Boolean).join(', ')}.` : '';
  p(isCv
    ? `Przedmiotem opracowania jest koncepcja przepustu (małego mostu) w ciągu drogi — ${C.OBSTACLES[ob.type] ? C.OBSTACLES[ob.type].label.toLowerCase() : 'przeszkoda'} pod drogą.${where}`
    : `Przedmiotem opracowania jest koncepcja obiektu mostowego „${m.name}”: ${C.TYPES[m.type].label.toLowerCase()}, ${g.spans.length === 1 ? 'jednoprzęsłowy' : `${g.spans.length}-przęsłowy`}, o długości całkowitej ${fmt(g.L, 1)} m.${where}`);
  if (m.tender && m.tender.title) p(`Opracowanie odnosi się do postępowania: ${m.tender.title}.`);

  // 2. Podstawy
  sec('Podstawy opracowania');
  list([
    'Katalog typowych konstrukcji drogowych obiektów inżynierskich WR-M-21-1 — dobór kart przyczółków, podpór i przepustów.',
    isCv ? null : 'Wytyczne WR-M-11 — przyczółki, skrzydła, stożki i płyty przejściowe.',
    ob.type === 'rzeka' ? 'Wytyczne WR-M-12 — obliczenia hydrauliczne mostów i przepustów.' : null,
    ob.type === 'droga' || ob.type === 'droga_as' ? 'Rozporządzenie Ministra Infrastruktury z 24.06.2022 r. w sprawie przepisów techniczno-budowlanych dotyczących dróg publicznych (Dz.U. 2022 poz. 1518 ze zm.) — skrajnia drogi pod obiektem.' : null,
    site ? `Dane przestrzenne GUGiK (numeryczny model terenu, granice działek ULDK), pobrane ${site.date || '—'}.` : null,
    site && site.flood ? 'Mapy zagrożenia powodziowego (ISOK, Wody Polskie) — orientacyjne rzędne wody.' : null,
    site && site.utilities ? 'Krajowa Integracja Uzbrojenia Terenu (GUGiK, dane GESUT powiatów) — informacyjnie, do potwierdzenia na mapie do celów projektowych.' : null,
    site && site.mpzp ? 'Krajowa Integracja Miejscowych Planów Zagospodarowania Przestrzennego (GUGiK).' : null,
    'Model obiektu i obliczenia wstępne programu QuickMost.',
  ].filter(Boolean));

  // 3. Uwarunkowania
  sec('Uwarunkowania lokalizacyjne');
  if (ob.type === 'brak') p('Obiekt nad terenem bez przeszkody wymagającej prześwitu.');
  else p(`Przeszkoda: ${C.OBSTACLES[ob.type].label.toLowerCase()}, szerokość ${fmt(ob.width, 1)} m, wymagany prześwit ${fmt(ob.clearance, 2)} m.`);
  if (site && site.flood) {
    const lv = site.flood.levels || {};
    const lab = { q10: 'Q10%', q1: 'Q1%', q02: 'Q0,2%' };
    list(Object.keys(lab).filter(key => lv[key]).map(key => `Woda powodziowa ${lab[key]}: ok. ${fmt(lv[key].level, 2)} m n.p.m. (oszacowanie z NMT na granicy zalewu).`));
  }
  if (site) p(`Teren w osi obiektu przyjęto z numerycznego modelu terenu; poziom odniesienia 0,00 = ${fmt(site.h0, 2)} m n.p.m.`);
  if (site && site.utilities) {
    const ks = OT.UTIL_KINDS.filter(kk => site.utilities.kinds && site.utilities.kinds[kk.key]);
    p(ks.length
      ? `W osi obiektu występuje uzbrojenie terenu: sieć ${ks.map(kk => kk.label).join(', ')} (wg danych GESUT). Przed projektem budowlanym należy uzyskać warunki techniczne od gestorów sieci i przewidzieć przebudowę albo zabezpieczenie urządzeń kolidujących z podporami i wykopami.`
      : `Uzbrojenie terenu: ${OT.utilitiesSummary(site.utilities)} — do potwierdzenia na mapie do celów projektowych.`);
  }
  if (site && site.mpzp) {
    const pl = site.mpzp;
    p(pl.found
      ? `Teren objęty jest miejscowym planem zagospodarowania przestrzennego${pl.name ? ` „${pl.name}”` : ''}${pl.act ? ` (uchwała ${pl.act})` : ''}${pl.symbol || pl.purpose ? `; przeznaczenie terenu w miejscu obiektu: ${[pl.symbol, pl.purpose].filter(Boolean).join(' — ')}` : ''}.`
      : 'W miejscu obiektu krajowa usługa planów miejscowych nie wykazuje obowiązującego planu — lokalizację inwestycji ustali decyzja (dla drogi publicznej: decyzja ZRID).');
  }

  if (isCv) {
    const st = culvertStatics(m, g), s = st.s, it = s.it;
    sec('Opis rozwiązania');
    p(`Zaprojektowano przepust ${s.kind.label.toLowerCase()} wg karty ${s.kind.card} katalogu WR-M-21-1, o świetle ${it.label}, długości ${fmt(s.Lp, 2)} m${s.nElem ? ` (${s.nElem} elementów)` : ''}. Naziom nad przepustem ${fmt(s.hn, 2)} m przy największym dopuszczalnym wg karty ${fmt(it.hnMax, 1)} m (wykorzystanie ${Math.round(Math.max(0, st.util) * 100)}%). Korona drogi ${fmt(g.B, 2)} m.`);
    table([['Element', 'Wartość'], ...st.moments.map(x => [`Moment obliczeniowy ${x.name} (tab. ${st.tab})`, `${x.value} kNm/m`]),
      ['Zbrojenie wg karty', `${it.rebar} kg/m³${it.footRebar ? `, ławy ${it.footRebar} kg/m³` : ''}`]]);
    if (s.hy) {
      sec('Hydraulika (WR-M-12)');
      p(`Przepływ miarodajny Q1% = ${fmt(s.hy.Q)} m³/s. Typ pracy przepustu: ${s.hy.type}${s.hy.submerged ? ', wlot zatopiony' : ', wlot niezatopiony'}. Woda przed wlotem ${fmt(s.hy.head)} m nad dnem wlotu, prędkość w przepuście ${fmt(s.hy.v, 1)} m/s (dopuszczalna ${fmt(s.hy.vMax, 1)} m/s).`);
    }
  } else {
    const a = C.abutmentShape(g, -1);
    sec('Opis rozwiązania konstrukcyjnego');
    h(`${n}.1. Układ statyczny i wymiary`);
    p(`Układ przęseł: ${g.spans.map(x => fmt(x, 2)).join(' + ')} m, długość całkowita ${fmt(g.L, 2)} m, szerokość całkowita ${fmt(g.B, 2)} m, powierzchnia pomostu ${fmt(g.B * g.L, 0)} m².${g.spans.length > 1 ? ' Ustrój ciągły.' : ''}${g.skew > 0 ? ` Podpory skośne pod kątem ${fmt(g.skew, 0)}°.` : ''}`);
    h(`${n}.2. Przekrój poprzeczny`);
    p(g.isFoot ? `Kładka o szerokości użytkowej ${fmt(g.walk, 2)} m.`
      : `Jezdnia ${m.lanes} × ${fmt(m.laneWidth, 2)} m z opaskami ${fmt(m.shoulder, 2)} m; chodniki ${fmt(m.sidewalkL, 2)} m (lewy) i ${fmt(m.sidewalkR, 2)} m (prawy).`);
    h(`${n}.3. Ustrój nośny`);
    if (g.isBox) {
      const b = C.boxDims(g);
      p(`Ustrój skrzynkowy z betonu sprężonego C50/60, ${g.n === 1 ? 'jedna skrzynka jednokomorowa' : `${g.n} skrzynki jednokomorowe`} o wysokości ${fmt(g.h, 2)} m: środniki grubości ${fmt(b.tw, 2)} m, płyta dolna ${fmt(b.bb, 2)} m × ${fmt(b.tb, 2)} m (nad podporami pogrubiona do ${fmt(C.BOX.tbSup, 2)} m), płyta górna ${fmt(g.slab, 2)} m ze wspornikami ${fmt((b.s - b.bt) / 2, 2)} m. Sprężenie kablami 19T15 prowadzonymi w środnikach. Technologia wykonania (rusztowanie, nasuwanie podłużne lub metoda nawisowa) do ustalenia w dalszej fazie.`);
    } else if (g.isFrame) {
      p(`Rama żelbetowa zintegrowana: płyta pełna o grubości ${fmt(g.h, 2)} m połączona monolitycznie z przyczółkami${g.spans.length > 1 ? ' i podporami pośrednimi' : ''}. Obiekt bez łożysk i urządzeń dylatacyjnych; zmiany długości od temperatury przejmuje nasyp za przyczółkami (płyty przejściowe). Momenty w koncepcji z obwiedni dwóch skrajnych warunków utwierdzenia końców.`);
    } else p(g.isSlab ? `Płyta żelbetowa pełna o grubości ${fmt(g.h, 2)} m.` : `${C.TYPES[m.type].label}: ${g.n} dźwigarów o wysokości ${fmt(g.h, 2)} m, płyta pomostu ${fmt(g.slab, 2)} m.`);
    h(`${n}.4. Podpory`);
    p(`Przyczółki masywne wg karty ${a.card} (WR-M-21-1), skrzydła podwieszone długości ${fmt(a.wingLen, 1)} m, stożki nasypu 1:1,5${a.pp ? `, płyty przejściowe długości ${fmt(a.pp.Lpp, 1)} m (WR-M-11 p. 6.6)` : ''}.`);
    if (g.pierHeights.length) {
      const q = C.pierShape(m, g, 0);
      p(q.form === 'slupy' ? `Podpory pośrednie słupowe wg karty ${q.card}: ${q.n} słupy Ø${fmt(q.d, 1)} m${q.cap ? ' z oczepem' : ' bezpośrednio pod łożyskami'}.` : `Podpory pośrednie ścianowe (filary) wg karty ${q.card}, grubość ${fmt(q.t, 1)} m, końce zaostrzone.`);
    }
    h(`${n}.5. Posadowienie`);
    p(g.onPiles ? 'Ze względu na słabe grunty przyjęto posadowienie pośrednie na palach wierconych. Długości pali do ustalenia po badaniach geotechnicznych.' : 'Przyjęto posadowienie bezpośrednie na ławach fundamentowych; do potwierdzenia dokumentacją geotechniczną.');
    h(`${n}.6. Niweleta i prześwit`);
    p(`Niweleta na początku obiektu +${lvl(g.levelAt(0))} m, na końcu +${lvl(g.levelAt(g.L))} m (spadek ${fmt(g.grade, 2)}%). Prześwit pod obiektem ${fmt(g.underside, 2)} m${ob.type !== 'brak' ? ` przy wymaganym ${fmt(ob.clearance, 2)} m` : ''}.`);

    const jt = C.joints(m, g);
    if (jt) {
      h(`${n}.7. Łożyska i dylatacje`);
      p(`Punkt stały (łożyska nieprzesuwne): ${jt.fixedLabel}. Przemieszczenia końców ustroju wg WR-M-71 tab. 5.2.1 (${jt.mat.label}, zakres temperatur ${jt.mat.range}); typ zabezpieczenia szczelin wg tab. 5.2.2:`);
      list(jt.ends.map(e => `${e.side === 'lewy' ? 'Początek' : 'Koniec'} obiektu: ${fmt(e.Ld, 1)} m od punktu stałego, przemieszczenie ${fmt(e.u, 0)} mm (±${fmt(e.u / 2, 0)}) — ${e.type.label}.`));
      const bs = C.bearings(m, g);
      if (bs) {
        p('Zestawienie łożysk (układ wg WR-M-71 4.2 (6); reakcje ULS z obliczeń wstępnych, równy podział na łożyska linii):');
        table([['Linia podpór', 'Łożyska', 'R max / R min na łożysko [kN]', 'Przesuw [mm]'],
          ...bs.map(r => [r.name + (r.fixed ? ' (punkt stały)' : ''), `${r.nb} szt.: ${r.layout}`, `${fmt(r.perMax, 0)} / ${fmt(r.perMin, 0)}`, r.u < 0.5 ? '0' : `±${fmt(r.u / 2, 0)}`])]);
      }
    }

    const st = accessStairs(m, g);
    if (st) {
      h(`${n}.8. Dostęp dla utrzymania`);
      p('Przy każdym przyczółku przewidziano schody skarpowe dla obsługi z prefabrykatów żelbetowych wg WR-M-71 rozdz. 18 (karty WRM-71-15.01/02): szerokość użytkowa co najmniej 0,8 m, stopnie nie wyższe niż 18 cm i nie węższe niż 27 cm, skarpa 1:1,5, balustrada jednostronna przy różnicy poziomów ponad 1,0 m.');
      list(st.flatMap(e => [
        `Przyczółek ${e.side}: z pobocza do podnóża skarpy — różnica poziomów ${fmt(e.main.H, 2)} m, ${steps(e.main.n)}, długość biegu ok. ${fmt(e.main.len, 1)} m.`,
        e.shelf ? `Przyczółek ${e.side}: z terenu do odsadzki (dostęp do łożysk) — ${fmt(e.shelf.H, 2)} m, ${steps(e.shelf.n)}, ok. ${fmt(e.shelf.len, 1)} m.` : null,
      ].filter(Boolean)));
      if (!g.isFoot && m.sidewalkL <= 0 && m.sidewalkR <= 0) p('Na obiekcie nie ma chodnika — przewiduje się chodnik dla obsługi o skrajni co najmniej 0,90 × 1,90 m (WR-M-11 8.3).');
    }

    const eq = equipment(m);
    if (eq) {
      h(`${n}.9. Zestawienie wyposażenia`);
      table([['Element', 'Ilość', 'Uwagi'], ...eq]);
    }

    const bh = C.bridgeHydro(m, g);
    if (bh && !bh.err) {
      sec('Hydraulika (WR-M-12)');
      p(`Przepływ miarodajny Q0,5% = ${fmt(bh.Q, 1)} m³/s, zwierciadło wody +${lvl(bh.yw)} m. Światło mostu ${fmt(bh.L, 1)} m przy wymaganym ${fmt(bh.Lmin, 1)} m. Najniższy spód konstrukcji ${fmt(bh.fbMin, 2)} m nad wodą miarodajną.`);
    } else if (ob.type === 'rzeka') {
      sec('Hydraulika');
      p('Nie podano przepływu Q0,5% — obliczenia hydrauliczne do wykonania na podstawie operatu hydrologicznego (WR-M-12).');
    }

    const env = C.envelope(m), G = env.girder;
    sec('Obliczenia wstępne');
    p(`Obliczenia metodą elementów skończonych, kombinacja 1,35·g + 1,35·q. ${env.loads.qNote}.`);
    table([['Wielkość', 'Wartość'],
      ['Moment przęsłowy / podporowy (cały most)', `${fmt(env.MEdPos, 0)} / ${fmt(env.MEdNeg, 0)} kNm`],
      ['Największa reakcja podpory', `${fmt(Math.max(...env.Rmax), 0)} kN`],
      ['Wykorzystanie nośności: zginanie / ścinanie', `${Math.round(G.cap.bend * 100)}% / ${Math.round(G.cap.shear * 100)}%`],
      Number.isFinite(env.freq) ? ['Częstotliwość drgań własnych f1', `${fmt(env.freq, 2)} Hz`] : null,
    ]);
  }

  // Koszt
  sec('Szacunek kosztów (netto)');
  table([['Pozycja', 'Wartość'], ...C.costBreakdown(m).parts.map(q => [q.label, C.fmtPLN(q.value)]), ['Razem netto', C.fmtPLN(k.total)]]);
  p(`Wskaźnik: ${isCv ? `${C.fmtPLN(k.total / culvertStatics(m, g).s.Lp)} za metr przepustu` : `${C.fmtPLN(k.perM2)} za m² pomostu`}. Ceny jednostkowe orientacyjne; kwota zawiera rezerwę 15%.`);

  // Kontrole
  const errs = ch.filter(c => c.level === 'err'), warns = ch.filter(c => c.level === 'warn');
  sec('Wyniki kontroli koncepcji');
  if (!errs.length && !warns.length) p('Kontrole programu nie wykazały błędów ani ostrzeżeń.');
  if (errs.length) { p('Do poprawienia:'); list(errs.map(c => c.text)); }
  if (warns.length) { p('Do sprawdzenia:'); list(warns.map(c => c.text)); }

  sec('Zastrzeżenia');
  p('Opis dotyczy koncepcji. Wymiary, ilości i koszty są szacunkowe (wskaźniki, katalog WR-M-21-1, uproszczony model obliczeniowy) i nie zastępują projektu budowlanego, obliczeń statycznych, dokumentacji geotechnicznej, operatu hydrologicznego ani kosztorysu inwestorskiego.');
  return B;
}

// ---------- RTF ----------
const rtfText = s => String(s).replace(/[\\{}]/g, c => '\\' + c)
  .replace(/\n/g, '\\line ')
  .replace(/[^\x00-\x7f]/g, c => { const u = c.charCodeAt(0); return `\\u${u > 32767 ? u - 65536 : u}?`; });

export function blocksToRtf(blocks) {
  const out = ['{\\rtf1\\ansi\\ansicpg1250\\deff0\\uc1{\\fonttbl{\\f0\\fswiss Calibri;}}',
    '{\\colortbl;\\red16\\green40\\blue70;\\red110\\green120\\blue130;}', '\\paperw11906\\paperh16838\\margl1418\\margr1134\\margt1134\\margb1134\\f0\\fs22'];
  for (const b of blocks) {
    if (b.t === 'page') out.push('\\page');
    if (b.t === 'right') out.push(`{\\pard\\qr\\sa60 ${rtfText(b.text)}\\par}`);
    if (b.t === 'title') out.push(`{\\pard\\qc\\sb120\\sa240\\b\\fs32\\cf1 ${rtfText(b.text)}\\par}`);
    if (b.t === 'h') out.push(`{\\pard\\keepn\\sb240\\sa100\\b\\fs24\\cf1 ${rtfText(b.text)}\\par}`);
    if (b.t === 'p') out.push(`{\\pard\\qj\\sa120\\sl276\\slmult1 ${rtfText(b.text)}\\par}`);
    if (b.t === 'b') out.push(`{\\pard\\keepn\\sb120\\sa60\\b ${rtfText(b.text)}\\par}`);
    if (b.t === 'list') b.items.forEach(it => out.push(`{\\pard\\fi-284\\li568\\sa60 \\bullet\\tab ${rtfText(it)}\\par}`));
    if (b.t === 'table') {
      // granice komórek w twipach (1/1440 cala), szerokość tekstu A4 = 9354; 2 kolumny: opis szeroki + wartość,
      // więcej kolumn: pierwsza 30%, reszta po równo. Pierwsza kolumna do lewej, pozostałe do prawej.
      const nc = b.rows[0].length;
      const edges = nc === 2 ? [5900, 9354] : nc === 3 ? [2806, 4396, 9354]      // 3 kolumny: element / ilość / szerokie uwagi
        : Array.from({ length: nc }, (_, c) => Math.round(9354 * (c === 0 ? 0.3 : 0.3 + 0.7 * c / (nc - 1))));
      // do prawej tylko krótkie wartości liczbowe, np. „542 / 227”, „14,0 m” (sprawdzamy pierwszy wiersz danych)
      const right = b.rows[0].map((_, c) => { const v = String((b.rows[1] || [])[c] ?? ''); return c > 0 && (nc === 2 || (/^[±−-]?\d/.test(v) && v.length <= 16)); });
      b.rows.forEach((r, i) => {
        const bold = i === 0 ? '\\b' : '';
        out.push(`\\trowd\\trgaph100\\trleft0${i === 0 ? '\\trhdr' : ''}${edges.map(x => `\\clbrdrb\\brdrs\\brdrw10\\cellx${x}`).join('')}`
          + r.map((txt, c) => `\\pard\\intbl${right[c] ? '\\qr' : ''}${bold} ${rtfText(txt)}\\cell`).join('') + '\\b0\\row');
      });
      out.push('{\\pard\\sa0\\fs8\\par}');
    }
  }
  out.push('}');
  return out.join('\r\n');
}

export const opisRtf = m => blocksToRtf(opisBlocks(m));
