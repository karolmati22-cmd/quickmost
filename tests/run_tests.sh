cd "$(dirname "$0")/.." || exit 1
node tests/test_calc.mjs; R1=$?
node tests/test_osm.mjs; R2=$?
node tests/test_tender.mjs; R3=$?
echo "EXIT=$((R1 + R2 + R3))"
