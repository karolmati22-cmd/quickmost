// hydro.js — obliczenia hydrauliczne przepustu wg WR-M-12 „Wytyczne obliczania świateł drogowych mostów
// i przepustów hydraulicznych” (wersja 01 od 2021-03-02, wzorce rekomendowane przez Ministra Infrastruktury —
// do dobrowolnego stosowania, nie są przepisem). Tekst sprawdzony 2026-12-21 w ~/kreator-mostow/zrodla/WR-M-12.txt:
//   4.4 (2)  przepływ miarodajny dla przepustów: prawdopodobieństwo przewyższenia 1% (Q1%),
//   4.12 (4) spadek dna ≥ 0,5%,  4.12 (7) prędkość ≤ 3,5 m/s (wysokość przewodu ≤ 1,5 m), ≤ 3,0 m/s (> 1,5 m),
//   4.12 (8)–(10) najmniejsza szerokość i wysokość (średnica) przewodu zależnie od klasy drogi i długości,
//   4.12 (12) spiętrzenie nie może wylać wody z brzegów koryta,
//   6.1 współczynnik wydatku μ = √(1/(1+ζ)), straty na długości hL = n²·L·v²/Rh^(4/3), ζ wlotu (6.1 (5)),
//   6.2.2–6.2.7 przepustowość dla sześciu typów pracy (tab. 6.2.8.1), 6.2 (4) przypadek niezalecany.
// Uproszczenia QuickMost (zapisane, żeby było je widać):
//   - prędkość dopływu v1 = 0 (daje wyższe spiętrzenie — po bezpiecznej stronie),
//   - kolejność sprawdzania typów jest nasza (rys. 6.2.8.1 wytycznych to schemat-obrazek, nie przepisany),
//   - szorstkość Manninga przyjęta: beton 0,014, naturalne dno małego mostu ramowego 0,030 (wzór 6.1.3).

export const G = 9.81;
export const HYDRO_ASSUMED = { nConcrete: 0.014, nBed: 0.030 };

// Kształt wlotu -> współczynnik straty wlotowej ζ (WR-M-12, 6.1 (5))
export const INLETS = {
  portal:  { zeta: 0.33, label: 'z głowicą (kołnierzowy, portalowy, rozchylony) ζ = 0,33' },
  oplywowy: { zeta: 0.20, label: 'podwyższony / opływowy ζ = 0,20' },
  bez:     { zeta: 0.60, label: 'rura wysunięta z nasypu, bez wlotu ζ = 0,60' },
};

// Klasy drogi do wymagań 4.12 (8)–(9)
export const ROAD_CLASSES = { AS: 'A, S', GPGZ: 'GP, G, Z', LD: 'L, D' };

// Przekrój przewodu: { shape: 'circle'|'rect', B, H, openBottom } -> pole, obwód zwilżony, szerokość zwierciadła przy głębokości h
export function sectionAt(sec, h) {
  if (sec.shape === 'circle') {
    const r = sec.B / 2;
    if (h >= sec.B - 1e-9) return { A: Math.PI * r * r, P: 2 * Math.PI * r, T: 0, full: true, Pbed: 0 };
    const th = 2 * Math.acos(1 - h / r);
    return { A: r * r * (th - Math.sin(th)) / 2, P: r * th, T: 2 * Math.sqrt(Math.max(0, h * (2 * r - h))), full: false, Pbed: 0 };
  }
  if (h >= sec.H - 1e-9) return { A: sec.B * sec.H, P: 2 * sec.B + 2 * sec.H, T: 0, full: true, Pbed: sec.openBottom ? sec.B : 0 };
  return { A: sec.B * h, P: sec.B + 2 * h, T: sec.B, full: false, Pbed: sec.openBottom ? sec.B : 0 };
}

// Szorstkość: rama bez dolnej płyty ma naturalne dno — zastępcze n wg wzoru (6.1.3)
export function manning(sec, h) {
  const n2 = HYDRO_ASSUMED.nConcrete;
  if (!sec.openBottom) return n2;
  const s = sectionAt(sec, h), U1 = s.Pbed, U2 = s.P - s.Pbed, n1 = HYDRO_ASSUMED.nBed;
  return Math.sqrt((n1 * n1 * U1 + n2 * n2 * U2) / (U1 + U2));
}

const hydR = s => s.A / s.P;

// Bisekcja: najmniejsze h z (lo, hi], dla którego f(h) >= 0 (f rosnąca)
function solve(f, lo, hi) {
  if (f(hi) < 0) return Infinity;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) >= 0) hi = m; else lo = m; }
  return hi;
}

// Głębokość krytyczna: Q²/g = A³/T. Gdy przekrój się nie mieści — Infinity
export function criticalDepth(sec, Q) {
  const top = sec.shape === 'circle' ? sec.B * 0.999 : sec.H;
  return solve(h => { const s = sectionAt(sec, h); return (sec.shape === 'circle' && s.T <= 0) ? 1 : s.A ** 3 / s.T - Q * Q / G; }, 1e-6, top);
}

