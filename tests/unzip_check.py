# Sprawdza archiwum ZIP z testu przeglądarki: lista plików + CRC (testzip), wypisuje JSON {names, text}.
# Użycie: python3 tests/unzip_check.py plik.zip
import json
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as z:
    bad = z.testzip()  # None = wszystkie sumy CRC zgodne
    names = z.namelist()
    text = z.read(names[0]).decode('ascii') if names else ''
print(json.dumps({'bad': bad, 'names': names, 'text': text}))
