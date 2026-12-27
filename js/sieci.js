// sieci.js — sieci uzbrojenia terenu przy moście i ich kolizje z fundamentami oraz wykopami.
// Skąd wiemy o sieciach:
//  * GESUT (Geoportal, js/otoczenie.js) — położenia sprawdzone co kilka–kilkanaście metrów wzdłuż osi mostu,
//    więc każda sieć ma tu PAS niepewności (± pół kroku), a nie dokładny punkt;
//  * wpis ręczny (m.nets) — np. odczytany z mapy do celów projektowych.
// Położenie x liczymy tak jak w całym programie: metry od początku mostu (oś lewego przyczółka).
import { geometry, checks, abutmentShape, pierShape, round } from './calc.js';
import { culvertShape, CULVERT_ASSUMED } from './culvert.js';
import { UTIL_KINDS } from './otoczenie.js';

const fmt = v => String(round(v, 1)).replace('.', ',');
export const kindOfNet = key => UTIL_KINDS.find(k => k.key === key) || UTIL_KINDS[UTIL_KINDS.length - 1];

// Założenia do strefy wykopu (nie są z przepisu — do zmiany w projekcie technologii robót)
export const DIG = { work: 1.0, slope: 1.0 };   // 1,0 m miejsca do pracy przy ławie, skarpa wykopu 1:1

