// kalendarz.js — terminy z harmonogramu jako plik .ics (Google Calendar, Outlook, telefon). Format iCalendar, RFC 5545.
import { schedule, addDays } from './dokumenty.js';
import { buildPlan } from './budowa.js';

const day = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const esc = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// wiersz może mieć najwyżej 75 bajtów; dalszy ciąg zaczyna się od spacji
function fold(line) {
  const enc = new TextEncoder(), out = [];
  let cur = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 74) { out.push(cur); cur = ' '; n = 1; } cur += ch; n += b; }
  return [...out, cur].join('\r\n');
}

export function calendarEvents(m) {
  const S = schedule(m), B = buildPlan(m), ev = [];
  S.rows.filter(r => r.status !== 3).forEach(r => {
    const info = `${r.where}. Podstawa: ${r.basis}. Termin szacunkowy z QuickMost.`;
    if (r.e > r.p && r.status !== 2) ev.push({ id: `${r.id}-zloz`, date: addDays(S.start, r.p), title: `Złóż: ${r.title}`, info });
    ev.push({ id: `${r.id}-koniec`, date: addDays(S.start, r.e), title: `${r.e > r.p ? 'Spodziewana odpowiedź' : 'Gotowe'}: ${r.title}`, info });
  });
  B.rows.filter(r => r.active.length).forEach(r => ev.push({ id: r.id, date: addDays(B.start, r.s), title: `Budowa, początek: ${r.title}`, info: 'Termin szacunkowy z QuickMost.' }));
  ev.push({ id: 'koniec-budowy', date: B.end, title: 'Koniec robót i odbiorów', info: 'Termin szacunkowy z QuickMost.' });
  return ev.sort((a, b) => a.date - b.date);
}

export function calendarIcs(m, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const slug = m.name.normalize('NFD').replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40).toLowerCase() || 'most';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//QuickMost//Harmonogram//PL', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(m.name)}`];
  calendarEvents(m).forEach(e => L.push('BEGIN:VEVENT', `UID:${slug}-${e.id}@quickmost`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`,
    `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(`${m.name}. ${e.info}`)}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT'));
  return [...L, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
