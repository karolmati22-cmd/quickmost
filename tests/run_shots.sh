# Zrzuty do przeglądu wyglądu: startuje serwer, robi zrzuty (tests/shots.mjs), zatrzymuje serwer.
# bash tests/run_shots.sh [all|landing|app]
cd "$(dirname "$0")/.." || exit 1
python3 -m http.server 8765 --bind 127.0.0.1 >/tmp/qm_server.log 2>&1 &
SRV=$!
sleep 1
rm -f tests/screens/look_*.png
node tests/shots.mjs "${1:-all}"
kill $SRV
ls tests/screens/look_*.png
