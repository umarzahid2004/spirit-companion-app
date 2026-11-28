#!/bin/bash
# Photographs every screen of the app with headless Chrome.
#   usage: tools/shots.sh <output-folder>
set -uo pipefail
cd "$(dirname "$0")/.."
OUT="$1"; mkdir -p "$OUT"
CHROME="${CHROME:-/mnt/c/Program Files/Google/Chrome/Application/chrome.exe}"
PY=.test/venv/bin/python
tools/stage_test_toy.sh ../reference/AI-Toy-FYP-main .test/toy
tools/stage_test_toy.sh ../reference/AI-Toy-FYP-main .test/toy-launch
python3 tools/dev_server.py 8931 >/dev/null & P1=$!
PYTHONPATH=tools/fake_libs $PY -m uvicorn server:app --app-dir .test/toy/src --host 127.0.0.1 --port 8932 --log-level warning & P2=$!
SPIRIT_SETTINGS=.test/settings-shots.json PYTHONPATH=tools/fake_libs $PY spirit.py --repo .test/toy-launch --port 8933 --host 127.0.0.1 --http --dev --no-browser >/dev/null & P3=$!
trap 'kill $P1 $P2 $P3 2>/dev/null' EXIT
for port in 8931 8932 8933; do for _ in $(seq 40); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.25; done; done
N=0
shot() { # base shot theme [file-name]
  N=$((N+1)); local name; name=$(printf '%02d-%s%s.png' "$N" "${4:-$2}" "$([ "$3" = dark ] && echo -dark)")
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --user-data-dir='C:\Temp\spirit-chrome' --autoplay-policy=no-user-gesture-required \
    --force-device-scale-factor=2 --window-size=412,892 --virtual-time-budget=6000 \
    --screenshot="$(wslpath -w "$OUT/$name")" "$1/tests/shots.html?shot=$2&theme=$3" </dev/null >/dev/null 2>&1
  echo "$name"
}
DEMO=http://localhost:8931; TOY=http://localhost:8932/static; ADDON=http://localhost:8933/spirit
for s in home-first-run add-a-toy add-a-toy-error-and-options home-connecting home-connected home-could-not-connect home-forget-confirm \
         personality personality-preset-picked personality-own-words personality-near-limit personality-changed \
         rules rules-hot rules-none-yet rule-new rule-new-movement rule-details rule-added \
         chat-empty chat-listening chat-thinking chat-reply chat-why-open chat-typing chat-not-connected rules-not-connected \
         activity activity-filtered activity-clear-confirm activity-empty \
         settings settings-lower settings-new-personality settings-ocean settings-ocean-home; do shot $DEMO $s light; done
for s in toy-home toy-chat-hold-to-talk toy-chat-listening toy-chat-answer-speaking toy-chat-did-not-catch toy-mic-blocked toy-mic-blocked-why \
         toy-rules-no-sensors toy-reconnecting toy-activity; do shot $TOY $s light; done
shot $ADDON toy-chat-answer-speaking light started-with-spirit-py-chat
shot $ADDON toy-home-remembers light
for s in home-connected personality rules chat-why-open activity rule-new settings settings-ocean-home; do shot $DEMO $s dark; done
shot $TOY toy-chat-answer-speaking dark
