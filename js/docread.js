// docread.js — wyciąganie tekstu z plików w przeglądarce (nic nie jest wysyłane do internetu):
// PDF (pdf.js, Mozilla), DOCX (to archiwum ZIP z plikiem word/document.xml), TXT.

export async function readFileText(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return readPdf(file);
  if (name.endsWith('.docx')) return readDocx(await file.arrayBuffer());
  if (name.endsWith('.doc') || name.endsWith('.odt')) throw new Error(`${file.name}: format ${name.split('.').pop().toUpperCase()} nieobsługiwany — zapisz jako PDF albo DOCX`);
  return readTxt(await file.arrayBuffer());
}

// TXT: najpierw UTF-8; jeśli wyjdą „krzaki”, próbujemy polskiego kodowania Windows (windows-1250)
export function readTxt(buf) {
  const utf = new TextDecoder('utf-8').decode(buf);
  if (!utf.includes('\ufffd')) return utf;
  return new TextDecoder('windows-1250').decode(buf);
}

let pdfjs = null;
async function loadPdfjs() {
  if (!pdfjs) {
    pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
}

// Szybkie zajrzenie do pliku przy przeglądzie folderu: początek treści, bez rzucania błędów.
// { text, scan: PDF bez tekstu, error: dlaczego się nie otwiera }
export async function probeText(file, pages = 2) {
  const n = file.name.toLowerCase(), out = { text: '', scan: false, error: '' };
  try {
    if (n.endsWith('.docx')) out.text = (await readDocx(await file.arrayBuffer())).slice(0, 8000);
    else if (!n.endsWith('.pdf')) out.text = readTxt(await file.slice(0, 200000).arrayBuffer());
    else {
      await loadPdfjs();
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
      try {
        const doc = await task.promise;
        for (let i = 1; i <= Math.min(doc.numPages, pages); i++) out.text += (await (await doc.getPage(i)).getTextContent()).items.map(it => it.str + (it.hasEOL ? '\n' : '')).join('') + '\n';
        out.scan = out.text.replace(/\s/g, '').length < 40;
      } finally { task.destroy(); }
    }
  } catch (e) { out.error = e && e.name === 'PasswordException' ? 'PDF jest zabezpieczony hasłem' : 'nie udało się otworzyć, plik może być uszkodzony'; }
  return out;
}

async function readPdf(file) {
  await loadPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 300); i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    pages.push(tc.items.map(it => it.str + (it.hasEOL ? '\n' : '')).join(''));
  }
  const text = pages.join('\n');
  if (text.replace(/\s/g, '').length < 200)
    throw new Error(`${file.name}: PDF prawie bez tekstu (to pewnie skan) — przepisz albo wklej najważniejsze fragmenty`);
  return text;
}

// DOCX = ZIP. Czytamy spis plików na końcu archiwum, znajdujemy word/document.xml i rozpakowujemy (deflate).
export async function readDocx(buf) {
  const xml = await unzipEntry(buf, 'word/document.xml');
  if (!xml) throw new Error('To nie wygląda na plik DOCX (brak word/document.xml)');
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

async function unzipEntry(buf, wanted) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  // koniec katalogu centralnego (sygnatura 0x06054b50) — szukamy od końca pliku
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) return null;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name !== wanted) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = u8.subarray(start, start + csize);
    if (method === 0) return dec.decode(data);
    if (method !== 8) throw new Error('Nieznana kompresja w pliku DOCX');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return await new Response(stream).text();
  }
  return null;
}
