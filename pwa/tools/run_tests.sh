#!/bin/bash
# Runs tests/run.html in headless Chrome (Windows Chrome from WSL) and prints the results.
#   usage: tools/run_tests.sh <url of tests/run.html> [hold-server]
#   e.g.   tools/run_tests.sh http://localhost:8080/tests/run.html
# With a second argument (the address of tools/dev_server.py) the tests run in
# real time with a pretend microphone, which also covers the offline worker.
CHROME="${CHROME:-/mnt/c/Program Files/Google/Chrome/Application/chrome.exe}"
URL="$1"; HOLD="${2:-}"
if command -v wslpath >/dev/null 2>&1 && [[ "$CHROME" == /mnt/* ]]; then
  PROFILE="C:\\Temp\\spirit-tests-$$-$RANDOM"; CLEAN="$(wslpath "$PROFILE")"; EXTRA=()
else
  PROFILE="$(mktemp -d)"; CLEAN="$PROFILE"; EXTRA=(--no-sandbox)
fi
if [ -n "$HOLD" ]; then
  MODE=(--use-fake-device-for-media-stream --use-fake-ui-for-media-stream)
  URL="$URL?hold=$HOLD"
else
  MODE=(--virtual-time-budget=120000)
fi
"$CHROME" --headless=new --disable-gpu --user-data-dir="$PROFILE" --autoplay-policy=no-user-gesture-required --window-size=900,1000 "${EXTRA[@]}" ${CHROME_FLAGS:-} "${MODE[@]}" --dump-dom "$URL" </dev/null 2>/dev/null \
  | sed -n '/<pre id="out">/,/<\/pre>/p' | sed -e 's/<[^>]*>//g' -e 's/&quot;/"/g' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&amp;/\&/g' -e "s/&#39;/'/g"
case "$CLEAN" in */spirit-tests-*|/tmp/*) rm -rf "$CLEAN" 2>/dev/null ;; esac
