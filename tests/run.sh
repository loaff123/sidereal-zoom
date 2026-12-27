#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node cli.mjs
if node cli.mjs --input tests/invalid.json; then exit 1; fi
node tests/check.mjs
"${PYTHON:-python3}" -B tests/oracle.py
node tests/bench.mjs
if [ "${BROWSER_TESTS:-0}" = 1 ]; then node tests/browser.cjs; fi
