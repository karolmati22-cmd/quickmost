// zip.js — najprostsze archiwum ZIP (bez kompresji, metoda „stored”) z jednym lub kilkoma plikami.
// Po co: przeglądarki i Windows blokują pobieranie plików .scr (to też rozszerzenie wygaszacza ekranu,
// czyli programu), więc skrypt AutoCAD-a pakujemy w .zip — po rozpakowaniu jest zwykły plik .scr.
// Format: lokalny nagłówek + dane każdego pliku, potem katalog centralny i rekord końca (specyfikacja PKWARE APPNOTE).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// files: [{ name: 'a.scr', text: '...' }] → Uint8Array z archiwum ZIP
export function zipFiles(files, date = new Date()) {
  const enc = new TextEncoder();
  // data i czas w formacie DOS
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);   // sygnatura lokalnego nagłówka
    local.setUint16(4, 20, true);           // wersja potrzebna do rozpakowania (2.0)
    local.setUint16(6, 0x0800, true);       // flaga: nazwa pliku w UTF-8 (polskie litery w nazwie mostu)
    local.setUint16(8, 0, true);            // metoda 0 = bez kompresji
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true); // rozmiar spakowany
    local.setUint32(22, data.length, true); // rozmiar oryginalny
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);           // długość pola dodatkowego
    parts.push(new Uint8Array(local.buffer), name, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);      // sygnatura katalogu centralnego
    cd.setUint16(4, 20, true);              // utworzone przez (2.0)
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);          // nazwa w UTF-8
    cd.setUint16(10, 0, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    // 30–41: pole dodatkowe, komentarz, numer dysku, atrybuty — zera
    cd.setUint32(42, offset, true);         // gdzie w archiwum zaczyna się lokalny nagłówek
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);       // sygnatura końca katalogu
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let p = 0;
  all.forEach(a => { out.set(a, p); p += a.length; });
  return out;
}
