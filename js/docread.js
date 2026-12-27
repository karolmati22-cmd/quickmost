// docread.js — wyciąganie tekstu z plików w przeglądarce (nic nie jest wysyłane do internetu):
// PDF (pdf.js, Mozilla), DOCX (to archiwum ZIP z plikiem word/document.xml), TXT.

import { zipList, zipRead } from './zip.js';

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

// DOCX = ZIP z plikiem word/document.xml (czytanie archiwów: zip.js)
export async function readDocx(buf) {
  const zip = new Blob([buf]), doc = (await zipList(zip)).find(e => e.name === 'word/document.xml');
  if (!doc) throw new Error('To nie wygląda na plik DOCX (brak word/document.xml)');
  if (doc.size > 60e6) throw new Error('Plik DOCX jest za duży');
  const xml = await (await zipRead(zip, doc)).text();
  return xml
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<w:br[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
