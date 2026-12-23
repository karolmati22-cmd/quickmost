// fe.js — belka ciągła metodą elementów skończonych (MES), EI = 1.
// Liczymy raz "przypadki jednostkowe" dla danego układu przęseł:
//   - obciążenie równomierne 1 kN/m w każdym przęśle osobno,
//   - siła skupiona 1 kN w każdym węźle (linie wpływu dla osi pojazdów).
// Potem dowolne obciążenie to tylko mnożenie i dodawanie tych wyników (superpozycja).
// Znaki: moment dodatni = przęsłowy (rozciąga spód), ugięcie dodatnie = w dół.

const B = 3; // półszerokość pasma macierzy (węzeł ma 2 stopnie swobody: ugięcie v i obrót θ)

export function buildMesh(spans) {
  const Ltot = spans.reduce((a, b) => a + b, 0);
  const target = Math.max(0.3, Ltot / 300); // elementy ~0,3–0,5 m: dokładnie i szybko przy przeciąganiu
  const xs = [0], spanOfEl = [], supportNodes = [0];
  spans.forEach((L, j) => {
    let ne = Math.max(8, Math.ceil(L / target));
    if (ne % 2) ne++; // parzysta liczba -> węzeł dokładnie w środku przęsła
    const x0 = xs[xs.length - 1];
    for (let k = 1; k <= ne; k++) { xs.push(x0 + (L * k) / ne); spanOfEl.push(j); }
    supportNodes.push(xs.length - 1);
  });
  return { xs, spanOfEl, supportNodes, Nn: xs.length, Ne: xs.length - 1 };
}

// Macierz pasmowa: A[i][j] dla |i-j| <= B, zapisana w jednym wektorze.
const W = 2 * B + 1;
const at = (i, j) => i * W + (j - i + B);

function elemK(L) {
  const L2 = L * L, L3 = L2 * L;
  return [
    [12 / L3, 6 / L2, -12 / L3, 6 / L2],
    [6 / L2, 4 / L, -6 / L2, 2 / L],
    [-12 / L3, -6 / L2, 12 / L3, -6 / L2],
    [6 / L2, 2 / L, -6 / L2, 4 / L],
  ];
}

// Siły na końcach elementu: f = k·u − Feq (Feq = zastępcze obciążenie węzłowe od q)
function endForces(L, u, w) {
  const k = elemK(L);
  const Feq = [-w * L / 2, -w * L * L / 12, -w * L / 2, w * L * L / 12];
  const f = [0, 0, 0, 0];
  for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let c = 0; c < 4; c++) s += k[r][c] * u[c];
    f[r] = s - Feq[r];
  }
  // V(0)=f0, M(0)=-f1, V(L)=-f2, M(L)=f3
  return { Vs: f[0], Ms: -f[1], Ve: -f[2], Me: f[3], R0: f[0], R1: f[2] };
}

