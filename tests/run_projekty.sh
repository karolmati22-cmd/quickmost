# Test „Moje projekty”: przejście ze starej wersji, linki, szablony. bash tests/run_projekty.sh
cd "$(dirname "$0")/.." || exit 1
python3 -m http.server 8765 --bind 127.0.0.1 >/tmp/qm_server.log 2>&1 &
SRV=$!
sleep 1
node tests/test_projekty.mjs
R=$?
kill $SRV
exit $R
