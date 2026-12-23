// joints.js — dobór zabezpieczenia szczelin dylatacyjnych płyty pomostu wg WR-M-71 (Katalog typowych elementów
// i urządzeń wyposażenia drogowych obiektów inżynierskich), rozdz. 5.2 — tekst w ~/kreator-mostow/zrodla/WR-M-71.txt,
// sprawdzony 2026-12-21.
//  tab. 5.2.1  współczynnik rozszerzalności α i zakres temperatur eksploatacyjnych Δt wg materiału,
//  5.2 (2)     przemieszczenia liczy się od punktu stałego (łożyska nieprzesuwne),
//  5.2 (4)-(5) obrót przekroju podporowego φ = 0,003 rad, gdy nieznany; pomija się go przy przęśle < 50 m,
//  5.2 (6)     skurcz / pełzanie pomijalne, gdy dylatację montuje się ≥ 3 / 6 miesięcy po obciążeniu / sprężeniu,
//  tab. 5.2.2  typ zabezpieczenia wg przemieszczeń nominalnych (pełny zakres, np. 80 = ±40 mm).
// Przemieszczenie końca = α · Δt · (odległość od punktu stałego) — pełny zakres zmian długości w Δt.

export const JOINT_MAT = {
  stal:     { label: 'konstrukcja stalowa', alpha: 12e-6, dt: 100, range: 'od −35 do +65 °C' },
  beton:    { label: 'konstrukcja betonowa, żelbetowa lub sprężona', alpha: 10e-6, dt: 65, range: 'od −25 do +40 °C' },
  zespolona: { label: 'konstrukcja zespolona (stal + płyta żelbetowa)', alpha: 10e-6, dt: 100, range: 'od −35 do +65 °C' },
};
const MAT_OF = { plytowy: 'beton', ramowy: 'beton', zelbet: 'beton', sprezony: 'beton', skrzynkowy: 'beton', zespolony: 'zespolona', kladka: 'stal' };

// tab. 5.2.2 — od najmniejszej kompensacji; foot = tylko obiekty pieszo-rowerowe (przypis 1: z płytą zabezpieczającą)
export const JOINT_TYPES = [
  { key: 'uciaglenie', label: 'uciąglenie nawierzchni', max: 5 },
  { key: 'asfaltowe', label: 'asfaltowe przekrycie dylatacyjne', max: 40 },
  { key: 'mech_asf', label: 'mechaniczno-asfaltowe przekrycie dylatacyjne', max: 70 },
  { key: 'jednomod', label: 'urządzenie dylatacyjne jednomodułowe 80 (±40)', max: 80 },
  { key: 'jednomod150', label: 'urządzenie dylatacyjne jednomodułowe 150 (±75) z płytą zabezpieczającą', max: 150, foot: true },
];

export const FIXED = { auto: 'auto (środkowa podpora, przy jednym przęśle lewy przyczółek)', lewy: 'lewy przyczółek', srodek: 'podpora najbliżej środka', prawy: 'prawy przyczółek' };

export function jointsSettings(m) {
  const j = m.joints || {};
  return { fixed: FIXED[j.fixed] ? j.fixed : 'auto' };
}

// Typ dla przemieszczenia u [mm] (pełny zakres): najprostszy, który wystarcza; powyżej 80 mm — wielomodułowe n × 80
// albo palczaste (100–800 mm)
export function jointType(u, isFoot) {
  const t = JOINT_TYPES.find(x => (!x.foot || isFoot) && u <= x.max + 1e-9);
  if (t) return { label: t.label, key: t.key };
  if (u <= 800) {
    const n = Math.ceil(u / 80);
    return { key: 'wielomod', n, label: `urządzenie wielomodułowe ${n} × 80 (±${n * 40}) albo palczaste (100–800 mm)` };
  }
  return { key: 'za_duze', label: 'przemieszczenie ponad 800 mm — poza tab. 5.2.2, podziel ustrój dodatkowymi dylatacjami' };
}

export function expansionJoints(m, g) {
  if (m.type === 'przepust') return null;
  const mat = JOINT_MAT[MAT_OF[m.type]] || JOINT_MAT.beton;
  const s = jointsSettings(m);
  const sup = g.supports;                                     // x podpór: 0 … L (z przyczółkami)
  const mid = sup.reduce((a, x) => (Math.abs(x - g.L / 2) < Math.abs(a - g.L / 2) ? x : a), sup[0]);
  const mode = s.fixed === 'auto' ? (sup.length > 2 ? 'srodek' : 'lewy') : s.fixed;
  const xf = mode === 'lewy' ? 0 : mode === 'prawy' ? g.L : mid;
  const fixedLabel = xf <= 1e-6 ? 'lewy przyczółek' : xf >= g.L - 1e-6 ? 'prawy przyczółek' : `podpora w x = ${Math.round(xf * 10) / 10} m`;
  const ends = [['lewy', 0, g.spans[0]], ['prawy', g.L, g.spans[g.spans.length - 1]]].map(([side, x, span]) => {
    const Ld = Math.abs(x - xf);
    const uT = mat.alpha * mat.dt * Ld * 1000;               // [mm]
    const uRot = span >= 50 ? 0.003 * g.depth * 1000 : 0;    // 5.2 (4)-(5): obrót φ × wysokość od łożyska do nawierzchni
    const u = uT + uRot;
    return { side, Ld, uT, uRot, u, type: jointType(u, g.isFoot) };
  });
  return { mat, fixedX: xf, fixedLabel, mode, ends };
}

const f = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('pl-PL');

export function jointChecks(j) {
  if (!j) return [];
  const src = 'WR-M-71';
  return j.ends.map(e => {
    const txt = `Dylatacja — ${e.side} koniec: ${f(e.Ld)} m od punktu stałego (${j.fixedLabel}), α·Δt = ${String(j.mat.alpha * 1e6).replace('.', ',')}·10⁻⁶ × ${j.mat.dt} °C`
      + ` → przesuw ${f(e.uT, 0)} mm${e.uRot ? ` + obrót 0,003 rad × ${f(e.uRot / 3, 2)} m = ${f(e.uRot, 0)} mm, razem ${f(e.u, 0)} mm` : ''}`
      + ` (±${f(e.u / 2, 0)}): ${e.type.label} (${src} tab. 5.2.1, 5.2.2${e.uRot ? ', 5.2 (4)' : ''}).`;
    return { level: e.type.key === 'za_duze' ? 'err' : 'ok', text: txt };
  });
}
