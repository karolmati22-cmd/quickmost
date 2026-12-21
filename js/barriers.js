// barriers.js — bariery ochronne wg WR-M-71 rozdz. 12.2 (tekst w ~/kreator-mostow/zrodla/WR-M-71.txt,
// sprawdzony 2026-12-21):
//  (3) odległość lica bariery skrajnej od krawędzi pasa ruchu: ≥ 1,00 m dla dróg A, S, GP, G, Z; ≥ 0,75 m dla L, D
//      (oraz ≥ 0,50 m od krawędzi pobocza twardego / opaski zewnętrznej),
//  (4) bariera oddzielająca chodnik od jezdni z krawężnikiem ≥ 0,12 m: ≥ 0,50 m od krawędzi pasa ruchu,
//  (6) długość czynna barier skrajnych: A, S ≥ 60 m; GP, G ≥ 40 m; Z, L, D zależnie od prędkości
//      (< 70 km/h: 28 m, 70–100: 48 m, > 100: 60 m) — także gdy obiekt jest krótszy,
//  (7) bez odcinków początkowych i końcowych; (8) odcinki przejściowe ≥ 12 m wliczają się do długości czynnej.
// W QuickMost bariera stoi przy krawędzi jezdni, więc lico jest w odległości „opaski” od krawędzi pasa ruchu.

const f = (v, d = 2) => Number(v).toFixed(d).replace('.', ',');   // stała liczba miejsc: 1,00 m, 0,75 m
const LABEL = { AS: 'A lub S', GPGZ: 'GP, G lub Z', LD: 'L lub D' };

// Długość czynna wg 12.2 (6): req = wymagane długości (dla L/D trzy warianty prędkości), extra = ile dołożyć
// na KAŻDYM dojeździe, żeby razem z obiektem (deckLen) wyszło req
export function barrierNeed(m, deckLen) {
  const road = LABEL[m.hydro && m.hydro.road] ? m.hydro.road : 'LD';
  const req = road === 'AS' ? [60] : road === 'GPGZ' ? [40] : [28, 48, 60];
  return { road, label: LABEL[road], req, extra: req.map(r => Math.max(0, (r - deckLen) / 2)) };
}

export function barrierChecks(m, g, deckLen) {
  if (g.isFoot || !(m.lanes > 0)) return [];
  const road = barrierNeed(m, deckLen).road;
  const out = [];
  const needEdge = road === 'LD' ? 0.75 : 1.0;
  [['lewej', m.sidewalkL], ['prawej', m.sidewalkR]].forEach(([side, walk]) => {
    const need = walk > 0 ? 0.5 : needEdge;
    if (m.shoulder + 1e-9 < need) out.push({ level: 'warn', text: `Bariera po ${side} stronie: lico ${f(m.shoulder)} m od krawędzi pasa ruchu (opaska) < ${f(need)} m — ${walk > 0 ? 'bariera oddziela chodnik, WR-M-71 12.2 (4) przyjmuje ≥ 0,50 m (krawężnik ≥ 0,12 m)' : `bariera na krawędzi obiektu przy drodze klasy ${LABEL[road]}, WR-M-71 12.2 (3) przyjmuje ≥ ${f(needEdge)} m`}. Poszerz opaskę.` });
  });
  // długość czynna: na obiekcie mamy deckLen, resztę trzeba dobudować na dojazdach (po połowie z każdej strony)
  const { req, extra } = barrierNeed(m, deckLen);
  const txtReq = road === 'LD' ? `28 m (V < 70 km/h), 48 m (70–100 km/h) albo 60 m (> 100 km/h)` : `${req[0]} m${road === 'GPGZ' ? ' (dla klasy Z zależnie od prędkości: 28 / 48 / 60 m)' : ''}`;
  out.push({ level: 'ok', text: `Bariery: długość czynna bariery skrajnej przy drodze klasy ${LABEL[road]} ≥ ${txtReq} (WR-M-71 12.2 (6)), bez odcinków początkowych i końcowych, z odcinkami przejściowymi ≥ 12 m (12.2 (7)–(8)). Na obiekcie ${f(deckLen, 1)} m${extra.some(e => e > 0) ? ` — na każdym dojeździe dołóż ${extra.map(e => `${f(e, 1)} m`).join(' / ')} bariery` : ' — wystarcza na samym obiekcie'}. Lico od krawędzi pasa ruchu: ${f(m.shoulder)} m (wymagane ${f(needEdge)} m na krawędzi obiektu, 0,50 m przy chodniku).` });
  return out;
}
