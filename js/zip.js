// zip.js — czytanie archiwów ZIP w przeglądarce, bez bibliotek. Używa tego przegląd folderu, okno „Przetarg” i DOCX (to też ZIP).
// Archiwum może być cudze i złośliwe, dlatego: limit rozmiaru po rozpakowaniu, nazwy bez „..”, nic nie trafia na dysk.

// Polskie litery w starym kodowaniu DOS (CP852) — tak zapisuje nazwy „Wyślij do → Folder skompresowany” w Windows.
const CP852 = { 0xa5: 'ą', 0x86: 'ć', 0xa9: 'ę', 0x88: 'ł', 0xe4: 'ń', 0xa2: 'ó', 0x98: 'ś', 0xab: 'ź', 0xbe: 'ż', 0xa4: 'Ą', 0x8f: 'Ć', 0xa8: 'Ę', 0x9d: 'Ł', 0xe3: 'Ń', 0xe0: 'Ó', 0x97: 'Ś', 0x8d: 'Ź', 0xbd: 'Ż' };
function decodeName(bytes) {
  // UTF-8, jeśli bajty są poprawnym UTF-8 (nie każdy program ustawia flagę), w innym razie CP852
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (e) { return [...bytes].map(b => (b < 128 ? String.fromCharCode(b) : CP852[b] || '_')).join(''); }
}
const cleanName = n => n.replace(/\\/g, '/').split('/').filter(p => p && p !== '.' && p !== '..').join('/');
const view = async (blob, a, b) => new DataView(await blob.slice(a, b).arrayBuffer());

// Spis plików z końca archiwum: [{ name, size, csize, method, locked, at, time }]. Czyta tylko spis, nie całe archiwum.
export async function zipList(blob) {
  const from = Math.max(0, blob.size - 66000), tail = await view(blob, from, blob.size);
  let end = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('archiwum jest ucięte albo uszkodzone');
  const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (count === 0xffff || start === 0xffffffff) throw new Error('archiwum jest za duże (ZIP64), rozpakuj je ręcznie');
  const dv = await view(blob, start, start + size), out = [];
  for (let n = 0, p = 0; n < count; n++) {
    if (p + 46 > dv.byteLength || dv.getUint32(p, true) !== 0x02014b50) throw new Error('archiwum jest ucięte albo uszkodzone');
    const nlen = dv.getUint16(p + 28, true), d = dv.getUint16(p + 14, true), t = dv.getUint16(p + 12, true);
    if (p + 46 + nlen > dv.byteLength) throw new Error('archiwum jest ucięte albo uszkodzone');
    const raw = decodeName(new Uint8Array(dv.buffer, p + 46, nlen));
    if (!/[\\/]$/.test(raw)) out.push({ name: cleanName(raw), size: dv.getUint32(p + 24, true), csize: dv.getUint32(p + 20, true), method: dv.getUint16(p + 10, true),
      locked: (dv.getUint16(p + 8, true) & 1) === 1, at: dv.getUint32(p + 42, true), time: new Date(1980 + (d >> 9), ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2).getTime() });
    p += 46 + nlen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return out;
}

// Zawartość jednego pliku jako Blob. Przerywa, gdy po rozpakowaniu jest go więcej, niż podano w spisie („bomba ZIP”).
export async function zipRead(blob, e) {
  if (e.locked) throw new Error('archiwum ma hasło');
  if (e.method !== 0 && e.method !== 8) throw new Error('nieznany rodzaj kompresji');
  const h = await view(blob, e.at, e.at + 30);
  if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('plik w archiwum jest uszkodzony');
  const start = e.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), data = blob.slice(start, start + e.csize);
  if (e.method === 0) return data;
  const reader = data.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > e.size) { await reader.cancel(); break; }
      parts.push(value);
    }
  } catch (err) { n = -1; }
  if (n !== e.size) throw new Error('plik w archiwum jest uszkodzony');
  return new Blob(parts);
}
