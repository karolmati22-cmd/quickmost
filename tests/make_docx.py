# Buduje najmniejszy poprawny plik DOCX z testowym fragmentem OPZ (do testu wczytywania przetargu).
# Uruchom: python3 tests/make_docx.py  -> tests/fixtures/opz_kladka.docx
import os
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'fixtures', 'opz_kladka.docx')
PARAS = [
    'OPIS PRZEDMIOTU ZAMÓWIENIA',
    'Zaprojektowanie kładki pieszo-rowerowej przez potok Bystra w miejscowości Wilkowice.',
    'Kładka stalowa jednoprzęsłowa, rozpiętość teoretyczna przęsła 24,0 m. Szerokość użytkowa kładki 3,0 m.',
    'Zakres: koncepcja (2 warianty), projekt budowlany, projekt wykonawczy, mapa do celów projektowych, nadzór autorski.',
]

CT = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
      '</Types>')
RELS = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>')


def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


body = ''.join(f'<w:p><w:r><w:t xml:space="preserve">{esc(p)}</w:t></w:r></w:p>' for p in PARAS)
DOC = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
       '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
       f'<w:body>{body}</w:body></w:document>')

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', CT)
    z.writestr('_rels/.rels', RELS)
    z.writestr('word/document.xml', DOC)
print('zapisano', OUT, os.path.getsize(OUT), 'B')
