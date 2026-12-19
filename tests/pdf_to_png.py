# Renderuje strony PDF do PNG (Windows: py -3.12 pdf_to_png.py plik.pdf)
import sys
import fitz  # pymupdf

pdf = sys.argv[1]
doc = fitz.open(pdf)
for i, page in enumerate(doc):
    out = pdf.replace('.pdf', f'_s{i + 1}.png')
    page.get_pixmap(dpi=90).save(out)
    print(out)
