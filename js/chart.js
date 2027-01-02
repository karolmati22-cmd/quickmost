// chart.js — wykres pierścieniowy „z czego składa się koszt” (edytor i raport).
export const CHART_COLORS = ['#0b7a5a', '#3b8fd6', '#9dbfb0', '#ffc61a', '#8a78c9'];

export function costChartHTML(bd) {
  const tot = bd.parts.reduce((a, p) => a + p.value, 0) || 1;
  const R = 50, r = 30, cx = 60, cy = 60;
  let ang = -Math.PI / 2;
  const arcs = bd.parts.map((p, i) => {
    const a = (p.value / tot) * Math.PI * 2;
    if (a <= 0) return '';
    const a0 = ang, a1 = ang + Math.min(a, Math.PI * 2 - 1e-4);
    ang += a;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const P = (rad, t) => `${(cx + rad * Math.cos(t)).toFixed(2)},${(cy + rad * Math.sin(t)).toFixed(2)}`;
    return `<path d="M${P(R, a0)} A${R},${R} 0 ${big} 1 ${P(R, a1)} L${P(r, a1)} A${r},${r} 0 ${big} 0 ${P(r, a0)} Z" fill="${CHART_COLORS[i]}" style="stroke:var(--card)" stroke-width="1"><title>${p.label}: ${Math.round(p.value / tot * 100)}%</title></path>`;
  }).join('');
  return `<svg viewBox="0 0 120 120" role="img" aria-label="Podział kosztu">${arcs}</svg>
    <ul>${bd.parts.map((p, i) => `<li><i style="background:${CHART_COLORS[i]}"></i><span>${p.label}</span><b>${Math.round(p.value / tot * 100)}%</b></li>`).join('')}</ul>`;
}
