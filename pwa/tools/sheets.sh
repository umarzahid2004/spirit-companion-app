#!/bin/bash
# Makes overview sheets (10 screenshots each) from a folder of screenshots.
#   usage: tools/sheets.sh <screenshot-folder> <output-folder>
set -uo pipefail
SRC="$1"; OUT="$2"; mkdir -p "$OUT"
CHROME="${CHROME:-/mnt/c/Program Files/Google/Chrome/Application/chrome.exe}"
cd "$SRC"; n=0; batch=()
flush() {
  [ ${#batch[@]} -eq 0 ] && return
  n=$((n+1))
  { echo '<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(5,300px);gap:6px;font:11px sans-serif">'
    for f in "${batch[@]}"; do echo "<div><div style='background:#222;color:#fff;padding:2px 4px'>$f</div><img src='$f' width=300></div>"; done; echo '</body>'; } > _sheet.html
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --user-data-dir='C:\Temp\spirit-chrome' --allow-file-access-from-files --force-device-scale-factor=1 --window-size=1524,1340 \
    --screenshot="$(wslpath -w "$OUT/sheet-$n.png")" "file:///$(wslpath -m "$SRC/_sheet.html")" </dev/null >/dev/null 2>&1
  rm -f _sheet.html; batch=()
}
for f in [0-9]*.png; do batch+=("$f"); [ ${#batch[@]} -eq 10 ] && flush; done; flush
