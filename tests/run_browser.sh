# Startuje lokalny serwer, odpala test przeglądarki, zatrzymuje serwer.
cd "$(dirname "$0")/.." || exit 1
python3 -m http.server 8765 --bind 127.0.0.1 >/tmp/qm_server.log 2>&1 &
SRV=$!
sleep 1
rm -f tests/screens/*.png
node tests/test_browser.mjs
RC=$?
kill $SRV
ls -la tests/screens
echo "EXIT=$RC"