// Głębokość normalna (wzór Manninga): Q = A·R^(2/3)·√i / n. Gdy przewód nie przeniesie Q swobodnym zwierciadłem — Infinity
export function normalDepth(sec, Q, i) {
  const top = sec.shape === 'circle' ? sec.B * 0.93 : sec.H * 0.999;   // rura: największy wydatek przy ~0,94 D
  return solve(h => { const s = sectionAt(sec, h); return s.A * hydR(s) ** (2 / 3) * Math.sqrt(i) / manning(sec, h) - Q; }, 1e-6, top);
}

// Przekrój przewodu z elementu katalogu Z1
export function culvertSection(it) {
  return it.kind === 'okragly' ? { shape: 'circle', B: it.B, H: it.B } : { shape: 'rect', B: it.B, H: it.H, openBottom: it.kind === 'ramowy' };
}

// Główne obliczenie. h = { Q, H2, slope [%], inlet }, Lp = długość przepustu [m].
// Zwraca typ pracy (1–6), H1 (napełnienie przed przepustem od dna na wylocie), prędkość, głębokości itd.
export function culvertHydraulics(it, Lp, h) {
  const sec = culvertSection(it);
  const Q = h.Q, ip = Math.max(0, h.slope) / 100, z = ip * Lp, H2 = Math.max(0, h.H2 || 0);
  const hp = sec.shape === 'circle' ? sec.B : sec.H;
  const mu = Math.sqrt(1 / (1 + (INLETS[h.inlet] || INLETS.portal).zeta));
  const full = sectionAt(sec, hp), Fp = full.A, Rfull = hydR(full), nFull = manning(sec, hp);
  const hkr = criticalDepth(sec, Q);
  const hn = ip > 0 ? normalDepth(sec, Q, ip) : Infinity;
  const kr = sectionAt(sec, Math.min(hkr, hp)), Fkr = kr.A;
  const ikr = (Q * manning(sec, Math.min(hkr, hp)) / (Fkr * hydR(kr) ** (2 / 3))) ** 2;   // spadek krytyczny
  const it6 = (Q * nFull / (Fp * Rfull ** (2 / 3))) ** 2;                                   // spadek hydrauliczny przy pełnym przewodzie (6.2.6.2)
  // straty na długości (6.1.2) przy głębokości d (swobodne zwierciadło)
  const loss = d => { const s = sectionAt(sec, Math.min(d, hp)), v = Q / s.A; return manning(sec, d) ** 2 * Lp * v * v / hydR(s) ** (4 / 3); };
  const vh = (F) => (Q / (mu * F)) ** 2 / (2 * G);
  const fullLoss = 1 + 2 * G * mu * mu * nFull * nFull * Lp / Rfull ** (4 / 3);

  let type, H1;
  // Wlot niezatopiony: typy 1–3 (warunek (H1 − z)/hp ≤ 1,2)
  if (Number.isFinite(hkr) && hkr < hp) {
    if (H2 < hkr) {
      if (ip > ikr) { type = 1; H1 = z + hkr + vh(Fkr); }                       // (6.2.2.1)
      else { type = 2; H1 = hkr + loss(Number.isFinite(hn) ? hn : hp) + vh(Fkr); } // (6.2.3.1)
    } else { type = 3; H1 = Math.min(H2, hp) + loss(Math.min(H2, hp)) + vh(Fp); }   // (6.2.4.1)
  }
  if (!type || (H1 - z) / hp > 1.2) {
    // Wlot zatopiony: typy 4–6
    if (H2 > hp) { type = 4; H1 = H2 + vh(Fp) * fullLoss; }                      // (6.2.5.1)
    else if (ip < it6) { type = 5; H1 = hp + vh(Fp) * fullLoss; }                // (6.2.6.1)
    else { type = 6; H1 = z + vh(Fp); }                                          // (6.2.7.1)
  }
  // prędkość w przewodzie (na wylocie) — przy głębokości odpowiadającej typowi pracy
  const dOut = type === 1 ? (Number.isFinite(hn) ? hn : hkr) : type === 2 ? hkr : type === 3 ? Math.min(H2, hp)
    : type === 6 ? Math.min(Number.isFinite(hn) ? hn : hp, hp) : hp;
  const v = Q / sectionAt(sec, Math.max(0.01, Math.min(dOut, hp))).A;
  const vMax = hp <= 1.5 + 1e-9 ? 3.5 : 3.0;                                    // 4.12 (7)
  return {
    Q, type, H1, head: H1 - z, z, hp, hkr, hn, ip, ikr, it: it6, mu, v, vMax, Fp,
    submerged: type >= 4, notRecommended: (H1 - z) > 1.2 * hp && H2 > 1.25 * hkr,   // 6.2 (4)
  };
}

