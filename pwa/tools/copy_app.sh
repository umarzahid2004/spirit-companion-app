#!/bin/bash
# Copies just the files the phone needs into a folder.
#   usage: tools/copy_app.sh <dest>      e.g. tools/copy_app.sh ../../AI-Toy-FYP/static
set -euo pipefail
PWA="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$1"
mkdir -p "$DEST"
cp "$PWA/index.html" "$PWA/app.css" "$PWA/sw.js" "$PWA/manifest.webmanifest" "$DEST/"
rm -rf "$DEST/js" "$DEST/fonts" "$DEST/icons"
cp -r "$PWA/js" "$PWA/fonts" "$PWA/icons" "$DEST/"
