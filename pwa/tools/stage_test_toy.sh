#!/bin/bash
# Builds a throwaway copy of the AI-Toy-FYP server with this web app in its
# static/ folder, for testing. The heavy AI libraries are swapped for stand-ins
# (tools/fake_libs), everything else is the repo's real code.
#   usage: tools/stage_test_toy.sh <path-to-AI-Toy-FYP> <dest> [--addon]
set -euo pipefail
PWA="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$1"; DEST="$2"; ADDON="${3:-}"
rm -rf "$DEST"
mkdir -p "$DEST/static" "$DEST/models/piper"
cp -r "$REPO/src" "$DEST/src"
: > "$DEST/models/smollm2-360m-instruct-q4_k_m.gguf"
: > "$DEST/models/piper/en_US-lessac-medium.onnx"
"$PWA/tools/copy_app.sh" "$DEST/static"
cp -r "$PWA/tests" "$DEST/static/tests"
if [ "$ADDON" = "--addon" ]; then
  cp "$PWA/kit/spirit_addon.py" "$DEST/src/"
  sed -i '/^app = FastAPI(/a from spirit_addon import install\ninstall(app, app_state)' "$DEST/src/server.py"
fi