// Najmniejsze wymiary przewodu (4.12 (8)–(10)). road: 'AS' | 'GPGZ' | 'LD'
export function minSize(road, Lp) {
  const W = road === 'AS' ? 1.0 : road === 'GPGZ' ? 0.8 : (Lp >= 10 ? 0.8 : 0.6);
  const H = Lp > 20 ? 1.2 : road === 'LD' ? 0.8 : 1.0;
  return { W, H, D: Math.max(W, H) };
}

// Kontrole hydrauliczne (lista {level, text}); hy = wynik culvertHydraulics, h = ustawienia z modelu
export function hydroChecks(it, Lp, h, hy) {
  const out = [];
  const add = (level, text) => out.push({ level, text });
  const f = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
  const src = 'WR-M-12';
  const mn = minSize(h.road, Lp);
  const circ = it.kind === 'okragly';
  if (circ ? it.B < mn.D - 1e-9 : (it.B < mn.W - 1e-9 || it.H < mn.H - 1e-9)) {
    add('err', `Za mały przewód dla drogi klasy ${ROAD_CLASSES[h.road]} i długości ${f(Lp, 1)} m: wymagane ${circ ? `Ø ≥ ${f(mn.D, 1)} m` : `szer. ≥ ${f(mn.W, 1)} m, wys. ≥ ${f(mn.H, 1)} m`} (${src}, 4.12 (8)–(10)).`);
  }
  if (h.slope < 0.5 - 1e-9) add('warn', `Spadek dna ${f(h.slope, 2)}% < 0,5% — przepust będzie się zamulał (${src}, 4.12 (4)).`);
  if (!(h.Q > 0)) {
    add('warn', `Nie podano przepływu Q1% — światło dobrane tylko z szerokości cieku, bez obliczeń hydraulicznych. Wpisz Q1% z operatu hydrologicznego (${src}, 4.4 (2)).`);
    return out;
  }
  const names = { 1: 'wlot niezatopiony, ruch rwący', 2: 'wlot niezatopiony, ruch spokojny', 3: 'wlot niezatopiony, wylot dławiony',
    4: 'wlot i wylot zatopione', 5: 'wlot zatopiony, wylot niezatopiony', 6: 'wlot zatopiony, swobodne zwierciadło' };
  add('ok', `Hydraulika Q1% = ${f(h.Q)} m³/s: typ ${hy.type} (${names[hy.type]}), woda przed przepustem ${f(hy.head)} m nad dnem wlotu (${src}, 6.2).`);
  if (hy.v > hy.vMax + 1e-9) add('err', `Prędkość w przepuście ${f(hy.v, 1)} m/s > ${f(hy.vMax, 1)} m/s (${src}, 4.12 (7)) — większy przepust albo umocnienie i inne ukształtowanie.`);
  else add('ok', `Prędkość w przepuście ${f(hy.v, 1)} m/s ≤ ${f(hy.vMax, 1)} m/s (${src}, 4.12 (7)).`);
  if (h.H1max > 0) {
    if (hy.head > h.H1max + 1e-9) add('err', `Spiętrzenie: woda przed przepustem ${f(hy.head)} m > dopuszczalne ${f(h.H1max)} m (brzeg koryta) — woda wyleje z koryta (${src}, 4.12 (12)).`);
    else add('ok', `Woda przed przepustem ${f(hy.head)} m ≤ ${f(h.H1max)} m do brzegu koryta (${src}, 4.12 (12)).`);
  } else add('warn', `Nie podano dopuszczalnej głębokości przed przepustem (do brzegu koryta) — sprawdź, czy ${f(hy.head)} m wody mieści się w korycie (${src}, 4.12 (12)).`);
  if (hy.submerged) add('warn', `Wlot zatopiony ((H1 − z)/hp = ${f(hy.head / hy.hp)} > 1,2) — przepust pracuje pod ciśnieniem; na potokach górskich niedopuszczalne (${src}, 4.11 (5)).`);
  if (hy.notRecommended) add('warn', `Wlot zatopiony i wysoka woda dolna (H2 > 1,25·hkr) — ${src} 6.2 (4) nie zaleca takiego przepustu.`);
  if (!(h.H2 > 0)) add('warn', 'Nie podano głębokości wody za przepustem — przyjęto swobodny odpływ (woda dolna poniżej głębokości krytycznej).');
  return out;
}

// Czy przepust spełnia warunki hydrauliczne (do automatycznego doboru)
export function hydroOk(it, Lp, h) {
  const mn = minSize(h.road, Lp);
  const sizeOk = it.kind === 'okragly' ? it.B >= mn.D - 1e-9 : it.B >= mn.W - 1e-9 && it.H >= mn.H - 1e-9;
  if (!sizeOk) return false;
  if (!(h.Q > 0)) return true;
  const hy = culvertHydraulics(it, Lp, h);
  return hy.v <= hy.vMax + 1e-9 && (!(h.H1max > 0) || hy.head <= h.H1max + 1e-9);
}
