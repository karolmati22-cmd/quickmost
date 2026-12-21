// access.js — dostęp dla utrzymania: schody skarpowe dla obsługi i chodnik dla obsługi.
// Źródła (tekst w ~/kreator-mostow/zrodla, sprawdzony 2026-12-21):
//  WR-M-71 18.1 (3)  schody skarpowe z poziomu pobocza (przy końcu skrzydła) do podnóża stożka/skarpy,
//  WR-M-71 18.1 (4)  gdy pod obiektem są skarpy — także schody z terenu do odsadzki przy przedniej ścianie
//                    przyczółka (dostęp do łożysk),
//  WR-M-71 18.2 (3)  szerokość użytkowa ≥ 0,8 m; (5) stopień ≤ 18 cm wysokości i ≥ 27 cm szerokości;
//                    (6) zalecane nachylenie skarpy 1:1,5; (7) balustrada jednostronna, gdy różnica poziomów > 1,0 m,
//  WR-M-71 18.4      karty WRM-71-15.01, 15.02 (schody skarpowe dla obsługi),
//  WR-M-11 8.3       chodnik dla obsługi (szer. ≥ 0,9 m, wys. ≥ 1,9 m), gdy na obiekcie nie ma dróg dla pieszych.
// Liczymy tylko ilości (biegi, stopnie, długość) — ceny schodów nie ma w kosztorysie (brak źródła ceny).
import { abutmentShape } from './calc.js';

const RISE = 0.18, SLOPE = 1.5, TREAD = 0.27;
const f = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');

// odmiana: 1 stopień, 2–4 stopnie (oprócz 12–14), reszta stopni
export const steps = n => `${n} ${n === 1 ? 'stopień' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? 'stopnie' : 'stopni'}`;

function flight(H) {
  const n = Math.max(1, Math.ceil(H / RISE - 1e-9));
  return { H, n, rise: H / n, tread: Math.max(TREAD, SLOPE * H / n), len: H * Math.hypot(1, SLOPE), rail: H > 1.0 };
}

export function accessStairs(m, g) {
  if (m.type === 'przepust') return null;
  return [-1, 1].map(s => {
    const a = abutmentShape(g, s);
    const toe = g.groundAt(a.xToe);
    const main = flight(Math.max(0, a.lev - toe));                  // z pobocza do podnóża skarpy
    const Hshelf = a.shelf - toe;                                    // do odsadzki (ława podłożyskowa)
    const shelf = Math.abs(a.xToe - a.xe) > 1.0 && Hshelf > 0.5 ? flight(Hshelf) : null;
    return { side: s < 0 ? 'lewy' : 'prawy', main, shelf };
  });
}

export function accessChecks(m, g) {
  const st = accessStairs(m, g);
  if (!st) return [];
  const out = [];
  const one = (x) => `${steps(x.n)} ${f(x.rise * 100, 0)}/${f(x.tread * 100, 0)} cm, bieg ~${f(x.len)} m${x.rail ? ', balustrada' : ''}`;
  out.push({ level: 'ok', text: `Schody skarpowe dla obsługi (WR-M-71 18, karty WRM-71-15.01/02): ${st.map(e => `przyczółek ${e.side} — z pobocza do podnóża skarpy H = ${f(e.main.H, 2)} m: ${one(e.main)}${e.shelf ? `; do odsadzki (dostęp do łożysk, 18.1 (4)) H = ${f(e.shelf.H, 2)} m: ${one(e.shelf)}` : ''}`).join('; ')}. Szerokość ≥ 0,8 m, skarpa 1:1,5, stopień ≤ 18 cm i ≥ 27 cm, balustrada po prawej stronie schodzącego przy H > 1,0 m (18.2 (3)–(7)). Bez ceny w kosztorysie.` });
  if (!g.isFoot && m.sidewalkL <= 0 && m.sidewalkR <= 0) out.push({ level: 'warn', text: 'Na obiekcie nie ma chodnika — przewidź chodnik dla obsługi o szerokości skrajni ≥ 0,90 m i wysokości ≥ 1,90 m (WR-M-11 8.3), np. za barierą przy krawędzi; odkształcenia bariery nie wlicza się do skrajni (8.3 (3)).' });
  return out;
}
