#!/usr/bin/env bash
# Serve the game with caching disabled.
set -euo pipefail
cd "$(dirname "$0")"
exec python3 serve.py 8123