// Wpisy ręczne: tylko proste pola (używa model.normalize)
export function cleanNets(list) {
  const n = (v, d, lo, hi) => { const x = Number(v); return v !== '' && v != null && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const used = new Set();                          // numery bez powtórzeń (po nich działa „Usuń”)
  const newId = id => { let k = 1; if (!/^r\d{1,6}$/.test(id) || used.has(id)) { while (used.has('r' + k)) k++; id = 'r' + k; } used.add(id); return id; };
  return (Array.isArray(list) ? list : []).slice(0, 30).filter(e => e && typeof e === 'object').map(e => ({
    id: newId(e.id),
    kind: UTIL_KINDS.some(k => k.key === e.kind) ? e.kind : 'inna',
    x: n(e.x, 0, -500, 3000),
    depth: n(e.depth, null, 0, 30),              // głębokość pod terenem [m]; null = nieznana
    over: e.over === true,                       // napowietrzna
    name: String(e.name == null ? '' : e.name).slice(0, 60),
  }));
}

// Wszystkie sieci: { id, kind, label, color, x0, x1, x, src: 'gesut'|'reczna', over, depth, name, along }
export function netList(m) {
  const out = [];
  const u = m.site && m.site.utilities;
  if (u && u.kinds) {
    const step = u.step > 0 ? u.step : 10;
    UTIL_KINDS.forEach(k => {
      const e = u.kinds[k.key];
      if (!e || !e.at || !e.at.length) return;
      // sąsiednie trafienia (co krok) to jedna sieć: albo szeroki pas, albo przewód biegnący wzdłuż osi
      let run = [];
      const flush = () => {
        if (!run.length) return;
        const a = run[0], b = run[run.length - 1];
        out.push({ id: `g-${k.key}-${Math.round(a)}`, kind: k.key, label: k.label, color: k.color, x0: a - step / 2, x1: b + step / 2, x: (a + b) / 2,
          src: 'gesut', over: false, depth: null, name: (e.names || [])[0] || '', along: run.length > 2 });
        run = [];
      };
      [...e.at].sort((a, b) => a - b).forEach(x => { if (run.length && x - run[run.length - 1] > step * 1.5) flush(); run.push(x); });
      flush();
    });
  }
  (m.nets || []).forEach(e => {
    const k = kindOfNet(e.kind);
    out.push({ id: e.id, kind: k.key, label: k.label, color: k.color, x0: e.x, x1: e.x, x: e.x, src: 'reczna', over: e.over, depth: e.depth, name: e.name, along: false });
  });
  return out.sort((a, b) => a.x - b.x);
}

// Fundamenty wzdłuż osi: { name, idx, a, b (ława), bottom (rzędna spodu), da, db (góra wykopu ze skarpami) }
export function foundations(m, g = geometry(m)) {
  const zone = (name, idx, a, b, bottom) => {
    const top = Math.max(g.groundAt(a), g.groundAt(b)), h = Math.max(0, top - bottom), e = DIG.work + DIG.slope * h;
    return { name, idx, a, b, bottom, depth: h, da: a - e, db: b + e };
  };
  if (m.type === 'przepust') {
    const s = culvertShape(m, g), w = Math.max(s.Bz, s.Bz + 2 * CULVERT_ASSUMED.headWing) / 2;
    return [zone('przepust', null, s.xc - w, s.xc + w, s.bottom - CULVERT_ASSUMED.headFoot)];
  }
  const ab = s => { const a = abutmentShape(g, s); return zone(s < 0 ? 'przyczółek lewy' : 'przyczółek prawy', null, Math.min(a.footA, a.footB), Math.max(a.footA, a.footB), a.base - a.footH); };
  const piers = g.supports.slice(1, -1).map((x, i) => { const p = pierShape(m, g, i); return zone(`podpora P${i + 1}`, i, x - p.foot.b / 2, x + p.foot.b / 2, p.footTop - p.foot.h); });
  return [ab(-1), ...piers, ab(1)];
}

const hit = (n, a, b) => n.x1 >= a && n.x0 <= b;

// Kolizje: dla każdej sieci najgorszy przypadek. level: 'fund' > 'wykop' > 'nasyp' > 'napow' > 'wolna'
export function netCollisions(m, g = geometry(m)) {
  const F = foundations(m, g);
  return netList(m).map(n => {
    const f1 = F.find(f => hit(n, f.a, f.b)), f2 = F.find(f => hit(n, f.da, f.db));
    const sure = n.src === 'reczna';
    const maybe = sure ? '' : 'możliwa ';
    if (n.over) {
      return { ...n, level: 'napow', where: 'nad obiektem', text: 'Linia napowietrzna nad placem budowy.',
        todo: 'Ustal z właścicielem linii strefę pracy dźwigu i odległości; linię na czas robót wyłącza się, osłania albo przebudowuje na kabel.' };
    }
    if (f1) {
      return { ...n, level: 'fund', where: f1.name, pier: f1.idx, text: `${maybe}kolizja z fundamentem (${f1.name}).`,
        todo: f1.idx != null ? 'Przesuń podporę albo przełóż sieć poza fundament.' : 'Przełóż sieć poza fundament albo zmień długość mostu.' };
    }
    if (f2) {
      return { ...n, level: 'wykop', where: f2.name, pier: f2.idx, text: `${maybe}kolizja z wykopem (${f2.name}, głębokość ok. ${fmt(f2.depth)} m).`,
        todo: 'Zabezpiecz sieć na czas robót (podwieszenie, rura osłonowa), zastosuj ściankę szczelną albo przełóż przewód.' };
    }
    const L = m.type === 'przepust' ? null : g.L;
    if (L == null || n.x < 0 || n.x > L) {
      return { ...n, level: 'nasyp', where: 'pod nasypem', text: 'Przechodzi pod nasypem dojazdu.',
        todo: 'Sprawdź z właścicielem dodatkowe obciążenie od nasypu; zwykle potrzebna rura osłonowa.' };
    }
    return { ...n, level: 'wolna', where: 'pod przęsłem', text: 'Przechodzi pod przęsłem, poza fundamentami i wykopami.',
      todo: 'Zachowaj dostęp do sieci i oznacz ją przed robotami; ruch ciężkiego sprzętu nad przewodem uzgodnij z właścicielem.' };
  });
}

export const NET_LEVELS = {
  fund: { label: 'kolizja z fundamentem', cls: 'err' }, wykop: { label: 'kolizja z wykopem', cls: 'warn' },
  nasyp: { label: 'pod nasypem', cls: 'warn' }, napow: { label: 'linia napowietrzna', cls: 'warn' }, wolna: { label: 'bez kolizji', cls: 'ok' },
};

// Wiersze do listy kontroli (calc.checks)
export function netChecks(m, g) {
  const c = netCollisions(m, g);
  if (!c.length) return [];
  const bad = c.filter(n => n.level === 'fund' || n.level === 'wykop');
  if (!bad.length) return [{ level: 'ok', text: `Sieci: żadna z ${c.length} znanych sieci nie trafia w fundament ani w wykop podpór (wykop ze skarpą 1:1 — założenie).` }];
  const ds = bad.map(n => `${n.label} (x ≈ ${fmt(n.x)} m) — ${n.level === 'fund' ? 'fundament' : 'wykop'}, ${n.where}`);
  return [{ level: 'warn', text: `Sieci w kolizji: ${ds.slice(0, 4).join('; ')}${ds.length > 4 ? ` i ${ds.length - 4} więcej` : ''}. `
    + `Szczegóły i pisma do właścicieli: „Dokumenty” → „Sieci”.${bad.some(n => n.src === 'gesut') ? ' Położenia z GESUT są przybliżone.' : ''}` }];
}

// Przesunięcie podpory pośredniej tak, żeby żadna sieć nie trafiała w jej fundament ani wykop.
// Zwraca { m, dx } dla najmniejszego przesunięcia, które nie dokłada błędów w kontrolach, albo null.
export function shiftPier(m, i) {
  if (m.type === 'przepust' || !(i >= 0) || i >= m.spans.length - 1) return null;
  const nets = netList(m).filter(n => !n.over);
  const errs = mm => checks(mm).filter(c => c.level === 'err').length;
  const e0 = errs(m);
  const lim = Math.min(m.spans[i], m.spans[i + 1]) * 0.35;
  let tries = 0;
  for (let d = 0.5; d <= lim + 1e-9; d += 0.5) {
    for (const dx of [d, -d]) {
      const mm = JSON.parse(JSON.stringify(m));
      mm.spans[i] = round(mm.spans[i] + dx, 2); mm.spans[i + 1] = round(mm.spans[i + 1] - dx, 2);
      if (Math.min(mm.spans[i], mm.spans[i + 1]) < 3) continue;
      const f = foundations(mm).find(z => z.idx === i);
      if (nets.some(n => hit(n, f.da, f.db))) continue;
      if (++tries > 12) return null;                 // pełne kontrole są wolniejsze — nie sprawdzamy bez końca
      if (errs(mm) <= e0) return { m: mm, dx };
    }
  }
  return null;
}

// Kto zwykle jest właścicielem (adresat pisma) — nazwę firmy wpisuje użytkownik
export const NET_OWNER = {
  woda: 'przedsiębiorstwo wodociągowe', kan: 'przedsiębiorstwo kanalizacyjne albo gmina (kanalizacja deszczowa)', elektr: 'operator sieci elektroenergetycznej',
  gaz: 'operator sieci gazowej', cieplo: 'przedsiębiorstwo ciepłownicze', tele: 'operator telekomunikacyjny', inna: 'właściciel sieci (do ustalenia w powiatowym zasobie geodezyjnym)',
};

// Rodzaje sieci obecne przy moście: [{ kind, label, color, nets: [...] }]
export function netKinds(m, g) {
  const by = {};
  netCollisions(m, g).forEach(n => { (by[n.kind] = by[n.kind] || { kind: n.kind, label: n.label, color: n.color, nets: [] }).nets.push(n); });
  return Object.values(by);
}
