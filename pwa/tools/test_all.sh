#!/bin/bash
# Runs every test: the app with its demo toy, then the app served by the real
# AI-Toy-FYP server code (copied into its static/ folder, and started with spirit.py).
#   usage: tools/test_all.sh [path-to-AI-Toy-FYP]
# One-time setup: python3 -m venv .test/venv && .test/venv/bin/pip install fastapi uvicorn python-multipart numpy cryptography
set -uo pipefail
cd "$(dirname "$0")/.."
REPO="${1:-../reference/AI-Toy-FYP-main}"
PY=.test/venv/bin/python
tools/stage_test_toy.sh "$REPO" .test/toy
tools/stage_test_toy.sh "$REPO" .test/toy-launch
rm -rf .test/toy-launch/static && cp -r "$REPO/static" .test/toy-launch/static   # their own page, untouched
python3 tools/dev_server.py 8931 >/dev/null & P1=$!
PYTHONPATH=tools/fake_libs $PY -m uvicorn server:app --app-dir .test/toy/src --host 127.0.0.1 --port 8932 --log-level warning & P2=$!
rm -f .test/users-a.json .test/users-b.json .test/activity-a.json .test/activity-b.json .test/settings-a.json .test/settings-b.json
SPIRIT_USERS=.test/users-a.json SPIRIT_SETTINGS=.test/settings-a.json SPIRIT_ACTIVITY=.test/activity-a.json PYTHONPATH=tools/fake_libs $PY spirit.py --repo .test/toy-launch --port 8933 --host 127.0.0.1 --http --dev --no-browser >/dev/null & P3=$!
SPIRIT_USERS=.test/users-b.json SPIRIT_SETTINGS=.test/settings-b.json SPIRIT_ACTIVITY=.test/activity-b.json PYTHONPATH=tools/fake_libs $PY spirit.py --repo .test/toy-launch --port 8934 --host 127.0.0.1 --https --dev --no-browser >/dev/null & P4=$!
trap 'kill $P1 $P2 $P3 $P4 2>/dev/null' EXIT
for port in 8931 8932 8933; do
  for _ in $(seq 40); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.25; done
done
echo "== 1. app + demo toy";            tools/run_tests.sh http://localhost:8931/tests/run.html
echo "== 2. real server, as it is";     tools/run_tests.sh http://localhost:8932/static/tests/run.html http://localhost:8931
echo "== 3. started with spirit.py";   tools/run_tests.sh http://localhost:8933/spirit/tests/run.html http://localhost:8931
for _ in $(seq 40); do curl -sk -o /dev/null https://127.0.0.1:8934/ && break; sleep 0.25; done
echo "== 4. spirit.py --https";         CHROME_FLAGS=--ignore-certificate-errors tools/run_tests.sh https://localhost:8934/spirit/tests/run.html http://localhost:8931
