# Uruchamia lokalny serwer QuickMost (zatrzymanie: Ctrl+C albo zamknięcie okna).
cd "$(dirname "$0")" || exit 1
echo "QuickMost działa: http://localhost:8765  (to okno zostaw otwarte, zamknij je, żeby wyłączyć)"
exec python3 -m http.server 8765 --bind 127.0.0.1
