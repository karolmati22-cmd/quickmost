// paint.js — kolory stali i balustrad do wyboru w projekcie. Zmieniają tylko wygląd modelu i rysunków.
export const PAINTS = [
  { id: 'morski', name: 'Morski', hex: 0x2d6f8e },
  { id: 'zielen', name: 'Zieleń', hex: 0x2f7a55 },
  { id: 'czerwien', name: 'Czerwień', hex: 0xb5392c },
  { id: 'zolty', name: 'Żółty', hex: 0xe3ae1c },
  { id: 'bialy', name: 'Biały', hex: 0xe6e8e3 },
  { id: 'grafit', name: 'Grafit', hex: 0x3a4145 },
];
const find = id => PAINTS.find(p => p.id === id) || PAINTS[0];
export const paintHex = id => find(id).hex;
export const paintCss = id => '#' + find(id).hex.toString(16).padStart(6, '0');
