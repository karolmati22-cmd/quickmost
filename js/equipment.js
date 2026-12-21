// equipment.js — zestawienie wyposażenia obiektu w jednym miejscu (do opisu technicznego, raportu i CSV).
// Nic tu nie liczymy od nowa: zbieramy wyniki modułów, które mają już swoje źródła:
//   łożyska (js/bearings.js, WR-M-71 rozdz. 4), dylatacje (js/joints.js, WR-M-71 5.2), bariery (js/barriers.js,
//   WR-M-71 12.2), wpusty (deckDrainage, WR-M-71 10.2.2), schody dla obsługi (js/access.js, WR-M-71 rozdz. 18),
//   ilości izolacji, nawierzchni i balustrad z kosztorysu (calc.quantities).
import * as C from './calc.js';
import { barrierNeed } from './barriers.js';
import { accessStairs, steps } from './access.js';

const f = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');

// Wiersze: [element, ilość, uwagi]
export function equipment(m) {
  if (m.type === 'przepust') return null;
  const g = C.geometry(m), { q } = C.quantities(m);
  const rows = [];
  const bs = C.bearings(m, g);
  if (bs) {
    const nb = bs[0].nb, lines = bs.length;
    rows.push(['Łożyska', `${nb * lines} szt.`, `${lines} ${lines < 5 ? 'linie' : 'linii'} podpór po ${nb}: 1 nieprzesuwne, ${(nb - 1) + (lines - 1)} jednokierunkowo przesuwne (prowadzone), ${(lines - 1) * (nb - 1)} wielokierunkowo przesuwne; max ${Math.round(Math.max(...bs.map(r => r.perMax)))} kN na łożysko (ULS)`]);
  }
  const jt = C.joints(m, g);
  if (jt) jt.ends.forEach(e => rows.push([`Dylatacja — ${e.side === 'lewy' ? 'początek' : 'koniec'} obiektu`, `${f(g.Bs)} m`, `${e.type.label}, przesuw ${Math.round(e.u)} mm (±${Math.round(e.u / 2)})`]));
  if (!g.isFoot && m.lanes > 0) {
    const deckLen = g.L + 2 * C.abutmentShape(g, 1).deckEnd;
    const bn = barrierNeed(m, deckLen);
    const more = bn.extra.some(e => e > 0);
    rows.push(['Bariery ochronne skrajne', `2 × ${f(deckLen)} m`, `na obiekcie; długość czynna dla klasy ${bn.label} ≥ ${bn.req.join(' / ')} m${more ? ` — na każdym dojeździe dodatkowo ${bn.extra.map(e => f(e)).join(' / ')} m` : ''} (WR-M-71 12.2 (6))${bn.req.length > 1 ? ', warianty dla V < 70 / 70–100 / > 100 km/h' : ''}`]);
  }
  rows.push(['Balustrady', `${f(q.balustrady_m)} m`, 'obie krawędzie obiektu']);
  if (!g.isFoot) {
    const d = C.deckDrainage(g);
    rows.push(['Wpusty mostowe', `${d.n} szt.`, `co ≤ ${d.s} m przy obu krawężnikach${d.extra ? ', + po 2 przed dylatacją' : ''} (WR-M-71 10.2.2)`]);
  }
  rows.push(['Izolacja pomostu', `${f(q.izolacja_m2, 0)} m²`, '']);
  rows.push(['Nawierzchnia jezdni i chodników', `${f(q.nawierzchnia_m2, 0)} m²`, '']);
  const st = accessStairs(m, g);
  if (st) {
    const fl = st.flatMap(e => [e.main, e.shelf].filter(Boolean));
    rows.push(['Schody skarpowe dla obsługi', `${fl.length} biegi`, `razem ${steps(fl.reduce((a, x) => a + x.n, 0))}, ok. ${f(fl.reduce((a, x) => a + x.len, 0))} m biegu; szer. ≥ 0,8 m (WR-M-71 rozdz. 18)`]);
  }
  return rows;
}
