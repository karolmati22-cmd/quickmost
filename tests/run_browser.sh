# Startuje lokalny serwer, odpala test przeglądarki, zatrzymuje serwer.
cd "$(dirname "$0")/.." || exit 1
python3 -m http.server 8765 --bind 127.0.0.1 >/tmp/qm_server.log 2>&1 &
SRV=$!
sleep 1
rm -f tests/screens/*.png tests/screens/*.pdf
node tests/test_browser.mjs
RC=$?
# Arkusz koncepcji A3: prawdziwy wydruk do PDF przez Chromium — ma być dokładnie 1 strona A3 pozioma
node tests/sheet_pdf.mjs rzeka tests/screens/arkusz_rzeka.pdf
if command -v pdfinfo >/dev/null; then
  INFO=$(pdfinfo tests/screens/arkusz_rzeka.pdf)
  if echo "$INFO" | grep -q "Pages: *1$" && echo "$INFO" | grep -q "1191.12 x 841.92 pts (A3)"; then
    echo "OK   arkusz A3: PDF ma 1 stronę A3 poziomą"
  else
    echo "FAIL arkusz A3: zły PDF"; echo "$INFO"; RC=1
  fi
fi
kill $SRV
ls -la tests/screens
echo "EXIT=$RC"
exit $RC