// clampEnds = true: końce belki utwierdzone (obrót = 0) — skrajny przypadek ramy zintegrowanej z przyczółkami
export function solveUnitCases(spans, clampEnds = false) {
  const mesh = buildMesh(spans);
  const { xs, spanOfEl, supportNodes, Nn, Ne } = mesh;
  const N = 2 * Nn;
  const A = new Float64Array(N * W);
  for (let e = 0; e < Ne; e++) {
    const L = xs[e + 1] - xs[e];
    const k = elemK(L);
    const d = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) A[at(d[r], d[c])] += k[r][c];
  }
  // podpory: ugięcie = 0
  const fixed = new Uint8Array(N);
  const fixDofs = supportNodes.map(s => 2 * s);
  if (clampEnds) fixDofs.push(1, 2 * (Nn - 1) + 1);
  fixDofs.forEach(d => {
    fixed[d] = 1;
    for (let j = Math.max(0, d - B); j <= Math.min(N - 1, d + B); j++) { A[at(d, j)] = 0; A[at(j, d)] = 0; }
    A[at(d, d)] = 1;
  });
  // rozkład (eliminacja Gaussa w paśmie, bez przestawiania — macierz dodatnio określona)
  for (let k = 0; k < N; k++) {
    const piv = A[at(k, k)];
    for (let i = k + 1; i <= Math.min(N - 1, k + B); i++) {
      const f = A[at(i, k)] / piv;
      if (f === 0) continue;
      for (let j = k + 1; j <= Math.min(N - 1, k + B); j++) A[at(i, j)] -= f * A[at(k, j)];
      A[at(i, k)] = f;
    }
  }
  function solve(rhs) {
    const x = Float64Array.from(rhs);
    for (let i = 0; i < N; i++) if (fixed[i]) x[i] = 0;
    for (let k = 0; k < N; k++) for (let i = k + 1; i <= Math.min(N - 1, k + B); i++) x[i] -= A[at(i, k)] * x[k];
    for (let i = N - 1; i >= 0; i--) {
      let s = x[i];
      for (let j = i + 1; j <= Math.min(N - 1, i + B); j++) s -= A[at(i, j)] * x[j];
      x[i] = s / A[at(i, i)];
    }
    return x;
  }
  const nS = supportNodes.length;
  const supIdx = new Map(supportNodes.map((n, i) => [n, i]));

  // wyniki jednego przypadku: M w węzłach, V na końcach elementów, y w węzłach, reakcje
  function results(u, wOfEl) {
    const M = new Float64Array(Nn), V = new Float64Array(2 * Ne), y = new Float64Array(Nn), R = new Float64Array(nS);
    for (let e = 0; e < Ne; e++) {
      const L = xs[e + 1] - xs[e];
      const ue = [u[2 * e], u[2 * e + 1], u[2 * e + 2], u[2 * e + 3]];
      const f = endForces(L, ue, wOfEl(e));
      M[e] = f.Ms;
      if (e === Ne - 1) M[e + 1] = f.Me;
      V[2 * e] = f.Vs; V[2 * e + 1] = f.Ve;
      if (supIdx.has(e)) R[supIdx.get(e)] += f.R0;
      if (supIdx.has(e + 1)) R[supIdx.get(e + 1)] += f.R1;
    }
    for (let n = 0; n < Nn; n++) y[n] = -u[2 * n];
    return { M, V, y, R };
  }

  // 1) q = 1 kN/m w przęśle j
  const udl = spans.map((_, j) => {
    const rhs = new Float64Array(N);
    for (let e = 0; e < Ne; e++) {
      if (spanOfEl[e] !== j) continue;
      const L = xs[e + 1] - xs[e];
      rhs[2 * e] += -L / 2; rhs[2 * e + 1] += -L * L / 12;
      rhs[2 * e + 2] += -L / 2; rhs[2 * e + 3] += L * L / 12;
    }
    return results(solve(rhs), e => (spanOfEl[e] === j ? 1 : 0));
  });

  // 2) P = 1 kN w węźle p (w węźle podporowym siła idzie prosto w reakcję)
  const point = [];
  for (let p = 0; p < Nn; p++) {
    const rhs = new Float64Array(N);
    rhs[2 * p] = -1;
    const r = results(solve(rhs), () => 0);
    if (supIdx.has(p)) r.R[supIdx.get(p)] += 1;
    point.push(r);
  }
  // 3) q = 1 kN/m na wszystkich przęsłach, ale każde przęsło jako belka swobodnie podparta
  //    (faza budowy belek prefabrykowanych — zanim zostaną połączone nad podporami)
  const simple = { M: new Float64Array(Nn), V: new Float64Array(2 * Ne), R: new Float64Array(nS) };
  for (let e = 0; e < Ne; e++) {
    const j = spanOfEl[e], L = spans[j], x0 = xs[supportNodes[j]];
    const xa = xs[e] - x0, xb = xs[e + 1] - x0;
    simple.M[e] = xa * (L - xa) / 2;
    simple.M[e + 1] = xb * (L - xb) / 2;
    simple.V[2 * e] = L / 2 - xa;
    simple.V[2 * e + 1] = L / 2 - xb;
  }
  spans.forEach((L, j) => { simple.R[j] += L / 2; simple.R[j + 1] += L / 2; });
  return { ...mesh, udl, point, simple };
}

// Pamięć ostatnich obliczeń: przy zmianie np. ceny nie liczymy MES od nowa.
const cache = new Map();
export function unitCases(spans, clampEnds = false) {
  const key = spans.join(',') + (clampEnds ? '|u' : '');
  if (!cache.has(key)) {
    if (cache.size > 20) cache.clear();
    cache.set(key, solveUnitCases(spans, clampEnds));
  }
  return cache.get(key);
}

