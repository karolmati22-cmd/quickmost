// feeui.js — karta „Wycena projektu (dokumentacji)” w panelu wyników.
import * as FE from './fee.js';

const fmtPLN = v => Math.round(v).toLocaleString('pl-PL') + ' zł';
const fmt = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('pl-PL');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Planowany koszt robót do wyceny projektu: koszt mostu BEZ 15% rezerwy (rezerwa w kosztorysie obejmuje m.in. projekt)
export const wrbOf = k => k.total - k.reserve;

export function feeHTML(m, k, g) {
  const r = FE.designFee(m, wrbOf(k), g);
  const f = m.fee || FE.defaultFee();
  const scope = new Set((m.tender && m.tender.scope) || []);
  const opt = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const catOpts = opt('auto', `auto: ${FE.FEE_CATS[r.auto.cat].label} (${r.auto.why})`, f.cat) +
    Object.entries(FE.FEE_CATS).map(([key, c]) => opt(key, `${c.label} ${fmt(c.range[0], 1)}–${fmt(c.range[1], 1)}% — ${c.desc}`, f.cat)).join('');
  const lvlOpts = Object.entries(FE.LEVELS).map(([key, l]) => opt(key, l, f.level)).join('');
  const roadOpts = opt('none', 'bez drogi (sam obiekt)', f.road) +
    Object.entries(FE.ROAD_CATS).map(([key, c]) => opt(key, `${c.label} ${fmt(c.range[0], 1)}–${fmt(c.range[1], 1)}%`, f.road)).join('');
  const phases = r.phases.map(p => `<tr><td>${p.label}</td><td class="num">${fmt(p.pct, 1)}%</td><td class="num">${fmtPLN(p.value)}</td></tr>`).join('');
  const extras = r.extras.map(e => `<tr>
      <td>${esc(e.label)}${scope.has(e.key) ? ' <span class="tag req" title="Występuje w dokumentach przetargu">w przetargu</span>' : ''}${e.act ? '' : ' <span class="tag" title="Rozporządzenie o tym nie mówi">poza rozp.</span>'}</td>
      <td class="num" colspan="2"><input class="price" type="number" min="0" step="100" data-fee-extra="${e.key}" value="${e.value || ''}" placeholder="kwota zł"></td></tr>`).join('');
  const tender = m.tender && m.tender.scope.length ? `<p class="hint">Zakres z dokumentów przetargu${m.tender.files.length ? ` (${esc(m.tender.files.join(', '))})` : ''}: ${esc(m.tender.scope.map(key => SCOPE_LABEL[key] || key).join(', '))}.</p>` : '';
  return `
    <div class="fee-big"><span>Projekt (dokumentacja) netto</span><b>${fmtPLN(r.net)}</b><small>brutto ${fmtPLN(r.gross)} (VAT 23%)</small></div>
    <label class="f">Kategoria obiektu (załącznik, cz. III)<select data-fee="cat">${catOpts}</select></label>
    <div class="fee-row">
      <label class="f">Wskaźnik w zakresie<select data-fee="level">${lvlOpts}</select></label>
      <label class="chk"><input type="checkbox" data-fee="concept"${r.concept ? ' checked' : ''}> z koncepcją</label>
    </div>
    <table class="boq fee-tab"><tbody>
      <tr><td>Planowany koszt robót (WRB) — most bez rezerwy</td><td class="num"></td><td class="num">${fmtPLN(r.wrb)}</td></tr>
      <tr><td>W% = ${fmt(r.W)}% (${r.catInfo.label})</td><td class="num"></td><td class="num">${fmtPLN(r.bridge)}</td></tr>
      ${r.road ? `<tr><td>Droga: ${esc(r.road.label)}, W% = ${fmt(r.road.W)}% × ${fmtPLN(r.road.wrb)}</td><td class="num"></td><td class="num">${fmtPLN(r.road.value)}</td></tr>` : ''}
      <tr class="sumrow"><td colspan="2">Prace projektowe WPP = W% × WRB (§ 10 ust. 1)</td><td class="num">${fmtPLN(r.wpp)}</td></tr>
      ${phases}
      <tr><td colspan="3" class="ref">Podział na fazy wg § 10 ust. 6${r.concept ? '' : ' — bez koncepcji udział pozostałych faz zwiększony do 100% (ust. 7)'}.</td></tr>
      <tr class="st-sub-row"><td colspan="3"><b>Poza wskaźnikiem</b> (§ 10 ust. 5 — dane wyjściowe; wpisz kwoty z ofert)</td></tr>
      ${extras}
      <tr class="sumrow total"><td colspan="2">Razem netto</td><td class="num">${fmtPLN(r.net)}</td></tr>
    </tbody></table>
    <div class="fee-row">
      <label class="f">Dojazdy w zamówieniu (cz. II.B)<select data-fee="road">${roadOpts}</select></label>
      <label class="f">Koszt robót drogowych [zł]<input type="number" min="0" step="1000" data-fee="roadWRB" value="${f.roadWRB || ''}" placeholder="0"></label>
    </div>
    ${tender}
    <p class="hint">Podstawa: ${FE.FEE_ACT}, § 10 i załącznik. To metoda zamawiającego do oszacowania wartości zamówienia — oferty projektantów bywają niższe lub wyższe. Rozporządzenie nie mówi, którą wartość z zakresu wybrać — to Twoja decyzja (dolna / środek / górna).</p>`;
}

const SCOPE_LABEL = { koncepcja: 'koncepcja', pb: 'projekt budowlany', pw: 'projekt wykonawczy', stwiorb: 'STWiORB', przedmiar: 'przedmiar',
  kosztorys: 'kosztorys inwestorski', mapa: 'mapa do celów projektowych', geologia: 'geotechnika', srodowisko: 'decyzja środowiskowa / KIP',
  wodnoprawny: 'operat wodnoprawny', zielen: 'inwentaryzacja zieleni', inwentaryzacja: 'inwentaryzacja / ekspertyza', nadzor: 'nadzór autorski',
  rozbiorka: 'projekt rozbiórki', ruch: 'organizacja ruchu', zrid: 'ZRID / pozwolenie na budowę' };

// Podpięcie zdarzeń (po każdym narysowaniu karty): zmiana pola -> nowy model
export function wireFee(root, getModel, setModel) {
  root.querySelectorAll('[data-fee]').forEach(inp => inp.addEventListener('change', () => {
    const m = JSON.parse(JSON.stringify(getModel()));
    m.fee = { ...FE.defaultFee(), ...(m.fee || {}) };
    const key = inp.dataset.fee;
    m.fee[key] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? Number(inp.value) || 0 : inp.value;
    setModel(m);
  }));
  root.querySelectorAll('[data-fee-extra]').forEach(inp => inp.addEventListener('change', () => {
    const m = JSON.parse(JSON.stringify(getModel()));
    m.fee = { ...FE.defaultFee(), ...(m.fee || {}) };
    m.fee.extras = { ...(m.fee.extras || {}), [inp.dataset.feeExtra]: Math.max(0, Number(inp.value) || 0) };
    setModel(m);
  }));
}
