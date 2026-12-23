// cadexport.js — skrypt AutoCAD-a (.scr) dla nakładki „Kreator Mostów” (~/kreator-mostow/autocad/kreator-mostow.lsp).
// Skrypt to te same odpowiedzi, które projektant wpisałby ręcznie na pytania poleceń MOST_PRZEKROJ, MOST_PODLUZNY,
// MOST_FILAR, MOST_Z6 i MOST_PRZEPUST. Nakładka rysuje wtedy elementy z kart katalogu WR-M-21-1 na warstwach
// szablonu biura. Nakładka korzysta tylko z kart katalogowych (rozpiętości skokowo), więc QuickMost dobiera
// najbliższą kartę i mówi, gdzie odbiega od modelu.
// W skrypcie nie ma pustych linii (w AutoCAD-zie pusta linia = Enter) ani polskich znaków (stary zapis ANSI).
import * as C from './calc.js';
import { culvertShape } from './culvert.js';

// Karty z nakładki (km:*belki*, km:*z6-rl*, km:*przepust-kolowy*, km:*przepust-prost*) — przepisane z kreator-mostow.lsp
export const Z5_SPANS = [8, 11, 14, 17, 20, 23, 26];
export const Z6_SPANS = [20, 25, 30, 35, 40];
const Z1_2 = [1.0, 1.2, 1.5];                                                     // przepusty kołowe: średnica
const Z1_3 = [[1.0, 1.0], [1.2, 1.2], [1.5, 1.5], [2.0, 2.0], [2.0, 1.5], [2.5, 2.5], [2.5, 1.5], [3.0, 3.0], [3.0, 2.0]];
const CLASS = { AS: 'S', GPGZ: 'G', LD: 'D' };                                    // klasa drogi do filara Z9-FP1

const ascii = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L')
  .replace(/[^\x20-\x7e]/g, '-');
const num = (v, d = 2) => String(Math.round(v * 10 ** d) / 10 ** d);          // kropka dziesiętna, jak w linii poleceń
const pl = (v, d = 2) => num(v, d).replace('.', ',');          // do komunikatów: przecinek dziesiętny
const nearest = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

