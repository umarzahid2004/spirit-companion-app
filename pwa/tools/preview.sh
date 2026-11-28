#!/bin/bash
# Runs the app on this computer with a PRETEND toy brain (it only repeats what
# it hears), so the screens can be tried without downloading the AI models.
#   usage: tools/preview.sh [port]      then open http://localhost:8000/
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${1:-8000}"
tools/stage_test_toy.sh ../reference/AI-Toy-FYP-main .test/toy-preview >/dev/null
rm -rf .test/toy-preview/static && cp -r ../reference/AI-Toy-FYP-main/static .test/toy-preview/static
SPIRIT_SETTINGS=.test/settings-preview.json PYTHONPATH=tools/fake_libs exec .test/venv/bin/python spirit.py --repo .test/toy-preview --port "$PORT" --host 127.0.0.1 --http --no-browser
