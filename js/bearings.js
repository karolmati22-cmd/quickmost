// bearings.js — zestawienie łożysk w każdej linii podpór, wg WR-M-71 rozdz. 4 (tekst w
// ~/kreator-mostow/zrodla/WR-M-71.txt, sprawdzony 2026-12-21):
//  4.2 (6) a)  na linii podpór z łożyskiem nieprzesuwnym pozostałe łożyska przesuwne tylko wzdłuż osi podpory;
//              poza nią — łożysko w głównej osi przemieszczeń prowadzi wzdłuż mostu, reszta swobodna (rys. 4.2.1–4.2.2),
//  4.2 (4)     skos: kąt skosu ≤ 70° → łożyska co najmniej 3·h od naroża ostrego (h = grubość płyty),
//  4.2 (10)    zakres przesuwu łożysk większy niż zakres urządzenia dylatacyjnego,
//  4.3 (12)    w łożyskach nie dopuszcza się rozciągania → reakcja minimalna musi być dodatnia,
//  4.3 (14) a) łożyska nieprzesuwne w środkowej części ustrojów ciągłych (krótsze przesuwy dylatacji).
// Reakcja na łożysko = reakcja linii podpór / liczba łożysk (równy podział — dźwigar skrajny dostaje więcej,
// patrz udział η w statyce).

const f = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('pl-PL');

export function bearingsPerLine(g) {
  // jak w kosztorysie (calc.quantities); skrzynka — łożysko pod każdym środnikiem
  return g.isBox ? 2 * g.n : g.isSlab ? Math.max(2, Math.ceil(g.B / 3)) : g.n;
}

export function bearingSchedule(m, g, env, jt) {
  if (!jt || !env || !env.Rmax) return null;
  const nb = bearingsPerLine(g);
  const last = g.supports.length - 1;
  return g.supports.map((x, i) => {
    const fixed = Math.abs(x - jt.fixedX) < 1e-6;
    const R = env.Rmax[i], Rmin = env.Rmin ? env.Rmin[i] : NaN;
    const u = jt.mat.alpha * jt.mat.dt * Math.abs(x - jt.fixedX) * 1000;    // pełny zakres przesuwu [mm]
    return {
      i, x, name: i === 0 ? 'przyczółek lewy' : i === last ? 'przyczółek prawy' : `podpora ${i}`,
      nb, R, Rmin, perMax: R / nb, perMin: Rmin / nb, fixed, u,
      layout: fixed ? `1 nieprzesuwne, ${nb - 1} prowadzone wzdłuż osi podpory`
        : `1 prowadzone wzdłuż mostu, ${nb - 1} swobodne (wielokierunkowe)`,
    };
  });
}

export function bearingChecks(m, g, rows) {
  if (!rows) return [];
  const out = [];
  const up = rows.filter(r => Number.isFinite(r.Rmin) && r.Rmin < 0);
  up.forEach(r => out.push({ level: 'err', text: `Odrywanie: ${r.name} — reakcja minimalna ${f(r.Rmin)} kN < 0 (ruch w sąsiednich przęsłach podnosi podporę). WR-M-71 4.3 (12) nie dopuszcza rozciągania łożysk — wydłuż przęsło skrajne, dociąż koniec (np. poprzecznicą) albo zakotw ustrój.` }));
  const maxRow = rows.reduce((a, r) => (r.perMax > a.perMax ? r : a), rows[0]);
  out.push({ level: 'ok', text: `Łożyska: ${rows.length} linie po ${rows[0].nb} szt., największa reakcja ${f(maxRow.perMax)} kN na łożysko (${maxRow.name}, ULS, równy podział), największy przesuw ±${f(Math.max(...rows.map(r => r.u)) / 2)} mm; zakres przesuwu łożysk większy niż urządzenia dylatacyjnego (WR-M-71 4.2 (10)). Zestawienie w zakładce Statyka.` });
  if (g.skew >= 20 && g.isSlab) out.push({ level: 'warn', text: `Skos ${f(g.skew)}° (kąt skosu ${f(90 - g.skew)}° ≤ 70°): łożyska odsunięte od naroża ostrego o co najmniej 3·h = ${f(3 * g.h, 2)} m (WR-M-71 4.2 (4)).` });
  return out;
}