// Zwraca { lines: [...] (bez pustych), notes: [{level:'ok'|'warn', text}] }
export function kreatorScript(m) {
  const g = C.geometry(m);
  const lines = [`; QuickMost -> Kreator Mostow: ${ascii(m.name)}`, '; Wymaga wczytanej nakladki kreator-mostow.lsp (APPLOAD).'];
  const notes = [];
  const ok = t => notes.push({ level: 'ok', text: t }), warn = t => notes.push({ level: 'warn', text: t });
  const found = g.onPiles ? '_Pale' : '_Bezposredni';

  if (m.type === 'przepust') {
    const s = culvertShape(m, g), it = s.it;
    let typ = null, idx = 0;
    if (it.kind === 'okragly') { typ = '_Kolowy'; idx = Z1_2.findIndex(d => Math.abs(d - it.B) < 1e-6) + 1; }
    if (it.kind === 'skrzynkowy') { typ = '_Prostokatny'; idx = Z1_3.findIndex(([b, h]) => Math.abs(b - it.B) < 1e-6 && Math.abs(h - it.H) < 1e-6) + 1; }
    if (typ && idx > 0) {
      lines.push(`; przepust ${it.kind} ${num(it.B, 1)} x ${num(it.H, 1)} m, nasyp nad przepustem ${num(s.hn)} m`,
        'MOST_PRZEPUST', typ, String(idx), '0,0', num(s.hn));
      ok(`Przepust ${s.it.label}: MOST_PRZEPUST, karta ${s.kind.card}, naziom ${pl(s.hn)} m.`);
    } else {
      warn(`Przepust ${s.kind.label.toLowerCase()} (${s.kind.card}) — nakładka rysuje tylko przepusty Z1-2 i Z1-3; skrypt bez przepustu.`);
    }
  } else {
    const Lmax = g.maxSpan;
    const pierCount = g.spans.length - 1;
    let deckDone = false;
    if (m.type === 'sprezony') {
      const card = nearest(Z5_SPANS, Lmax);
      if (Math.abs(card - Lmax) <= 1.5) {
        const curbToCurb = Math.round(g.carriageway * 100);
        const sw = v => Math.max(0, Math.round((v || 0) * 100));
        lines.push(`; przekroj poprzeczny: belki Z5, karta ${card} m (model: ${num(Lmax, 1)} m), uklad wlasny pasow`,
          'MOST_PRZEKROJ', String(card), '_Wlasny', String(curbToCurb), String(sw(m.sidewalkL)), String(sw(m.sidewalkR)),
          `_${CLASS[(m.hydro || {}).road] || 'D'}`, '0,0');
        ok(`Przekrój: MOST_PRZEKROJ, belki Z5 karta ${card} m, jezdnia ${curbToCurb} cm, chodniki ${sw(m.sidewalkL)} / ${sw(m.sidewalkR)} cm.`);
        if (Math.abs(card - Lmax) > 0.01) warn(`Rozpiętość ${pl(Lmax, 1)} m nie ma karty Z5 — użyta najbliższa ${card} m.`);
        if (pierCount === 0) {
          const s = Math.max(1, Math.abs(g.grade || 0));
          lines.push(`; przekroj podluzny: przeslo ${card} m + 2 przyczolki typ 1`, 'MOST_PODLUZNY', String(card), found, num(s, 1), '35,0');
          ok(`Przekrój podłużny: MOST_PODLUZNY, posadowienie ${g.onPiles ? 'na palach' : 'bezpośrednie'}, niweleta ${pl(s, 1)}%.`);
        } else {
          warn('Most wieloprzęsłowy — MOST_PODLUZNY rysuje jedno przęsło z przyczółkami, więc przekrój podłużny pominięty.');
        }
        deckDone = true;
      } else {
        warn(`Rozpiętość ${pl(Lmax, 1)} m jest poza kartami Z5 (${Z5_SPANS.join(', ')} m) — przekrój do narysowania ręcznie.`);
      }
    }
    if (m.type === 'zespolony') {
      const card = nearest(Z6_SPANS, Lmax);
      if (Math.abs(card - Lmax) <= 2.5) {
        lines.push(`; przekroj poprzeczny: belki stalowe walcowane Z6-RL, karta ${card} m (model: ${num(Lmax, 1)} m)`, 'MOST_Z6', String(card), '0,0');
        ok(`Przekrój: MOST_Z6, karta Z6-RL ${card} m (pięć dwuteowników z płytą — układ katalogowy, nie szerokość z modelu).`);
        if (Math.abs(card - Lmax) > 0.01) warn(`Rozpiętość ${pl(Lmax, 1)} m nie ma karty Z6-RL — użyta najbliższa ${card} m.`);
        deckDone = true;
      } else {
        warn(`Rozpiętość ${pl(Lmax, 1)} m jest poza kartami Z6-RL (20–40 m) — przekrój do narysowania ręcznie.`);
      }
    }
    if (!deckDone && !['sprezony', 'zespolony'].includes(m.type)) {
      warn(`${C.TYPES[m.type].label} — nakładka nie ma karty dla tego ustroju (ma belki Z5, Z6-RL, Z7-PD, ramy Z4-RD); przekrój do narysowania ręcznie.`);
    }
    if (pierCount > 0 && !g.isFoot) {
      const kl = CLASS[(m.hydro || {}).road] || 'D';
      lines.push(`; filar posredni P1 (Z9-FP1), klasa ${kl}; filarow w modelu: ${pierCount}`, 'MOST_FILAR', `_${kl}`, '_Oba', '0,-20');
      ok(`Filar: MOST_FILAR, karta Z9-FP1, klasa drogi ${kl} (${pierCount} szt. w modelu — rysunek jednego, typowego).`);
    }
  }
  lines.push('_.ZOOM', '_E');
  if (lines.length <= 4) warn('Brak elementów do narysowania nakładką — skrypt tylko ustawi widok.');
  return { lines, notes };
}

// Tekst pliku .scr: CRLF (Windows), na końcu Enter
export const scrText = r => r.lines.join('\r\n') + '\r\n';

// Ten sam skrypt jako plik .lsp do wczytania poleceniem APPLOAD. Po co: Chrome i Windows blokują pobieranie .scr
// (to też rozszerzenie wygaszacza ekranu, czyli programu), także wewnątrz .zip, a SCRIPT w AutoCAD-zie zawsze
// dokleja „.scr” (plik .txt nie zadziała — sprawdzone w AutoCAD 2024). Plik .lsp po wczytaniu zapisuje skrypt
// do folderu tymczasowego AutoCAD-a (TEMPPREFIX) i od razu go uruchamia.
// extra = dodatkowe linie na końcu skryptu (tylko do testów: np. zapis wyniku).
export function lspText(r, extra = []) {
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';   // napis LISP-a
  const lines = [...r.lines, ...extra];
  return [
    ';; QuickMost -> Kreator Mostow. Wczytaj poleceniem APPLOAD (najpierw kreator-mostow.lsp, potem ten plik).',
    ';; Plik zapisuje skrypt qm_kreator.scr w folderze tymczasowym AutoCAD-a i uruchamia go poleceniem SCRIPT.',
    '(defun qm:kreator (/ p f)',
    '  (if (not c:MOST_PODLUZNY)',
    '    (princ "\\nQuickMost: najpierw wczytaj nakladke kreator-mostow.lsp (APPLOAD), potem ponownie ten plik.")',
    '    (progn',
    '      (setq p (strcat (getvar "TEMPPREFIX") "qm_kreator.scr") f (open p "w"))',
    '      (foreach s (list',
    ...lines.map(s => '        ' + q(s)),
    '        ) (write-line s f))',
    '      (close f)',
    '      (princ "\\nQuickMost: uruchamiam skrypt Kreatora Mostow...")',
    '      (command "_.SCRIPT" p)))',
    '  (princ))',
    '(qm:kreator)',
    '',
  ].join('\r\n');
}
