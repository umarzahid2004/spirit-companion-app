#!/bin/bash
# Starts the toy with the Spirit web app:  ./start.sh   (add --https for phones)
cd "$(dirname "$0")/pwa" && exec python3 spirit.py "$@"