// Obwiednia dla obciążeń: g (stałe, wszędzie), q (zmienne równomierne, tylko tam, gdzie niekorzystne),
// P (oś tandemu: dwie siły P w odstępie 1,2 m, w dowolnym miejscu). gam = współczynnik obciążenia.
// gS = ciężar przenoszony przez przęsła swobodnie podparte (prefabrykaty w fazie budowy).
export function envelopeFor(U, { g = 0, gS = 0, q = 0, P = 0, gamG = 1, gamQ = 1 }) {
  const { xs, Nn, Ne, udl, point, supportNodes, simple } = U;
  const nS = supportNodes.length;
  const Mmax = new Float64Array(Nn), Mmin = new Float64Array(Nn), ylive = new Float64Array(Nn);
  const Vabs = new Float64Array(2 * Ne);
  const Rmax = new Float64Array(nS);
  // druga oś tandemu: węzeł najbliższy x + 1,2 m
  const second = [];
  for (let p = 0, k = 0; p < Nn; p++) {
    while (k < Nn - 1 && xs[k + 1] <= xs[p] + 1.2 + 1e-9) k++;
    const kk = (k < Nn - 1 && Math.abs(xs[k + 1] - xs[p] - 1.2) < Math.abs(xs[k] - xs[p] - 1.2)) ? k + 1 : k;
    second.push(xs[kk] - xs[p] > 0.6 ? kk : -1);
  }
  const tsVal = (arr, n, i) => arr === 'M' ? point[n].M[i] : arr === 'V' ? point[n].V[i] : arr === 'y' ? point[n].y[i] : point[n].R[i];
  function tsEnv(arr, i) {
    let mx = 0, mn = 0;
    if (!P) return [0, 0];
    for (let p = 0; p < Nn; p++) {
      let v = tsVal(arr, p, i);
      if (second[p] >= 0) v += tsVal(arr, second[p], i);
      if (v > mx) mx = v;
      if (v < mn) mn = v;
    }
    return [mx * P, mn * P];
  }
  for (let i = 0; i < Nn; i++) {
    let Mg = 0, qp = 0, qn = 0, yq = 0;
    udl.forEach(c => { Mg += c.M[i]; const v = c.M[i] * q; if (v > 0) qp += v; else qn += v; if (c.y[i] * q > 0) yq += c.y[i] * q; });
    const [tp, tn] = tsEnv('M', i);
    const perm = gamG * (g * Mg + gS * simple.M[i]);
    Mmax[i] = perm + gamQ * (qp + tp);
    Mmin[i] = perm + gamQ * (qn + tn);
    ylive[i] = yq + tsEnv('y', i)[0];
  }
  for (let i = 0; i < 2 * Ne; i++) {
    let Vg = 0, qp = 0, qn = 0;
    udl.forEach(c => { Vg += c.V[i]; const v = c.V[i] * q; if (v > 0) qp += v; else qn += v; });
    const [tp, tn] = tsEnv('V', i);
    const perm = gamG * (g * Vg + gS * simple.V[i]);
    Vabs[i] = Math.max(Math.abs(perm + gamQ * (qp + tp)), Math.abs(perm + gamQ * (qn + tn)));
  }
  // Rmin: do sprawdzenia odrywania łożysk — stałe ze współczynnikiem 1,0 (działają korzystnie),
  // ruch tylko tam, gdzie zmniejsza reakcję (gamQ)
  const Rmin = new Float64Array(nS);
  for (let s = 0; s < nS; s++) {
    let Rg = 0, qp = 0, qn = 0;
    udl.forEach(c => { Rg += c.R[s]; if (c.R[s] * q > 0) qp += c.R[s] * q; else qn += c.R[s] * q; });
    Rmax[s] = gamG * (g * Rg + gS * simple.R[s]) + gamQ * (qp + tsEnv('R', s)[0]);
    Rmin[s] = (g * Rg + gS * simple.R[s]) + gamQ * (qn + tsEnv('R', s)[1]);
  }
  return { Mmax, Mmin, Vabs, Rmax, Rmin, ylive };
}

// Pierwsza częstotliwość drgań pionowych (metoda Rayleigha), EI w kNm², ciężar w kN/m.
// Liczymy dla ciężaru "w dół wszędzie" i "naprzemiennie w przęsłach" — bierzemy niższą.
export function firstFrequency(U, gk, EI) {
  const { xs, Nn, udl, spanOfEl } = U;
  const nodeSpan = i => spanOfEl[Math.min(i, spanOfEl.length - 1)];
  let best = Infinity;
  [false, true].forEach(alt => {
    let num = 0, den = 0;
    for (let i = 0; i < Nn; i++) {
      const dx = ((xs[Math.min(i + 1, Nn - 1)] - xs[Math.max(i - 1, 0)]) / 2);
      let y = 0;
      udl.forEach((c, j) => { y += c.y[i] * gk * (alt && j % 2 ? -1 : 1); });
      y /= EI;
      const sgn = alt && nodeSpan(i) % 2 ? -1 : 1;
      num += gk * sgn * y * dx;
      den += gk * y * y * dx;
    }
    if (den > 0 && num > 0) best = Math.min(best, Math.sqrt(9.81 * num / den) / (2 * Math.PI));
  });
  return best;
}
