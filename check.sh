#!/usr/bin/env bash
# The simulation, without a browser.
set -uo pipefail
cd "$(dirname "$0")"
node tests/rules.test.mjs
