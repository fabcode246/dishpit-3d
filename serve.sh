#!/usr/bin/env bash
# Serve the game.  No build step: index.html imports the vendored three.js.
set -euo pipefail
cd "$(dirname "$0")"
echo "http://127.0.0.1:8123"
exec python3 -m http.server 8123 --bind 127.0.0.1
